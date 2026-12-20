import { useState } from 'react';
import { defaultPlaygroundMode } from '@/lib/mode';
import { AuthContextBar } from '@/components/AuthContextBar';
import { Button, Checkbox, Input, Textarea } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  Copy20Regular,
  Info20Regular,
  Open16Regular,
  Play20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { newId } from '@workiq-studio/core';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { JsonView } from '@/components/JsonView';
import { ModeSegmentedControl } from '@/components/ModeSegmentedControl';
import {
  AdaptiveCardsViewer,
  ChatHistoryPanel,
  ChatTextWithEntities,
} from '@/components/ChatRichContent';
import { downloadText } from '@/lib/download';
import { isTauriRuntime, desktop, openExternalUrl, toApiError } from '@/lib/ipc';
import type { AuthRequest } from '@/lib/ipc-types';
import { activeResource, ensureOidcScopes } from '@/lib/scopes';
import { createTraceRecord, roundMs, traceSpan } from '@/lib/trace';
import {
  browserTimeZone,
  buildChatTurnBody,
  chatApiMissingScopes,
  chatApiReady,
  chatDraftProblem,
  collectAttributions,
  DEFAULT_CHAT_DRAFT,
  latestChatSnapshot,
  parseChatAdditionalContext,
  parseChatConversation,
  parseFileUris,
  responseMessagesForTurn,
  type ChatAttribution,
  type ChatConversation,
  type ChatDraft,
  type ChatMessage,
  type CopilotChatTurnRequest,
} from '@/lib/chat';
import {
  buildDemoChatSnapshots,
  buildDemoChatTurn,
  createDemoChatConversation,
  newDemoChatConversationId,
} from '@/lib/chat-demo';
import { copyText } from '@/lib/download';
import { relativeTime } from '@/lib/format';

type ChatMode = 'demo' | 'live';

interface ChatErrorView {
  message: string;
  code?: string;
  retryable?: boolean;
  details?: unknown;
  status?: number;
  requestId?: string;
}

interface SnapshotSummary {
  index: number;
  state?: string;
  turnCount?: number;
  messageCount: number;
}

interface ChatTurnRecord {
  id: string;
  question: string;
  at: string;
  mode: ChatMode;
  synthetic: boolean;
  streaming: boolean;
  durationMs: number;
  responses: ChatMessage[];
  attributions: ChatAttribution[];
  snapshots?: SnapshotSummary[];
  snapshotCount?: number;
  rawConversation: ChatConversation;
  rawSnapshots?: unknown[];
  warning?: string;
}

