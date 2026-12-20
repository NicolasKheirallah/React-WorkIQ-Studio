import { useState } from 'react';
import { Button, Input, Textarea } from '@fluentui/react-components';
import { Open16Regular, Search20Regular, Warning20Regular } from '@fluentui/react-icons';
import { JsonView } from '@/components/JsonView';
import { useLibraryStore } from '@/app/library-store';
import type { ConnectionProfile } from '@/app/store';
import {
  buildSearchPayload,
  DEFAULT_SEARCH_DRAFT,
  parseCopilotSearchResult,
  runSyntheticCopilotSearch,
  searchDraftProblem,
  type CopilotSearchDraft,
  type CopilotSearchParsed,
} from '@/lib/copilot-search';
import { desktop, openExternalUrl, toApiError } from '@/lib/ipc';
import { parseList } from '@/lib/retrieval';
import { ensureOidcScopes } from '@/lib/scopes';
import { createTraceRecord, traceSpan } from '@/lib/trace';

const SEARCH_ENDPOINT = 'https://graph.microsoft.com/beta/copilot/search';

export function CopilotSearchSection({
  mode,
  profile,
}: {
  mode: 'demo' | 'live';
  profile: ConnectionProfile | null;
}) {
  const addTrace = useLibraryStore((state) => state.addTrace);
  const [draft, setDraft] = useState<CopilotSearchDraft>(DEFAULT_SEARCH_DRAFT);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<CopilotSearchParsed | null>(null);
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const problem = searchDraftProblem(draft);

  const runSearch = async () => {
    if (running || problem) return;
    setRunning(true);
    setError(null);
    const payload = buildSearchPayload(draft);
    try {
      const response =
        mode === 'demo'
          ? await runSyntheticCopilotSearch(draft)
          : await desktop.copilotSearchRun({
              auth: {
                profileId: profile!.id,
                clientId: profile!.clientId,
                tenant: profile!.tenant,
                scopes: ensureOidcScopes(profile!.scopes),
              },
              query: draft.query.trim(),
              pageSize: Number(draft.pageSize),
              ...(draft.filterExpression.trim()
                ? { filterExpression: draft.filterExpression.trim() }
                : {}),
              ...(parseList(draft.resourceMetadataNames).length > 0
                ? { resourceMetadataNames: parseList(draft.resourceMetadataNames) }
                : {}),
            });
      const read = parseCopilotSearchResult(response.result);
      setParsed(read);
      setRaw(response.result);
      setDurationMs(response.durationMs);
      void addTrace(
        createTraceRecord({
          toolName: 'POST /beta/copilot/search',
          protocol: 'graph',
          surface: 'retrieval',
          operation: 'POST /beta/copilot/search',
          endpoint: SEARCH_ENDPOINT,
          provider: mode === 'demo' ? 'Synthetic demo' : 'Microsoft Graph',
          connectionLabel: mode === 'demo' ? 'Synthetic demo fixture' : (profile?.name ?? 'Graph'),
          synthetic: mode === 'demo',
          requestArguments: payload,
          responseStatus: 'success',
          result: response.result,
          includeResponseBody: true,
          redactEmails: false,
          durationMs: response.durationMs,
          spans: [traceSpan('Copilot Search API (beta)', 0, response.durationMs, 'transport')],
        }),
      );
    } catch (err) {
      const apiErr = toApiError(err);
      setError(apiErr.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section
      className="retrieval-panel"
      aria-labelledby="copilot-search-heading"
      style={{ marginTop: 20 }}
    >
      <div className="workiq-panel__head">
        <div>
          <h2 id="copilot-search-heading">Copilot Search API (Graph beta preview)</h2>
          <p className="field-help">
            <code>POST /beta/copilot/search</code> — hybrid semantic &amp; lexical search over
            OneDrive for work or school (up to 100 hits per page, 200 requests/user/hour). Requires{' '}
            <code>Files.Read.All</code> + <code>Sites.Read.All</code> and a Microsoft 365 Copilot
            license.
          </p>
        </div>
        <span className="workiq-meta-pill">beta · hybrid search</span>
      </div>

      <div className="form-field retrieval-field">
        <label className="field-label" htmlFor="copilot-search-query">
          Search query
        </label>
        <Textarea
          id="copilot-search-query"
          value={draft.query}
          rows={2}
          onChange={(_, data) => setDraft((c) => ({ ...c, query: data.value }))}
          placeholder="Natural-language or keyword query (up to 1,500 chars)"
        />
      </div>

      <div className="chat-composer__grid">
        <div className="form-field retrieval-field">
          <label className="field-label" htmlFor="copilot-search-pagesize">
            pageSize <span className="retrieval-optional">1–100</span>
          </label>
          <Input
            id="copilot-search-pagesize"
            value={draft.pageSize}
            onChange={(_, data) => setDraft((c) => ({ ...c, pageSize: data.value }))}
          />
        </div>
        <div className="form-field retrieval-field">
          <label className="field-label" htmlFor="copilot-search-meta">
            resourceMetadataNames <span className="retrieval-optional">comma-separated</span>
          </label>
          <Input
            id="copilot-search-meta"
            value={draft.resourceMetadataNames}
            onChange={(_, data) => setDraft((c) => ({ ...c, resourceMetadataNames: data.value }))}
            placeholder="title, author"
          />
        </div>
      </div>

      <div className="form-field retrieval-field">
        <label className="field-label" htmlFor="copilot-search-filter">
          OneDrive filterExpression <span className="retrieval-optional">optional KQL</span>
        </label>
        <Input
          id="copilot-search-filter"
          value={draft.filterExpression}
          onChange={(_, data) => setDraft((c) => ({ ...c, filterExpression: data.value }))}
          placeholder='path:"https://contoso-my.sharepoint.com/personal/user/Documents/Finance"'
          spellCheck={false}
        />
      </div>

      {problem ? <p className="inline-error">{problem}</p> : null}
      {error ? (
        <div className="callout callout--warning" role="alert">
          <Warning20Regular aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="env-row" style={{ marginTop: 8 }}>
        <Button
          appearance="primary"
          icon={<Search20Regular />}
          onClick={() => void runSearch()}
          disabled={running || Boolean(problem) || (mode === 'live' && !profile)}
        >
          {running ? 'Searching…' : 'Run Copilot Search'}
        </Button>
        {durationMs !== null ? (
          <span className="field-help">
            {parsed?.hits.length ?? 0} hits
            {parsed?.totalCount !== undefined ? ` of ${parsed.totalCount} total` : ''} ·{' '}
            {durationMs} ms
          </span>
        ) : null}
      </div>

      {parsed ? (
        <div style={{ marginTop: 12 }}>
          {parsed.shapeWarning ? (
            <div className="callout callout--warning">{parsed.shapeWarning}</div>
          ) : null}
          <ol className="workiq-sources" aria-label="Copilot Search hits">
            {parsed.hits.map((hit, idx) => (
              <li key={hit.webUrl ?? idx} className="workiq-source">
                <header className="workiq-source__head">
                  <span className="workiq-source__rank">{String(idx + 1).padStart(2, '0')}</span>
                  <div className="workiq-source__title">
                    <h3>{hit.resourceMetadata.title ?? hit.webUrl ?? `Hit ${idx + 1}`}</h3>
                    <div className="workiq-source__chips">
                      {hit.resourceType ? (
                        <span className="workiq-meta-pill">{hit.resourceType}</span>
                      ) : null}
                      {hit.resourceMetadata.author ? (
                        <span className="workiq-meta-pill">{hit.resourceMetadata.author}</span>
                      ) : null}
                    </div>
                  </div>
                  {hit.webUrl ? (
                    <button
                      type="button"
                      className="retrieval-open"
                      onClick={() => openExternalUrl(hit.webUrl!)}
                    >
                      Open <Open16Regular aria-hidden="true" />
                    </button>
                  ) : null}
                </header>
                {hit.preview ? <p>{hit.preview}</p> : null}
              </li>
            ))}
          </ol>
          {raw ? (
            <details className="workiq-raw">
              <summary>Raw Copilot Search JSON</summary>
              <JsonView value={raw} label="Raw Copilot Search response" />
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
