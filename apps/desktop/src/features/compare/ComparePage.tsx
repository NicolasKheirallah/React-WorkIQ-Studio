import { useState } from 'react';
import { Button, Checkbox, Textarea } from '@fluentui/react-components';
import { newId, redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { session } from '@/features/mcp/session-store';
import { buildA2aCall, currentLocation, demoA2aEvents } from '@/lib/a2a';
import { readAnswer, sourceOverlap, type SurfaceAnswer } from '@/lib/compare';
import { invokeDemoTool } from '@/lib/demo';
import { desktop, toApiError } from '@/lib/ipc';
import { authFor, isDesktop, profilesFor } from '@/lib/profile-auth';
import { DEFAULT_RETRIEVAL_DRAFT, retrievalPayload, runSyntheticRetrieval } from '@/lib/retrieval';

const SURFACES = [
  { id: 'ask', name: 'Work IQ MCP ask' },
  { id: 'retrieve', name: 'Work IQ MCP retrieve' },
  { id: 'rest', name: 'Work IQ REST chat' },
  { id: 'a2a', name: 'A2A message' },
  { id: 'graph', name: 'Graph Retrieval API' },
] as const;
type SurfaceId = (typeof SURFACES)[number]['id'];

interface Row {
  id: SurfaceId;
  name: string;
  ms: number;
  answer?: SurfaceAnswer;
  error?: string;
}

export function ComparePage() {
  const profiles = useAppStore((state) => state.profiles);
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [question, setQuestion] = useState('');
  const [chosen, setChosen] = useState<SurfaceId[]>(['ask', 'retrieve', 'graph']);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState('');
  const workiq = profilesFor(profiles, 'workiq')[0];
  const graph = profilesFor(profiles, 'graph')[0];

  const demo = async (id: SurfaceId): Promise<unknown> => {
    switch (id) {
      case 'ask':
        return invokeDemoTool('ask', { question });
      case 'retrieve':
        return invokeDemoTool('retrieve', { query: question });
      case 'graph':
        return (
          await runSyntheticRetrieval(
            { ...DEFAULT_RETRIEVAL_DRAFT, queryString: question },
            { apiVersion: 'v1.0', includeThumbnails: false },
          )
        ).result;
      case 'a2a':
        return demoA2aEvents(question);
      case 'rest':
        return { messages: [{ text: `Synthetic REST chat answer to: ${question}` }] };
    }
  };

  const live = async (id: SurfaceId): Promise<unknown> => {
    if (id === 'ask' || id === 'retrieve') {
      const connection = session.saved?.connection;
      if (!connection?.sessionId)
        throw new Error('Connect to Work IQ in the MCP Playground first.');
      const response = await desktop.mcpCallTool({
        sessionId: connection.sessionId,
        requestId: newId('call'),
        name: id,
        arguments: id === 'ask' ? { question } : { query: question },
        timeoutMs: 60_000,
      });
      return response.result;
    }
    if (id === 'graph') {
      if (!graph) throw new Error('Add a Microsoft Graph profile in Connections.');
      return (
        await desktop.copilotRetrievalRun({
          ...retrievalPayload({ ...DEFAULT_RETRIEVAL_DRAFT, queryString: question }),
          auth: authFor(graph),
          apiVersion: 'v1.0',
          includeThumbnails: false,
        })
      ).result;
    }
    if (!workiq) throw new Error('Add a Work IQ profile with WorkIQAgent.Ask in Connections.');
    const auth = authFor(workiq);
    if (id === 'a2a') {
      const call = buildA2aCall('1.0', 'send', {
        text: question,
        messageId: newId('msg'),
        location: currentLocation(),
      });
      return (
        await desktop.a2aSend(
          { url: 'https://workiq.svc.cloud.microsoft/a2a/', version: '1.0', ...call, auth },
          () => undefined,
        )
      ).events;
    }
    const created = await desktop.workiqRestCreate({ auth, version: 'production' });
    const conversationId = created.result.id;
    if (typeof conversationId !== 'string') throw new Error('No conversation was created.');
    return (
      await desktop.workiqRestTurn({
        auth,
        version: 'production',
        conversationId,
        message: question,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        fileUris: [],
        webEnabled: false,
        additionalContext: [],
      })
    ).result;
  };

  const run = async () => {
    setRows([]);
    // One at a time: each live surface may show its own approval dialog.
    for (const surface of SURFACES.filter((entry) => chosen.includes(entry.id))) {
      setBusy(surface.name);
      const started = performance.now();
      let outcome: Pick<Row, 'answer' | 'error'>;
      try {
        const raw = await (mode === 'demo' ? demo : live)(surface.id);
        outcome = { answer: readAnswer(redactValue(raw)) };
      } catch (error) {
        outcome = { error: toApiError(error).message };
      }
      const row = { ...surface, ms: Math.round(performance.now() - started), ...outcome };
      setRows((all) => [...all, row]);
    }
    setBusy('');
  };

  const overlap = sourceOverlap(
    rows.flatMap((row) => (row.answer ? [{ name: row.name, urls: row.answer.urls }] : [])),
  );

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner">
        <header>
          <h1>Compare surfaces</h1>
          <p className="page-subtitle">
            One question, several APIs. Their replies are different kinds of thing; compare sources
            and behaviour rather than wording.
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
          {SURFACES.map((surface) => (
            <Checkbox
              key={surface.id}
              label={surface.name}
              checked={chosen.includes(surface.id)}
              onChange={(_, data) =>
                setChosen(
                  data.checked === true
                    ? [...chosen, surface.id]
                    : chosen.filter((id) => id !== surface.id),
                )
              }
            />
          ))}
        </div>
        <Textarea
          aria-label="Question"
          value={question}
          rows={3}
          onChange={(_, data) => setQuestion(data.value.slice(0, 1500))}
          style={{ width: '100%' }}
        />
        <Button
          appearance="primary"
          disabled={Boolean(busy) || !question.trim() || chosen.length === 0}
          onClick={() => void run()}
        >
          Compare
        </Button>
        <p role="status">{busy ? `Asking ${busy}…` : ''}</p>

        {rows.map((row) => (
          <section key={row.id} aria-label={row.name} className="compare-answer">
            <h2>
              {row.name} <small>{row.ms} ms</small>
            </h2>
            {row.error ? <p>{row.error}</p> : null}
            {row.answer ? (
              <>
                <UntrustedNotice content={row.answer.text} />
                <p className="compare-answer__text">{row.answer.text || 'No text in the reply.'}</p>
                <p className="field-help">{row.answer.urls.length} source links</p>
              </>
            ) : null}
          </section>
        ))}
        {rows.length > 1 ? (
          <section aria-label="Sources">
            <h2>Sources</h2>
            <p>{overlap.shared.length} returned by more than one surface.</p>
            <ul>
              {overlap.shared.map((url) => (
                <li key={url}>
                  <code>{url}</code>
                </li>
              ))}
            </ul>
            {overlap.only.map((entry) => (
              <details key={entry.name}>
                <summary>
                  Only {entry.name} ({entry.urls.length})
                </summary>
                <ul>
                  {entry.urls.map((url) => (
                    <li key={url}>
                      <code>{url}</code>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}
