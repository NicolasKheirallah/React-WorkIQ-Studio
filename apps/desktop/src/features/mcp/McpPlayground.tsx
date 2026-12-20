import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Popover, PopoverSurface, PopoverTrigger } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ArrowRight16Regular,
  Info20Regular,
  PlugConnected20Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { Group, Panel, Separator } from 'react-resizable-panels';
import {
  buildDefaultArguments,
  classifyTool,
  evaluateInvocation,
  newId,
  redactValue,
  validateJsonSchema,
  type ValidationResult,
} from '@workiq-studio/core';
import type { JsonSchema } from '@workiq-studio/core';
import { activeVariables, useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate, useRoute } from '@/app/routes';
import { desktop, isTauriRuntime, toApiError } from '@/lib/ipc';
import { ensureOidcScopes } from '@/lib/scopes';
import { WORKIQ_MCP_ENDPOINT } from '@/lib/connection-test';
import type { ApiErrorShape, McpTool, ToolWithPolicy } from '@/lib/ipc-types';
import { DEMO_CONNECT_INFO, DEMO_SAMPLES, DEMO_TOOLS, invokeDemoTool } from '@/lib/demo';
import { createTraceRecord, traceSpan, roundMs } from '@/lib/trace';
import { toolResultIsError, toolResultSummary } from '@/lib/mcp-result';
import { classifyCallError, classifyToolError } from '@/lib/tool-error';
import { resolveVariables } from '@/lib/variables';
import { formatDuration } from '@/lib/format';
import { TraceTimeline } from '@/components/TraceTimeline';
import { SignalSpine } from '@/components/SignalSpine';
import { ConnectionDialog } from './ConnectionDialog';
import { ToolCatalogPane } from './ToolCatalogPane';
import { RequestPane, type EditorMode } from './RequestPane';
import { ResponsePane } from './ResponsePane';
import { ApprovalDialog } from './ApprovalDialog';
import { SaveRequestDialog } from './SaveRequestDialog';
import type { ActiveConnection, McpOutcome } from './mcp-types';
import { CatalogDialog } from './CatalogDialog';
import { useSnapshots } from './catalog-store';
import { session, type PlaygroundState, activeSession, setParkedSessions } from './session-store';
import { diffCatalogs, snapshotTools } from '@/lib/catalog';
import { FirstRunChecklist } from './FirstRunChecklist';
import { recordApproval } from '@/lib/approvals';
import { writePreview } from '@/lib/write-preview';
import { ServerDialog } from './ServerDialog';
import { ElicitationDialog } from './ElicitationDialog';
import { QuickConnectDialog } from '@/features/connections/QuickConnectDialog';
import { parseElicitation, toolsChanged, type Elicitation } from '@/lib/mcp-server';
import type { McpResume } from '@/lib/ipc-types';

function withPolicy(tool: McpTool): ToolWithPolicy {
  const policy = classifyTool({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    annotations: tool.annotations,
  });
  return { ...tool, ...policy };
}

function demoToolChoice(tools: McpTool[]): McpTool | undefined {
  return tools.find((tool) => tool.name === 'retrieve') ?? tools[0];
}

function initialArgsText(tool: McpTool, kind: ActiveConnection['kind']): string {
  const sample = kind === 'demo' ? DEMO_SAMPLES[tool.name] : undefined;
  return JSON.stringify(sample ?? buildDefaultArguments(tool.inputSchema), null, 2);
}

function parseArguments(text: string): {
  args: Record<string, unknown> | null;
  error: string | null;
} {
  if (!text.trim()) return { args: null, error: 'Enter a JSON object for the tool arguments.' };
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        args: null,
        error: 'Tool arguments must be a JSON object, for example {"query":"..."}.',
      };
    }
    return { args: parsed as Record<string, unknown>, error: null };
  } catch (error) {
    return { args: null, error: error instanceof Error ? error.message : 'Invalid JSON' };
  }
}

