import { useRef, useState } from 'react';
import { defaultPlaygroundMode } from '@/lib/mode';
import { AuthContextBar } from '@/components/AuthContextBar';
import { Button, Checkbox, Field, Input, Select, Textarea } from '@fluentui/react-components';
import {
  Bot20Regular,
  Play20Regular,
  PlugConnected20Regular,
  Stream20Regular,
} from '@fluentui/react-icons';
import { newId, redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { navigate } from '@/app/routes';
import { ModeSegmentedControl } from '@/components/ModeSegmentedControl';
import { SavedCalls } from '@/components/SavedCalls';
import { JsonView } from '@/components/JsonView';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { AgentCardViewer } from '@/features/workiq/AgentCardViewer';
import { A2aPrompt } from './A2aPrompt';
import {
  buildA2aCall,
  currentLocation,
  demoA2aEvents,
  isPaused,
  isWorkIqUrl,
  readA2aEvent,
  type A2aAction,
  type A2aEvent,
  type A2aVersion,
} from '@/lib/a2a';
import { discoverOAuth, type DiscoveryStep } from '@/lib/oauth-discovery';
import { desktop, openExternalUrl, toApiError } from '@/lib/ipc';
import { authFor, isDesktop, profilesFor } from '@/lib/profile-auth';

const WORKIQ_A2A = 'https://workiq.svc.cloud.microsoft/a2a/';

// Kept outside the component: the clock is read only from event handlers.
const nowMs = () => performance.now();

interface Entry extends A2aEvent {
  atMs: number;
  raw: unknown;
}

export function A2aPage() {
  const profiles = useAppStore((state) => state.profiles);
  const usable = profilesFor(profiles, 'workiq');
  const [mode, setMode] = useState<'demo' | 'live'>(defaultPlaygroundMode);
  const [url, setUrl] = useState(WORKIQ_A2A);
  const [version, setVersion] = useState<A2aVersion>('1.0');
  const [profileId, setProfileId] = useState('');
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [card, setCard] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<DiscoveryStep[]>([]);
  const [agentIdSuffix, setAgentIdSuffix] = useState('');
  const [historyLength, setHistoryLength] = useState('');
  const [blocking, setBlocking] = useState(false);
  const task = useRef({ taskId: '', contextId: '' });

  const profile = usable.find((entry) => entry.id === profileId);
  const live = mode === 'live';
  const last = [...entries].reverse().find((entry) => entry.state);
  const paused = version === '1.0' && last !== undefined && isPaused(last.state);
  // Questions that need a structured answer. Plain text neither answers nor authorizes these.
  const questions = paused ? (last.interactions ?? []).filter((item) => item.type !== 'text') : [];

  const add = (raw: unknown, started: number) => {
    const event = readA2aEvent(raw);
    if (event.taskId) task.current.taskId = event.taskId;
    if (event.contextId) task.current.contextId = event.contextId;
    setEntries((all) => [
      ...all,
      { ...event, atMs: Math.round(nowMs() - started), raw: redactValue(raw) },
    ]);
  };

  const run = async (action: A2aAction, reply = false, data?: Record<string, unknown>) => {
    setProblem('');
    const sending = action === 'send' || action === 'stream';
    if (!reply && sending) {
      task.current = { taskId: '', contextId: task.current.contextId };
    }
    const parsedHistory =
      historyLength.trim() && Number.isInteger(Number(historyLength)) && Number(historyLength) >= 0
        ? Number(historyLength)
        : undefined;
    const call = buildA2aCall(version, action, {
      text,
      messageId: newId('msg'),
      ...(reply || action === 'get' || action === 'cancel' || action === 'subscribe'
        ? { taskId: task.current.taskId }
        : {}),
      ...(task.current.contextId ? { contextId: task.current.contextId } : {}),
      ...(data ? { data } : {}),
      ...(sending && isWorkIqUrl(url) ? { location: currentLocation() } : {}),
      ...(parsedHistory !== undefined ? { historyLength: parsedHistory } : {}),
      ...(sending && blocking ? { blocking: true } : {}),
    });
    const started = nowMs();
    setBusy(true);
    try {
      if (!live) {
        demoA2aEvents(text, reply).forEach((event) => add(event, started));
      } else {
        const response = await desktop.a2aSend(
          { url, version, ...call, ...(profile ? { auth: authFor(profile) } : {}) },
          (event) => add(event, started),
        );
        if (response.status >= 400) setProblem(`The agent answered HTTP ${response.status}.`);
      }
    } catch (error) {
      setProblem(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const fetchCard = async () => {
    setProblem('');
    try {
      const address = new URL('.well-known/agent-card.json', url.endsWith('/') ? url : `${url}/`);
      setCard(await desktop.fetchMetadata(address.href, profile ? authFor(profile) : undefined));
    } catch (error) {
      setProblem(toApiError(error).message);
    }
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner retrieval-page">
        <header className="page-header">
          <div>
            <h1>A2A Playground</h1>
            <p className="page-subtitle">
              Send a task to an agent and watch its events. Not verified against a live agent.
            </p>
          </div>
          <div className="page-header__actions">
            <Button
              appearance="secondary"
              icon={<PlugConnected20Regular />}
              onClick={() => navigate('connections')}
            >
              Work IQ profiles
            </Button>
          </div>
        </header>

        <AuthContextBar requiredApi="workiq-ask" />

        <div className="workbench-surface">
          <div className="workbench-split">
            <div className="workbench-pane workbench-pane--request">
              <div className="workbench-pane__head">
                <div>
                  <h2>Agent request</h2>
                  <p className="workbench-pane__sub">
                    Test A2A v1.0 and v0.3 task lifecycles, streaming updates, and structured
                    confirmations.
                  </p>
                </div>
              </div>

              <div className="workbench-toolbar">
                <ModeSegmentedControl
                  mode={mode}
                  onChange={setMode}
                  desktopAvailable={isDesktop()}
                  liveLabel="Live (desktop app)"
                  ariaLabel="A2A execution mode"
                />
              </div>

              <div className="workbench-field-row">
                <Field label="Protocol" style={{ minWidth: 104 }}>
                  <Select
                    size="small"
                    aria-label="Protocol"
                    value={version}
                    onChange={(_, data) => setVersion(data.value as A2aVersion)}
                  >
                    <option>1.0</option>
                    <option>0.3</option>
                  </Select>
                </Field>
                <Field label="Sign-in" style={{ minWidth: 180, flex: '1 1 180px' }}>
                  <Select
                    size="small"
                    aria-label="Sign-in"
                    value={profileId}
                    onChange={(_, data) => setProfileId(data.value)}
                  >
                    <option value="">No token</option>
                    {usable.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label="Agent URL">
                <Input
                  aria-label="Agent URL"
                  placeholder="https://workiq.svc.cloud.microsoft/a2a/"
                  value={url}
                  onChange={(_, data) => setUrl(data.value)}
                  style={{ width: '100%' }}
                />
              </Field>

              <Field
                label="Message to the agent"
                hint="In synthetic demo mode, try TRIGGER_CONFIRM or TRIGGER_INPUT to exercise paused-task interactions."
              >
                <Textarea
                  aria-label="Message to the agent"
                  placeholder="Enter a task or question for the agent…"
                  value={text}
                  rows={4}
                  onChange={(_, data) => setText(data.value.slice(0, 4000))}
                  style={{ width: '100%' }}
                />
              </Field>

              <div className="workbench-actions">
                <Button
                  appearance="primary"
                  icon={<Play20Regular />}
                  disabled={busy || !text.trim()}
                  onClick={() => void run('send')}
                >
                  Send
                </Button>
                <Button
                  appearance="secondary"
                  icon={<Stream20Regular />}
                  disabled={busy || !text.trim()}
                  onClick={() => void run('stream')}
                >
                  Send and stream
                </Button>
                {paused && questions.length === 0 ? (
                  <Button disabled={busy || !text.trim()} onClick={() => void run('send', true)}>
                    Reply to the paused task
                  </Button>
                ) : null}
                <Button
                  appearance="subtle"
                  disabled={!entries.length}
                  onClick={() => setEntries([])}
                >
                  Clear
                </Button>
              </div>

              <details className="page-extra">
                <summary>Task controls &amp; endpoint options</summary>
                <div className="workbench-field">
                  <div className="workbench-actions">
                    <Button size="small" disabled={!live} onClick={() => void fetchCard()}>
                      Fetch agent card
                    </Button>
                    <Button
                      size="small"
                      disabled={busy || !live}
                      onClick={() => void run('extendedCard')}
                    >
                      Get extended card
                    </Button>
                    <Button
                      size="small"
                      disabled={busy || !live || !entries.length}
                      onClick={() => void run('get')}
                    >
                      Get task
                    </Button>
                    <Button
                      size="small"
                      disabled={busy || !live || !entries.length}
                      onClick={() => void run('subscribe')}
                    >
                      Subscribe to task
                    </Button>
                    <Button size="small" disabled={busy || !live} onClick={() => void run('list')}>
                      List tasks
                    </Button>
                    <Button
                      size="small"
                      disabled={busy || !live || !entries.length}
                      onClick={() => void run('cancel')}
                    >
                      Cancel task
                    </Button>
                  </div>
                  <div className="workbench-field-row">
                    <Input
                      aria-label="Work IQ custom agent ID"
                      placeholder="Custom agent ID (fills /a2a/{agent-id}/)"
                      value={agentIdSuffix}
                      onChange={(_, data) => setAgentIdSuffix(data.value)}
                      size="small"
                      style={{ flex: '1 1 200px' }}
                    />
                    <Button
                      size="small"
                      appearance="secondary"
                      disabled={!agentIdSuffix.trim()}
                      onClick={() =>
                        setUrl(`${WORKIQ_A2A}${encodeURIComponent(agentIdSuffix.trim())}/`)
                      }
                    >
                      Set Work IQ agent URL
                    </Button>
                  </div>
                  <div className="workbench-options">
                    <Input
                      aria-label="historyLength"
                      placeholder="historyLength (optional)"
                      value={historyLength}
                      onChange={(_, data) => setHistoryLength(data.value)}
                      size="small"
                    />
                    <Checkbox
                      checked={blocking}
                      onChange={(_, data) => setBlocking(Boolean(data.checked))}
                      label="Blocking send (configuration.blocking)"
                    />
                  </div>
                </div>
              </details>

              <SavedCalls
                surface="a2a"
                current={() => ({ url, version, text })}
                onLoad={(data) => {
                  setUrl(String(data.url));
                  setVersion(data.version === '0.3' ? '0.3' : '1.0');
                  setText(String(data.text ?? ''));
                }}
              />

              <p className="workbench-status" role="status">
                {problem ||
                  (busy
                    ? 'Waiting for the agent…'
                    : paused
                      ? last.state === 'auth-required'
                        ? 'The task is waiting for you to sign in or grant access.'
                        : 'The task is waiting for your answer.'
                      : '')}
              </p>
            </div>

            <div className="workbench-pane">
              <div className="workbench-pane__head">
                <div>
                  <h2>Timeline</h2>
                  <p className="workbench-pane__sub">
                    {entries.length > 0
                      ? `${entries.length} client-observed ${entries.length === 1 ? 'event' : 'events'}`
                      : 'Task events, artifacts, and structured interaction prompts'}
                  </p>
                </div>
              </div>

              {questions.map((asked, index) => (
                <A2aPrompt
                  key={`${entries.length}-${index}`}
                  asked={asked}
                  busy={busy}
                  onAnswer={(data) => void run('send', true, data)}
                />
              ))}

              {card ? <JsonView value={card} label="Fetched agent card" /> : null}

              {entries.length > 0 ? (
                <>
                  <UntrustedNotice content={entries.map((entry) => entry.text)} />
                  <ol className="a2a-timeline">
                    {entries.map((entry, index) => (
                      <li key={index}>
                        <div className="a2a-timeline__meta">
                          <code className="a2a-timeline__time">+{entry.atMs} ms</code>
                          <strong>{entry.kind}</strong>
                          {entry.state ? (
                            <span className="a2a-timeline__state">{entry.state}</span>
                          ) : null}
                        </div>
                        {entry.text ? <p>{entry.text}</p> : null}
                        {entry.parts?.map((part, pi) =>
                          part.kind === 'data' ? (
                            <JsonView
                              key={pi}
                              value={part.data}
                              label={`Data part (${part.mediaType ?? 'application/json'})`}
                            />
                          ) : part.kind === 'url' ? (
                            <p key={pi}>
                              <Button
                                size="small"
                                appearance="subtle"
                                onClick={() => openExternalUrl(part.url)}
                              >
                                Open URL part: {part.name ?? part.url}
                              </Button>
                            </p>
                          ) : (
                            <p key={pi} className="field-help">
                              File part: <strong>{part.name ?? 'unnamed'}</strong>{' '}
                              {part.mediaType ? `(${part.mediaType})` : ''}{' '}
                              {part.uri ? <code>{part.uri}</code> : null}
                            </p>
                          ),
                        )}
                        <details>
                          <summary>Raw event</summary>
                          <pre>{JSON.stringify(entry.raw, null, 2)}</pre>
                        </details>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <div className="workbench-empty">
                  <span className="workbench-empty__icon" aria-hidden="true">
                    <Bot20Regular />
                  </span>
                  <h3 className="workbench-empty__title">No A2A events yet</h3>
                  <p className="workbench-empty__body">
                    Enter a message on the left and choose <strong>Send</strong> or{' '}
                    <strong>Send and stream</strong> to inspect task states, parts, and client
                    timings.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="workbench-disclosures">
          <AgentCardViewer />
          <details className="page-extra">
            <summary>Check an MCP server’s sign-in metadata</summary>
            <p className="field-help">
              Reads the public OAuth documents for the URL above. Nothing is signed in or
              registered.
            </p>
            <Button
              size="small"
              appearance="secondary"
              disabled={!live}
              onClick={() =>
                void discoverOAuth(url, (address) => desktop.fetchMetadata(address))
                  .then(setSteps)
                  .catch(() => setProblem('Enter a full https URL.'))
              }
            >
              Check
            </Button>
            {steps.length > 0 ? (
              <ul>
                {steps.map((step) => (
                  <li key={step.url}>
                    <code>{step.url}</code> — {step.ok ? '' : 'not available: '}
                    {step.summary}
                  </li>
                ))}
              </ul>
            ) : null}
          </details>
        </div>
      </div>
    </div>
  );
}
