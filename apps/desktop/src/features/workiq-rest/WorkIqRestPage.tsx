import { useState } from 'react';
import { Button, Checkbox, Input, Textarea, ToggleButton } from '@fluentui/react-components';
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
import { activeResource, ensureOidcScopes, profileCapabilities } from '@/lib/scopes';
import { createTraceRecord, roundMs, traceSpan } from '@/lib/trace';
import {
  browserTimeZone,
  collectAttributions,
  latestChatSnapshot,
  parseChatConversation,
  responseMessagesForTurn,
  type ChatAttribution,
  type ChatConversation,
  type ChatMessage,
} from '@/lib/chat';
import {
  buildDemoChatSnapshots,
  buildDemoChatTurn,
  createDemoChatConversation,
} from '@/lib/chat-demo';
import {
  buildWorkIqRestTurnBody,
  DEFAULT_WORKIQ_REST_DRAFT,
  parseAdditionalContext,
  restBase,
  WORKIQ_REST_SCOPE,
  workIqRestDraftProblem,
  type WorkIqRestDraft,
  type WorkIqRestTurnRequest,
  type WorkIqRestVersion,
} from '@/lib/workiq-rest';
import { copyText } from '@/lib/download';
import { relativeTime } from '@/lib/format';

type RestMode = 'demo' | 'live';

interface RestErrorView {
  message: string;
  code?: string;
  retryable?: boolean;
  details?: unknown;
  status?: number;
  requestId?: string;
}

interface RestTurnRecord {
  id: string;
  question: string;
  at: string;
  mode: RestMode;
  synthetic: boolean;
  streaming: boolean;
  durationMs: number;
  responses: ChatMessage[];
  attributions: ChatAttribution[];
  snapshots?: Array<{ index: number; state?: string; turnCount?: number; messageCount: number }>;
  snapshotCount?: number;
  rawConversation: ChatConversation;
  rawSnapshots?: unknown[];
  warning?: string;
}