interface TraceDraft {
  operation: string;
  requestArguments: unknown;
  endpoint: string;
  ok: boolean;
  durationMs: number;
  result?: unknown;
  error?: string;
  synthetic: boolean;
  connectionLabel: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAT_ENDPOINT = 'https://graph.microsoft.com/beta/copilot/conversations';

function nowMs(): number {
  return performance.now();
}

function isCompleteProfile(profile: ConnectionProfile): boolean {
  return UUID_RE.test(profile.clientId.trim()) && profile.tenant.trim().length > 0;
}

function buildAuthRequest(profile: ConnectionProfile): AuthRequest {
  return {
    profileId: profile.id,
    clientId: profile.clientId.trim(),
    tenant: profile.tenant.trim(),
    scopes: ensureOidcScopes(profile.scopes),
  };
}

function plainRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function detailNumber(details: unknown, key: string): number | undefined {
  if (!plainRecord(details)) return undefined;
  const value = details[key];
  return typeof value === 'number' ? value : undefined;
}

function detailString(details: unknown, key: string): string | undefined {
  if (!plainRecord(details)) return undefined;
  const value = details[key];
  return typeof value === 'string' ? value : undefined;
}

function errorFromCaught(caught: unknown): ChatErrorView {
  const api = toApiError(caught);
  const status = detailNumber(api.details, 'status');
  const requestId = detailString(api.details, 'requestId');
  return {
    message: api.message,
    code: api.code,
    ...(api.retryable !== undefined ? { retryable: api.retryable } : {}),
    ...(api.details !== undefined ? { details: api.details } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

function invalidResponseError(message: string): ChatErrorView {
  return { message, code: 'graph_response_invalid' };
}

function snapshotSummaries(snapshots: readonly unknown[]): SnapshotSummary[] {
  return snapshots.map((snapshot, index) => {
    const parsed = parseChatConversation(snapshot);
    return {
      index: index + 1,
      ...((parsed?.state ?? parsed?.status) ? { state: parsed.state ?? parsed.status } : {}),
      ...(parsed?.turnCount !== undefined ? { turnCount: parsed.turnCount } : {}),
      messageCount: parsed?.messageCount ?? 0,
    };
  });
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'link';
  }
}

export function CopilotChatPage() {
  const profiles = useAppStore((state) => state.profiles);
  const addToast = useAppStore((state) => state.addToast);
  const addTrace = useLibraryStore((state) => state.addTrace);

  const isDesktop = isTauriRuntime();
  const graphProfiles = profiles.filter(
    (profile) => isCompleteProfile(profile) && activeResource(profile.scopes) === 'graph',
  );
  const chosenProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setChosenProfileId = (activeProfileId: string) => updateSettings({ activeProfileId });
  const selectedProfile =
    graphProfiles.find((profile) => profile.id === chosenProfileId) ??
    graphProfiles.find((profile) => chatApiReady(profile.scopes)) ??
    graphProfiles[0] ??
    null;
  const missingScopes = selectedProfile
    ? chatApiMissingScopes(selectedProfile.scopes)
    : chatApiMissingScopes([]);

  const [mode, setMode] = useState<ChatMode>(defaultPlaygroundMode);
  const [draft, setDraft] = useState<ChatDraft>(() => ({
    ...DEFAULT_CHAT_DRAFT,
    timeZone: browserTimeZone(),
  }));
  const [stream, setStream] = useState(false);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [turns, setTurns] = useState<ChatTurnRecord[]>([]);
  const [running, setRunning] = useState(false);
  // The newest text of a streamed reply, shown while it is still arriving.
  const [arriving, setArriving] = useState('');
  const [error, setError] = useState<ChatErrorView | null>(null);

  const liveBlocker = (() => {
    if (mode !== 'live') return null;
    if (!isDesktop) {
      return 'Live Copilot Chat calls require the Work IQ Studio desktop app. The browser preview is limited to the offline synthetic demo.';
    }
    if (!selectedProfile) {
      return 'No usable Microsoft Graph profile. Open Connections and create a profile with a valid tenant, client ID and the seven delegated Chat API permissions.';
    }
    if (missingScopes.length > 0) {
      return `The selected profile is missing ${missingScopes.join(', ')}. The current beta Chat API reference requires all seven delegated permissions; edit the profile in Connections, grant admin consent, then sign in again.`;
    }
    return null;
  })();

  const stateLabel = conversation?.state ?? conversation?.status;
  const disengaged = stateLabel === 'disengagedForRai';
  const chatReady = !running && !(mode === 'live' && liveBlocker) && !disengaged;
  const draftProblem = chatDraftProblem(draft);
  const messageLength = Array.from(draft.message.trim()).length;
  const fileCount = parseFileUris(draft.fileUrisText).length;
  const previewBody = buildChatTurnBody({ ...draft, message: draft.message || '…' });

  const recordTrace = (input: TraceDraft) => {
    const settingsNow = useAppStore.getState().settings;
    const trace = createTraceRecord({
      operation: input.operation,
      protocol: 'chat',
      surface: 'chat',
      provider: 'Copilot Chat API · Graph beta preview',
      connectionLabel: input.connectionLabel,
      synthetic: input.synthetic,
      requestArguments: input.requestArguments,
      endpoint: input.endpoint,
      responseStatus: input.ok ? 'success' : 'error',
      durationMs: input.durationMs,
      result: input.result,
      error: input.error,
      includeResponseBody: settingsNow.persistResponseBodies,
      redactEmails: settingsNow.redactEmails,
      spans: [
        traceSpan(
          'Copilot Chat API round trip',
          0,
          input.durationMs,
          'transport',
          input.ok ? 'ok' : 'error',
          input.synthetic
            ? 'local synthetic fixture; no network'
            : 'client → Microsoft Graph beta → client; server internals not observable',
        ),
      ],
    });
    void addTrace(trace);
  };

  const resetConversationState = () => {
    setConversation(null);
    setTurns([]);
    setError(null);
  };

  // The top bar can change the profile too, and a live conversation belongs to one profile. A
  // change made during a request is applied once it has finished.
  const [conversationProfileId, setConversationProfileId] = useState(selectedProfile?.id);
  if (!running && selectedProfile?.id !== conversationProfileId) {
    setConversationProfileId(selectedProfile?.id);
    if (mode === 'live') resetConversationState();
  }

  const startNewConversation = () => {
    if (running) return;
    resetConversationState();
    setDraft((current) => ({ ...current, message: '' }));
  };

  const chooseMode = (next: ChatMode) => {
    if (next === mode || running) return;
    if (next === 'live' && !isDesktop) return;
    setMode(next);
    resetConversationState();
  };

  const chooseProfile = (id: string) => {
    if (running) return;
    setChosenProfileId(id);
    resetConversationState();
  };

  const copyTextValue = async (value: string, title: string) => {
    const copied = await copyText(value);
    addToast(
      copied
        ? { tone: 'success', title }
        : { tone: 'warning', title: 'Could not copy to the clipboard' },
    );
  };

  const addRealTurn = (
    question: string,
    at: string,
    turnMode: ChatMode,
    nextConversation: ChatConversation,
    durationMs: number,
    streaming: boolean,
    snapshots?: unknown[],
  ) => {
    const responses = responseMessagesForTurn(nextConversation, question);
    const attributionList = collectAttributions(responses);
    const record: ChatTurnRecord = {
      id: newId('chat-turn'),
      question,
      at,
      mode: turnMode,
      synthetic: turnMode === 'demo',
      streaming,
      durationMs,
      responses,
      attributions: attributionList,
      ...(snapshots
        ? { snapshots: snapshotSummaries(snapshots), snapshotCount: snapshots.length }
        : {}),
      rawConversation: nextConversation,
      ...(snapshots ? { rawSnapshots: snapshots } : {}),
      ...(responses.length === 0
        ? {
            warning:
              'The returned conversation had no message text to display. The server may have returned an empty messages array; Studio did not invent an answer.',
          }
        : {}),
    };
    setConversation(nextConversation);
    setTurns((current) => [...current, record]);
    setDraft((current) => ({ ...current, message: '' }));
  };

  const sendMessage = async () => {
    if (running) return;
    const problem = chatDraftProblem(draft);
    if (problem) {
      setError({ message: problem, code: 'invalid_chat_draft' });
      return;
    }
    if (mode === 'live' && liveBlocker) {
      setError({ message: liveBlocker, code: 'chat_live_blocked' });
      return;
    }
    if (disengaged) {
      setError({
        message:
          'Copilot disengaged from this conversation (disengagedForRai). Start a new conversation before sending another message.',
        code: 'conversation_disengaged',
      });
      return;
    }

    const question = draft.message.trim();
    const at = new Date().toISOString();
    const body = buildChatTurnBody(draft);
    const started = nowMs();
    setRunning(true);
    setError(null);
    setArriving('');

    try {
      if (mode === 'demo') {
        const connectionLabel = 'Synthetic demo fixture';
        let previous = conversation;
        if (!previous) {
          const created = createDemoChatConversation(newDemoChatConversationId(), at);
          const createdDuration = roundMs(nowMs() - started);
          previous = created;
          setConversation(created);
          recordTrace({
            operation: 'POST /beta/copilot/conversations',
            requestArguments: {},
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs: createdDuration,
            result: created.raw,
            synthetic: true,
            connectionLabel,
          });
        }

        if (stream) {
          const snapshots = buildDemoChatSnapshots(question, previous, at);
          const nextConversation = latestChatSnapshot(snapshots);
          if (!nextConversation)
            throw invalidResponseError('The synthetic stream had no snapshot.');
          const durationMs = roundMs(nowMs() - started);
          recordTrace({
            operation: 'POST /beta/copilot/conversations/{conversationId}/chatOverStream',
            requestArguments: body,
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs,
            result: snapshots,
            synthetic: true,
            connectionLabel,
          });
          addRealTurn(question, at, 'demo', nextConversation, durationMs, true, snapshots);
        } else {
          const nextConversation = buildDemoChatTurn(question, previous, at);
          const durationMs = roundMs(nowMs() - started);
          recordTrace({
            operation: 'POST /beta/copilot/conversations/{conversationId}/chat',
            requestArguments: body,
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs,
            result: nextConversation.raw,
            synthetic: true,
            connectionLabel,
          });
          addRealTurn(question, at, 'demo', nextConversation, durationMs, false);
        }
        return;
      }

      const profile = selectedProfile;
      if (!profile) throw invalidResponseError('No Graph profile is selected.');
      const auth = buildAuthRequest(profile);
      const connectionLabel = profile.name;
      let currentConversation = conversation;

      if (!currentConversation?.id) {
        const createStarted = nowMs();
        try {
          const createdResult = await desktop.copilotChatCreate({ auth });
          const created = parseChatConversation(createdResult.result);
          if (!created?.id) {
            recordTrace({
              operation: 'POST /beta/copilot/conversations',
              requestArguments: {},
              endpoint: CHAT_ENDPOINT,
              ok: false,
              durationMs: createdResult.durationMs,
              result: createdResult.result,
              error: 'The Chat API response did not include a conversation id.',
              synthetic: false,
              connectionLabel,
            });
            setError(
              invalidResponseError(
                'The Chat API create response did not include a conversation id.',
              ),
            );
            return;
          }
          recordTrace({
            operation: 'POST /beta/copilot/conversations',
            requestArguments: {},
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs: createdResult.durationMs,
            result: createdResult.result,
            synthetic: false,
            connectionLabel,
          });
          currentConversation = created;
          setConversation(created);
        } catch (caught) {
          const createError = errorFromCaught(caught);
          recordTrace({
            operation: 'POST /beta/copilot/conversations',
            requestArguments: {},
            endpoint: CHAT_ENDPOINT,
            ok: false,
            durationMs: roundMs(nowMs() - createStarted),
            error: createError.message,
            synthetic: false,
            connectionLabel,
          });
          setError(createError);
          return;
        }
      }

      const conversationId = currentConversation.id;
      if (!conversationId) throw invalidResponseError('No conversation id is available.');
      const request: CopilotChatTurnRequest = {
        auth,
        conversationId,
        message: question,
        timeZone: draft.timeZone.trim(),
        fileUris: parseFileUris(draft.fileUrisText),
        webEnabled: draft.webEnabled,
        ...(parseChatAdditionalContext(draft.additionalContextText).length > 0
          ? { additionalContext: parseChatAdditionalContext(draft.additionalContextText) }
          : {}),
      };
      const turnStarted = nowMs();
      try {
        if (stream) {
          const streamed = await desktop.copilotChatTurnStream(request, (snapshot) => {
            const text = latestChatSnapshot([snapshot])?.messages.at(-1)?.text;
            if (text) setArriving(text);
          });
          const nextConversation = latestChatSnapshot(streamed.snapshots);
          if (!nextConversation) {
            recordTrace({
              operation: 'POST /beta/copilot/conversations/{conversationId}/chatOverStream',
              requestArguments: body,
              endpoint: CHAT_ENDPOINT,
              ok: false,
              durationMs: streamed.durationMs,
              result: streamed.snapshots,
              error: 'The SSE stream contained no usable conversation snapshot.',
              synthetic: false,
              connectionLabel,
            });
            setError(
              invalidResponseError(
                'The Chat API SSE stream contained no usable conversation snapshot.',
              ),
            );
            return;
          }
          recordTrace({
            operation: 'POST /beta/copilot/conversations/{conversationId}/chatOverStream',
            requestArguments: body,
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs: streamed.durationMs,
            result: streamed.snapshots,
            synthetic: false,
            connectionLabel,
          });
          addRealTurn(
            question,
            at,
            'live',
            nextConversation,
            streamed.durationMs,
            true,
            streamed.snapshots,
          );
        } else {
          const sent = await desktop.copilotChatTurn(request);
          const nextConversation = parseChatConversation(sent.result);
          if (!nextConversation) {
            recordTrace({
              operation: 'POST /beta/copilot/conversations/{conversationId}/chat',
              requestArguments: body,
              endpoint: CHAT_ENDPOINT,
              ok: false,
              durationMs: sent.durationMs,
              result: sent.result,
              error: 'The Chat API response was not a conversation object.',
              synthetic: false,
              connectionLabel,
            });
            setError(invalidResponseError('The Chat API response was not a conversation object.'));
            return;
          }
          recordTrace({
            operation: 'POST /beta/copilot/conversations/{conversationId}/chat',
            requestArguments: body,
            endpoint: CHAT_ENDPOINT,
            ok: true,
            durationMs: sent.durationMs,
            result: sent.result,
            synthetic: false,
            connectionLabel,
          });
          addRealTurn(question, at, 'live', nextConversation, sent.durationMs, false);
        }
      } catch (caught) {
        const turnError = errorFromCaught(caught);
        recordTrace({
          operation: stream
            ? 'POST /beta/copilot/conversations/{conversationId}/chatOverStream'
            : 'POST /beta/copilot/conversations/{conversationId}/chat',
          requestArguments: body,
          endpoint: CHAT_ENDPOINT,
          ok: false,
          durationMs: roundMs(nowMs() - turnStarted),
          error: turnError.message,
          synthetic: false,
          connectionLabel,
        });
        setError(turnError);
      }
    } catch (caught) {
      setError(errorFromCaught(caught));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner chat-page">
        <header className="page-header">
          <div>
            <h1>Copilot Chat</h1>
            <p className="page-subtitle">
              Multi-turn conversations against the Microsoft Graph Copilot Chat preview API.
            </p>
          </div>
          <div className="page-actions">
            <span className="chat-preview-flag">Graph beta preview</span>
          </div>
        </header>

        <AuthContextBar requiredApi="graph" />

        <details className="callout callout--warning chat-preview-warning">
          <summary className="compact-callout-summary">
            <Warning20Regular aria-hidden="true" />
            <strong>Preview only — Graph /beta requires 7 delegated scopes & Copilot license</strong>
          </summary>
          <p className="compact-callout-body">
            Microsoft documents this Chat API only under Graph <code>/beta</code>. It requires all
            seven delegated Graph permissions below, admin consent and a Microsoft 365 Copilot
            add-on license. Responses are text-only: no actions, tools or long-running tasks.
          </p>
        </details>

        <div className="chat-toolbar">
          <ModeSegmentedControl
            mode={mode}
            onChange={chooseMode}
            desktopAvailable={isDesktop}
            disabled={running}
            liveLabel="Live Graph (desktop)"
            liveDisabledReason="Live Graph calls are available only in the Work IQ Studio desktop app."
            ariaLabel="Chat API mode"
          />
          <div className="chat-conversation-chip" aria-label="Conversation state">
            <span className="chat-meta-label">Conversation</span>
            {conversation?.id ? (
              <code title={conversation.id}>{conversation.id}</code>
            ) : (
              <span className="chat-muted">not created yet — first send creates one</span>
            )}
            {stateLabel ? <span className="chat-pill">{stateLabel}</span> : null}
            {typeof conversation?.turnCount === 'number' ? (
              <span className="chat-pill">
                {conversation.turnCount} server {conversation.turnCount === 1 ? 'turn' : 'turns'}
              </span>
            ) : null}
            <Button
              appearance="subtle"
              icon={<ArrowClockwise20Regular />}
              onClick={startNewConversation}
              disabled={running || (!conversation && turns.length === 0)}
            >
              New conversation
            </Button>
          </div>
        </div>

        {mode === 'live' ? (
          <section className="chat-live-settings" aria-label="Live Chat API settings">
            <div className="form-field chat-profile-field">
              <label className="field-label" htmlFor="chat-profile">
                Microsoft Graph profile
              </label>
              <select
                id="chat-profile"
                className="native-select"
                value={selectedProfile?.id ?? ''}
                onChange={(event) => chooseProfile(event.target.value)}
                disabled={running || graphProfiles.length === 0}
              >
                {graphProfiles.length === 0 ? (
                  <option value="">No usable Microsoft Graph profile</option>
                ) : null}
                {graphProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                    {chatApiReady(profile.scopes) ? '' : ' — missing scopes'}
                  </option>
                ))}
              </select>
            </div>
            {selectedProfile ? (
              <div
                className="chat-scope-check"
                aria-label="Chat API permissions for the selected profile"
              >
                <span className="chat-meta-label">Required delegated permissions</span>
                <ul>
                  {chatApiMissingScopes([]).map((scope) => {
                    const granted = !missingScopes.includes(scope);
                    return (
                      <li
                        key={scope}
                        className={granted ? 'chat-scope chat-scope--yes' : 'chat-scope'}
                      >
                        <code>{scope}</code>
                        <span>{granted ? 'present' : 'missing'}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {liveBlocker ? (
              <div className="callout callout--warning" role="status">
                <Warning20Regular aria-hidden="true" />
                <span>
                  {liveBlocker}{' '}
                  <Button appearance="subtle" size="small" onClick={() => navigate('connections')}>
                    Open Connections
                  </Button>
                </span>
              </div>
            ) : (
              <div className="callout callout--info" role="status">
                <Info20Regular aria-hidden="true" />
                <span>
                  All seven permissions are configured on this profile. This does not prove consent
                  or licensing; Graph enforces both. Live calls go through the Rust boundary and no
                  token is exposed to this page.
                </span>
              </div>
            )}
          </section>
        ) : null}

        {disengaged ? (
          <div className="callout callout--warning chat-disengaged" role="status">
            <Warning20Regular aria-hidden="true" />
            <span>
              This conversation is <code>disengagedForRai</code>. Start a new conversation to send
              another message.
            </span>
          </div>
        ) : null}

        <div className="chat-layout">
          <section
            className="chat-panel chat-conversation"
            aria-labelledby="chat-conversation-heading"
          >
            <div className="chat-panel__head">
              <div>
                <h2 id="chat-conversation-heading">Conversation</h2>
                <p className="chat-panel__lede">
                  {mode === 'demo'
                    ? 'Synthetic fixture — no Microsoft 365 request is made.'
                    : 'Live through Microsoft Graph beta with the selected Microsoft Graph profile.'}
                </p>
              </div>
            </div>

            {turns.length === 0 ? (
              <div className="chat-empty">
                <Info20Regular aria-hidden="true" />
                <h3>Start a conversation</h3>
                <p>
                  {mode === 'demo'
                    ? 'Type a message below. Studio creates a synthetic conversation on the first send, then keeps the id for follow-up turns. Nothing leaves this browser.'
                    : 'Type a message below. On first send Studio calls POST /beta/copilot/conversations with {} and then continues the returned conversationId. The conversation is not saved after this page closes.'}
                </p>
              </div>
            ) : (
              <ol className="chat-turns" aria-label="Chat turns">
                {turns.map((turn, index) => (
                  <li className="chat-turn" key={turn.id}>
                    <div className="chat-user-message">
                      <span className="chat-role">You</span>
                      <p>{turn.question}</p>
                    </div>
                    <div className="chat-assistant-message">
                      <div className="chat-response-heading">
                        <span className="chat-role">Copilot response</span>
                        {turn.synthetic ? (
                          <span className="chat-synthetic">SYNTHETIC FIXTURE</span>
                        ) : null}
                        {turn.streaming ? (
                          <span className="chat-pill">
                            SSE · {turn.snapshotCount ?? turn.snapshots?.length ?? 0} snapshots
                          </span>
                        ) : null}
                      </div>
                      {turn.responses.length === 0 ? (
                        <div className="callout callout--warning" role="status">
                          <Warning20Regular aria-hidden="true" />
                          <span>{turn.warning}</span>
                        </div>
                      ) : (
                        turn.responses.map((message, messageIndex) => (
                          <article
                            className="chat-response"
                            key={message.id ?? `${turn.id}-${messageIndex}`}
                          >
                            <div className="chat-response__text">
                              {message.text.trim() ? (
                                <ChatTextWithEntities text={message.text} />
                              ) : (
                                <span className="chat-muted">
                                  This response message contained no text.
                                </span>
                              )}
                            </div>
                            <div className="chat-response__meta">
                              {message.sensitivityLabel ? (
                                <span className="chat-pill">{message.sensitivityLabel}</span>
                              ) : null}
                              {message.adaptiveCardsCount > 0 ? (
                                <span className="chat-pill">
                                  {message.adaptiveCardsCount} adaptive card
                                  {message.adaptiveCardsCount === 1 ? '' : 's'}
                                </span>
                              ) : null}
                            </div>
                            <AdaptiveCardsViewer cards={message.adaptiveCards} />
                            {message.attributions.length > 0 ? (
                              <ul className="chat-attributions" aria-label="Response attributions">
                                {message.attributions.map((attribution, attributionIndex) => (
                                  <li key={attributionIndex}>
                                    <span className="chat-attribution__provider">
                                      {attribution.providerDisplayName ?? 'Attribution'}
                                    </span>
                                    {attribution.attributionType ? (
                                      <span className="chat-pill">
                                        {attribution.attributionType}
                                      </span>
                                    ) : null}
                                    {attribution.imageWebUrl ? (
                                      <button
                                        type="button"
                                        className="chat-link-button"
                                        onClick={() => openExternalUrl(attribution.imageWebUrl!)}
                                        title={attribution.imageWebUrl}
                                      >
                                        Image ({attribution.imageWidth ?? '?'}×
                                        {attribution.imageHeight ?? '?'})
                                        <Open16Regular aria-hidden="true" />
                                      </button>
                                    ) : null}
                                    {attribution.seeMoreWebUrl ? (
                                      <button
                                        type="button"
                                        className="chat-link-button"
                                        onClick={() => openExternalUrl(attribution.seeMoreWebUrl!)}
                                        title={attribution.seeMoreWebUrl}
                                      >
                                        View source ({hostOf(attribution.seeMoreWebUrl)})
                                        <Open16Regular aria-hidden="true" />
                                      </button>
                                    ) : null}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </article>
                        ))
                      )}

                      <div className="chat-turn__meta">
                        <span>{relativeTime(turn.at)}</span>
                        <span>{turn.durationMs} ms client-observed</span>
                        <span>
                          {turn.attributions.length}{' '}
                          {turn.attributions.length === 1 ? 'attribution' : 'attributions'}
                        </span>
                        {typeof conversation?.turnCount === 'number' ? (
                          <span>conversation turn {index + 1}</span>
                        ) : null}
                      </div>

                      {turn.snapshots ? (
                        <details className="chat-snapshots">
                          <summary>
                            SSE snapshots ({turn.snapshotCount ?? turn.snapshots.length})
                          </summary>
                          <p className="field-help">
                            Each SSE data payload is an updated <code>copilotConversation</code>{' '}
                            snapshot. These are not token deltas; intermediate snapshots may have an
                            empty messages array.
                          </p>
                          <ol>
                            {turn.snapshots.map((snapshot) => (
                              <li key={snapshot.index}>
                                Snapshot {snapshot.index}: {snapshot.state ?? 'state not returned'}{' '}
                                · {snapshot.turnCount ?? 'no turnCount'} · {snapshot.messageCount}{' '}
                                {snapshot.messageCount === 1 ? 'message' : 'messages'}
                              </li>
                            ))}
                          </ol>
                        </details>
                      ) : null}

                      <details className="chat-raw">
                        <summary>Raw response conversation</summary>
                        <JsonView
                          value={turn.rawSnapshots ?? turn.rawConversation.raw}
                          label={`Raw Copilot Chat response for turn ${index + 1}`}
                          maxChars={30_000}
                        />
                      </details>
                      <Button
                        appearance="subtle"
                        size="small"
                        icon={<Copy20Regular />}
                        onClick={() =>
                          void copyTextValue(
                            turn.responses.map((message) => message.text).join('\n\n'),
                            'Response text copied',
                          )
                        }
                      >
                        Copy response text
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {error ? (
              <div className="callout callout--warning chat-error" role="alert">
                <Warning20Regular aria-hidden="true" />
                <div>
                  <div>{error.message}</div>
                  {error.code ? (
                    <div className="chat-error__code">
                      <code>{error.code}</code>
                      {error.retryable ? (
                        <span> · retryable: {String(error.retryable)}</span>
                      ) : null}
                      {error.status ? <span> · HTTP {error.status}</span> : null}
                    </div>
                  ) : null}
                  {error.details !== undefined ? (
                    <details>
                      <summary>Error details</summary>
                      <pre>{JSON.stringify(error.details, null, 2)}</pre>
                    </details>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="chat-composer">
              <div className="form-field chat-message-field">
                <label className="field-label" htmlFor="chat-message">
                  Message
                </label>
                <Textarea
                  id="chat-message"
                  value={draft.message}
                  rows={3}
                  resize="vertical"
                  onChange={(_, data) => {
                    setDraft((current) => ({ ...current, message: data.value }));
                    setError(null);
                  }}
                  placeholder="Ask Copilot about your work…"
                />
                <p className="field-help">
                  {messageLength.toLocaleString()} / 8,000 characters — a Studio local safety guard,
                  not a documented Microsoft limit.
                </p>
              </div>

              <div className="chat-composer__grid">
                <div className="form-field">
                  <label className="field-label" htmlFor="chat-timezone">
                    Time zone <span className="chat-required">required · IANA</span>
                  </label>
                  <Input
                    id="chat-timezone"
                    value={draft.timeZone}
                    onChange={(_, data) => {
                      setDraft((current) => ({ ...current, timeZone: data.value }));
                      setError(null);
                    }}
                    placeholder="Europe/Stockholm"
                    spellCheck={false}
                  />
                  <p className="field-help">
                    Sent as <code>locationHint.timeZone</code>. It must be an IANA time zone.
                  </p>
                </div>
                <div className="form-field">
                  <label className="field-label" htmlFor="chat-files">
                    Contextual file URIs <span className="chat-optional">optional</span>
                  </label>
                  <Textarea
                    id="chat-files"
                    value={draft.fileUrisText}
                    rows={2}
                    resize="vertical"
                    onChange={(_, data) => {
                      setDraft((current) => ({ ...current, fileUrisText: data.value }));
                      setError(null);
                    }}
                    placeholder="https://contoso.sharepoint.com/sites/…/document.docx"
                    spellCheck={false}
                  />
                  <p className="field-help">
                    One https OneDrive or SharePoint URL per line, up to 20. Sent as{' '}
                    <code>contextualResources.files[].uri</code>; {fileCount} parsed.
                  </p>
                </div>
              </div>

              <div className="form-field">
                <label className="field-label" htmlFor="chat-additional-context">
                  Additional context{' '}
                  <span className="chat-optional">optional · one item per line</span>
                </label>
                <Textarea
                  id="chat-additional-context"
                  value={draft.additionalContextText ?? ''}
                  rows={2}
                  resize="vertical"
                  onChange={(_, data) => {
                    setDraft((current) => ({ ...current, additionalContextText: data.value }));
                    setError(null);
                  }}
                  placeholder="Optional text facts sent as additionalContext[].text"
                />
              </div>

              <div className="chat-options">
                <Checkbox
                  checked={draft.webEnabled}
                  onChange={(_, data) =>
                    setDraft((current) => ({ ...current, webEnabled: Boolean(data.checked) }))
                  }
                  label="Web grounding for this turn"
                />
                <span className="field-help">
                  On by default. Disabling applies only to this turn and is sent as{' '}
                  <code>contextualResources.webContext.isWebEnabled</code>.
                </span>
                <Checkbox
                  checked={stream}
                  onChange={(_, data) => setStream(Boolean(data.checked))}
                  label="Stream with chatOverStream (SSE snapshots)"
                  disabled={running}
                />
                <span className="field-help">
                  The reply is shown as conversation snapshots arrive. These are not token deltas,
                  and Studio does not measure incremental timings.
                </span>
              </div>

              <div className="chat-run-row">
                <Button
                  appearance="primary"
                  icon={<Play20Regular />}
                  onClick={() => void sendMessage()}
                  disabled={!chatReady}
                >
                  {running ? 'Waiting for Copilot…' : 'Send message'}
                </Button>
                {turns.length > 0 ? (
                  <Button
                    appearance="subtle"
                    onClick={() =>
                      downloadText(
                        'copilot-chat-transcript.json',
                        JSON.stringify({ conversationId: conversation?.id, turns }, null, 2),
                      )
                    }
                  >
                    Export transcript
                  </Button>
                ) : null}
                <span className="field-help">
                  {running
                    ? 'The request is in flight. No automatic retry will be sent.'
                    : 'One explicit request. Every create/turn records a sanitized chat trace and no automatic retry is made.'}
                </span>
              </div>
              {running && arriving ? (
                <p className="compare-answer__text" aria-live="polite">
                  {arriving}
                </p>
              ) : null}
              {draftProblem && draft.message.length > 0 ? (
                <p className="chat-validation-hint">{draftProblem}</p>
              ) : null}
            </div>
          </section>

          <aside className="chat-side" aria-label="Copilot Chat API reference">
            <section className="chat-panel chat-contract" aria-labelledby="chat-contract-heading">
              <h2 id="chat-contract-heading">What this API is</h2>
              <p>
                Host: <code>graph.microsoft.com</code>. Beta endpoints only:{' '}
                <code>POST /beta/copilot/conversations</code> then{' '}
                <code>…/{'{conversationId}'}/chat</code> or <code>chatOverStream</code>. There is no
                documented v1.0 Chat endpoint.
              </p>
              <p>
                This is not Work IQ REST chat (<code>workiq.svc.cloud.microsoft/rest</code>) and not
                the MCP <code>ask</code> tool. Messages are not automatically saved.
              </p>
            </section>

            <section
              className="chat-panel chat-permissions"
              aria-labelledby="chat-permissions-heading"
            >
              <h2 id="chat-permissions-heading">Required delegated permissions</h2>
              <p className="field-help">
                The current beta pages list all seven as required. <code>CopilotChat.Read</code> is
                not documented for this API and is not requested.
              </p>
              <ul>
                {chatApiMissingScopes([]).map((scope) => (
                  <li key={scope}>
                    <code>{scope}</code>
                  </li>
                ))}
              </ul>
              <Button appearance="subtle" size="small" onClick={() => navigate('connections')}>
                Manage profiles in Connections
              </Button>
            </section>

            <section className="chat-panel chat-limits" aria-labelledby="chat-limits-heading">
              <h2 id="chat-limits-heading">Documented limits</h2>
              <ul>
                <li>Preview/beta only; production use is unsupported.</li>
                <li>
                  Text-only responses. No actions, content-generation skills, tools, code
                  interpreter or long-running tasks.
                </li>
                <li>
                  Microsoft 365 Copilot add-on licensing required; personal accounts unsupported.
                </li>
                <li>
                  Responses and attributions are AI-generated and may be inaccurate. Attributions
                  are shown from structured fields, not parsed from inline reference markers.
                </li>
                <li>
                  No automatic retry. 90 s timeout. Stream captures snapshots, not token deltas.
                </li>
              </ul>
            </section>

            <details className="chat-panel chat-request-preview">
              <summary>Request body preview</summary>
              <p className="field-help">
                This is the validated continuation body Studio will send. No access token appears
                here.
              </p>
              <JsonView
                value={previewBody}
                label="Copilot Chat request body preview"
                maxChars={8_000}
              />
            </details>
            <ChatHistoryPanel
              collection="chat_conversations"
              currentId={conversation?.id}
              mode={mode}
              turns={turns.map((t) => ({
                question: t.question,
                answer: t.responses.map((m) => m.text).join('\n'),
                at: t.at,
              }))}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
