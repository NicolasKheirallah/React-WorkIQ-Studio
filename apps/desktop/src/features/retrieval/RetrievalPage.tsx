import { useState } from 'react';
import { Button, Input, Textarea, ToggleButton } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  ChevronDown16Regular,
  Copy20Regular,
  DataUsage20Regular,
  Info20Regular,
  Open16Regular,
  Play20Regular,
  ShieldCheckmark20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { navigate } from '@/app/routes';
import { JsonView } from '@/components/JsonView';
import { copyText } from '@/lib/download';
import { desktop, isTauriRuntime, openExternalUrl, toApiError } from '@/lib/ipc';
import type { AuthRequest, CopilotRetrievalResult, RetrievalDataSource } from '@/lib/ipc-types';
import {
  DEFAULT_RETRIEVAL_DRAFT,
  MAX_FILTER_CHARS,
  MAX_RESULTS_LIMIT,
  QUERY_MAX_CHARS,
  RETRIEVAL_DATA_SOURCES,
  readRetrievalHits,
  requiredScopesForDataSource,
  retrievalDraftProblem,
  retrievalPayload,
  runSyntheticRetrieval,
  type RetrievalDraft,
  type RetrievalHitView,
} from '@/lib/retrieval';
import { ensureOidcScopes, profileCapabilities, shortScope } from '@/lib/scopes';
import { ScoreGauge } from '@/components/ScoreGauge';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RunMode = 'demo' | 'live';

interface RunError {
  message: string;
  code?: string;
  retryable?: boolean;
  details?: unknown;
}

interface RetrievalOutcome {
  mode: RunMode;
  query: string;
  dataSource: RetrievalDataSource;
  payload: ReturnType<typeof retrievalPayload>;
  result: CopilotRetrievalResult;
}

function readyGraphProfile(profile: ConnectionProfile): boolean {
  return (
    UUID_RE.test(profile.clientId.trim()) &&
    profile.tenant.trim().length > 0 &&
    profileCapabilities(profile.scopes).copilotRetrieval
  );
}

function buildAuthRequest(profile: ConnectionProfile): AuthRequest {
  return {
    profileId: profile.id,
    clientId: profile.clientId.trim(),
    tenant: profile.tenant.trim(),
    scopes: ensureOidcScopes(profile.scopes),
  };
}

function dataSourceLabel(id: RetrievalDataSource): string {
  return RETRIEVAL_DATA_SOURCES.find((source) => source.id === id)?.label ?? id;
}

function hitTitle(hit: RetrievalHitView): string {
  for (const wanted of ['title', 'filename', 'name']) {
    const match = Object.entries(hit.resourceMetadata).find(
      ([key]) => key.toLowerCase() === wanted,
    );
    if (match?.[1]) return match[1];
  }
  return (
    Object.values(hit.resourceMetadata).find(Boolean) ?? hit.webUrl ?? 'Untitled retrieval hit'
  );
}

