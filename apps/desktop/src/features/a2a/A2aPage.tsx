import { useRef, useState } from 'react';
import { Button, Input, Textarea } from '@fluentui/react-components';
import { newId, redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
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
import { desktop, toApiError } from '@/lib/ipc';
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
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [url, setUrl] = useState(WORKIQ_A2A);
  const [version, setVersion] = useState<A2aVersion>('1.0');
  const [profileId, setProfileId] = useState('');
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [card, setCard] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<DiscoveryStep[]>([]);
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
    const call = buildA2aCall(version, action, {
      text,
      messageId: newId('msg'),
      ...(reply || !sending ? { taskId: task.current.taskId } : {}),
      ...(task.current.contextId ? { contextId: task.current.contextId } : {}),
      ...(data ? { data } : {}),
      ...(sending && isWorkIqUrl(url) ? { location: currentLocation() } : {}),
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
      <div className="page-inner">
        <header>
          <h1>A2A Playground</h1>
          <p className="page-subtitle">
            Send a task to an agent and watch its events. Not verified against a live agent.
          </p>
        </header>

        <div className="env-row">
          <label className="field-help">
            Mode{' '}
            <select
              className="native-select native-select--compact"
              value={mode}
              onChange={(event) => setMode(event.target.value as 'demo' | 'live')}
            >
              <option value="demo">Synthetic demo</option>
              <option value="live" disabled={!isDesktop()}>
                Live (desktop app)
              </option>
            </select>
          </label>
          <label className="field-help">
            Protocol{' '}
            <select
              className="native-select native-select--compact"
              value={version}
              onChange={(event) => setVersion(event.target.value as A2aVersion)}
            >
              <option>1.0</option>
              <option>0.3</option>
            </select>
          </label>
          <label className="field-help">
            Sign-in{' '}
            <select
              className="native-select native-select--compact"
              value={profileId}
              onChange={(event) => setProfileId(event.target.value)}
            >
              <option value="">No token</option>
              {usable.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Input
          aria-label="Agent URL"
          value={url}
          onChange={(_, data) => setUrl(data.value)}
          style={{ width: '100%' }}
        />
        <div className="env-row">
          <Button size="small" disabled={!live} onClick={() => void fetchCard()}>
            Fetch agent card
          </Button>
        </div>
        {card ? <JsonView value={card} label="Fetched agent card" /> : null}
        <AgentCardViewer />

        <details className="page-extra">
          <summary>Check an MCP server’s sign-in metadata</summary>
          <p className="field-help">
            Reads the public OAuth documents for the URL above. Nothing is signed in or registered.
          </p>
          <Button
            size="small"
            disabled={!live}
            onClick={() =>
              void discoverOAuth(url, (address) => desktop.fetchMetadata(address))
                .then(setSteps)
                .catch(() => setProblem('Enter a full https URL.'))
            }
          >
            Check
          </Button>
          <ul>
            {steps.map((step) => (
              <li key={step.url}>
                <code>{step.url}</code> — {step.ok ? '' : 'not available: '}
                {step.summary}
              </li>
            ))}
          </ul>
        </details>

        <Textarea
          aria-label="Message to the agent"
          value={text}
          rows={3}
          onChange={(_, data) => setText(data.value.slice(0, 4000))}
          style={{ width: '100%' }}
        />
        <div className="env-row">
          <Button
            appearance="primary"
            disabled={busy || !text.trim()}
            onClick={() => void run('send')}
          >
            Send
          </Button>
          <Button disabled={busy || !text.trim()} onClick={() => void run('stream')}>
            Send and stream
          </Button>
          <Button disabled={busy || !live || !entries.length} onClick={() => void run('get')}>
            Get task
          </Button>
          <Button disabled={busy || !live || !entries.length} onClick={() => void run('cancel')}>
            Cancel task
          </Button>
          {paused && questions.length === 0 ? (
            <Button disabled={busy || !text.trim()} onClick={() => void run('send', true)}>
              Reply to the paused task
            </Button>
          ) : null}
          <Button appearance="subtle" disabled={!entries.length} onClick={() => setEntries([])}>
            Clear
          </Button>
        </div>
        {questions.map((asked, index) => (
          <A2aPrompt
            key={`${entries.length}-${index}`}
            asked={asked}
            busy={busy}
            onAnswer={(data) => void run('send', true, data)}
          />
        ))}
        <SavedCalls
          surface="a2a"
          current={() => ({ url, version, text })}
          onLoad={(data) => {
            setUrl(String(data.url));
            setVersion(data.version === '0.3' ? '0.3' : '1.0');
            setText(String(data.text ?? ''));
          }}
        />
        <p role="status">
          {problem ||
            (busy
              ? 'Waiting for the agent…'
              : paused
                ? last.state === 'auth-required'
                  ? 'The task is waiting for you to sign in or grant access.'
                  : 'The task is waiting for your answer.'
                : '')}
        </p>

        {entries.length > 0 ? (
          <>
            <h2>Timeline</h2>
            <UntrustedNotice content={entries.map((entry) => entry.text)} />
            <ol className="a2a-timeline">
              {entries.map((entry, index) => (
                <li key={index}>
                  <code>+{entry.atMs} ms</code> <strong>{entry.kind}</strong> {entry.state}
                  {entry.text ? <p>{entry.text}</p> : null}
                  <details>
                    <summary>Raw event</summary>
                    <pre>{JSON.stringify(entry.raw, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </div>
  );
}
