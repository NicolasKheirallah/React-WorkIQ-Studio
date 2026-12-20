import { useEffect, useState } from 'react';
import { Button, Checkbox, Input, Textarea, ToggleButton } from '@fluentui/react-components';
import {
  Add16Regular,
  ArrowClockwise20Regular,
  Copy20Regular,
  DataUsage20Regular,
  Delete20Regular,
  History20Regular,
  Info20Regular,
  Open16Regular,
  Play20Regular,
  PlugConnected20Regular,
  Search20Regular,
  ShieldCheckmark20Regular,
  Warning20Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { classifyTool, evaluateInvocation, newId } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { ApprovalDialog } from '@/features/mcp/ApprovalDialog';
import { ElicitationDialog } from '@/features/mcp/ElicitationDialog';
import { parseElicitation, type Elicitation } from '@/lib/mcp-server';
import type { McpResume } from '@/lib/ipc-types';
import { ConnectionDialog } from '@/features/mcp/ConnectionDialog';
import { session } from '@/features/mcp/session-store';
import { QuickConnectDialog } from '@/features/connections/QuickConnectDialog';
import type { ActiveConnection } from '@/features/mcp/mcp-types';
import { SafeMarkdown } from '@/features/mcp/SafeMarkdown';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { JsonView } from '@/components/JsonView';
import { ScoreGauge } from '@/components/ScoreGauge';
import { DEMO_CONNECT_INFO, DEMO_TOOLS, invokeDemoTool } from '@/lib/demo';
import { copyText } from '@/lib/download';
import { relativeTime } from '@/lib/format';
import { desktop, isTauriRuntime, openExternalUrl, toApiError } from '@/lib/ipc';
import { ensureOidcScopes } from '@/lib/scopes';
import { WORKIQ_MCP_ENDPOINT } from '@/lib/connection-test';
import { AuthContextBar } from '@/components/AuthContextBar';
import type { McpTool, ToolWithPolicy } from '@/lib/ipc-types';
import {
  contentText,
  extractRetrievalResults,
  retrievalProblem,
  toolResultIsError,
  toolResultSummary,
  type RetrievalResultView,
} from '@/lib/mcp-result';
import { createTraceRecord, roundMs, traceSpan } from '@/lib/trace';
import {
  applyRetrievalPreset,
  askDraftProblem,
  buildAskArguments,
  buildRetrieveArguments,
  conversationModeLabel,
  conversationTitleFor,
  DEFAULT_ASK_DRAFT,
  DEFAULT_RETRIEVE_DRAFT,
  extractAgentList,
  extractPathCatalog,
  extractSchemaText,
  matchingPresetId,
  readAskResult,
  retrievalDraftProblem,
  RETRIEVAL_PRESETS,
  RETRIEVAL_STRATEGIES,
  RETRIEVE_QUERY_MAX_CHARS,
  SCHEMA_OPERATION_TYPES,
  SYNTHETIC_TRANSCRIPT_SEGMENTS,
  toggleRetrievalCapability,
  WORKIQ_CAPABILITIES,
  WORKIQ_LIMIT_HINTS,
  WORKIQ_PATH_PRESETS,
  type AskDraft,
  type ConversationRecord,
  type ConversationTurn,
  type PathCatalogEntry,
  type RetrievalStrategy,
  type RetrieveDraft,
  type SchemaOperationType,
  type TranscriptSegment,
  type WorkIqAgentInfo,
  type WorkIqCapability,
} from '@/lib/workiq';
import {
  deleteConversation,
  listConversations,
  saveConversation,
} from '@/lib/workiq-conversations';
import { AgentCardViewer } from './AgentCardViewer';
import { routeHref, useRoute } from '@/app/routes';
import { downloadText } from '@/lib/download';

type Workflow = 'ask' | 'retrieve' | 'discover' | 'listen';
type SchemaFormat = 'jsonschema' | 'typescript';

const WORKIQ_DEMO_CONNECTION: ActiveConnection = {
  kind: 'demo',
  label: 'Offline demo workspace',
  protocolVersion: DEMO_CONNECT_INFO.protocolVersion,
  era: DEMO_CONNECT_INFO.era,
  server: DEMO_CONNECT_INFO.server,
  capabilities: DEMO_CONNECT_INFO.capabilities,
  instructions: DEMO_CONNECT_INFO.instructions,
  tools: DEMO_TOOLS,
  warnings: DEMO_CONNECT_INFO.warnings,
  connectedAt: '2026-12-20T00:00:00.000Z',
  synthetic: true,
};

interface ToolCallResult {
  raw?: Record<string, unknown>;
  error?: string;
  responseStatus: 'success' | 'tool_error' | 'error' | 'cancelled';
  durationMs: number;
}

interface RetrieveOutcome {
  sources: RetrievalResultView[];
  query: string;
  synthetic: boolean;
  durationMs: number;
  raw: Record<string, unknown>;
  warning?: string;
  contentText?: string;
}

interface SchemaOutput {
  path: string;
  operation: SchemaOperationType;
  format: SchemaFormat;
  text: string;
  kind: 'json' | 'text';
}

function nowMs(): number {
  return performance.now();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withPolicy(tool: McpTool | undefined): ToolWithPolicy | null {
  if (!tool) return null;
  return {
    ...tool,
    ...classifyTool({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      annotations: tool.annotations,
    }),
  };
}

function formattedMetadataValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function MetadataChips({ source }: { source: RetrievalResultView }) {
  const entries = Object.entries(source.metadata).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  if (entries.length === 0) return null;
  return (
    <dl className="workiq-source__metadata">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{formattedMetadataValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function WorkIQExplorer() {
  const addToast = useAppStore((state) => state.addToast);
  const settings = useAppStore((state) => state.settings);
  const addTrace = useLibraryStore((state) => state.addTrace);

  const route = useRoute();
  const [connection, setConnection] = useState<ActiveConnection | null>(() =>
    session.saved?.connection ??
    (route.route === 'workiq' && route.focus === 'demo' ? WORKIQ_DEMO_CONNECTION : null),
  );
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const [quickConnecting, setQuickConnecting] = useState(false);
  const [quickConnectError, setQuickConnectError] = useState<string | null>(null);
  const [asked, setAsked] = useState<{
    questions: Elicitation;
    resolve: (resume: McpResume | null) => void;
  } | null>(null);
  const [workflow, setWorkflow] = useState<Workflow>('ask');

  const [askDraft, setAskDraft] = useState<AskDraft>(DEFAULT_ASK_DRAFT);
  const [activeConversation, setActiveConversation] = useState<ConversationRecord | null>(null);
  const [history, setHistory] = useState<ConversationRecord[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [askRunning, setAskRunning] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [pendingAskArgs, setPendingAskArgs] = useState<Record<string, unknown> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationRecord | null>(null);

  const [retrieveDraft, setRetrieveDraft] = useState<RetrieveDraft>(DEFAULT_RETRIEVE_DRAFT);
  const [retrieveRunning, setRetrieveRunning] = useState(false);
  const [retrieveError, setRetrieveError] = useState<string | null>(null);
  const [retrieveOutcome, setRetrieveOutcome] = useState<RetrieveOutcome | null>(null);

  const [pathFilter, setPathFilter] = useState('messages');
  const [pathCatalog, setPathCatalog] = useState<PathCatalogEntry[]>([]);
  const [pathsSearched, setPathsSearched] = useState(false);
  const [pathsLoading, setPathsLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [schemaOperation, setSchemaOperation] = useState<SchemaOperationType>('fetch');
  const [schemaFormat, setSchemaFormat] = useState<SchemaFormat>('jsonschema');
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [schemaOutput, setSchemaOutput] = useState<SchemaOutput | null>(null);

  const [agents, setAgents] = useState<WorkIqAgentInfo[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);

  const [listenMeetingId, setListenMeetingId] = useState('');
  const [listenStreamUrl, setListenStreamUrl] = useState('');
  const [listenActive, setListenActive] = useState(false);
  const [listenRunning, setListenRunning] = useState(false);
  const [listenError, setListenError] = useState<string | null>(null);
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const profiles = useAppStore((state) => state.profiles);
  const isDesktop = isTauriRuntime();
  const activeProfile =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null;
  const workiqListenProfile = profiles.find((p) =>
    p.scopes.some((s) => s.includes('WorkIQAgent.Ask')),
  );

  const effectiveConnection = connection ?? WORKIQ_DEMO_CONNECTION;
  const currentMode = effectiveConnection.kind === 'demo' ? 'demo' : 'live';
  const askTool = withPolicy(effectiveConnection.tools.find((tool) => tool.name === 'ask'));
  const retrieveTool = withPolicy(effectiveConnection.tools.find((tool) => tool.name === 'retrieve'));
  const listAgentsTool = withPolicy(
    effectiveConnection.tools.find((tool) => tool.name === 'list_agents'),
  );
  const searchPathsTool = withPolicy(
    effectiveConnection.tools.find((tool) => tool.name === 'search_paths'),
  );
  const getSchemaTool = withPolicy(
    effectiveConnection.tools.find((tool) => tool.name === 'get_schema'),
  );
  const activeTurns = activeConversation?.turns ?? [];
  const crossModeConversation =
    activeConversation !== null && activeConversation.mode !== currentMode;
  const retrieveProblem = retrievalDraftProblem(retrieveDraft);
  const retrieveQueryLength = Array.from(retrieveDraft.query.trim()).length;
  const matchingPreset = matchingPresetId(retrieveDraft);
  const activePreset = RETRIEVAL_PRESETS.find((preset) => preset.id === matchingPreset);
  const activeStrategy =
    RETRIEVAL_STRATEGIES.find((strategy) => strategy.id === retrieveDraft.strategy) ??
    RETRIEVAL_STRATEGIES[0]!;
  const selectedPathEntry = pathCatalog.find((entry) => entry.path === selectedPath) ?? null;
  const allowedSchemaOperations = selectedPathEntry
    ? SCHEMA_OPERATION_TYPES.filter((operation) => selectedPathEntry.operations.includes(operation))
    : [];
  const effectiveSchemaOperation: SchemaOperationType = allowedSchemaOperations.includes(
    schemaOperation,
  )
    ? schemaOperation
    : (allowedSchemaOperations[0] ?? 'fetch');

  useEffect(() => {
    let alive = true;
    void listConversations()
      .then((records) => {
        if (alive) setHistory(records);
      })
      .catch((error) => {
        if (alive) setHistoryError(messageOf(error));
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const sessionId = connection?.sessionId;
    if (!sessionId || session.saved?.connection.sessionId === sessionId) return;
    return () => {
      void desktop.mcpDisconnect(sessionId).catch(() => undefined);
    };
  }, [connection?.sessionId]);

  const persistConversation = (record: ConversationRecord) => {
    setHistory((current) =>
      [record, ...current.filter((item) => item.id !== record.id)].sort((left, right) =>
        right.updatedAt.localeCompare(left.updatedAt),
      ),
    );
    void saveConversation(record).catch((error) => {
      addToast({
        tone: 'warning',
        title: 'Conversation was not saved',
        body: messageOf(error),
      });
    });
  };

  const callExplorerTool = async (
    tool: ToolWithPolicy,
    args: Record<string, unknown>,
    approved: boolean,
  ): Promise<ToolCallResult> => {
    const activeConnection = effectiveConnection;
    const started = nowMs();
    let raw: Record<string, unknown> | undefined;
    let error: string | undefined;
    let responseStatus: ToolCallResult['responseStatus'] = 'success';
    // Time spent reading a question is not time the call took.
    let waitingMs = 0;
    try {
      if (activeConnection.kind === 'demo') {
        raw = (await invokeDemoTool(tool.name, args)) as unknown as Record<string, unknown>;
      } else {
        if (!activeConnection.sessionId) {
          throw {
            code: 'mcp_session_not_found',
            message: 'This MCP connection has no active session. Reconnect first.',
          };
        }
        let resume: McpResume | undefined;
        // Bounded, so a server that keeps asking cannot hold the call open forever.
        for (let round = 0; ; round += 1) {
          try {
            const response = await desktop.mcpCallTool({
              sessionId: activeConnection.sessionId,
              requestId: newId('call'),
              name: tool.name,
              arguments: args,
              timeoutMs: 60_000,
              ...(resume ? { resume } : {}),
            });
            raw = response.result;
            break;
          } catch (caught) {
            const apiError = toApiError(caught);
            const questions =
              apiError.code === 'mcp_input_required' && round < 5
                ? parseElicitation((apiError.details as { result?: unknown } | undefined)?.result)
                : null;
            if (!questions) throw caught;
            const since = nowMs();
            const answer = await new Promise<McpResume | null>((resolve) =>
              setAsked({ questions, resolve }),
            );
            setAsked(null);
            waitingMs += nowMs() - since;
            if (!answer) throw caught;
            resume = answer;
          }
        }
      }
    } catch (caught) {
      const apiError = toApiError(caught);
      responseStatus = apiError.code === 'cancelled' ? 'cancelled' : 'error';
      error = apiError.message;
    }
    const durationMs = roundMs(nowMs() - started - waitingMs);
    if (raw !== undefined) {
      if (toolResultIsError(raw)) {
        responseStatus = 'tool_error';
        error = toolResultSummary(raw, 500);
      }
    } else if (!error) {
      responseStatus = 'error';
      error = 'The MCP server returned no result.';
    }

    const settingsNow = useAppStore.getState().settings;
    const trace = createTraceRecord({
      toolName: tool.name,
      provider: activeConnection.synthetic
        ? 'Work IQ Explorer · synthetic demo'
        : 'Work IQ Explorer · MCP',
      connectionLabel: activeConnection.label,
      synthetic: activeConnection.synthetic,
      requestArguments: args,
      endpoint: activeConnection.endpoint,
      command: activeConnection.command,
      policy: {
        access: tool.access,
        readOnlyMode: settingsNow.readOnlyMode,
        approved,
      },
      responseStatus,
      durationMs,
      result: raw,
      error,
      includeResponseBody: settingsNow.persistResponseBodies,
      redactEmails: settingsNow.redactEmails,
      spans: [
        traceSpan(
          activeConnection.kind === 'demo' ? 'Simulated MCP round trip' : 'MCP round trip',
          0,
          durationMs,
          'transport',
          responseStatus === 'cancelled'
            ? 'cancelled'
            : responseStatus === 'error'
              ? 'error'
              : 'ok',
          activeConnection.kind === 'demo'
            ? 'local synthetic fixture; no network'
            : activeConnection.kind === 'http'
              ? 'client → MCP endpoint → client; server internals not observable'
              : 'client ↔ local stdio child process',
        ),
      ],
    });
    void addTrace(trace);
    return { raw, error, responseStatus, durationMs };
  };

  const performAsk = async (approved: boolean, argsOverride?: Record<string, unknown>) => {
    const tool = askTool;
    if (!tool || askRunning) return;
    const draftProblem = askDraftProblem(askDraft);
    if (draftProblem) {
      setAskError(draftProblem);
      return;
    }
    const args =
      argsOverride ?? buildAskArguments(askDraft, activeConversation?.serverConversationId);
    const decision = evaluateInvocation(tool, {
      readOnlyMode: settings.readOnlyMode,
      approvalGranted: approved,
    });
    if (!decision.allowed) {
      setAskError(decision.reason);
      addToast({
        tone: 'warning',
        title: 'Read-only mode blocks this tool',
        body: decision.reason,
      });
      return;
    }

    const question = typeof args.question === 'string' ? args.question : askDraft.question.trim();
    setAskRunning(true);
    setAskError(null);
    try {
      const call = await callExplorerTool(tool, args, approved);
      const answerView = call.responseStatus === 'success' ? readAskResult(call.raw) : null;
      let error = call.error;
      if (call.responseStatus === 'success' && !answerView) {
        error = 'The ask tool returned no readable answer.';
      }

      const now = new Date().toISOString();
      const previous = activeConversation;
      const conversationId =
        answerView?.conversationId ??
        (previous?.mode === currentMode ? previous.serverConversationId : undefined);
      const turn: ConversationTurn = {
        id: newId('turn'),
        question,
        ...(answerView ? { answer: answerView.response } : {}),
        ...(error ? { error } : {}),
        ...(conversationId ? { conversationId } : {}),
        timestamp: now,
        synthetic: effectiveConnection.synthetic,
      };
      const record: ConversationRecord = {
        id: previous?.id ?? newId('conv'),
        title: previous?.title ?? conversationTitleFor(question),
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
        mode: currentMode,
        connectionLabel: effectiveConnection.label,
        ...(conversationId ? { serverConversationId: conversationId } : {}),
        turns: [...(previous?.turns ?? []), turn],
      };
      setActiveConversation(record);
      persistConversation(record);
      if (error) {
        setAskError(error);
      } else {
        setAskDraft((current) => ({ ...current, question: '' }));
      }
    } finally {
      setAskRunning(false);
    }
  };

  const handleAskClick = () => {
    if (askRunning) return;
    const tool = askTool;
    if (!tool) {
      setAskError('This MCP connection does not expose an ask tool. Choose another connection.');
      return;
    }
    const draftProblem = askDraftProblem(askDraft);
    if (draftProblem) {
      setAskError(draftProblem);
      return;
    }
    if (crossModeConversation) {
      setAskError(
        `This saved conversation came from ${conversationModeLabel(activeConversation!.mode)}. Start a new conversation before asking on ${conversationModeLabel(currentMode)}.`,
      );
      return;
    }
    const args = buildAskArguments(askDraft, activeConversation?.serverConversationId);
    const decision = evaluateInvocation(tool, {
      readOnlyMode: settings.readOnlyMode,
      approvalGranted: false,
    });
    if (decision.allowed) {
      void performAsk(false, args);
      return;
    }
    if (!settings.readOnlyMode && tool.requiresApproval) {
      setPendingAskArgs(args);
      setApprovalOpen(true);
      return;
    }
    setAskError(decision.reason);
    addToast({ tone: 'warning', title: 'Read-only mode blocks this tool', body: decision.reason });
  };

  const startNewConversation = () => {
    if (askRunning) return;
    setActiveConversation(null);
    setAskError(null);
  };

  const openConversation = (record: ConversationRecord) => {
    if (askRunning) return;
    setActiveConversation(record);
    setAskError(null);
    if (record.mode !== currentMode) {
      addToast({
        tone: 'info',
        title: 'Saved conversation loaded',
        body: `This transcript is from ${conversationModeLabel(record.mode)}. Start a new conversation to ask on ${conversationModeLabel(currentMode)}.`,
      });
    }
  };

  const confirmDeleteConversation = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteConversation(target.id);
      setHistory((current) => current.filter((item) => item.id !== target.id));
      if (activeConversation?.id === target.id) {
        setActiveConversation(null);
        setAskError(null);
      }
      addToast({ tone: 'success', title: 'Conversation deleted' });
    } catch (error) {
      addToast({ tone: 'warning', title: 'Could not delete conversation', body: messageOf(error) });
    }
  };

  const handleRetrieve = async () => {
    if (retrieveRunning) return;
    const problem = retrievalDraftProblem(retrieveDraft);
    if (problem) {
      setRetrieveError(problem);
      return;
    }
    const tool = retrieveTool;
    if (!tool) {
      setRetrieveError('This MCP connection does not expose a retrieve tool.');
      return;
    }
    const decision = evaluateInvocation(tool, { readOnlyMode: settings.readOnlyMode });
    if (!decision.allowed) {
      setRetrieveError(decision.reason);
      return;
    }
    const args = buildRetrieveArguments(retrieveDraft);
    setRetrieveRunning(true);
    setRetrieveError(null);
    try {
      const call = await callExplorerTool(tool, args, false);
      if (call.responseStatus !== 'success') {
        setRetrieveOutcome(null);
        setRetrieveError(call.error ?? 'Retrieve failed with no error message.');
        return;
      }
      const sources = extractRetrievalResults(call.raw);
      if (!sources) {
        setRetrieveOutcome({
          sources: [],
          query: typeof args.query === 'string' ? args.query : retrieveDraft.query,
          synthetic: effectiveConnection.synthetic,
          durationMs: call.durationMs,
          raw: call.raw ?? {},
          warning:
            'The response did not include the expected application/vnd.ms-workiq.retrieval structuredContent payload.',
          contentText: contentText(call.raw).trim(),
        });
        return;
      }
      // A cancelled retrieval is not a failure, but its sources may be incomplete.
      const stopped = retrievalProblem(call.raw);
      setRetrieveOutcome({
        sources,
        query: typeof args.query === 'string' ? args.query : retrieveDraft.query,
        synthetic: effectiveConnection.synthetic,
        durationMs: call.durationMs,
        raw: call.raw ?? {},
        ...(stopped ? { warning: stopped.message } : {}),
      });
    } finally {
      setRetrieveRunning(false);
    }
  };

  const copyCitation = async (source: RetrievalResultView) => {
    const text = source.url ? `${source.title} — ${source.url}` : source.title;
    const copied = await copyText(text);
    addToast(
      copied
        ? { tone: 'success', title: 'Citation copied' }
        : { tone: 'warning', title: 'Could not copy the citation' },
    );
  };

  const searchPaths = async () => {
    if (pathsLoading) return;
    const filter = pathFilter.trim();
    if (!filter) {
      setDiscoverError('Enter a path prefix or regular-expression filter.');
      return;
    }
    const tool = searchPathsTool;
    if (!tool) {
      setDiscoverError('This MCP connection does not expose search_paths.');
      return;
    }
    const decision = evaluateInvocation(tool, { readOnlyMode: settings.readOnlyMode });
    if (!decision.allowed) {
      setDiscoverError(decision.reason);
      return;
    }
    setPathsLoading(true);
    setDiscoverError(null);
    setSchemaError(null);
    try {
      const call = await callExplorerTool(tool, { filter }, false);
      if (call.responseStatus !== 'success') {
        setDiscoverError(call.error ?? 'search_paths failed with no error message.');
        setPathCatalog([]);
        setSelectedPath(null);
        setPathsSearched(true);
        return;
      }
      const catalog = extractPathCatalog(call.raw);
      setPathCatalog(catalog);
      setPathsSearched(true);
      setSchemaOutput(null);
      const next =
        catalog.find((entry) => entry.path === selectedPath)?.path ?? catalog[0]?.path ?? null;
      setSelectedPath(next);
      const entry = catalog.find((candidate) => candidate.path === next);
      const allowed = entry
        ? SCHEMA_OPERATION_TYPES.filter((operation) => entry.operations.includes(operation))
        : [];
      if (allowed[0]) setSchemaOperation(allowed[0]);
    } finally {
      setPathsLoading(false);
    }
  };

  const choosePath = (entry: PathCatalogEntry) => {
    setSelectedPath(entry.path);
    setSchemaError(null);
    setSchemaOutput(null);
    const allowed = SCHEMA_OPERATION_TYPES.filter((operation) =>
      entry.operations.includes(operation),
    );
    if (allowed[0]) setSchemaOperation(allowed[0]);
  };

  const requestSchema = async () => {
    if (schemaLoading) return;
    const entry = selectedPathEntry;
    if (!entry) {
      setSchemaError('Choose a discovered path first.');
      return;
    }
    if (!allowedSchemaOperations.includes(effectiveSchemaOperation)) {
      setSchemaError(
        'get_schema declares schema requests only for fetch, create and update. This path lists no supported operation, so no schema is requested.',
      );
      return;
    }
    const tool = getSchemaTool;
    if (!tool) {
      setSchemaError('This MCP connection does not expose get_schema.');
      return;
    }
    const decision = evaluateInvocation(tool, { readOnlyMode: settings.readOnlyMode });
    if (!decision.allowed) {
      setSchemaError(decision.reason);
      return;
    }
    const operation = effectiveSchemaOperation;
    const args: Record<string, unknown> = {
      path: entry.path,
      operationType: operation,
      format: schemaFormat,
    };
    setSchemaLoading(true);
    setSchemaError(null);
    setSchemaOutput(null);
    try {
      const call = await callExplorerTool(tool, args, false);
      if (call.responseStatus !== 'success') {
        setSchemaError(call.error ?? 'get_schema failed with no error message.');
        return;
      }
      const schema = extractSchemaText(call.raw);
      if (!schema) {
        setSchemaError('The server returned no schema text.');
        return;
      }
      setSchemaOutput({
        path: entry.path,
        operation,
        format: schemaFormat,
        text: schema.text,
        kind: schema.format,
      });
    } finally {
      setSchemaLoading(false);
    }
  };

  const copySchema = async () => {
    if (!schemaOutput) return;
    const copied = await copyText(schemaOutput.text);
    addToast(
      copied
        ? { tone: 'success', title: 'Schema copied' }
        : { tone: 'warning', title: 'Could not copy the schema' },
    );
  };

  const loadAgents = async () => {
    if (!listAgentsTool || agentsLoading) return;
    setAgentsLoading(true);
    try {
      const call = await callExplorerTool(listAgentsTool, {}, false);
      if (call.responseStatus === 'success') {
        const list = extractAgentList(call.raw);
        setAgents(list);
        addToast({
          tone: 'success',
          title: `Loaded ${list.length} agent${list.length === 1 ? '' : 's'}`,
        });
      } else {
        addToast({
          tone: 'warning',
          title: 'Could not load agents',
          body: call.error ?? 'list_agents failed.',
        });
      }
    } finally {
      setAgentsLoading(false);
    }
  };

  const startSyntheticListen = () => {
    setListenError(null);
    setListenActive(true);
    setTranscriptSegments([...SYNTHETIC_TRANSCRIPT_SEGMENTS]);
  };

  const startLiveListenStream = async () => {
    if (!listenStreamUrl.trim() || !workiqListenProfile || listenRunning) return;
    setListenError(null);
    setListenActive(true);
    setListenRunning(true);
    setTranscriptSegments([]);
    try {
      await desktop.workiqListenStream(
        {
          auth: {
            profileId: workiqListenProfile.id,
            clientId: workiqListenProfile.clientId,
            tenant: workiqListenProfile.tenant,
            scopes: workiqListenProfile.scopes,
          },
          streamUrl: listenStreamUrl.trim(),
        },
        (raw) => {
          const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
          const seg: TranscriptSegment = {
            id: newId('seg'),
            speaker: typeof rec.speaker === 'string' ? rec.speaker : 'Speaker',
            text: typeof rec.text === 'string' ? rec.text : JSON.stringify(raw),
            language: typeof rec.language === 'string' ? rec.language : 'unknown',
            timestamp: typeof rec.timestamp === 'string' ? rec.timestamp : new Date().toISOString(),
          };
          setTranscriptSegments((prev) => [...prev, seg]);
        },
      );
    } catch (error) {
      setListenError(toApiError(error).message);
    } finally {
      setListenRunning(false);
    }
  };

  const handleConnected = (next: ActiveConnection) => {
    setConnection(next);
    setConnectionOpen(false);
    setAgents([]);
    setActiveConversation(null);
    setAskError(null);
    setApprovalOpen(false);
    setPendingAskArgs(null);
    setRetrieveError(null);
    setRetrieveOutcome(null);
    setPathCatalog([]);
    setPathsSearched(false);
    setSelectedPath(null);
    setDiscoverError(null);
    setSchemaError(null);
    setSchemaOutput(null);
  };

  const askButtonLabel = askRunning
    ? 'Asking Copilot…'
    : !settings.readOnlyMode && askTool?.requiresApproval
      ? 'Review & ask'
      : 'Ask Copilot';

  const quickConnectActive = async () => {
    if (!activeProfile || !isDesktop) {
      setConnectionOpen(true);
      return;
    }
    const endpoint = activeProfile.endpoint?.trim() || WORKIQ_MCP_ENDPOINT;
    setQuickConnecting(true);
    setQuickConnectError(null);
    try {
      const result = await desktop.mcpHttpConnect({
        endpoint,
        auth: {
          profileId: activeProfile.id,
          clientId: activeProfile.clientId.trim(),
          tenant: activeProfile.tenant.trim(),
          scopes: ensureOidcScopes(activeProfile.scopes),
        },
      });
      handleConnected({
        kind: 'http',
        label: activeProfile.name,
        endpoint,
        profileId: activeProfile.id,
        sessionId: result.sessionId,
        protocolVersion: result.protocolVersion,
        era: result.era,
        server: result.server,
        capabilities: result.capabilities,
        instructions: result.instructions,
        tools: result.tools,
        warnings: result.warnings,
        connectedAt: new Date().toISOString(),
        synthetic: false,
      });
    } catch (caught) {
      setQuickConnectError(toApiError(caught).message);
    } finally {
      setQuickConnecting(false);
    }
  };

  if (!connection) {
    return (
      <div className="page-scroll" tabIndex={0}>
        <div className="page-inner workiq-page">
          <header className="page-header">
            <div>
              <h1>Work IQ Explorer</h1>
              <p className="page-subtitle">
                Ask Microsoft 365 Copilot, retrieve grounding evidence, and explore Work IQ paths
                and agents.
              </p>
            </div>
          </header>

          <AuthContextBar requiredApi="workiq-read" />

          {quickConnectError ? (
            <div className="callout callout--warning" role="alert">
              <Warning20Regular aria-hidden="true" />
              <span>{quickConnectError}</span>
            </div>
          ) : null}

          <div className="mcp-idle">
            <div className="mcp-idle__card">
              <div className="idle-orb" aria-hidden="true">
                <PlugConnected20Regular />
              </div>
              <div className="eyebrow">Ready to connect</div>
              <h2>Connect to Work IQ</h2>
              <p>
                {activeProfile && isDesktop
                  ? `Connect directly using your active tenant (${activeProfile.name}), or configure another MCP server.`
                  : 'Connect your Microsoft 365 Work IQ MCP server to ask Copilot, retrieve grounded passages, and discover live schemas.'}
              </p>
              <div className="mcp-idle__actions">
                {activeProfile && isDesktop ? (
                  <>
                    <Button
                      appearance="primary"
                      icon={<PlugConnected20Regular />}
                      disabled={quickConnecting}
                      onClick={() => void quickConnectActive()}
                    >
                      {quickConnecting
                        ? `Connecting to ${activeProfile.name}…`
                        : `Connect to ${activeProfile.name}`}
                    </Button>
                    <Button
                      appearance="secondary"
                      disabled={quickConnecting}
                      onClick={() => setConnectionOpen(true)}
                    >
                      Other server…
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      appearance="primary"
                      icon={<PlugConnected20Regular />}
                      onClick={() => setConnectionOpen(true)}
                    >
                      Connect Work IQ
                    </Button>
                    <Button appearance="secondary" onClick={() => setQuickConnectOpen(true)}>
                      Add tenant & sign in
                    </Button>
                  </>
                )}
                <Button
                  appearance="subtle"
                  onClick={() => handleConnected(WORKIQ_DEMO_CONNECTION)}
                >
                  Try offline demo
                </Button>
              </div>
              <div className="idle-note">
                <Info20Regular aria-hidden="true" />
                Live calls use your Entra ID profile and respect read-only mode. Offline demo runs
                locally with zero network traffic.
              </div>
            </div>
          </div>
        </div>

        <ConnectionDialog
          open={connectionOpen}
          onOpenChange={setConnectionOpen}
          currentConnection={null}
          onConnected={handleConnected}
        />
        <QuickConnectDialog
          open={quickConnectOpen}
          onOpenChange={setQuickConnectOpen}
          onCompleted={() => setConnectionOpen(true)}
        />
      </div>
    );
  }

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner workiq-page">
        <header className="page-header">
          <div>
            <h1>Work IQ Explorer</h1>
            <p className="page-subtitle">
              Ask Microsoft 365 Copilot, retrieve grounding evidence, and browse Work IQ paths.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              icon={<PlugConnected20Regular />}
              onClick={() => setConnectionOpen(true)}
              disabled={askRunning || retrieveRunning || pathsLoading || schemaLoading}
            >
              Connection…
            </Button>
          </div>
        </header>

        <div className="workiq-connection-strip">
          <span
            className={`workiq-mode-badge ${
              connection.synthetic ? 'workiq-mode-badge--synthetic' : 'workiq-mode-badge--live'
            }`}
          >
            {connection.synthetic ? 'SYNTHETIC DEMO — NOT MICROSOFT 365' : 'LIVE MCP CONNECTION'}
          </span>
          <span className="workiq-connection-strip__label">{connection.label}</span>
          {connection.endpoint ? <code>{connection.endpoint}</code> : null}
          <span className="workiq-connection-strip__tools">
            {connection.tools.length} tools · {connection.protocolVersion} · {connection.era}
          </span>
        </div>

        {!connection.synthetic && connection.warnings.length > 0 ? (
          <div className="callout callout--info">
            <Info20Regular aria-hidden="true" />
            <span>Server advisories: {connection.warnings.join(' ')}</span>
          </div>
        ) : null}

        <div className="workiq-workflow-switch" role="group" aria-label="Work IQ workflow">
          <ToggleButton
            appearance="subtle"
            checked={workflow === 'ask'}
            onClick={() => setWorkflow('ask')}
          >
            Ask
          </ToggleButton>
          <ToggleButton
            appearance="subtle"
            checked={workflow === 'retrieve'}
            onClick={() => setWorkflow('retrieve')}
          >
            Retrieve
          </ToggleButton>
          <ToggleButton
            appearance="subtle"
            checked={workflow === 'discover'}
            onClick={() => setWorkflow('discover')}
          >
            Discover
          </ToggleButton>
          <ToggleButton
            appearance="subtle"
            checked={workflow === 'listen'}
            onClick={() => setWorkflow('listen')}
          >
            Listen (Preview)
          </ToggleButton>
        </div>

        {workflow === 'ask' ? (
          <div className="workiq-layout workiq-layout--ask">
            <section
              className="workiq-panel workiq-conversation"
              aria-labelledby="workiq-ask-heading"
              aria-busy={askRunning}
            >
              <div className="workiq-panel__head">
                <div>
                  <h2 id="workiq-ask-heading">Ask Microsoft 365 Copilot</h2>
                  <p className="workiq-panel__lede">
                    The <code>ask</code> tool returns a JSON answer and, when supplied, a
                    conversation ID. It is review-required because WorkIQAgent.Ask can reach broader
                    agent permissions.
                  </p>
                </div>
                <Button
                  appearance="subtle"
                  icon={<Add16Regular />}
                  onClick={startNewConversation}
                  disabled={askRunning}
                >
                  New conversation
                </Button>
              </div>

              {!askTool ? (
                <div className="callout callout--warning" role="status">
                  <Warning20Regular aria-hidden="true" />
                  <span>
                    This MCP server does not expose <code>ask</code>. Choose a Work IQ connection or
                    the offline demo workspace.
                  </span>
                </div>
              ) : null}

              {activeConversation ? (
                <div className="workiq-conversation-meta">
                  <span className="workiq-meta-label">Conversation</span>
                  <span className="workiq-conversation-meta__title">
                    {activeConversation.title}
                  </span>
                  <span className="workiq-meta-pill">
                    {activeConversation.turns.length}{' '}
                    {activeConversation.turns.length === 1 ? 'turn' : 'turns'}
                  </span>
                  <span className="workiq-meta-pill">
                    {conversationModeLabel(activeConversation.mode)}
                  </span>
                  {activeConversation.serverConversationId ? (
                    <code className="workiq-conversation-id">
                      {activeConversation.serverConversationId}
                    </code>
                  ) : (
                    <span className="workiq-meta-note">No server conversationId returned</span>
                  )}
                </div>
              ) : null}

              {crossModeConversation ? (
                <div className="callout callout--warning" role="status">
                  <Warning20Regular aria-hidden="true" />
                  <span>
                    This transcript was saved from {conversationModeLabel(activeConversation!.mode)}
                    . Start a new conversation to ask on {conversationModeLabel(currentMode)};
                    Studio will not send a conversation ID across connection modes.
                  </span>
                </div>
              ) : null}

              {activeTurns.length === 0 ? (
                <div className="workiq-empty">
                  <History20Regular aria-hidden="true" />
                  <h3>No turns in this conversation yet</h3>
                  <p>
                    Ask a natural-language question. In the synthetic demo the answer is a local
                    fixture; with a live Work IQ MCP connection it comes from Microsoft 365 through
                    Rust. Nothing is sent until you choose Ask Copilot.
                  </p>
                </div>
              ) : (
                <ol className="workiq-turns" aria-label="Conversation turns">
                  {activeTurns.map((turn) => (
                    <li className="workiq-turn" key={turn.id}>
                      <div className="workiq-turn__question">
                        <span className="workiq-role">You</span>
                        <p>{turn.question}</p>
                      </div>
                      <div className="workiq-turn__answer">
                        <span className="workiq-role">Copilot</span>
                        {turn.answer ? (
                          <SafeMarkdown source={turn.answer} className="workiq-answer-markdown" />
                        ) : null}
                        {turn.error ? (
                          <div className="callout callout--warning" role="alert">
                            <Warning20Regular aria-hidden="true" />
                            <span>{turn.error}</span>
                          </div>
                        ) : null}
                        <div className="workiq-turn__meta">
                          {turn.synthetic ? (
                            <span className="workiq-synthetic-tag">SYNTHETIC FIXTURE</span>
                          ) : null}
                          <span>{relativeTime(turn.timestamp)}</span>
                          {turn.conversationId ? (
                            <code title={turn.conversationId}>
                              {turn.conversationId.length > 28
                                ? `${turn.conversationId.slice(0, 25)}…`
                                : turn.conversationId}
                            </code>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              {askError ? (
                <div className="inline-error" role="alert">
                  {askError}
                </div>
              ) : null}

              {settings.readOnlyMode && askTool?.requiresApproval ? (
                <div className="callout callout--info workiq-readonly-note">
                  <ShieldCheckmark20Regular aria-hidden="true" />
                  <span>
                    Read-only mode is on, so <code>ask</code> is blocked. Turn off Read-only in the
                    top bar, then choose <strong>Review &amp; ask</strong> to approve one call.
                    Approval applies to that call only.
                  </span>
                </div>
              ) : null}

              <div className="workiq-composer">
                <div className="form-field retrieval-field">
                  <label className="field-label" htmlFor="workiq-question">
                    Question for Copilot
                  </label>
                  <Textarea
                    id="workiq-question"
                    value={askDraft.question}
                    rows={3}
                    resize="vertical"
                    onChange={(_, data) => {
                      setAskDraft((current) => ({ ...current, question: data.value }));
                      setAskError(null);
                    }}
                    placeholder="Ask a natural-language question about your work data…"
                  />
                </div>
                <div className="workiq-composer__row">
                  <div className="form-field retrieval-field">
                    <label className="field-label" htmlFor="workiq-timezone">
                      Time zone <span className="retrieval-optional">optional IANA</span>
                    </label>
                    <Input
                      id="workiq-timezone"
                      value={askDraft.timeZone}
                      onChange={(_, data) => {
                        setAskDraft((current) => ({ ...current, timeZone: data.value }));
                        setAskError(null);
                      }}
                      placeholder="Europe/Stockholm"
                      spellCheck={false}
                    />
                  </div>
                  <div className="form-field retrieval-field">
                    <label className="field-label" htmlFor="workiq-ask-agent">
                      Agent <span className="retrieval-optional">optional</span>
                    </label>
                    <div className="env-row">
                      <select
                        id="workiq-ask-agent"
                        className="native-select"
                        value={askDraft.agentId}
                        onChange={(event) =>
                          setAskDraft((current) => ({ ...current, agentId: event.target.value }))
                        }
                      >
                        <option value="">Built-in Microsoft 365 Copilot</option>
                        {agents.map((agent) => (
                          <option key={agent.agentId} value={agent.agentId}>
                            {agent.name}
                            {agent.provider ? ` (${agent.provider})` : ''}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="small"
                        appearance="subtle"
                        onClick={() => void loadAgents()}
                        disabled={agentsLoading || !listAgentsTool}
                      >
                        {agentsLoading ? 'Loading…' : 'Load agents'}
                      </Button>
                    </div>
                  </div>
                  <Button
                    appearance="primary"
                    icon={<Play20Regular />}
                    onClick={handleAskClick}
                    disabled={askRunning || !askTool}
                  >
                    {askButtonLabel}
                  </Button>
                </div>
                <details className="workiq-advanced">
                  <summary>Optional context: file URLs (fileUrls)</summary>
                  <div className="form-field retrieval-field">
                    <label className="field-label" htmlFor="workiq-ask-files">
                      OneDrive or SharePoint file URLs{' '}
                      <span className="retrieval-optional">one https URL per line</span>
                    </label>
                    <Textarea
                      id="workiq-ask-files"
                      value={askDraft.fileUrlsText}
                      rows={2}
                      resize="vertical"
                      onChange={(_, data) => {
                        setAskDraft((current) => ({ ...current, fileUrlsText: data.value }));
                        setAskError(null);
                      }}
                      placeholder="https://contoso.sharepoint.com/sites/Launch/Shared%20Documents/plan.docx"
                      spellCheck={false}
                    />
                  </div>
                </details>
                <p className="field-help">
                  A follow-up includes the current server <code>conversationId</code> when one was
                  returned. <strong>New conversation</strong> starts fresh. This page does not
                  concatenate history into the question. Answers are untrusted server text rendered
                  with a constrained Markdown renderer.
                </p>
              </div>
            </section>

            <aside className="workiq-history" aria-labelledby="workiq-history-heading">
              <div className="workiq-panel__head">
                <div>
                  <h2 id="workiq-history-heading">Saved conversations</h2>
                  <p className="workiq-panel__lede">
                    Saved locally after each turn. Synthetic transcripts are marked and never claim
                    to be Microsoft 365 data.
                  </p>
                </div>
              </div>
              {historyError ? (
                <div className="callout callout--warning" role="status">
                  <Warning20Regular aria-hidden="true" />
                  <span>Conversation history could not be loaded: {historyError}</span>
                </div>
              ) : null}
              {history.length === 0 ? (
                <div className="workiq-history__empty">
                  <History20Regular aria-hidden="true" />
                  <p>
                    No saved conversations yet. Your first completed or failed ask is recorded here.
                  </p>
                </div>
              ) : (
                <ul className="workiq-history__list">
                  {history.map((record) => {
                    const active = activeConversation?.id === record.id;
                    return (
                      <li className="workiq-history__item" key={record.id}>
                        <button
                          type="button"
                          className={`workiq-history__open${active ? ' workiq-history__open--active' : ''}`}
                          aria-current={active ? 'true' : undefined}
                          onClick={() => openConversation(record)}
                          disabled={askRunning}
                        >
                          <span className="visually-hidden">Open conversation: </span>
                          <span className="workiq-history__title">{record.title}</span>
                          <span className="workiq-history__meta">
                            {record.turns.length} {record.turns.length === 1 ? 'turn' : 'turns'} ·{' '}
                            {conversationModeLabel(record.mode)} · {relativeTime(record.updatedAt)}
                          </span>
                        </button>
                        <Button
                          appearance="subtle"
                          size="small"
                          icon={<Delete20Regular />}
                          aria-label={`Delete conversation: ${record.title}`}
                          disabled={askRunning}
                          onClick={() => setDeleteTarget(record)}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>
          </div>
        ) : null}

        {workflow === 'retrieve' ? (
          <section
            className="workiq-panel workiq-retrieve"
            aria-labelledby="workiq-retrieve-heading"
          >
            <div className="workiq-panel__head">
              <div>
                <h2 id="workiq-retrieve-heading">Retrieve grounding evidence</h2>
                <p className="workiq-panel__lede">
                  Explore <code>retrieve</code> with strategy and capability presets. Results are
                  model-facing grounding evidence from the Work IQ MCP tool, not the Graph Copilot
                  Retrieval API.
                </p>
              </div>
              <span className="workiq-meta-pill">read-only tool</span>
            </div>

            {!retrieveTool ? (
              <div className="callout callout--warning" role="status">
                <Warning20Regular aria-hidden="true" />
                <span>This MCP server does not expose a retrieve tool.</span>
              </div>
            ) : null}

            <div className="workiq-form-grid">
              <div className="form-field retrieval-field workiq-retrieve__query">
                <label className="field-label" htmlFor="workiq-retrieve-query">
                  Retrieval query
                </label>
                <Textarea
                  id="workiq-retrieve-query"
                  value={retrieveDraft.query}
                  rows={3}
                  resize="vertical"
                  onChange={(_, data) => {
                    setRetrieveDraft((current) => ({ ...current, query: data.value }));
                    setRetrieveError(null);
                  }}
                  placeholder="What do you want grounding evidence for?"
                />
                <p
                  className={`field-help retrieval-query-count${retrieveQueryLength > RETRIEVE_QUERY_MAX_CHARS ? ' retrieval-query-count--over' : ''}`}
                >
                  {retrieveQueryLength.toLocaleString()} /{' '}
                  {RETRIEVE_QUERY_MAX_CHARS.toLocaleString()} characters. This is a Studio local
                  guard, not a documented Work IQ limit.
                </p>
              </div>

              <fieldset className="workiq-fieldset">
                <legend>Presets</legend>
                <div className="workiq-preset-list">
                  {RETRIEVAL_PRESETS.map((preset) => (
                    <ToggleButton
                      key={preset.id}
                      appearance="subtle"
                      checked={matchingPreset === preset.id}
                      onClick={() =>
                        setRetrieveDraft((current) => applyRetrievalPreset(current, preset.id))
                      }
                      title={preset.description}
                    >
                      {preset.label}
                    </ToggleButton>
                  ))}
                </div>
                <p className="field-help">
                  {activePreset
                    ? activePreset.description
                    : 'Custom preset: strategy and capability selections are not one of the built-in presets.'}
                </p>
              </fieldset>

              <fieldset className="workiq-fieldset">
                <legend>Retrieval strategy</legend>
                <div className="workiq-preset-list" role="group" aria-label="Retrieval strategy">
                  {RETRIEVAL_STRATEGIES.map((strategy) => (
                    <ToggleButton
                      key={strategy.id}
                      appearance="subtle"
                      checked={retrieveDraft.strategy === strategy.id}
                      onClick={() =>
                        setRetrieveDraft((current) => ({
                          ...current,
                          strategy: strategy.id as RetrievalStrategy,
                        }))
                      }
                      title={strategy.hint}
                    >
                      {strategy.label}
                    </ToggleButton>
                  ))}
                </div>
                <p className="field-help">{activeStrategy.hint}</p>
              </fieldset>

              <fieldset className="workiq-fieldset">
                <legend>
                  Capability allow-list <span className="retrieval-optional">optional</span>
                </legend>
                <div className="workiq-capability-list">
                  {WORKIQ_CAPABILITIES.map((capability) => (
                    <div className="workiq-capability" key={capability.name}>
                      <Checkbox
                        checked={retrieveDraft.capabilities.includes(
                          capability.name as WorkIqCapability,
                        )}
                        onChange={() =>
                          setRetrieveDraft((current) =>
                            toggleRetrievalCapability(current, capability.name),
                          )
                        }
                        label={capability.name}
                      />
                      <span>{capability.hint}</span>
                    </div>
                  ))}
                </div>
                <p className="field-help">
                  Leave all unchecked to send no allow-list. Omit or use an empty array to search
                  all sources available to the agent and strategy.
                </p>
              </fieldset>

              <details className="workiq-advanced">
                <summary>Advanced: agent ID &amp; source scoping</summary>
                <div className="form-field retrieval-field">
                  <label className="field-label" htmlFor="workiq-agent-id">
                    agentId <span className="retrieval-optional">optional</span>
                  </label>
                  <div className="env-row">
                    <Input
                      id="workiq-agent-id"
                      value={retrieveDraft.agentId}
                      onChange={(_, data) => {
                        setRetrieveDraft((current) => ({ ...current, agentId: data.value }));
                        setRetrieveError(null);
                      }}
                      placeholder="Leave blank for the default Work IQ agent"
                      spellCheck={false}
                    />
                    <Button
                      size="small"
                      appearance="subtle"
                      onClick={() => void loadAgents()}
                      disabled={agentsLoading || !listAgentsTool}
                    >
                      {agentsLoading ? 'Loading…' : 'Load agents'}
                    </Button>
                  </div>
                  {agents.length > 0 ? (
                    <div className="env-row" style={{ marginTop: 6 }}>
                      {agents.map((agent) => (
                        <Button
                          key={agent.agentId}
                          size="small"
                          appearance="subtle"
                          onClick={() =>
                            setRetrieveDraft((current) => ({
                              ...current,
                              agentId: agent.agentId,
                              capabilities: [],
                            }))
                          }
                        >
                          {agent.name}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  <p className="field-help">
                    Do not combine a non-default <code>agentId</code> with a non-empty capability
                    array. The tool description says so; Studio blocks that combination locally.
                  </p>
                </div>

                {retrieveDraft.capabilities.includes('OneDriveAndSharePoint') ? (
                  <>
                    <div className="form-field retrieval-field">
                      <label className="field-label" htmlFor="workiq-items-by-url">
                        items_by_url{' '}
                        <span className="retrieval-optional">
                          OneDriveAndSharePoint · https URLs
                        </span>
                      </label>
                      <Textarea
                        id="workiq-items-by-url"
                        value={retrieveDraft.itemsByUrlText}
                        rows={2}
                        onChange={(_, data) =>
                          setRetrieveDraft((current) => ({
                            ...current,
                            itemsByUrlText: data.value,
                          }))
                        }
                        placeholder="https://contoso.sharepoint.com/sites/Launch"
                        spellCheck={false}
                      />
                    </div>
                    <div className="form-field retrieval-field">
                      <label className="field-label" htmlFor="workiq-sp-ids">
                        items_by_sharepoint_ids{' '}
                        <span className="retrieval-optional">siteId,webId,listId,uniqueId</span>
                      </label>
                      <Textarea
                        id="workiq-sp-ids"
                        value={retrieveDraft.itemsBySharepointIdsText}
                        rows={2}
                        onChange={(_, data) =>
                          setRetrieveDraft((current) => ({
                            ...current,
                            itemsBySharepointIdsText: data.value,
                          }))
                        }
                        placeholder="site-id,web-id,list-id,item-unique-id"
                        spellCheck={false}
                      />
                    </div>
                  </>
                ) : null}

                {retrieveDraft.capabilities.includes('Email') ? (
                  <div className="form-field retrieval-field">
                    <label className="field-label" htmlFor="workiq-shared-mailbox">
                      shared_mailbox <span className="retrieval-optional">Email capability</span>
                    </label>
                    <Input
                      id="workiq-shared-mailbox"
                      value={retrieveDraft.sharedMailbox}
                      onChange={(_, data) =>
                        setRetrieveDraft((current) => ({ ...current, sharedMailbox: data.value }))
                      }
                      placeholder="support@contoso.com"
                      spellCheck={false}
                    />
                  </div>
                ) : null}

                {retrieveDraft.capabilities.includes('GraphConnectors') ? (
                  <>
                    <div className="form-field retrieval-field">
                      <label className="field-label" htmlFor="workiq-conn-ids">
                        connections[]{' '}
                        <span className="retrieval-optional">comma or line separated</span>
                      </label>
                      <Input
                        id="workiq-conn-ids"
                        value={retrieveDraft.connectionIdsText}
                        onChange={(_, data) =>
                          setRetrieveDraft((current) => ({
                            ...current,
                            connectionIdsText: data.value,
                          }))
                        }
                        placeholder="jiraProd, servicenowKb"
                        spellCheck={false}
                      />
                    </div>
                    <div className="form-field retrieval-field">
                      <label className="field-label" htmlFor="workiq-extra-terms">
                        additional_search_terms{' '}
                        <span className="retrieval-optional">GraphConnectors</span>
                      </label>
                      <Input
                        id="workiq-extra-terms"
                        value={retrieveDraft.additionalSearchTerms}
                        onChange={(_, data) =>
                          setRetrieveDraft((current) => ({
                            ...current,
                            additionalSearchTerms: data.value,
                          }))
                        }
                        placeholder="status:open priority:P1"
                        spellCheck={false}
                      />
                    </div>
                  </>
                ) : null}
              </details>

              {retrieveProblem ? (
                <div className="inline-error" role="alert">
                  {retrieveProblem}
                </div>
              ) : null}

              <div className="workiq-run-row">
                <Button
                  appearance="primary"
                  icon={<Search20Regular />}
                  onClick={() => void handleRetrieve()}
                  disabled={retrieveRunning || !retrieveTool || Boolean(retrieveProblem)}
                >
                  {retrieveRunning ? 'Retrieving grounding…' : 'Retrieve grounding'}
                </Button>
                <span className="field-help">
                  One explicit call. No automatic retries; every call records a sanitized trace.
                </span>
              </div>
              {retrieveError ? (
                <div className="callout callout--warning" role="alert">
                  <Warning20Regular aria-hidden="true" />
                  <span>{retrieveError}</span>
                </div>
              ) : null}
            </div>
            {listenError ? (
              <div className="callout callout--warning" role="alert">
                <Warning20Regular aria-hidden="true" />
                <span>{listenError}</span>
              </div>
            ) : null}

            {retrieveOutcome ? (
              <section className="workiq-evidence" aria-labelledby="workiq-evidence-heading">
                <div className="workiq-panel__head">
                  <div>
                    <h3 id="workiq-evidence-heading">Sources &amp; citations</h3>
                    <p className="workiq-panel__lede">
                      Query: “{retrieveOutcome.query}” · {retrieveOutcome.durationMs} ms
                    </p>
                  </div>
                  <div className="workiq-evidence__badges">
                    {retrieveOutcome.synthetic ? (
                      <span className="workiq-mode-badge workiq-mode-badge--synthetic">
                        SYNTHETIC FIXTURES
                      </span>
                    ) : (
                      <span className="workiq-mode-badge workiq-mode-badge--live">LIVE MCP</span>
                    )}
                    <span className="workiq-meta-pill">
                      {retrieveOutcome.sources.length}{' '}
                      {retrieveOutcome.sources.length === 1 ? 'source' : 'sources'}
                    </span>
                  </div>
                </div>

                {retrieveOutcome.warning ? (
                  <div className="callout callout--warning" role="status">
                    <Warning20Regular aria-hidden="true" />
                    <span>{retrieveOutcome.warning}</span>
                  </div>
                ) : null}

                {retrieveOutcome.sources.length === 0 ? (
                  <div className="workiq-empty workiq-empty--compact">
                    <DataUsage20Regular aria-hidden="true" />
                    <h3>No sources returned</h3>
                    <p>
                      The retrieve result contained an empty sources list. That means no matching
                      grounding content for this query and allow-list, not that no content exists.
                      Try a broader query, fewer capability restrictions, or the Copilot strategy.
                    </p>
                  </div>
                ) : (
                  <ol className="workiq-sources" aria-label="Retrieved sources">
                    {retrieveOutcome.sources.map((source, index) => (
                      <li className="workiq-source" key={source.id ?? `${source.title}-${index}`}>
                        <header className="workiq-source__head">
                          <span className="workiq-source__rank" aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="workiq-source__title">
                            <h3>{source.title}</h3>
                            <div className="workiq-source__chips">
                              {source.entityType ? (
                                <span className="workiq-meta-pill">{source.entityType}</span>
                              ) : null}
                              {typeof source.metadata.source === 'string' ? (
                                <span className="workiq-meta-pill">{source.metadata.source}</span>
                              ) : null}
                              {source.sensitivityLabelDisplayName ? (
                                <span className="workiq-meta-pill">
                                  {source.sensitivityLabelDisplayName}
                                </span>
                              ) : null}
                              {source.contentProtection ? (
                                <span className="workiq-meta-pill">{source.contentProtection}</span>
                              ) : null}
                              {typeof source.metadata.lastModifiedDateTime === 'string' ? (
                                <span className="workiq-meta-pill">
                                  modified {source.metadata.lastModifiedDateTime}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="workiq-source__actions">
                            {source.entityUrl ? (
                              <a
                                className="retrieval-open"
                                href={routeHref('mcp', `fetch:${source.entityUrl}`)}
                                title={`Open ${source.entityUrl} in MCP Playground with fetch`}
                              >
                                Inspect with fetch
                              </a>
                            ) : null}
                            {source.url ? (
                              <>
                                <button
                                  type="button"
                                  className="retrieval-open"
                                  onClick={() => openExternalUrl(source.url!)}
                                  title={source.url}
                                >
                                  Open source <Open16Regular aria-hidden="true" />
                                </button>
                                <Button
                                  appearance="subtle"
                                  size="small"
                                  icon={<Copy20Regular />}
                                  onClick={() => void copyCitation(source)}
                                >
                                  Copy citation
                                </Button>
                              </>
                            ) : (
                              <Button
                                appearance="subtle"
                                size="small"
                                icon={<Copy20Regular />}
                                onClick={() => void copyCitation(source)}
                              >
                                Copy citation
                              </Button>
                            )}
                          </div>
                        </header>

                        {source.relevanceScore !== undefined ? (
                          <div
                            className="workiq-source__score"
                            title="Server-reported relevance score. It is a relative retrieval signal, not a calibrated probability."
                          >
                            <span>
                              relevance score <strong>{source.relevanceScore.toFixed(2)}</strong>
                            </span>
                            <ScoreGauge value={source.relevanceScore} />
                          </div>
                        ) : null}

                        {source.markdown ? (
                          <SafeMarkdown
                            source={source.markdown}
                            className="workiq-source__markdown"
                          />
                        ) : (
                          <p className="workiq-source__empty">
                            This source contains no extract text.
                          </p>
                        )}
                        <MetadataChips source={source} />
                      </li>
                    ))}
                  </ol>
                )}

                <details className="workiq-raw">
                  <summary>Raw retrieve result</summary>
                  <JsonView
                    value={retrieveOutcome.raw}
                    label="Raw Work IQ retrieve result"
                    maxChars={30_000}
                  />
                </details>
              </section>
            ) : (
              <div className="workiq-empty workiq-empty--compact">
                <DataUsage20Regular aria-hidden="true" />
                <h3>Grounding sources will appear here</h3>
                <p>
                  Choose a preset or build your own strategy/capability allow-list, then run
                  Retrieve grounding. Sources are numbered and show every returned extract, metadata
                  field and relevance score; missing scores are not invented.
                </p>
              </div>
            )}
          </section>
        ) : null}

        {workflow === 'discover' ? (
          <section
            className="workiq-panel workiq-discover"
            aria-labelledby="workiq-discover-heading"
          >
            <div className="workiq-panel__head">
              <div>
                <h2 id="workiq-discover-heading">Paths &amp; schemas</h2>
                <p className="workiq-panel__lede">
                  Use <code>search_paths</code> to find API paths, then <code>get_schema</code> for
                  an operation contract. Discovery is read-only; the schema includes only what the
                  server returned. Studio does not guess a schema for an operation the tool does not
                  declare.
                </p>
              </div>
              <span className="workiq-meta-pill">
                <WindowDevTools20Regular aria-hidden="true" /> search_paths → get_schema
              </span>
            </div>

            {!searchPathsTool || !getSchemaTool ? (
              <div className="callout callout--warning" role="status">
                <Warning20Regular aria-hidden="true" />
                <span>
                  This MCP connection is missing {!searchPathsTool ? 'search_paths' : 'get_schema'}.
                  Discovery needs both tools.
                </span>
              </div>
            ) : null}

            <fieldset className="workiq-fieldset">
              <legend>Workload path presets</legend>
              <div className="workiq-preset-list">
                {WORKIQ_PATH_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    size="small"
                    appearance={pathFilter === preset.filter ? 'primary' : 'subtle'}
                    onClick={() => setPathFilter(preset.filter)}
                    title={preset.hint}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <p className="field-help">
                Preview paths (<code>/sharepoint/</code>, <code>/office/</code>,{' '}
                <code>/pages/</code>, <code>/engage/</code>) require <code>WorkIQ.Read</code> or{' '}
                <code>WorkIQ.Act</code>; <code>WorkIQAgent.Ask</code> alone hides preview{' '}
                <code>/sharepoint</code> paths.
              </p>
            </fieldset>

            <details className="workiq-advanced">
              <summary>Work IQ entity &amp; fetch limits</summary>
              <ul>
                {WORKIQ_LIMIT_HINTS.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ul>
            </details>

            <div className="workiq-discover-search">
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="workiq-path-filter">
                  Path filter
                </label>
                <Input
                  id="workiq-path-filter"
                  value={pathFilter}
                  onChange={(_, data) => {
                    setPathFilter(data.value);
                    setDiscoverError(null);
                  }}
                  placeholder="messages or .*calendar.*"
                  spellCheck={false}
                />
                <p className="field-help">
                  A prefix or regular-expression filter accepted by <code>search_paths</code>. The
                  server decides how it matches; Studio sends the string as typed.
                </p>
              </div>
              <Button
                appearance="primary"
                icon={<Search20Regular />}
                onClick={() => void searchPaths()}
                disabled={pathsLoading || !searchPathsTool}
              >
                {pathsLoading ? 'Searching paths…' : 'Search paths'}
              </Button>
            </div>

            {discoverError ? (
              <div className="callout callout--warning" role="alert">
                <Warning20Regular aria-hidden="true" />
                <span>{discoverError}</span>
              </div>
            ) : null}

            <div className="workiq-discover-grid">
              <section
                className="workiq-path-catalog"
                aria-labelledby="workiq-path-catalog-heading"
              >
                <div className="workiq-subhead">
                  <h3 id="workiq-path-catalog-heading">API paths</h3>
                  {pathCatalog.length > 0 ? (
                    <span className="workiq-meta-pill">{pathCatalog.length} found</span>
                  ) : null}
                </div>
                {pathsLoading ? (
                  <div className="workiq-empty workiq-empty--compact" role="status">
                    <p>Searching paths with the connected MCP server…</p>
                  </div>
                ) : pathCatalog.length === 0 ? (
                  <div className="workiq-empty workiq-empty--compact">
                    <WindowDevTools20Regular aria-hidden="true" />
                    <h3>
                      {pathsSearched ? 'No paths matched that filter' : 'Discover a path first'}
                    </h3>
                    <p>
                      {pathsSearched
                        ? 'The server returned no paths for this filter. Try a shorter prefix or a different expression.'
                        : 'Search paths to see the operations available through the connected MCP server and which API path they map to.'}
                    </p>
                  </div>
                ) : (
                  <ul className="workiq-path-list" aria-label="Discovered API paths">
                    {pathCatalog.map((entry) => {
                      const active = entry.path === selectedPath;
                      return (
                        <li key={entry.path}>
                          <button
                            type="button"
                            className={`workiq-path${active ? ' workiq-path--active' : ''}`}
                            aria-pressed={active}
                            onClick={() => choosePath(entry)}
                          >
                            <code>{entry.path}</code>
                            <span className="workiq-path__ops">
                              {entry.operations.length > 0
                                ? entry.operations.join(', ')
                                : 'no operations reported'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="workiq-schema-panel" aria-labelledby="workiq-schema-heading">
                <div className="workiq-subhead">
                  <h3 id="workiq-schema-heading">Operation schema</h3>
                  {schemaOutput ? (
                    <span className="workiq-meta-pill">{schemaOutput.format}</span>
                  ) : null}
                </div>

                {selectedPathEntry ? (
                  <>
                    <div className="workiq-schema-controls">
                      <div className="form-field retrieval-field">
                        <label className="field-label" htmlFor="workiq-schema-operation">
                          Operation
                        </label>
                        <select
                          id="workiq-schema-operation"
                          className="native-select"
                          value={effectiveSchemaOperation}
                          onChange={(event) =>
                            setSchemaOperation(event.target.value as SchemaOperationType)
                          }
                          disabled={allowedSchemaOperations.length === 0}
                        >
                          {allowedSchemaOperations.length === 0 ? (
                            <option value="fetch">No supported operation</option>
                          ) : (
                            allowedSchemaOperations.map((operation) => (
                              <option key={operation} value={operation}>
                                {operation}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      <div className="form-field retrieval-field">
                        <label className="field-label" htmlFor="workiq-schema-format">
                          Format
                        </label>
                        <select
                          id="workiq-schema-format"
                          className="native-select"
                          value={schemaFormat}
                          onChange={(event) => setSchemaFormat(event.target.value as SchemaFormat)}
                        >
                          <option value="jsonschema">JSON Schema</option>
                          <option value="typescript">TypeScript</option>
                        </select>
                      </div>
                      <Button
                        appearance="primary"
                        icon={<ArrowClockwise20Regular />}
                        onClick={() => void requestSchema()}
                        disabled={
                          schemaLoading || !getSchemaTool || allowedSchemaOperations.length === 0
                        }
                      >
                        {schemaLoading ? 'Loading schema…' : 'Get schema'}
                      </Button>
                    </div>
                    <p className="field-help">
                      Selected path: <code>{selectedPathEntry.path}</code>. Server-reported
                      operations: <code>{selectedPathEntry.operations.join(', ') || 'none'}</code>.
                      {selectedPathEntry.operations.some(
                        (operation) =>
                          !SCHEMA_OPERATION_TYPES.includes(operation as SchemaOperationType),
                      ) ? (
                        <>
                          {' '}
                          Some operations are not accepted by <code>get_schema</code>&apos;s
                          declared
                          <code>operationType</code> enum (fetch, create, update), so they are not
                          offered here.
                        </>
                      ) : null}
                    </p>
                    <p className="field-help">
                      <a href={routeHref('mcp', `fetch:${selectedPathEntry.path}`)}>
                        Fetch this path in the Playground
                      </a>{' '}
                      (fills in the arguments; replace any placeholder before running).
                    </p>
                  </>
                ) : (
                  <div className="workiq-empty workiq-empty--compact">
                    <Info20Regular aria-hidden="true" />
                    <p>Select a path from the catalog to request its operation schema.</p>
                  </div>
                )}

                {schemaError ? (
                  <div className="callout callout--warning" role="alert">
                    <Warning20Regular aria-hidden="true" />
                    <span>{schemaError}</span>
                  </div>
                ) : null}

                {schemaOutput ? (
                  <div className="workiq-schema-result">
                    <div className="workiq-schema-result__head">
                      <div>
                        <span className="workiq-meta-label">Schema</span>
                        <code>
                          {schemaOutput.operation} {schemaOutput.path}
                        </code>
                      </div>
                      <Button
                        appearance="subtle"
                        size="small"
                        icon={<Copy20Regular />}
                        onClick={() => void copySchema()}
                      >
                        Copy schema
                      </Button>
                    </div>
                    <pre
                      className="workiq-schema-code"
                      tabIndex={0}
                      role="region"
                      aria-label={`Schema response for ${schemaOutput.operation} ${schemaOutput.path}`}
                    >
                      {schemaOutput.text}
                    </pre>
                    <p className="field-help">
                      {schemaOutput.kind === 'json'
                        ? 'JSON was returned by the server and is shown pretty-printed without changing its fields.'
                        : 'The server returned text (for example TypeScript); it is displayed verbatim.'}{' '}
                      Server output is untrusted data. Check it before using an operation.
                    </p>
                  </div>
                ) : null}
              </section>
            </div>
          </section>
        ) : null}

        {workflow === 'listen' ? (
          <section className="workiq-panel workiq-discover" aria-labelledby="workiq-listen-heading">
            <div className="workiq-panel__head">
              <div>
                <h2 id="workiq-listen-heading">Work IQ Listen · Real-Time Transcripts (Preview)</h2>
                <p className="workiq-panel__lede">
                  Subscribe to live Microsoft Teams meeting transcripts through Work IQ MCP{' '}
                  <code>create_entity</code> and inspect SSE speaker segments. Requires tenant &amp;
                  Teams policy <code>EnableWorkIQTranscriptAccess</code>, active meeting
                  transcription, and Copilot Credits.
                </p>
              </div>
              <span className="workiq-meta-pill">preview · SSE</span>
            </div>

            <div className="workiq-discover-search">
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="workiq-listen-meeting">
                  Online meeting ID or join URL{' '}
                  <span className="retrieval-optional">optional in demo</span>
                </label>
                <Input
                  id="workiq-listen-meeting"
                  value={listenMeetingId}
                  onChange={(_, data) => setListenMeetingId(data.value)}
                  placeholder="MSo1N2Y5... or Teams meeting join URL"
                  spellCheck={false}
                />
              </div>
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="workiq-listen-stream-url">
                  Live SSE stream URL{' '}
                  <span className="retrieval-optional">from create_entity subscription</span>
                </label>
                <Input
                  id="workiq-listen-stream-url"
                  value={listenStreamUrl}
                  onChange={(_, data) => setListenStreamUrl(data.value)}
                  placeholder="https://workiq.svc.cloud.microsoft/..."
                  spellCheck={false}
                />
              </div>
              <Button appearance="primary" icon={<Play20Regular />} onClick={startSyntheticListen}>
                Run synthetic transcript stream
              </Button>
              <Button
                appearance="secondary"
                icon={<Play20Regular />}
                disabled={listenRunning || !listenStreamUrl.trim() || !workiqListenProfile}
                onClick={() => void startLiveListenStream()}
              >
                {listenRunning ? 'Streaming live…' : 'Connect live SSE stream'}
              </Button>
              {transcriptSegments.length > 0 ? (
                <Button
                  appearance="subtle"
                  onClick={() =>
                    downloadText(
                      'workiq-transcript.json',
                      JSON.stringify(transcriptSegments, null, 2),
                    )
                  }
                >
                  Export JSON
                </Button>
              ) : null}
            </div>
            {listenError ? (
              <div className="callout callout--warning" role="alert">
                <Warning20Regular aria-hidden="true" />
                <span>{listenError}</span>
              </div>
            ) : null}

            {!connection.synthetic ? (
              <div className="callout callout--info">
                <Info20Regular aria-hidden="true" />
                <span>
                  Live subscription creation calls <code>create_entity</code> (a write-like tool
                  blocked in read-only mode) on the multi-activity subscription path, which returns
                  an SSE stream URL. Open <a href={routeHref('mcp')}>MCP Playground</a> with
                  Read-only off to approve and run <code>create_entity</code> explicitly.
                </span>
              </div>
            ) : null}

            {listenActive && transcriptSegments.length > 0 ? (
              <ol className="workiq-turns" aria-label="Transcript segments">
                {transcriptSegments.map((seg) => (
                  <li className="workiq-turn" key={seg.id}>
                    <div className="workiq-turn__question">
                      <span className="workiq-role">{seg.speaker}</span>
                      <p>{seg.text}</p>
                    </div>
                    <div className="workiq-turn__meta">
                      {seg.synthetic ? (
                        <span className="workiq-synthetic-tag">SYNTHETIC STREAM</span>
                      ) : null}
                      <span>{seg.language}</span>
                      <span>{seg.timestamp}</span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="workiq-empty workiq-empty--compact">
                <Info20Regular aria-hidden="true" />
                <h3>No transcript stream active</h3>
                <p>
                  Start the synthetic stream to inspect speaker, text, language, and timestamp
                  framing without contacting Microsoft 365.
                </p>
              </div>
            )}
          </section>
        ) : null}
      </div>

      <ConnectionDialog
        open={connectionOpen}
        onOpenChange={setConnectionOpen}
        currentConnection={connection}
        onConnected={handleConnected}
      />
      <ApprovalDialog
        open={approvalOpen}
        onOpenChange={(open) => {
          setApprovalOpen(open);
          if (!open) setPendingAskArgs(null);
        }}
        tool={askTool}
        args={pendingAskArgs}
        live={connection.kind !== 'demo'}
        onApprove={() => {
          const args = pendingAskArgs;
          setApprovalOpen(false);
          setPendingAskArgs(null);
          void performAsk(true, args ?? undefined);
        }}
      />
      {asked ? (
        <ElicitationDialog
          asked={asked.questions}
          onAnswer={asked.resolve}
          onClose={() => asked.resolve(null)}
        />
      ) : null}
      <AgentCardViewer />
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this conversation?"
        description={
          deleteTarget
            ? `This removes “${deleteTarget.title}” and its ${deleteTarget.turns.length} ${
                deleteTarget.turns.length === 1 ? 'turn' : 'turns'
              } from local storage. It cannot be undone.`
            : ''
        }
        confirmLabel="Delete conversation"
        destructive
        onConfirm={confirmDeleteConversation}
      />
    </div>
  );
}