export function RetrievalPage() {
  const profiles = useAppStore((state) => state.profiles);
  const addToast = useAppStore((state) => state.addToast);
  const [draft, setDraft] = useState<RetrievalDraft>(DEFAULT_RETRIEVAL_DRAFT);
  const [mode, setMode] = useState<RunMode>('demo');
  const [chosenProfileId, setChosenProfileId] = useState('');
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<RetrievalOutcome | null>(null);
  const [error, setError] = useState<RunError | null>(null);
  const [view, setView] = useState<'results' | 'raw'>('results');
  // On phones the live-result limits start as one short, expandable caption.
  // On desktop the full paragraph stays visible. The complete text is always
  // in the DOM inside the disclosure.
  const [limitsOpen, setLimitsOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : !window.matchMedia('(max-width: 600px)').matches,
  );

  const isDesktop = isTauriRuntime();
  const graphProfiles = profiles.filter(readyGraphProfile);
  const selectedProfile =
    graphProfiles.find((profile) => profile.id === chosenProfileId) ?? graphProfiles[0] ?? null;
  const problem = retrievalDraftProblem(draft);
  const queryLength = Array.from(draft.queryString.trim()).length;
  const queryOverLimit = queryLength > QUERY_MAX_CHARS;
  const requiredScopes = requiredScopesForDataSource(draft.dataSource);
  const grantedShortScopes = new Set((selectedProfile?.scopes ?? []).map(shortScope));
  const missingScopes =
    mode === 'live' && selectedProfile
      ? requiredScopes.filter((scope) => !grantedShortScopes.has(scope))
      : [];
  const liveBlocker =
    mode !== 'live'
      ? null
      : !isDesktop
        ? 'Live Microsoft Graph calls require the Work IQ Studio desktop app. The browser preview is limited to the offline synthetic demo.'
        : !selectedProfile
          ? 'No ready Microsoft Graph profile. Create one in Connections with a valid tenant, application (client) ID, and Files.Read.All + Sites.Read.All (or ExternalItem.Read.All for connectors).'
          : missingScopes.length > 0
            ? `The selected profile is missing ${missingScopes.join(', ')} for ${dataSourceLabel(draft.dataSource)}. Edit the profile in Connections to grant the required Graph scopes, then sign in again.`
            : null;
  const canRun = !running && !problem && !liveBlocker;

  const updateDraft = (patch: Partial<RetrievalDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const chooseDataSource = (next: RetrievalDataSource) => {
    // Connector connection IDs are only meaningful for externalItem; clearing them on a
    // switch avoids a surprising validation error from stale hidden input.
    updateDraft({
      dataSource: next,
      ...(next === 'externalItem' ? {} : { connectionIds: '' }),
    });
  };

  const chooseMode = (next: RunMode) => {
    if (next === 'live' && !isDesktop) return;
    setMode(next);
    setError(null);
  };

  const run = async () => {
    if (problem) {
      setError({ message: problem });
      return;
    }
    if (mode === 'live') {
      if (liveBlocker || !selectedProfile) {
        setError({ message: liveBlocker ?? 'Select a ready Microsoft Graph profile.' });
        return;
      }
    }
    const payload = retrievalPayload(draft);
    setRunning(true);
    setError(null);
    try {
      let result: CopilotRetrievalResult;
      if (mode === 'demo') {
        result = await runSyntheticRetrieval(draft);
      } else {
        result = await desktop.copilotRetrievalRun({
          ...payload,
          auth: buildAuthRequest(selectedProfile!),
        });
      }
      setOutcome({
        mode,
        query: payload.queryString,
        dataSource: payload.dataSource,
        payload,
        result,
      });
      setView('results');
    } catch (caught) {
      const api = toApiError(caught);
      setError({
        message: api.message,
        code: api.code,
        retryable: api.retryable,
        details: api.details,
      });
    } finally {
      setRunning(false);
    }
  };

  const copyResult = async () => {
    if (!outcome) return;
    const copied = await copyText(JSON.stringify(outcome.result.result, null, 2));
    addToast(
      copied
        ? { tone: 'success', title: 'Result JSON copied' }
        : { tone: 'warning', title: 'Could not copy', body: 'Use Raw JSON and copy manually.' },
    );
  };

  const loadExample = () => {
    setDraft(DEFAULT_RETRIEVAL_DRAFT);
    setError(null);
  };

  const reading = outcome ? readRetrievalHits(outcome.result.result) : null;

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner retrieval-page">
        <header className="page-header">
          <div>
            <h1>Copilot Retrieval Inspector</h1>
            <p className="page-subtitle">
              Inspect the Microsoft Graph Copilot Retrieval API’s grounding hits, extract text,
              similarity scores and returned metadata. This is not the Work IQ MCP{' '}
              <code>retrieve</code> tool and does not use a Work IQ token.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              icon={<ShieldCheckmark20Regular />}
              onClick={() => navigate('connections')}
            >
              Graph profiles
            </Button>
          </div>
        </header>

        <details
          className="callout callout--info retrieval-callout retrieval-limits"
          open={limitsOpen}
          onToggle={(event) => setLimitsOpen(event.currentTarget.open)}
        >
          <summary className="retrieval-limits__summary">
            <Info20Regular aria-hidden="true" />
            <span className="retrieval-limits__summary-long">
              Read this before using a live result.
            </span>
            <span className="retrieval-limits__summary-short">
              Synthetic demo — live-result limits
            </span>
            <ChevronDown16Regular className="retrieval-limits__chevron" aria-hidden="true" />
          </summary>
          <div className="retrieval-limits__body">
            The browser preview runs only the clearly labelled synthetic demo. The desktop path
            sends{' '}
            <code>
              POST https://graph.microsoft.com/
              <wbr />
              v1.0/
              <wbr />
              copilot/retrieval
            </code>{' '}
            from Rust with a Graph-resource profile and has not been verified against a live tenant
            in this build. One data source per request; at most 25 results; queries are limited to
            1,500 characters. Graph documents an approximate throughput of 200 requests per user per
            hour. No automatic retries are made.
          </div>
        </details>

        <div className="retrieval-layout">
          <section
            className="retrieval-panel retrieval-form"
            aria-labelledby="retrieval-request-heading"
          >
            <div className="retrieval-panel__head">
              <div>
                <h2 id="retrieval-request-heading">Retrieval request</h2>
                <p className="retrieval-panel__lede">
                  Ask for grounding evidence from one Microsoft Graph data source.
                </p>
              </div>
              <Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={loadExample}>
                Load example
              </Button>
            </div>

            <div className="retrieval-mode" role="group" aria-label="Run mode">
              <ToggleButton
                appearance="subtle"
                checked={mode === 'demo'}
                onClick={() => chooseMode('demo')}
              >
                Synthetic demo
              </ToggleButton>
              <ToggleButton
                appearance="subtle"
                checked={mode === 'live'}
                disabled={!isDesktop}
                title={
                  isDesktop
                    ? 'Send a real Microsoft Graph request from the desktop backend'
                    : 'Live Graph calls run only in the desktop app. The browser preview is offline.'
                }
                onClick={() => chooseMode('live')}
              >
                Live Graph (desktop)
              </ToggleButton>
            </div>
            <p className="field-help retrieval-mode-help">
              {mode === 'demo'
                ? 'Offline fixture data generated in the browser. Every source, name and score is synthetic; no network request is made.'
                : 'Uses the selected Microsoft Graph profile. The Rust backend obtains a Graph access token with the required scopes, calls only the fixed v1.0 retrieval endpoint, and never sends the token to the webview.'}
            </p>

            {problem ? (
              <div className="inline-error" role="alert">
                {problem}
              </div>
            ) : null}

            {mode === 'live' ? (
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="retrieval-profile">
                  Microsoft Graph profile
                </label>
                {graphProfiles.length > 0 ? (
                  <select
                    id="retrieval-profile"
                    className="native-select"
                    value={selectedProfile?.id ?? ''}
                    onChange={(event) => {
                      setChosenProfileId(event.target.value);
                      setError(null);
                    }}
                  >
                    {graphProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="inline-error" role="status">
                    No ready Graph profile exists. A Graph profile needs a valid tenant, application
                    (client) ID and <code>Files.Read.All</code> + <code>Sites.Read.All</code> (or{' '}
                    <code>ExternalItem.Read.All</code>). You can save profile metadata in the
                    browser preview; live sign-in and calls require desktop.
                  </p>
                )}
                {selectedProfile ? (
                  <p className="field-help">
                    {selectedProfile.name} · {selectedProfile.tenant}. Sign in from Connections
                    before the first live request. Required for this data source:{' '}
                    {requiredScopes.map((scope) => (
                      <code key={scope}>{scope} </code>
                    ))}
                  </p>
                ) : (
                  <p className="field-help">
                    Create a Graph profile in <a href="#/connections">Connections</a> (clear the
                    Work IQ scope, then select Graph scopes). Browser preview can save metadata;
                    live sign-in and calls require desktop.
                  </p>
                )}
              </div>
            ) : null}

            <div className="form-field retrieval-field">
              <label className="field-label" htmlFor="retrieval-query">
                Natural-language query
              </label>
              <Textarea
                id="retrieval-query"
                value={draft.queryString}
                rows={3}
                resize="vertical"
                aria-describedby="retrieval-query-help"
                aria-invalid={queryOverLimit ? true : undefined}
                onChange={(_, data) => updateDraft({ queryString: data.value })}
                placeholder="One sentence works best. Example: How do I request access to the design system?"
              />
              <p
                className={`field-help retrieval-query-count${queryOverLimit ? ' retrieval-query-count--over' : ''}`}
                id="retrieval-query-help"
              >
                {queryLength.toLocaleString()} / {QUERY_MAX_CHARS.toLocaleString()} characters.{' '}
                {queryOverLimit ? 'Shorten the query to run retrieval. ' : ''}Microsoft recommends
                one natural-language sentence. This is the question to retrieve grounding for, not a
                KQL filter; use the filter expression field below for scoping.
              </p>
            </div>

            <div className="retrieval-row">
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="retrieval-data-source">
                  Data source
                </label>
                <select
                  id="retrieval-data-source"
                  className="native-select"
                  value={draft.dataSource}
                  onChange={(event) => chooseDataSource(event.target.value as RetrievalDataSource)}
                >
                  {RETRIEVAL_DATA_SOURCES.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.label}
                    </option>
                  ))}
                </select>
                <p className="field-help">
                  {RETRIEVAL_DATA_SOURCES.find((source) => source.id === draft.dataSource)?.hint}{' '}
                  One source per request; results from different sources cannot be interleaved.{' '}
                  {requiredScopes.map((scope) => (
                    <code key={scope}>{scope} </code>
                  ))}
                </p>
              </div>
              <div className="form-field retrieval-field retrieval-field--narrow">
                <label className="field-label" htmlFor="retrieval-max">
                  Maximum results
                </label>
                <Input
                  id="retrieval-max"
                  type="number"
                  min={1}
                  max={MAX_RESULTS_LIMIT}
                  value={draft.maximumNumberOfResults}
                  onChange={(_, data) => updateDraft({ maximumNumberOfResults: data.value })}
                />
                <p className="field-help">
                  1–25. Sending 25 asks for the API maximum; fewer can conserve context.
                </p>
              </div>
            </div>

            <div className="form-field retrieval-field">
              <label className="field-label" htmlFor="retrieval-metadata">
                Resource metadata
              </label>
              <Input
                id="retrieval-metadata"
                value={draft.resourceMetadata}
                onChange={(_, data) => updateDraft({ resourceMetadata: data.value })}
                placeholder="title, author"
              />
              <p className="field-help">
                Comma-separated fields to request (for example <code>title</code>,{' '}
                <code>author</code>). Leave blank to request no metadata. At most 25 fields here;
                the backend repeats validation. Metadata is returned as a dictionary, not the whole
                item.
              </p>
            </div>

            <div className="form-field retrieval-field">
              <label className="field-label" htmlFor="retrieval-filter">
                Filter expression <span className="retrieval-optional">optional KQL</span>
              </label>
              <Input
                id="retrieval-filter"
                value={draft.filterExpression}
                onChange={(_, data) => updateDraft({ filterExpression: data.value })}
                placeholder='Path:"/sites/design" AND FileType:"docx"'
                spellCheck={false}
              />
              <p className="field-help">
                KQL scoping such as <code>Path</code>, <code>Title</code>, <code>FileType</code> or{' '}
                <code>LastModifiedTime</code>.{' '}
                <strong>
                  Microsoft documents that invalid KQL does not error the query — it runs without
                  scoping.
                </strong>{' '}
                This client only enforces a {MAX_FILTER_CHARS.toLocaleString()}
                -character local safety limit (not a documented Graph limit).
              </p>
            </div>

            {draft.dataSource === 'externalItem' ? (
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="retrieval-connections">
                  Connector connection IDs <span className="retrieval-optional">optional</span>
                </label>
                <Textarea
                  id="retrieval-connections"
                  value={draft.connectionIds}
                  rows={2}
                  onChange={(_, data) => updateDraft({ connectionIds: data.value })}
                  placeholder="ContosoITServiceNowKB, ContosoHRServiceNowKB"
                />
                <p className="field-help">
                  Comma- or newline-separated. Blank sends no <code>dataSourceConfiguration</code>,
                  so Graph may search all connectors your app can access. At most 50 IDs here. The
                  entries shown in this field are examples only.
                </p>
              </div>
            ) : null}

            {liveBlocker ? (
              <div className="callout callout--warning" role="status">
                <Warning20Regular aria-hidden="true" />
                <span>{liveBlocker}</span>
              </div>
            ) : null}
            {error ? (
              <div className="callout callout--warning" role="alert">
                <Warning20Regular aria-hidden="true" />
                <span>
                  <strong>{error.message}</strong>
                  {error.code ? (
                    <span className="retrieval-error-code">
                      {' '}
                      · {error.code}
                      {error.retryable ? ' · retryable after a pause' : ''}
                    </span>
                  ) : null}
                  {error.details ? (
                    <details className="retrieval-error-details">
                      <summary>Error details</summary>
                      <pre>{JSON.stringify(error.details, null, 2)}</pre>
                    </details>
                  ) : null}
                </span>
              </div>
            ) : null}

            <div className="retrieval-run-row">
              <Button
                appearance="primary"
                icon={<Play20Regular />}
                disabled={!canRun}
                onClick={() => void run()}
              >
                {running
                  ? 'Running retrieval…'
                  : mode === 'demo'
                    ? 'Run synthetic retrieval'
                    : 'Run live Graph request'}
              </Button>
              {outcome && !running ? (
                <span className="retrieval-last-run">
                  Last run:{' '}
                  {outcome.mode === 'demo' ? 'synthetic demo' : 'live path (unverified here)'} ·{' '}
                  {outcome.result.durationMs} ms
                </span>
              ) : null}
            </div>
            <p className="field-help">
              One explicit request per click; no automatic retries, no batching, no background
              activity. Results are kept in this page only for this alpha and are not written to
              Trace Inspector. Do not paste secrets or private tenant data into a shared export.
            </p>
          </section>

          <section
            className="retrieval-panel retrieval-results"
            aria-labelledby="retrieval-results-heading"
            aria-busy={running}
          >
            <div className="retrieval-panel__head">
              <div>
                <h2 id="retrieval-results-heading">Retrieval results</h2>
              </div>
              {outcome ? (
                <div className="retrieval-result-actions">
                  <div className="retrieval-view-switch" role="group" aria-label="Result view">
                    <ToggleButton
                      appearance="subtle"
                      checked={view === 'results'}
                      onClick={() => setView('results')}
                    >
                      Results
                    </ToggleButton>
                    <ToggleButton
                      appearance="subtle"
                      checked={view === 'raw'}
                      onClick={() => setView('raw')}
                    >
                      Raw JSON
                    </ToggleButton>
                  </div>
                  <Button
                    appearance="secondary"
                    icon={<Copy20Regular />}
                    onClick={() => void copyResult()}
                  >
                    Copy JSON
                  </Button>
                </div>
              ) : null}
            </div>

            {!outcome ? (
              <div className="retrieval-empty">
                <DataUsage20Regular aria-hidden="true" />
                <h3>No retrieval request yet</h3>
                <p>
                  The default query is a synthetic demo. Choose{' '}
                  <strong>Live Graph (desktop)</strong> to call Microsoft Graph with a
                  Graph-resource profile; the browser preview keeps that option disabled.
                </p>
              </div>
            ) : (
              <>
                <div className="retrieval-result-meta">
                  <span
                    className={`retrieval-badge ${
                      outcome.mode === 'demo'
                        ? 'retrieval-badge--synthetic'
                        : 'retrieval-badge--live'
                    }`}
                  >
                    {outcome.mode === 'demo'
                      ? 'SYNTHETIC DEMO — NOT MICROSOFT 365'
                      : 'MICROSOFT GRAPH v1.0 · LIVE PATH (UNVERIFIED IN THIS BUILD)'}
                  </span>
                  <span className="retrieval-meta-chip">HTTP {outcome.result.status}</span>
                  <span className="retrieval-meta-chip">{outcome.result.durationMs} ms</span>
                  <span className="retrieval-meta-chip">
                    {reading?.hits.length ?? 0} {reading?.hits.length === 1 ? 'hit' : 'hits'}
                  </span>
                </div>
                <div className="retrieval-request-summary">
                  <div>
                    <span>Query</span>
                    <p>{outcome.query}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>Data source</dt>
                      <dd>{dataSourceLabel(outcome.dataSource)}</dd>
                    </div>
                    <div>
                      <dt>Max results</dt>
                      <dd>{outcome.payload.maximumNumberOfResults}</dd>
                    </div>
                    {outcome.payload.resourceMetadata?.length ? (
                      <div>
                        <dt>Metadata</dt>
                        <dd>{outcome.payload.resourceMetadata.join(', ')}</dd>
                      </div>
                    ) : null}
                    {outcome.payload.filterExpression ? (
                      <div>
                        <dt>Filter</dt>
                        <dd>
                          <code>{outcome.payload.filterExpression}</code>
                        </dd>
                      </div>
                    ) : null}
                    {outcome.payload.connectionIds?.length ? (
                      <div>
                        <dt>Connector IDs</dt>
                        <dd>{outcome.payload.connectionIds.join(', ')}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>

                {view === 'raw' ? (
                  <div
                    className="retrieval-raw"
                    role="region"
                    aria-label="Raw retrieval response JSON"
                  >
                    <JsonView value={outcome.result.result} label="Raw retrieval response JSON" />
                  </div>
                ) : (
                  <>
                    {reading?.shapeWarning ? (
                      <div className="callout callout--warning" role="status">
                        <Warning20Regular aria-hidden="true" />
                        <span>{reading.shapeWarning}</span>
                      </div>
                    ) : null}

                    {reading && reading.hits.length === 0 && !reading.shapeWarning ? (
                      <div className="retrieval-empty retrieval-empty--compact">
                        <Info20Regular aria-hidden="true" />
                        <h3>No retrieval hits returned</h3>
                        <p>
                          Graph returned an empty <code>retrievalHits</code> array. That means no
                          relevant results for this query/data source — not that no content exists.
                          Try a single-sentence query, a broader filter (or none), or another data
                          source.
                        </p>
                      </div>
                    ) : null}

                    {reading?.hits.map((hit, index) => (
                      <article className="retrieval-hit" key={`${hit.webUrl ?? 'hit'}-${index}`}>
                        <header className="retrieval-hit__head">
                          <span className="retrieval-hit__rank" aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="retrieval-hit__title">
                            <h3>{hitTitle(hit)}</h3>
                            <div className="retrieval-hit__facts">
                              {hit.resourceType ? <span>{hit.resourceType}</span> : null}
                              {hit.sensitivityLabelDisplayName ? (
                                <span className="retrieval-label">
                                  {hit.sensitivityLabelDisplayName}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          {hit.webUrl ? (
                            <button
                              type="button"
                              className="retrieval-open"
                              onClick={() => openExternalUrl(hit.webUrl!)}
                              title={hit.webUrl}
                            >
                              Open source <Open16Regular aria-hidden="true" />
                            </button>
                          ) : null}
                        </header>

                        {hit.extracts.length > 0 ? (
                          <div className="retrieval-extracts">
                            {hit.extracts.map((extract, extractIndex) => (
                              <div className="retrieval-extract" key={extractIndex}>
                                <p>{extract.text}</p>
                                {extract.relevanceScore !== undefined ? (
                                  <span
                                    className="retrieval-score"
                                    title="relevanceScore is documented as a cosine similarity from 0 to 1. It is a relative similarity value, not a calibrated probability."
                                  >
                                    cosine similarity{' '}
                                    <strong>{extract.relevanceScore.toFixed(2)}</strong>
                                    <ScoreGauge value={extract.relevanceScore} />
                                  </span>
                                ) : (
                                  <span className="retrieval-score retrieval-score--missing">
                                    no relevanceScore returned
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="retrieval-hit__no-extract">
                            This hit contains no extract text.
                          </p>
                        )}

                        {Object.keys(hit.resourceMetadata).length > 0 ? (
                          <dl className="retrieval-hit__metadata">
                            {Object.entries(hit.resourceMetadata).map(([key, value]) => (
                              <div key={key}>
                                <dt>{key}</dt>
                                <dd>{value}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="retrieval-hit__no-extract">
                            No resource metadata returned (none requested or unavailable).
                          </p>
                        )}
                      </article>
                    ))}

                    {reading && reading.hits.length > 0 ? (
                      <p className="retrieval-citation-note">
                        <Info20Regular aria-hidden="true" />
                        <span>
                          Citation fields are exactly what this API returns: <code>webUrl</code>,
                          requested <code>resourceMetadata</code>, <code>sensitivityLabel</code> and
                          extract text. The reviewed Retrieval schema has no <code>citations</code>{' '}
                          or <code>attributions</code> object, so this inspector does not invent
                          one. Hits are unordered; scores are cosine similarity (0–1), not a
                          probability, and may be missing (especially for connector extracts).
                        </span>
                      </p>
                    ) : null}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