export function McpPlayground() {
  const settings = useAppStore((state) => state.settings);
  const profiles = useAppStore((state) => state.profiles);
  const setLastTransport = useAppStore((state) => state.setLastTransport);
  const saveLayout = useAppStore((state) => state.saveLayout);
  const addToast = useAppStore((state) => state.addToast);
  const addTrace = useLibraryStore((state) => state.addTrace);
  const traces = useLibraryStore((state) => state.traces);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const routeLocation = useRoute();
  const isDesktop = isTauriRuntime();
  const activeProfile =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null;

  const [connection, setConnection] = useState<ActiveConnection | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'connected' | 'connecting'>(
    'idle',
  );
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionDialogOpen, setConnectionDialogOpen] = useState(false);
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const [tools, setTools] = useState<ToolWithPolicy[]>([]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [argsText, setArgsText] = useState('{}');
  const [editorMode, setEditorMode] = useState<EditorMode>('form');
  const [outcome, setOutcome] = useState<McpOutcome | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [asked, setAsked] = useState<{ questions: Elicitation; approved: boolean } | null>(null);
  const [appliedFocusId, setAppliedFocusId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [parked, setParked] = useState<PlaygroundState[]>(session.parked);
  const tabOutcomes = useRef<Record<string, McpOutcome | null>>({});
  const announced = useRef<Record<string, number>>({});

  const connectionRef = useRef<ActiveConnection | null>(null);
  const stateRef = useRef<PlaygroundState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);

  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  useEffect(() => {
    stateRef.current = connection
      ? { connection, tools, selectedName, drafts, argsText, outcome }
      : null;
  }, [connection, tools, selectedName, drafts, argsText, outcome]);

  const park = useCallback((state: PlaygroundState) => {
    for (const evicted of setParkedSessions([state, ...session.parked])) {
      void desktop.mcpDisconnect(evicted.connection.sessionId!).catch(() => undefined);
    }
    setParked(session.parked);
  }, []);

  const applyConnection = useCallback(
    (next: ActiveConnection) => {
      const previous = connectionRef.current;
      // A live session stays open beside the new one, so you can switch back to it.
      if (previous?.sessionId && previous.sessionId !== next.sessionId && stateRef.current) {
        park(stateRef.current);
      }
      setOpenTabs([]);
      tabOutcomes.current = {};
      const enriched = next.tools.map(withPolicy);
      // Pinning: the newest snapshot with this label is what the definitions are held against.
      const pinned = useSnapshots.getState().snapshots.find((entry) => entry.label === next.label);
      if (pinned) {
        const { added, removed, changed } = diffCatalogs(pinned.tools, snapshotTools(next.tools));
        if (added.length + removed.length + changed.length > 0) {
          addToast({
            tone: 'warning',
            title: 'Tool definitions changed since your snapshot',
            body: `${added.length} added, ${removed.length} removed, ${changed.length} changed. Open Snapshots to review.`,
          });
        }
      }
      setConnection(next);
      connectionRef.current = next;
      activeSession.set({ label: next.label, synthetic: next.synthetic });
      setTools(enriched);
      setConnectionStatus('connected');
      setConnectionError(null);
      setOutcome(null);
      setApprovalOpen(false);
      setDrafts({});
      setEditorMode('form');
      const initialTool = demoToolChoice(next.tools);
      if (initialTool) {
        setSelectedName(initialTool.name);
        setArgsText(initialArgsText(initialTool, next.kind));
      } else {
        setSelectedName(null);
        setArgsText('{}');
      }
      if (next.warnings.length > 0 && !next.synthetic) {
        addToast({
          tone: next.synthetic ? 'info' : 'warning',
          title: next.synthetic
            ? 'Synthetic demo workspace ready'
            : 'Connected with server advisories',
          body:
            next.kind === 'demo'
              ? 'Every tool result is a local fixture. No Microsoft 365 request is made.'
              : `${next.warnings.length} advisor${next.warnings.length === 1 ? 'y' : 'ies'} reported. Inspect the connection strip for details.`,
        });
      }
    },
    [addToast, park],
  );

  const restore = (saved: PlaygroundState) => {
    connectionRef.current = saved.connection;
    stateRef.current = saved;
    activeSession.set({ label: saved.connection.label, synthetic: saved.connection.synthetic });
    setConnection(saved.connection);
    setConnectionStatus('connected');
    setConnectionError(null);
    setTools(saved.tools);
    setSelectedName(saved.selectedName);
    setDrafts(saved.drafts);
    setArgsText(saved.argsText);
    setOutcome(saved.outcome);
    setOpenTabs([]);
    tabOutcomes.current = {};
  };

  const switchTo = (target: PlaygroundState) => {
    if (isRunning) return;
    const current = stateRef.current;
    setParkedSessions(session.parked.filter((entry) => entry !== target));
    if (current?.connection.sessionId) park(current);
    else setParked(session.parked);
    restore(target);
  };

  const closeParked = (target: PlaygroundState) => {
    void desktop.mcpDisconnect(target.connection.sessionId!).catch(() => undefined);
    setParkedSessions(session.parked.filter((entry) => entry !== target));
    setParked(session.parked);
  };

  const connectDemoWorkspace = useCallback(() => {
    const demoConnection: ActiveConnection = {
      kind: 'demo',
      label: 'Offline demo workspace',
      protocolVersion: DEMO_CONNECT_INFO.protocolVersion,
      era: DEMO_CONNECT_INFO.era,
      server: DEMO_CONNECT_INFO.server,
      capabilities: DEMO_CONNECT_INFO.capabilities,
      instructions: DEMO_CONNECT_INFO.instructions,
      tools: DEMO_TOOLS,
      warnings: DEMO_CONNECT_INFO.warnings,
      connectedAt: new Date().toISOString(),
      synthetic: true,
    };
    applyConnection(demoConnection);
  }, [applyConnection]);

  const quickConnectActiveProfile = async () => {
    if (!activeProfile || !isDesktop) {
      setConnectionDialogOpen(true);
      return;
    }
    const endpoint = activeProfile.endpoint?.trim() || WORKIQ_MCP_ENDPOINT;
    setConnectionStatus('connecting');
    setConnectionError(null);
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
      setLastTransport({
        kind: 'http',
        endpoint,
        profileId: activeProfile.id,
        label: activeProfile.name,
      });
      applyConnection({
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
      setConnectionStatus('idle');
      setConnectionError(toApiError(caught).message);
    }
  };

  useEffect(() => {
    const saved = session.saved;
    if (saved) restore(saved);
    else if (routeLocation.route === 'mcp' && routeLocation.focus === 'demo') {
      connectDemoWorkspace();
      navigate('mcp');
    }
    return () => {
      abortRef.current?.abort();
      // The session stays open for when the page comes back.
      session.saved = stateRef.current;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount; connection is managed by callbacks.
  }, []);

  const selectedTool = useMemo(
    () => (selectedName ? (tools.find((tool) => tool.name === selectedName) ?? null) : null),
    [selectedName, tools],
  );

  useEffect(() => {
    const focus = routeLocation.route === 'mcp' ? routeLocation.focus : undefined;
    if (!focus || !/^(request|trace|fetch):/.test(focus)) return;
    const id = focus.slice(focus.indexOf(':') + 1);
    if (!connection || appliedFocusId === id) return;
    // A trace is replayed the same way as a saved request: prefilled, never run.
    const past = traces.find((trace) => trace.id === id && trace.toolName);
    const saved = focus.startsWith('fetch:')
      ? { name: id, toolName: 'fetch', arguments: { entityUrls: [id] } }
      : focus.startsWith('request:')
        ? savedRequests.find((request) => request.id === id)
        : past && {
            name: `trace ${past.id.slice(-6)}`,
            toolName: past.toolName!,
            arguments: past.request.arguments,
          };
    if (!saved) return;
    setAppliedFocusId(id);
    const matchingTool = connection.tools.find((tool) => tool.name === saved.toolName);
    if (!matchingTool) {
      addToast({
        tone: 'warning',
        title: 'Saved tool is not in this catalog',
        body: `“${saved.toolName}” is not exposed by the current MCP server. Connect to a server with that tool and open the request again.`,
      });
      return;
    }
    const text = JSON.stringify(saved.arguments ?? {}, null, 2);
    setSelectedName(matchingTool.name);
    setArgsText(text);
    setDrafts({ [matchingTool.name]: text });
    setEditorMode('form');
    setOutcome(null);
    addToast({
      tone: 'info',
      title: 'Saved request loaded',
      body: `Arguments for “${saved.name}” are in the editor. Nothing has run; review and execute explicitly.`,
    });
  }, [routeLocation, connection, savedRequests, traces, appliedFocusId, addToast]);

  const parsedState = useMemo(() => parseArguments(argsText), [argsText]);
  const variables = activeVariables(settings);
  const resolved = useMemo(
    () => resolveVariables(parsedState.args, variables),
    [parsedState.args, variables],
  );
  // What is checked, approved and sent is the resolved form; a saved request keeps the placeholders.
  const validation = useMemo((): ValidationResult | null => {
    if (!selectedTool || !resolved.value) return null;
    const result = validateJsonSchema(selectedTool.inputSchema, resolved.value);
    if (resolved.missing.length === 0) return result;
    const unknown = resolved.missing.map((name) => ({
      path: '$',
      message: `No value for {{${name}}} in the active environment.`,
    }));
    return { ...result, valid: false, errors: [...unknown, ...result.errors] };
  }, [selectedTool, resolved]);

  const updateArgsText = (next: string) => {
    setArgsText(next);
    if (selectedName) setDrafts((current) => ({ ...current, [selectedName]: next }));
  };

  const selectTool = (name: string) => {
    if (name === selectedName) return;
    if (isRunning) {
      addToast({
        tone: 'warning',
        title: 'A tool call is in flight',
        body: 'Cancel it or wait for it to finish before changing tools.',
      });
      return;
    }
    const nextTool = tools.find((tool) => tool.name === name);
    if (!nextTool) return;
    const nextDrafts = selectedName ? { ...drafts, [selectedName]: argsText } : drafts;
    const nextArgs =
      nextDrafts[name] ?? (connection ? initialArgsText(nextTool, connection.kind) : '{}');
    setDrafts(nextDrafts);
    setSelectedName(name);
    setArgsText(nextArgs);
    setEditorMode('form');
    // Each open tool keeps its last response while you move between tabs.
    if (selectedName) tabOutcomes.current[selectedName] = outcome;
    setOutcome(tabOutcomes.current[name] ?? null);
    setOpenTabs((tabs) =>
      [...new Set([...tabs, ...(selectedName ? [selectedName] : []), name])].slice(-8),
    );
  };

  const closeTab = (name: string) => {
    const rest = openTabs.filter((tab) => tab !== name);
    if (name === selectedName && rest.length > 0) selectTool(rest[rest.length - 1]!);
    delete tabOutcomes.current[name];
    setOpenTabs(rest);
  };

  const handleConnected = (next: ActiveConnection) => {
    applyConnection(next);
  };

  const openConnectionDialog = () => {
    if (isRunning) {
      addToast({
        tone: 'warning',
        title: 'A tool call is in flight',
        body: 'Cancel it or wait for it to finish before changing connections.',
      });
      return;
    }
    setConnectionDialogOpen(true);
  };

  const runReadOrApprove = () => {
    if (!selectedTool || !parsedState.args || !validation?.valid || isRunning) return;
    const decision = evaluateInvocation(selectedTool, {
      readOnlyMode: settings.readOnlyMode,
      approvalGranted: false,
    });
    if (decision.allowed) {
      void performCall(false);
      return;
    }
    if (!settings.readOnlyMode && selectedTool.requiresApproval) {
      setApprovalOpen(true);
      return;
    }
    addToast({
      tone: 'warning',
      title: 'Read-only mode blocks this tool',
      body: decision.reason,
    });
  };

  // A server can announce that its tool list changed while answering a call.
  const noticeToolChanges = async (sessionId: string) => {
    const frames = await desktop.mcpWire(sessionId).catch(() => []);
    const latest = frames.filter((frame) => toolsChanged([frame])).at(-1)?.atMs;
    if (latest === undefined || latest <= (announced.current[sessionId] ?? 0)) return;
    announced.current[sessionId] = latest;
    addToast({
      tone: 'warning',
      title: 'The server says its tools changed',
      body: 'Open Server… and check for tool changes, or reconnect to load the new list.',
    });
  };

  const performCall = async (approved: boolean, resume?: McpResume) => {
    if (!selectedTool || !connection || isRunning) return;
    const policyProfile = classifyTool({
      name: selectedTool.name,
      title: selectedTool.title,
      description: selectedTool.description,
      annotations: selectedTool.annotations,
    });
    const settingsNow = useAppStore.getState().settings;
    const callStart = performance.now();
    const validationStart = performance.now();
    const reparsed = parseArguments(argsText);
    if (!reparsed.args) {
      addToast({
        tone: 'error',
        title: 'Arguments are not valid JSON',
        body: reparsed.error ?? 'Fix the JSON and try again.',
      });
      return;
    }
    const { value: schemaArgs, missing } = resolveVariables(
      reparsed.args,
      activeVariables(settingsNow),
    );
    if (missing.length > 0) {
      addToast({
        tone: 'error',
        title: 'A variable has no value',
        body: `Set ${missing.join(', ')} in the active environment, in Settings.`,
      });
      return;
    }
    const revalidation = validateJsonSchema(selectedTool.inputSchema as JsonSchema, schemaArgs);
    const validationEnd = performance.now();
    if (!revalidation.valid) {
      addToast({
        tone: 'error',
        title: 'Arguments do not satisfy the tool schema',
        body: `${revalidation.errors.length} local validation issue${revalidation.errors.length === 1 ? '' : 's'} must be fixed first.`,
      });
      return;
    }
    const policyStart = performance.now();
    const decision = evaluateInvocation(policyProfile, {
      readOnlyMode: settingsNow.readOnlyMode,
      approvalGranted: approved,
    });
    const policyEnd = performance.now();
    if (!decision.allowed) {
      addToast({ tone: 'warning', title: 'Policy blocked this invocation', body: decision.reason });
      return;
    }

    const argsForRequest = schemaArgs;
    const activeConnection = connection;
    const activeTool = selectedTool;
    const requestId = newId('call');
    const abortController = new AbortController();
    abortRef.current = abortController;
    activeRequestIdRef.current = requestId;
    setIsRunning(true);
    setCancelRequested(false);
    setOutcome(null);

    const spans: Array<ReturnType<typeof traceSpan>> = [
      traceSpan(
        'Validate arguments',
        validationStart - callStart,
        Math.max(0, validationEnd - validationStart),
        'client',
        'ok',
        'JSON syntax + bounded schema subset',
      ),
      traceSpan(
        'Policy check',
        policyStart - callStart,
        Math.max(0, policyEnd - policyStart),
        'client',
        'ok',
        `${policyProfile.access}${approved ? ' · approved once' : ''}`,
      ),
    ];
    const transportStart = performance.now();

    let rawResult: Record<string, unknown> | undefined;
    let errorMessage: string | undefined;
    let responseStatus: McpOutcome['status'] = 'success';
    let cancelled = false;
    // The backend asks for its own confirmation, so a click in this UI alone is not an approval.
    let refused = false;
    let callError: ApiErrorShape | undefined;

    try {
      if (activeConnection.kind === 'demo') {
        rawResult = (await invokeDemoTool(
          activeTool.name,
          argsForRequest,
          abortController.signal,
        )) as unknown as Record<string, unknown>;
      } else {
        if (!activeConnection.sessionId) {
          throw {
            code: 'mcp_session_not_found',
            message: 'This MCP connection has no active session. Reconnect first.',
          };
        }
        const response = await desktop.mcpCallTool({
          sessionId: activeConnection.sessionId,
          requestId,
          name: activeTool.name,
          arguments: argsForRequest,
          timeoutMs: 60_000,
          ...(resume ? { resume } : {}),
        });
        rawResult = response.result;
      }
    } catch (caught) {
      const apiError = toApiError(caught);
      callError = apiError;
      if (
        abortController.signal.aborted ||
        apiError.code === 'cancelled' ||
        (caught instanceof DOMException && caught.name === 'AbortError')
      ) {
        cancelled = true;
        responseStatus = 'cancelled';
        errorMessage = 'The tool call was cancelled.';
      } else {
        responseStatus = 'error';
        errorMessage = apiError.message;
        refused =
          apiError.code === 'write_approval_declined' || apiError.code === 'read_only_violation';
      }
    }

    const callEnd = performance.now();
    const durationMs = roundMs(callEnd - callStart);
    const transportDuration = Math.max(0, callEnd - transportStart);
    spans.push(
      traceSpan(
        activeConnection.kind === 'demo' ? 'Simulated MCP round trip' : 'MCP round trip',
        transportStart - callStart,
        transportDuration,
        'transport',
        responseStatus === 'cancelled' ? 'cancelled' : responseStatus === 'error' ? 'error' : 'ok',
        activeConnection.kind === 'demo'
          ? 'local synthetic fixture; no network'
          : activeConnection.kind === 'http'
            ? 'client → MCP endpoint → client; server internals not observable'
            : 'client ↔ local stdio child process',
      ),
    );

    if (rawResult !== undefined) {
      const resultIsError = toolResultIsError(rawResult);
      responseStatus = resultIsError ? 'tool_error' : 'success';
      if (resultIsError) errorMessage = toolResultSummary(rawResult, 500);
    } else if (!cancelled && !errorMessage) {
      responseStatus = 'error';
      errorMessage = 'The MCP server returned no result.';
    }

    const redactedResult = rawResult
      ? (redactValue(rawResult, { redactEmails: settingsNow.redactEmails }) as Record<
          string,
          unknown
        >)
      : undefined;
    const profile = useAppStore
      .getState()
      .profiles.find((entry) => entry.id === activeConnection.profileId);
    const trace = createTraceRecord({
      ...(profile ? { profileId: profile.id, tenant: profile.tenant } : {}),
      toolName: activeTool.name,
      provider: activeConnection.synthetic
        ? 'Work IQ synthetic demo'
        : activeConnection.kind === 'http'
          ? 'Remote MCP · Streamable HTTP'
          : 'Local MCP · stdio',
      connectionLabel: activeConnection.label,
      synthetic: activeConnection.synthetic,
      requestArguments: argsForRequest,
      endpoint: activeConnection.endpoint,
      command:
        activeConnection.kind === 'stdio'
          ? [activeConnection.command ?? '', ...(activeConnection.args ?? [])].join(' ').trim()
          : undefined,
      policy: {
        access: policyProfile.access,
        readOnlyMode: settingsNow.readOnlyMode,
        approved: approved && !refused,
      },
      responseStatus,
      durationMs,
      result: rawResult,
      error: errorMessage,
      includeResponseBody: settingsNow.persistResponseBodies,
      redactEmails: settingsNow.redactEmails,
      spans,
    });

    const nextOutcome: McpOutcome = {
      status: responseStatus,
      toolName: activeTool.name,
      ...(redactedResult ? { result: redactedResult } : {}),
      ...(errorMessage ? { error: errorMessage } : {}),
      ...(responseStatus === 'tool_error'
        ? { failure: classifyToolError(redactedResult) }
        : responseStatus === 'error'
          ? {
              failure: classifyCallError(
                callError ?? { code: 'no_result', message: errorMessage ?? '' },
              ),
            }
          : {}),
      trace,
      durationMs,
    };

    if (callError?.code === 'mcp_input_required') {
      const questions = parseElicitation(
        (callError.details as { result?: unknown } | undefined)?.result,
      );
      if (questions) setAsked({ questions, approved });
    }
    setOutcome(nextOutcome);
    if (connection.sessionId) void noticeToolChanges(connection.sessionId);
    setIsRunning(false);
    setCancelRequested(false);
    abortRef.current = null;
    activeRequestIdRef.current = null;
    void addTrace(trace);
    if (approved) {
      const preview = writePreview(
        activeTool.name,
        trace.request.arguments as Record<string, unknown>,
      );
      recordApproval({
        tool: activeTool.name,
        connection: activeConnection.label,
        outcome: responseStatus,
        ...(preview ? { preview } : {}),
      });
    }

    if (responseStatus === 'error') {
      addToast({
        tone: 'error',
        title: 'MCP call failed',
        body: errorMessage ?? 'Review the response and trace for details.',
      });
    } else if (responseStatus === 'tool_error') {
      addToast({
        tone: 'warning',
        title: 'The MCP tool returned isError: true',
        body: 'The result is shown in the response pane. No automatic retry was attempted.',
      });
    }
  };

  const cancelCurrent = () => {
    if (!isRunning || cancelRequested) return;
    setCancelRequested(true);
    abortRef.current?.abort();
    const requestId = activeRequestIdRef.current;
    const sessionId = connectionRef.current?.sessionId;
    if (requestId && sessionId && connectionRef.current?.kind !== 'demo') {
      void desktop.mcpCancelCall(sessionId, requestId).catch((caught: unknown) => {
        addToast({
          tone: 'warning',
          title: 'Cancellation request failed',
          body: toApiError(caught).message,
        });
      });
    }
  };

  // Only MCP calls belong here; other screens record their traces in the same list.
  const latestTrace = outcome?.trace ?? traces.find((entry) => entry.protocol === 'mcp') ?? null;
  const layoutGroups = settings.layouts;
  const layoutEpoch = settings.layoutEpoch;
  const layoutFor = (id: string): Record<string, number> | undefined => layoutGroups[id];

  const idle = connection === null;

  // Bring the result into view when a run starts and again when it lands; the request
  // sits above it in the same column. Skipped on first render so the page opens on the request.
  const responseRef = useRef<HTMLDivElement>(null);
  const seenOutcome = useRef(outcome);
  useEffect(() => {
    if (!isRunning && seenOutcome.current === outcome) return;
    seenOutcome.current = outcome;
    responseRef.current?.scrollIntoView({ block: 'start' });
  }, [isRunning, outcome]);

  return (
    <div className="mcp-page">
      <header className="mcp-header">
        <div>
          <h1>MCP Playground</h1>
          <p className="page-subtitle">
            Run a tool, edit its JSON arguments and read every client-observed timing.
          </p>
        </div>
        <div className="mcp-header__actions">
          <Button appearance="subtle" onClick={() => setServerOpen(true)} disabled={!connection}>
            Server…
          </Button>
          <Button appearance="subtle" onClick={() => setCatalogOpen(true)} disabled={!connection}>
            Snapshots…
          </Button>
          <Button
            appearance="secondary"
            icon={<PlugConnected20Regular />}
            onClick={openConnectionDialog}
            disabled={isRunning}
          >
            Connection…
          </Button>
        </div>
      </header>

      <div className="connection-strip" aria-label="Active MCP connection">
        <span
          className={`status-dot${connectionStatus === 'connected' ? ' status-dot--connected' : ''}`}
          aria-hidden="true"
        />
        {connection ? (
          <>
            <span className="strip-server" title={connection.server.name ?? connection.label}>
              {connection.label}
            </span>
            {connection.synthetic ? <span className="synthetic-pill">SYNTHETIC DEMO</span> : null}
            <span className="strip-divider" aria-hidden="true" />
            <span className="strip-fact">
              MCP <code>{connection.protocolVersion}</code>
            </span>
            <span className="strip-fact strip-fact--optional">
              {connection.era === 'modern'
                ? 'modern (per-request metadata)'
                : 'legacy (initialize handshake)'}
            </span>
            <span className="strip-divider strip-divider--optional" aria-hidden="true" />
            {connection.kind !== 'demo' ? (
              <span className="strip-fact strip-fact--optional">
                {connection.kind === 'http'
                  ? connection.endpoint
                  : `${connection.command} ${(connection.args ?? []).join(' ')}`}
              </span>
            ) : null}
            <span className="strip-spacer" />
            {parked.length > 0 ? (
              <details className="parked-sessions">
                <summary>Other connections ({parked.length})</summary>
                {parked.map((entry) => (
                  <div key={entry.connection.sessionId} className="env-row">
                    <span>{entry.connection.label}</span>
                    <Button size="small" disabled={isRunning} onClick={() => switchTo(entry)}>
                      Switch
                    </Button>
                    <Button size="small" appearance="subtle" onClick={() => closeParked(entry)}>
                      Disconnect
                    </Button>
                  </div>
                ))}
              </details>
            ) : null}
            {connection.warnings.length > 0 ? (
              <span className="warning-count" title={connection.warnings.join('\n')}>
                <Info20Regular aria-hidden="true" /> {connection.warnings.length}{' '}
                {connection.warnings.length === 1 ? 'advisory' : 'advisories'}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <span className="strip-server">No active MCP connection</span>
            <span className="strip-spacer" />
            <span className="strip-fact">
              {isDesktop
                ? activeProfile
                  ? `Ready to connect with ${activeProfile.name}`
                  : 'Add a tenant or configure an MCP server'
                : 'Choose Offline demo or open the desktop app to connect'}
            </span>
          </>
        )}
      </div>

      {connectionError ? (
        <div className="connection-error" role="alert">
          {connectionError}
        </div>
      ) : null}

      {connection && connection.warnings.length > 0 ? (
        <div className="connection-advisory" role="note">
          <Info20Regular aria-hidden="true" />
          <span>{connection.warnings[0]}</span>
          {connection.warnings.length > 1 ? (
            <Popover positioning="below-end" withArrow>
              <PopoverTrigger disableButtonEnhancement>
                <button type="button" className="advisory-more">
                  +{connection.warnings.length - 1} more
                </button>
              </PopoverTrigger>
              <PopoverSurface className="advisory-popover">
                <ul>
                  {connection.warnings.slice(1).map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </PopoverSurface>
            </Popover>
          ) : null}
        </div>
      ) : null}

      {!idle ? (
        <FirstRunChecklist
          connected={connection !== null && connection.kind !== 'demo'}
          onConnect={openConnectionDialog}
        />
      ) : null}

      {idle ? (
        <div className="mcp-idle">
          <div className="mcp-idle__card">
            <div className="idle-orb" aria-hidden="true">
              <WindowDevTools20Regular />
            </div>
            <div className="eyebrow">Ready to connect</div>
            <h2>Connect an MCP server</h2>
            <p>
              {activeProfile && isDesktop
                ? `Connect directly to Work IQ MCP using your active tenant (${activeProfile.name}), or choose another HTTP/stdio server.`
                : 'Connect to your Microsoft 365 Work IQ MCP endpoint or a local stdio MCP server. Sessions stay local and never auto-connect without your action.'}
            </p>
            <div className="mcp-idle__actions">
              {activeProfile && isDesktop ? (
                <>
                  <Button
                    appearance="primary"
                    icon={<PlugConnected20Regular />}
                    disabled={connectionStatus === 'connecting'}
                    onClick={() => void quickConnectActiveProfile()}
                  >
                    {connectionStatus === 'connecting'
                      ? `Connecting to ${activeProfile.name}…`
                      : `Connect to ${activeProfile.name}`}
                  </Button>
                  <Button
                    appearance="secondary"
                    disabled={connectionStatus === 'connecting'}
                    onClick={() => setConnectionDialogOpen(true)}
                  >
                    Other server…
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    appearance="primary"
                    icon={<PlugConnected20Regular />}
                    onClick={() => setConnectionDialogOpen(true)}
                  >
                    Connect MCP server
                  </Button>
                  <Button appearance="secondary" onClick={() => setQuickConnectOpen(true)}>
                    Add tenant & sign in
                  </Button>
                </>
              )}
              <Button appearance="subtle" onClick={connectDemoWorkspace}>
                Try offline demo
              </Button>
            </div>
            <div className="idle-note">
              <Info20Regular aria-hidden="true" />
              Real Work IQ connections use your Entra ID profile. Offline demo uses local sample
              tools with zero network traffic.
            </div>
          </div>
        </div>
      ) : (
        <div className="workspace-fill">
          {/* Three columns: tool index, one reading column (request, then response), timeline margin. */}
          <div className="mcp-workspace">
            <Group
              key={`mcp-columns-${layoutEpoch}`}
              id="mcp-columns"
              orientation="horizontal"
              className="mcp-main-group"
              defaultLayout={layoutFor('mcp-columns')}
              onLayoutChanged={(layout, meta) => {
                if (meta.isUserInteraction) saveLayout('mcp-columns', layout);
              }}
            >
              <Panel
                id="catalog"
                defaultSize="20%"
                minSize="190px"
                maxSize="40%"
                collapsible
                collapsedSize="0%"
                className="panel-pane"
              >
                <ToolCatalogPane
                  key={connection?.connectedAt ?? 'none'}
                  tools={tools}
                  selectedName={selectedName}
                  onSelect={selectTool}
                  synthetic={connection?.synthetic ?? false}
                />
              </Panel>
              <Separator className="separator" aria-label="Resize tool catalog" />
              <Panel id="sheet" defaultSize="56%" minSize="420px" className="panel-pane">
                <div className="sheet-scroll">
                  {openTabs.length > 1 ? (
                    <div className="tool-tabs" aria-label="Open tools">
                      {openTabs.map((name) => (
                        <span key={name} className="tool-tab">
                          <button
                            type="button"
                            aria-current={name === selectedName ? 'page' : undefined}
                            onClick={() => selectTool(name)}
                          >
                            {name}
                          </button>
                          <button
                            type="button"
                            aria-label={`Close ${name} tab`}
                            onClick={() => closeTab(name)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div id="request" className="panel-pane">
                    <RequestPane
                      tool={selectedTool}
                      argsText={argsText}
                      onArgsTextChange={updateArgsText}
                      parsedArgs={parsedState.args}
                      parseError={parsedState.error}
                      validation={validation}
                      editorMode={editorMode}
                      onEditorModeChange={setEditorMode}
                      readOnlyMode={settings.readOnlyMode}
                      isRunning={isRunning}
                      cancelRequested={cancelRequested}
                      onRun={runReadOrApprove}
                      onCancel={cancelCurrent}
                      onSave={() => setSaveOpen(true)}
                      canSave={!!selectedTool && parsedState.args !== null}
                    />
                  </div>
                  <div id="response" className="panel-pane" ref={responseRef}>
                    <ResponsePane
                      toolName={selectedTool?.name ?? null}
                      outcome={outcome}
                      isRunning={isRunning}
                      cancelRequested={cancelRequested}
                      outputSchema={selectedTool?.outputSchema as JsonSchema | undefined}
                      onInspectEntityUrl={(entityUrl) => {
                        setSelectedName('fetch');
                        updateArgsText(JSON.stringify({ entityUrls: [entityUrl] }, null, 2));
                      }}
                      onPrefillToolCall={(name, args) => {
                        setSelectedName(name);
                        updateArgsText(JSON.stringify(args, null, 2));
                      }}
                      onReadResource={(uri) => {
                        if (!connection?.sessionId) return;
                        void desktop
                          .mcpRead({
                            sessionId: connection.sessionId,
                            method: 'resources/read',
                            params: { uri },
                          })
                          .then((res) => {
                            addToast({
                              tone: 'success',
                              title: `Read resource ${uri}`,
                              body: JSON.stringify(res).slice(0, 160),
                            });
                          })
                          .catch((err) => {
                            addToast({
                              tone: 'warning',
                              title: 'Could not read resource',
                              body: toApiError(err).message,
                            });
                          });
                      }}
                      onFetchAppHtml={async (uri) => {
                        if (!connection?.sessionId) return null;
                        try {
                          const res = (await desktop.mcpRead({
                            sessionId: connection.sessionId,
                            method: 'resources/read',
                            params: { uri },
                          })) as { contents?: Array<{ text?: string }> };
                          return res?.contents?.[0]?.text ?? null;
                        } catch {
                          return null;
                        }
                      }}
                    />
                  </div>
                </div>
              </Panel>
              <Separator className="separator" aria-label="Resize timeline panel" />
              <Panel
                id="timeline"
                defaultSize="24%"
                minSize="240px"
                maxSize="40%"
                collapsible
                collapsedSize="0%"
                className="panel-pane"
              >
                <div className="pane timeline-pane">
                  <div className="pane-header">
                    <div className="pane-title">
                      <SignalSpine className="signal-spine" />
                      <span>Execution timeline</span>
                      <span className="pane-context">client-observed only</span>
                      {latestTrace?.synthetic ? (
                        <span className="synthetic-pill synthetic-pill--small">SYNTHETIC</span>
                      ) : null}
                    </div>
                    <div className="pane-header__actions">
                      {latestTrace ? (
                        <>
                          <span className="duration-chip">
                            {latestTrace.toolName ?? latestTrace.operation} ·{' '}
                            {formatDuration(latestTrace.response.durationMs)}
                          </span>
                          <Button
                            appearance="subtle"
                            icon={<ArrowRight16Regular />}
                            onClick={() => navigate('traces')}
                            iconPosition="after"
                          >
                            Trace Inspector
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div
                    className="pane-body timeline-body"
                    role="region"
                    aria-label="Execution timeline"
                    tabIndex={0}
                  >
                    {latestTrace ? (
                      <TraceTimeline trace={latestTrace} dense />
                    ) : (
                      <div className="timeline-empty">
                        <ArrowClockwise20Regular aria-hidden="true" />
                        <span>
                          Run a tool to record the first client-observed timeline. Only stages
                          Studio can actually measure are shown; internal Microsoft execution steps
                          are never fabricated.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </Panel>
            </Group>
          </div>
        </div>
      )}

      <ConnectionDialog
        open={connectionDialogOpen}
        onOpenChange={setConnectionDialogOpen}
        currentConnection={connection}
        onConnected={handleConnected}
      />
      <ServerDialog
        key={connection?.sessionId ?? connection?.label ?? ''}
        open={serverOpen}
        onOpenChange={setServerOpen}
        sessionId={connection && connection.kind !== 'demo' ? (connection.sessionId ?? null) : null}
        modern={connection?.era === 'modern'}
        tools={tools}
        onToolsRefreshed={(nextTools) => {
          setConnection((cur) => (cur ? { ...cur, tools: nextTools } : cur));
        }}
      />
      {asked ? (
        <ElicitationDialog
          asked={asked.questions}
          onClose={() => setAsked(null)}
          onAnswer={(resume) => {
            setAsked(null);
            void performCall(asked.approved, resume);
          }}
        />
      ) : null}
      <QuickConnectDialog
        open={quickConnectOpen}
        onOpenChange={setQuickConnectOpen}
        onCompleted={() => setConnectionDialogOpen(true)}
      />
      <CatalogDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        label={connection?.label ?? ''}
        tools={tools}
      />
      <ApprovalDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        tool={selectedTool}
        args={resolved.value}
        live={connection !== null && connection.kind !== 'demo'}
        onApprove={() => {
          setApprovalOpen(false);
          void performCall(true);
        }}
      />
      {connection && selectedTool && parsedState.args ? (
        <SaveRequestDialog
          open={saveOpen}
          onOpenChange={setSaveOpen}
          connection={connection}
          toolName={selectedTool.name}
          argumentsValue={parsedState.args}
        />
      ) : null}
    </div>
  );
}
