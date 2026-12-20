import { useState } from 'react';
import { defaultPlaygroundMode } from '@/lib/mode';
import { AuthContextBar } from '@/components/AuthContextBar';
import { Button, Checkbox, Field, Textarea } from '@fluentui/react-components';
import {
  ColumnTriple20Regular,
  DocumentBulletList20Regular,
  Play20Regular,
} from '@fluentui/react-icons';
import { newId, redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { navigate } from '@/app/routes';
import { ModeSegmentedControl } from '@/components/ModeSegmentedControl';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { session } from '@/features/mcp/session-store';
import { buildA2aCall, currentLocation, demoA2aEvents } from '@/lib/a2a';
import { readAnswer, sourceOverlap, type SurfaceAnswer } from '@/lib/compare';
import { invokeDemoTool } from '@/lib/demo';
import { desktop, toApiError } from '@/lib/ipc';
import { authFor, isDesktop, profilesFor } from '@/lib/profile-auth';
import { DEFAULT_RETRIEVAL_DRAFT, retrievalPayload, runSyntheticRetrieval } from '@/lib/retrieval';
import { DEFAULT_SEARCH_DRAFT, runSyntheticCopilotSearch } from '@/lib/copilot-search';

const SURFACES = [
  { id: 'ask', name: 'Work IQ MCP ask' },
  { id: 'retrieve', name: 'Work IQ MCP retrieve' },
  { id: 'rest', name: 'Work IQ REST chat' },
  { id: 'a2a', name: 'A2A message' },
  { id: 'graph', name: 'Graph Retrieval API' },
  { id: 'search', name: 'Graph Copilot Search (beta)' },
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
  const [mode, setMode] = useState<'demo' | 'live'>(defaultPlaygroundMode);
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
      case 'search':
        return (await runSyntheticCopilotSearch({ ...DEFAULT_SEARCH_DRAFT, query: question }))
          .result;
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
    if (id === 'search') {
      if (!graph) throw new Error('Add a Microsoft Graph profile in Connections.');
      return (
        await desktop.copilotSearchRun({
          auth: authFor(graph),
          query: question,
          pageSize: 10,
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
      <div className="page-inner retrieval-page">
        <header className="page-header">
          <div>
            <h1>Compare surfaces</h1>
            <p className="page-subtitle">
              One question, several APIs. Their replies are different kinds of thing; compare
              sources and behavior rather than wording.
            </p>
          </div>
          <div className="page-header__actions">
            <Button
              appearance="secondary"
              icon={<DocumentBulletList20Regular />}
              onClick={() => navigate('protocol-contracts')}
            >
              Protocol contracts
            </Button>
          </div>
        </header>

        <AuthContextBar requiredApi="any" />

        <div className="workbench-surface">
          <div className="compare-composer">
            <div className="workbench-toolbar">
              <ModeSegmentedControl
                mode={mode}
                onChange={setMode}
                desktopAvailable={isDesktop()}
                liveLabel="Live (desktop app)"
                ariaLabel="Comparison execution mode"
              />
              <span className="field-help">
                {chosen.length} of {SURFACES.length} surfaces selected
              </span>
            </div>

            <div className="workbench-field">
              <span className="field-label">Surfaces to query</span>
              <div className="compare-surface-checks" role="group" aria-label="Surfaces to query">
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
            </div>

            <Field
              label="Question"
              hint={`${question.length} / 1,500 characters. Each selected surface runs sequentially so live approval dialogs never overlap.`}
            >
              <Textarea
                aria-label="Question"
                placeholder="Ask one question to compare responses and source links across the selected surfaces…"
                value={question}
                rows={3}
                onChange={(_, data) => setQuestion(data.value.slice(0, 1500))}
                style={{ width: '100%' }}
              />
            </Field>

            <div className="workbench-actions">
              <Button
                appearance="primary"
                icon={<Play20Regular />}
                disabled={Boolean(busy) || !question.trim() || chosen.length === 0}
                onClick={() => void run()}
              >
                Compare
              </Button>
              <p className="workbench-status" role="status">
                {busy ? `Asking ${busy}…` : ''}
              </p>
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="workbench-surface" style={{ marginTop: 16 }}>
            <div className="workbench-empty">
              <span className="workbench-empty__icon" aria-hidden="true">
                <ColumnTriple20Regular />
              </span>
              <h2 className="workbench-empty__title">No comparison run yet</h2>
              <p className="workbench-empty__body">
                Select two or more surfaces above, enter a question, and choose{' '}
                <strong>Compare</strong> to inspect extracted text, latency, and shared vs.
                surface-only links side by side.
              </p>
            </div>
          </div>
        ) : (
          <div className="compare-results-grid">
            {rows.map((row) => (
              <section key={row.id} aria-label={row.name} className="compare-answer">
                <div className="compare-answer__head">
                  <h2>{row.name}</h2>
                  <span className="compare-answer__latency">{row.ms} ms</span>
                </div>
                {row.error ? <p className="inline-error">{row.error}</p> : null}
                {row.answer ? (
                  <>
                    <UntrustedNotice content={row.answer.text} />
                    <p className="compare-answer__text">
                      {row.answer.text || 'No text in the reply.'}
                    </p>
                    <p className="field-help">{row.answer.urls.length} source links</p>
                  </>
                ) : null}
              </section>
            ))}
          </div>
        )}

        {rows.length > 1 ? (
          <section aria-label="Sources" className="compare-sources">
            <h2>Sources</h2>
            <p className="field-help">{overlap.shared.length} returned by more than one surface.</p>
            {overlap.shared.length > 0 ? (
              <ul>
                {overlap.shared.map((url) => (
                  <li key={url}>
                    <code>{url}</code>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="workbench-disclosures">
              {overlap.only.map((entry) => (
                <details key={entry.name} className="page-extra">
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
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