interface RestTraceDraft {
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

function errorFromCaught(caught: unknown): RestErrorView {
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

function invalidResponseError(message: string): RestErrorView {
  return { message, code: 'workiq_rest_response_invalid' };
}

function snapshotSummaries(snapshots: readonly unknown[]) {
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

function restPathPrefix(version: WorkIqRestVersion): string {
  return version === 'beta' ? '/rest/beta' : '/rest';
}

export function WorkIqRestPage() {
  const profiles = useAppStore((state) => state.profiles);
  const addToast = useAppStore((state) => state.addToast);
  const addTrace = useLibraryStore((state) => state.addTrace);

  const isDesktop = isTauriRuntime();
  const workIqProfiles = profiles.filter(
    (profile) => isCompleteProfile(profile) && activeResource(profile.scopes) === 'workiq',
  );
  const chosenProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setChosenProfileId = (activeProfileId: string) => updateSettings({ activeProfileId });
  const selectedProfile =
    workIqProfiles.find((profile) => profile.id === chosenProfileId) ??
    workIqProfiles.find((profile) => profileCapabilities(profile.scopes).workIqAsk) ??
    workIqProfiles[0] ??
    null;
  const hasAskScope = selectedProfile
    ? profileCapabilities(selectedProfile.scopes).workIqAsk
    : false;

  const [mode, setMode] = useState<RestMode>('demo');
  const [version, setVersion] = useState<WorkIqRestVersion>('production');
  const [draft, setDraft] = useState<WorkIqRestDraft>(() => ({
    ...DEFAULT_WORKIQ_REST_DRAFT,
    timeZone: browserTimeZone(),
  }));
  const [stream, setStream] = useState(false);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [turns, setTurns] = useState<RestTurnRecord[]>([]);
  const [running, setRunning] = useState(false);
  // The newest text of a streamed reply, shown while it is still arriving.
  const [arriving, setArriving] = useState('');
  const [error, setError] = useState<RestErrorView | null>(null);

  const liveBlocker = (() => {
    if (mode !== 'live') return null;
    if (!isDesktop) {
      return 'Live Work IQ REST calls require the Work IQ Studio desktop app. The browser preview is limited to the offline synthetic demo.';
    }
    if (!selectedProfile) {
      return 'No complete Work IQ profile. Open Connections and create a profile with a valid tenant, client ID and WorkIQAgent.Ask.';
    }
    if (!hasAskScope) {
      return `The selected profile is missing delegated ${WORKIQ_REST_SCOPE} on the Work IQ resource. Edit the profile in Connections, grant admin consent, then sign in again. WorkIQ.Read alone is not enough for REST chat.`;
    }
    return null;
  })();

  const stateLabel = conversation?.state ?? conversation?.status;
  const disengaged = stateLabel === 'disengagedForRai';
  const canSend = !running && !(mode === 'live' && liveBlocker) && !disengaged;
  const draftProblem = workIqRestDraftProblem(draft);
  const messageLength = Array.from(draft.message.trim()).length;
  const contextItems = parseAdditionalContext(draft.additionalContextText);
  const previewBody = buildWorkIqRestTurnBody({
    ...draft,
    message: draft.message || '…',
  });

  const recordTrace = (input: RestTraceDraft) => {
    const settingsNow = useAppStore.getState().settings;
    const trace = createTraceRecord({
      operation: input.operation,
      protocol: 'rest',
      surface: 'rest',
      provider: 'Work IQ REST Chat API',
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
          'Work IQ REST round trip',
          0,
          input.durationMs,
          'transport',
          input.ok ? 'ok' : 'error',
          input.synthetic
            ? 'local synthetic fixture; no network'
            : 'client → workiq.svc.cloud.microsoft → client; service internals not observable',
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

  const chooseMode = (next: RestMode) => {
    if (next === mode || running) return;
    if (next === 'live' && !isDesktop) return;
    setMode(next);
    resetConversationState();
  };

  const chooseVersion = (next: WorkIqRestVersion) => {
    if (next === version || running) return;
    setVersion(next);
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

  const addRestTurn = (
    question: string,
    at: string,
    turnMode: RestMode,
    nextConversation: ChatConversation,
    durationMs: number,
    streaming: boolean,
    snapshots?: unknown[],
  ) => {
    const responses = responseMessagesForTurn(nextConversation, question);
    const record: RestTurnRecord = {
      id: newId('rest-turn'),
      question,
      at,
      mode: turnMode,
      synthetic: turnMode === 'demo',
      streaming,
      durationMs,
      responses,
      attributions: collectAttributions(responses),
      ...(snapshots
        ? { snapshots: snapshotSummaries(snapshots), snapshotCount: snapshots.length }
        : {}),
      rawConversation: nextConversation,
      ...(snapshots ? { rawSnapshots: snapshots } : {}),
      ...(responses.length === 0
        ? {
            warning:
              'The returned conversation had no message text to display. The service may have returned an empty messages array; Studio did not invent an answer.',
          }
        : {}),
    };
    setConversation(nextConversation);
    setTurns((current) => [...current, record]);
    setDraft((current) => ({ ...current, message: '' }));
  };

  const sendMessage = async () => {
    if (running) return;
    const problem = workIqRestDraftProblem(draft);
    if (problem) {
      setError({ message: problem, code: 'invalid_workiq_rest_draft' });
      return;
    }
    if (mode === 'live' && liveBlocker) {
      setError({ message: liveBlocker, code: 'workiq_rest_live_blocked' });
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
    const body = buildWorkIqRestTurnBody(draft);
    const prefix = restPathPrefix(version);
    const endpoint = restBase(version);
    const started = nowMs();
    setRunning(true);
    setError(null);
    setArriving('');

    try {
      if (mode === 'demo') {
        const connectionLabel = 'Synthetic demo fixture';
        let previous = conversation;
        if (!previous) {
          const created = createDemoChatConversation(newId('demo-rest'), at);
          previous = created;
          setConversation(created);
          recordTrace({
            operation: `POST ${prefix}/conversations`,
            requestArguments: {},
            endpoint,
            ok: true,
            durationMs: roundMs(nowMs() - started),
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
            operation: `POST ${prefix}/conversations/{conversationId}/chatOverStream`,
            requestArguments: body,
            endpoint,
            ok: true,
            durationMs,
            result: snapshots,
            synthetic: true,
            connectionLabel,
          });
          addRestTurn(question, at, 'demo', nextConversation, durationMs, true, snapshots);
        } else {
          const nextConversation = buildDemoChatTurn(question, previous, at);
          const durationMs = roundMs(nowMs() - started);
          recordTrace({
            operation: `POST ${prefix}/conversations/{conversationId}/chat`,
            requestArguments: body,
            endpoint,
            ok: true,
            durationMs,
            result: nextConversation.raw,
            synthetic: true,
            connectionLabel,
          });
          addRestTurn(question, at, 'demo', nextConversation, durationMs, false);
        }
        return;
      }

      const profile = selectedProfile;
      if (!profile) throw invalidResponseError('No Work IQ profile is selected.');
      const auth = buildAuthRequest(profile);
      const connectionLabel = profile.name;
      let currentConversation = conversation;

      if (!currentConversation?.id) {
        const createStarted = nowMs();
        try {
          const createdResult = await desktop.workiqRestCreate({ auth, version });
          const created = parseChatConversation(createdResult.result);
          if (!created?.id) {
            recordTrace({
              operation: `POST ${prefix}/conversations`,
              requestArguments: {},
              endpoint,
              ok: false,
              durationMs: createdResult.durationMs,
              result: createdResult.result,
              error: 'The Work IQ REST create response did not include a conversation id.',
              synthetic: false,
              connectionLabel,
            });
            setError(
              invalidResponseError(
                'The Work IQ REST create response did not include a conversation id.',
              ),
            );
            return;
          }
          recordTrace({
            operation: `POST ${prefix}/conversations`,
            requestArguments: {},
            endpoint,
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
            operation: `POST ${prefix}/conversations`,
            requestArguments: {},
            endpoint,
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
      const request: WorkIqRestTurnRequest = {
        auth,
        version,
        conversationId,
        message: question,
        timeZone: draft.timeZone.trim(),
        fileUris: draft.fileUrisText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
        webEnabled: draft.webEnabled,
        additionalContext: contextItems,
        ...(draft.latitude?.trim() && Number.isFinite(Number(draft.latitude))
          ? { latitude: Number(draft.latitude) }
          : {}),
        ...(draft.longitude?.trim() && Number.isFinite(Number(draft.longitude))
          ? { longitude: Number(draft.longitude) }
          : {}),
        ...(draft.countryOrRegion?.trim() ? { countryOrRegion: draft.countryOrRegion.trim() } : {}),
      };
      const turnStarted = nowMs();
      try {
        if (stream) {
          const streamed = await desktop.workiqRestTurnStream(request, (snapshot) => {
            const text = latestChatSnapshot([snapshot])?.messages.at(-1)?.text;
            if (text) setArriving(text);
          });
          const nextConversation = latestChatSnapshot(streamed.snapshots);
          if (!nextConversation) {
            recordTrace({
              operation: `POST ${prefix}/conversations/{conversationId}/chatOverStream`,
              requestArguments: body,
              endpoint,
              ok: false,
              durationMs: streamed.durationMs,
              result: streamed.snapshots,
              error: 'The Work IQ REST stream contained no usable conversation snapshot.',
              synthetic: false,
              connectionLabel,
            });
            setError(
              invalidResponseError(
                'The Work IQ REST stream contained no usable conversation snapshot.',
              ),
            );
            return;
          }
          recordTrace({
            operation: `POST ${prefix}/conversations/{conversationId}/chatOverStream`,
            requestArguments: body,
            endpoint,
            ok: true,
            durationMs: streamed.durationMs,
            result: streamed.snapshots,
            synthetic: false,
            connectionLabel,
          });
          addRestTurn(
            question,
            at,
            'live',
            nextConversation,
            streamed.durationMs,
            true,
            streamed.snapshots,
          );
        } else {
          const sent = await desktop.workiqRestTurn(request);
          const nextConversation = parseChatConversation(sent.result);
          if (!nextConversation) {
            recordTrace({
              operation: `POST ${prefix}/conversations/{conversationId}/chat`,
              requestArguments: body,
              endpoint,
              ok: false,
              durationMs: sent.durationMs,
              result: sent.result,
              error: 'The Work IQ REST response was not a conversation object.',
              synthetic: false,
              connectionLabel,
            });
            setError(
              invalidResponseError('The Work IQ REST response was not a conversation object.'),
            );
            return;
          }
          recordTrace({
            operation: `POST ${prefix}/conversations/{conversationId}/chat`,
            requestArguments: body,
            endpoint,
            ok: true,
            durationMs: sent.durationMs,
            result: sent.result,
            synthetic: false,
            connectionLabel,
          });
          addRestTurn(question, at, 'live', nextConversation, sent.durationMs, false);
        }
      } catch (caught) {
        const turnError = errorFromCaught(caught);
        recordTrace({
          operation: stream
            ? `POST ${prefix}/conversations/{conversationId}/chatOverStream`
            : `POST ${prefix}/conversations/{conversationId}/chat`,
          requestArguments: body,
          endpoint,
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
      <div className="page-inner chat-page workiq-rest-page">
        <header className="page-header">
          <div>
            <h1>Work IQ REST Chat</h1>
            <p className="page-subtitle">
              Call the Work IQ REST chat endpoints on workiq.svc.cloud.microsoft: create a
              conversation, send a turn, and optionally capture chatOverStream SSE snapshots. This
              is not the Graph-hosted Copilot Chat API and not the MCP <code>ask</code> tool.
            </p>
          </div>
          <div className="page-actions">
            <span className="chat-preview-flag">Delegated {WORKIQ_REST_SCOPE}</span>
          </div>
        </header>

        <div className="callout callout--warning chat-preview-warning">
          <Warning20Regular aria-hidden="true" />
          <span>
            <strong>Text-only REST chat; not live-verified here.</strong> The documented production
            path is <code>/rest</code>; <code>/rest/beta</code> is preview and subject to change.
            The REST overview is not labeled preview, but Studio has not independently verified a GA
            designation. The only documented delegated permission is <code>WorkIQAgent.Ask</code>— a
            broad grant that includes access available to agents. No actions, content- generation
            skills, tools, uploads, long-running tasks or model selection are exposed.
          </span>
        </div>

        <div className="chat-toolbar">
          <ModeSegmentedControl
            mode={mode}
            onChange={chooseMode}
            desktopAvailable={isDesktop}
            disabled={running}
            liveLabel="Live Work IQ (desktop)"
            liveDisabledReason="Live Work IQ REST calls are available only in the Work IQ Studio desktop app."
            ariaLabel="Work IQ REST mode"
          />
          <div className="chat-mode-switch" role="group" aria-label="Work IQ REST version path">
            <ToggleButton
              appearance="subtle"
              checked={version === 'production'}
              onClick={() => chooseVersion('production')}
              disabled={running}
            >
              Production /rest
            </ToggleButton>
            <ToggleButton
              appearance="subtle"
              checked={version === 'beta'}
              onClick={() => chooseVersion('beta')}
              disabled={running}
              title="Preview path; subject to change and production use is unsupported per Microsoft"
            >
              Beta /rest/beta (preview)
            </ToggleButton>
          </div>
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

        <div className="callout callout--info">
          <Info20Regular aria-hidden="true" />
          <span>
            Endpoint for this version: <code>{restBase(version)}</code>. Paths:{' '}
            <code>/conversations</code>, <code>/conversations/&#123;id&#125;/chat</code> and{' '}
            <code>/conversations/&#123;id&#125;/chatOverStream</code>. No API version header is
            documented. Changing version resets the local conversation.
          </span>
        </div>

        {mode === 'live' ? (
          <section className="chat-live-settings" aria-label="Live Work IQ REST settings">
            <div className="form-field chat-profile-field">
              <label className="field-label" htmlFor="workiq-rest-profile">
                Work IQ profile
              </label>
              <select
                id="workiq-rest-profile"
                className="native-select"
                value={selectedProfile?.id ?? ''}
                onChange={(event) => chooseProfile(event.target.value)}
                disabled={running || workIqProfiles.length === 0}
              >
                {workIqProfiles.length === 0 ? (
                  <option value="">No complete Work IQ profile</option>
                ) : null}
                {workIqProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                    {profileCapabilities(profile.scopes).workIqAsk
                      ? ''
                      : ' — missing WorkIQAgent.Ask'}
                  </option>
                ))}
              </select>
            </div>
            {selectedProfile ? (
              <div
                className="chat-scope-check"
                aria-label="Work IQ REST permission for the selected profile"
              >
                <span className="chat-meta-label">Required delegated permission</span>
                <ul>
                  <li className={hasAskScope ? 'chat-scope chat-scope--yes' : 'chat-scope'}>
                    <code>{WORKIQ_REST_SCOPE}</code>
                    <span>{hasAskScope ? 'present' : 'missing'}</span>
                  </li>
                </ul>
                <p className="field-help">
                  The profile must target the Work IQ resource. <code>WorkIQ.Read</code> alone does
                  not grant REST chat.
                </p>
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
                  This profile has delegated WorkIQAgent.Ask configured. Consent, licensing and
                  tenant enablement are still enforced by the service. Tokens stay in Rust.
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
            aria-labelledby="workiq-rest-conversation-heading"
          >
            <div className="chat-panel__head">
              <div>
                <h2 id="workiq-rest-conversation-heading">Conversation</h2>
                <p className="chat-panel__lede">
                  {mode === 'demo'
                    ? 'Synthetic Work IQ REST fixture — no Microsoft 365 or Work IQ request is made.'
                    : `Live Work IQ REST through the ${version === 'beta' ? 'preview' : 'production'} path with the selected Work IQ profile.`}
                </p>
              </div>
            </div>

            {turns.length === 0 ? (
              <div className="chat-empty">
                <Info20Regular aria-hidden="true" />
                <h3>Start a conversation</h3>
                <p>
                  {mode === 'demo'
                    ? 'Type a message below. Studio creates a synthetic conversation on the first send and reuses its id for later turns in this browser session.'
                    : 'Type a message below. Studio calls POST /conversations with {} on first send, then continues that conversation id. Nothing is saved after this page closes.'}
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
                            snapshot. These are not token deltas; intermediate updates may repeat
                            the conversation or omit messages.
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
                          label={`Raw Work IQ REST response for turn ${index + 1}`}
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
                <label className="field-label" htmlFor="workiq-rest-message">
                  Message
                </label>
                <Textarea
                  id="workiq-rest-message"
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
                  not a documented Work IQ limit.
                </p>
              </div>

              <div className="chat-composer__grid">
                <div className="form-field">
                  <label className="field-label" htmlFor="workiq-rest-timezone">
                    Time zone <span className="chat-required">required · IANA</span>
                  </label>
                  <Input
                    id="workiq-rest-timezone"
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
                  <label className="field-label" htmlFor="workiq-rest-files">
                    Contextual file URIs <span className="chat-optional">optional</span>
                  </label>
                  <Textarea
                    id="workiq-rest-files"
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
                    <code>contextualResources.files[].uri</code>.
                  </p>
                </div>
              </div>

              <div className="form-field">
                <label className="field-label" htmlFor="workiq-rest-context">
                  Additional context{' '}
                  <span className="chat-optional">optional · one item per line</span>
                </label>
                <Textarea
                  id="workiq-rest-context"
                  value={draft.additionalContextText}
                  rows={2}
                  resize="vertical"
                  onChange={(_, data) => {
                    setDraft((current) => ({ ...current, additionalContextText: data.value }));
                    setError(null);
                  }}
                  placeholder="Example: John Doe’s birthday is January 1st."
                />
                <p className="field-help">
                  Each non-empty line becomes <code>additionalContext[].text</code> (or use{' '}
                  <code>text | description</code> to include an optional <code>description</code>).{' '}
                  {contextItems.length} / 25 items · each up to 4,000 characters (local guards).
                </p>
              </div>

              <details className="workiq-advanced">
                <summary>
                  Optional locationHint geo coordinates (latitude, longitude, country)
                </summary>
                <div className="chat-composer__grid">
                  <div className="form-field">
                    <label className="field-label" htmlFor="workiq-rest-lat">
                      Latitude <span className="chat-optional">-90 to 90</span>
                    </label>
                    <Input
                      id="workiq-rest-lat"
                      value={draft.latitude ?? ''}
                      onChange={(_, data) =>
                        setDraft((current) => ({ ...current, latitude: data.value }))
                      }
                      placeholder="59.3293"
                      spellCheck={false}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="workiq-rest-lon">
                      Longitude <span className="chat-optional">-180 to 180</span>
                    </label>
                    <Input
                      id="workiq-rest-lon"
                      value={draft.longitude ?? ''}
                      onChange={(_, data) =>
                        setDraft((current) => ({ ...current, longitude: data.value }))
                      }
                      placeholder="18.0686"
                      spellCheck={false}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="workiq-rest-country">
                      Country or region <span className="chat-optional">ISO code</span>
                    </label>
                    <Input
                      id="workiq-rest-country"
                      value={draft.countryOrRegion ?? ''}
                      onChange={(_, data) =>
                        setDraft((current) => ({ ...current, countryOrRegion: data.value }))
                      }
                      placeholder="SE"
                      spellCheck={false}
                    />
                  </div>
                </div>
              </details>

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
                  disabled={!canSend}
                >
                  {running ? 'Waiting for Copilot…' : 'Send message'}
                </Button>
                {turns.length > 0 ? (
                  <Button
                    appearance="subtle"
                    onClick={() =>
                      downloadText(
                        'workiq-rest-transcript.json',
                        JSON.stringify(
                          { version, conversationId: conversation?.id, turns },
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    Export transcript
                  </Button>
                ) : null}
                {running && arriving ? (
                  <p className="compare-answer__text" aria-live="polite">
                    {arriving}
                  </p>
                ) : null}
                <span className="field-help">
                  {running
                    ? 'The request is in flight. No automatic retry will be sent.'
                    : 'One explicit request. Every create/turn records a sanitized REST trace and no automatic retry is made.'}
                </span>
              </div>
              {draftProblem && draft.message.length > 0 ? (
                <p className="chat-validation-hint">{draftProblem}</p>
              ) : null}
            </div>
          </section>

          <aside className="chat-side" aria-label="Work IQ REST API reference">
            <section
              className="chat-panel chat-contract"
              aria-labelledby="workiq-rest-contract-heading"
            >
              <h2 id="workiq-rest-contract-heading">What this API is</h2>
              <p>
                Host: <code>workiq.svc.cloud.microsoft</code>. The base path selects the route:{' '}
                <code>/rest</code> (production docs) or <code>/rest/beta</code> (preview). There is
                no documented API-version header; changing the path changes the version.
              </p>
              <p>
                This is not the Graph-hosted Copilot Chat API (<code>graph.microsoft.com/beta</code>
                ) and not the MCP <code>ask</code> tool. Conversation state is not saved by Studio.
              </p>
            </section>

            <section
              className="chat-panel chat-permissions"
              aria-labelledby="workiq-rest-permissions-heading"
            >
              <h2 id="workiq-rest-permissions-heading">Required delegated permission</h2>
              <p className="field-help">
                Only <code>WorkIQAgent.Ask</code> is documented for all three REST operations. It
                includes read and write access available to agents and requires admin consent.
                <code>WorkIQ.Read</code> is not sufficient for REST chat.
              </p>
              <Button appearance="subtle" size="small" onClick={() => navigate('connections')}>
                Manage profiles in Connections
              </Button>
            </section>

            <section
              className="chat-panel chat-limits"
              aria-labelledby="workiq-rest-limits-heading"
            >
              <h2 id="workiq-rest-limits-heading">Documented limits</h2>
              <ul>
                <li>
                  Text-only responses; no actions, code interpreter, image generation or other
                  tools.
                </li>
                <li>
                  No long-running tasks, file uploads, conversation listing/deletion or model
                  selection.
                </li>
                <li>Gateway timeouts are possible; numeric REST rate limits are not published.</li>
                <li>SSE is conversation snapshots, not token deltas. Beta is preview only.</li>
                <li>No automatic retry. 90 s local timeout. Live tenant behavior is unverified.</li>
              </ul>
            </section>

            <details className="chat-panel chat-request-preview">
              <summary>Request body preview</summary>
              <p className="field-help">
                The Work IQ REST continuation body Studio builds from this draft. No access token
                appears here.
              </p>
              <JsonView
                value={previewBody}
                label="Work IQ REST request body preview"
                maxChars={8_000}
              />
            </details>
            <ChatHistoryPanel
              collection="workiq_rest_conversations"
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
