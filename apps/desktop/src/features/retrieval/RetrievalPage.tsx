import { useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  Select,
  Textarea,
  ToggleButton,
  Tooltip,
} from '@fluentui/react-components';
import {
  Add16Regular,
  ArrowClockwise20Regular,
  ArrowDownload20Regular,
  ChevronDown16Regular,
  Copy20Regular,
  DataUsage20Regular,
  Dismiss16Regular,
  Info20Regular,
  Open16Regular,
  Play20Regular,
  ShieldCheckmark20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { newId } from '@workiq-studio/core';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { JsonView } from '@/components/JsonView';
import { ModeSegmentedControl } from '@/components/ModeSegmentedControl';
import { copyText, downloadText } from '@/lib/download';
import { desktop, isTauriRuntime, openExternalUrl, toApiError } from '@/lib/ipc';
import type {
  AuthRequest,
  CopilotRetrievalBatchItemResult,
  GraphApiVersion,
  RetrievalDataSource,
} from '@/lib/ipc-types';
import {
  DEFAULT_RETRIEVAL_DRAFT,
  MAX_FILTER_CHARS,
  MAX_RESULTS_LIMIT,
  QUERY_MAX_CHARS,
  RETRIEVAL_DATA_SOURCES,
  orderHits,
  readRetrievalHits,
  type HitOrder,
  retrievalHitTitle,
  requiredScopesForDataSource,
  retrievalDraftProblem,
  retrievalPayload,
  runSyntheticRetrieval,
  type RetrievalDraft,
  type RetrievalHitView,
} from '@/lib/retrieval';
import {
  bestHitScore,
  buildRetrievalJsonReport,
  buildRetrievalMarkdownReport,
  compareRetrievalHits,
  reportedUsageFields,
  type RetrievalRun,
  type RetrievalRunError,
  type RetrievalSlot,
} from '@/lib/retrieval-report';
import { createTraceRecord, roundMs, traceSpan } from '@/lib/trace';
import { ensureOidcScopes, profileCapabilities, shortScope } from '@/lib/scopes';
import { ScoreGauge } from '@/components/ScoreGauge';
import { KqlAssist } from './KqlAssist';
import { UntrustedNotice } from '@/components/UntrustedNotice';
import { queryHints } from '@/lib/retrieval-insights';
import { ErrorExplanations } from '@/components/ErrorExplanations';
import { SavedCalls } from '@/components/SavedCalls';
import { HitSummary } from './HitSummary';
import { EvaluationPanel } from './EvaluationPanel';
import { CopilotSearchSection } from './CopilotSearchSection';
import { RetrievalBatchMatrix } from './RetrievalBatchMatrix';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RunMode = 'demo' | 'live';
type ResultView = 'results' | 'raw' | 'compare';

// Kept outside the component so the React purity lint can see that clocks are only read
// from the click handler's async run, never while rendering.
function nowMs(): number {
  return performance.now();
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function detailValue(details: unknown, key: string): string | number | undefined {
  if (!isPlainRecord(details)) return undefined;
  const value = details[key];
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

function errorFromCaught(caught: unknown): RetrievalRunError {
  const api = toApiError(caught);
  const status = detailValue(api.details, 'status');
  const requestId = detailValue(api.details, 'requestId');
  return {
    message: api.message,
    code: api.code,
    ...(api.retryable !== undefined ? { retryable: api.retryable } : {}),
    ...(api.details !== undefined ? { details: api.details } : {}),
    ...(typeof status === 'number' ? { status } : {}),
    ...(typeof requestId === 'string' ? { requestId } : {}),
  };
}

function batchItemError(item: CopilotRetrievalBatchItemResult): RetrievalRunError {
  const errorRecord =
    isPlainRecord(item.body) && isPlainRecord(item.body.error) ? item.body.error : null;
  const graphCode =
    errorRecord && typeof errorRecord.code === 'string'
      ? errorRecord.code
      : 'graph_batch_item_error';
  const graphMessage =
    errorRecord && typeof errorRecord.message === 'string'
      ? errorRecord.message
      : `The batch subrequest returned HTTP ${item.status}. No automatic retry was made.`;
  return {
    message: `${graphMessage} (HTTP ${item.status})`,
    code: graphCode,
    status: item.status,
    ...(item.requestId ? { requestId: item.requestId } : {}),
    details: item.body,
  };
}

function runBadgeText(run: RetrievalRun): string {
  return run.mode === 'demo'
    ? 'SYNTHETIC DEMO — NOT MICROSOFT 365'
    : `MICROSOFT GRAPH ${run.apiVersion === 'beta' ? 'beta (PREVIEW)' : 'v1.0'} · LIVE PATH (UNVERIFIED IN THIS BUILD)`;
}

function highestScore(run: RetrievalRun): number | undefined {
  if (!run.result) return undefined;
  const scores = readRetrievalHits(run.result.result)
    .hits.map(bestHitScore)
    .filter((value): value is number => value !== undefined);
  return scores.length > 0 ? Math.max(...scores) : undefined;
}

function RetrievalHitCard({ hit, index }: { hit: RetrievalHitView; index: number }) {
  return (
    <article className="retrieval-hit">
      <header className="retrieval-hit__head">
        <span className="retrieval-hit__rank" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="retrieval-hit__title">
          <h3>{retrievalHitTitle(hit)}</h3>
          <div className="retrieval-hit__facts">
            {hit.resourceType ? <span>{hit.resourceType}</span> : null}
            {hit.sensitivityLabelDisplayName ? (
              <span className="retrieval-label">{hit.sensitivityLabelDisplayName}</span>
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
              <div className="retrieval-extract__meta">
                {extract.relevanceScore !== undefined ? (
                  <span
                    className="retrieval-score"
                    title="relevanceScore is documented as a cosine similarity from 0 to 1. It is a relative similarity value, not a calibrated probability."
                  >
                    cosine similarity <strong>{extract.relevanceScore.toFixed(2)}</strong>
                    <ScoreGauge value={extract.relevanceScore} />
                  </span>
                ) : (
                  <span className="retrieval-score retrieval-score--missing">
                    no relevanceScore returned
                  </span>
                )}
                {extract.pageNumbers?.length ? (
                  <span className="retrieval-page-chip">
                    page{extract.pageNumbers.length === 1 ? '' : 's'}{' '}
                    {extract.pageNumbers.join(', ')}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="retrieval-hit__no-extract">This hit contains no extract text.</p>
      )}

      {hit.thumbnails?.length ? (
        <div className="retrieval-thumbnails" aria-label="Retrieval page thumbnails">
          {hit.thumbnails.map((thumbnail, thumbnailIndex) => (
            <figure className="retrieval-thumbnail" key={thumbnailIndex}>
              <img
                src={thumbnail.dataUrl}
                alt={`Untrusted retrieval thumbnail${thumbnail.pageNumber ? ` for page ${thumbnail.pageNumber}` : ''}`}
                loading="lazy"
              />
              <figcaption>
                {thumbnail.pageNumber ? `Page ${thumbnail.pageNumber} · ` : ''}
                {thumbnail.mediaType} · server-supplied image
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}
      {hit.thumbnailWarnings?.map((warning) => (
        <p className="retrieval-thumbnail-warning" role="status" key={warning}>
          {warning}
        </p>
      ))}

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
  );
}

function RunResults({ run }: { run: RetrievalRun }) {
  const [order, setOrder] = useState<HitOrder>('returned');
  const result = run.result;
  const reading = result ? readRetrievalHits(result.result) : null;
  const usage = reportedUsageFields(result?.result);
  const payload = run.payload;
  const latencyLabel = run.latencyScope === 'batch' ? 'whole batch' : 'single request';

  return (
    <>
      <div className="retrieval-result-meta">
        <span
          className={`retrieval-badge ${
            run.mode === 'demo' ? 'retrieval-badge--synthetic' : 'retrieval-badge--live'
          }`}
        >
          {runBadgeText(run)}
        </span>
        {result ? <span className="retrieval-meta-chip">HTTP {result.status}</span> : null}
        <span className="retrieval-meta-chip">
          {run.durationMs} ms{run.latencyScope === 'batch' ? ' whole batch' : ''}
        </span>
        {reading ? (
          <span className="retrieval-meta-chip">
            {reading.hits.length} {reading.hits.length === 1 ? 'hit' : 'hits'}
          </span>
        ) : null}
        <span className="retrieval-meta-chip">
          {run.apiVersion === 'beta' ? 'Graph beta (preview)' : 'Graph v1.0'}
        </span>
        {run.includeThumbnails ? (
          <span className="retrieval-meta-chip">Thumbnails requested</span>
        ) : null}
      </div>

      <div className="retrieval-request-summary">
        <div>
          <span>Query</span>
          <p>{payload.queryString}</p>
        </div>
        <dl>
          <div>
            <dt>Data source</dt>
            <dd>{dataSourceLabel(payload.dataSource)}</dd>
          </div>
          <div>
            <dt>API surface</dt>
            <dd>{run.apiVersion === 'beta' ? 'Microsoft Graph beta' : 'Microsoft Graph v1.0'}</dd>
          </div>
          {payload.maximumNumberOfResults !== undefined ? (
            <div>
              <dt>Max results</dt>
              <dd>{payload.maximumNumberOfResults}</dd>
            </div>
          ) : null}
          {payload.resourceMetadata?.length ? (
            <div>
              <dt>Metadata</dt>
              <dd>{payload.resourceMetadata.join(', ')}</dd>
            </div>
          ) : null}
          {payload.filterExpression ? (
            <div>
              <dt>Filter</dt>
              <dd>
                <code>{payload.filterExpression}</code>
              </dd>
            </div>
          ) : null}
          {payload.connectionIds?.length ? (
            <div>
              <dt>Connector IDs</dt>
              <dd>{payload.connectionIds.join(', ')}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className="retrieval-telemetry" aria-label="Latency and reported usage">
        <div className="retrieval-telemetry__item">
          <span className="retrieval-telemetry__label">Client-observed latency</span>
          <strong>{run.durationMs} ms</strong>
          <span className="retrieval-telemetry__note">
            {run.latencyScope === 'batch'
              ? 'Whole $batch latency. Graph did not expose per-query timing.'
              : 'One request round trip.'}
          </span>
        </div>
        <div className="retrieval-telemetry__item">
          <span className="retrieval-telemetry__label">Reported usage and cost</span>
          {usage.length > 0 ? (
            <dl className="retrieval-usage">
              {usage.map((field) => (
                <div key={field.path}>
                  <dt>{field.path}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="retrieval-telemetry__note">
              Not reported in this response. Studio does not estimate cost.
            </span>
          )}
        </div>
      </div>

      {run.error ? (
        <div className="callout callout--warning" role="alert">
          <Warning20Regular aria-hidden="true" />
          <span>
            <strong>{run.error.message}</strong>
            <ErrorExplanations
              text={`${run.error.code ?? ''} ${run.error.status ?? ''} ${run.error.message}`}
            />
            {run.error.code ? (
              <span className="retrieval-error-code">
                {' '}
                · {run.error.code}
                {run.error.retryable ? ' · retryable after a pause' : ''}
                {run.error.status ? ` · HTTP ${run.error.status}` : ''}
              </span>
            ) : null}
            {run.error.details !== undefined ? (
              <details className="retrieval-error-details">
                <summary>Error details</summary>
                <pre>{JSON.stringify(run.error.details, null, 2)}</pre>
              </details>
            ) : null}
          </span>
        </div>
      ) : null}

      {!result ? null : (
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
                Graph returned an empty <code>retrievalHits</code> array. That means no relevant
                results for this query/data source — not that no content exists. Try a
                single-sentence query, a broader filter (or none), or another data source.
              </p>
            </div>
          ) : null}

          {reading ? <UntrustedNotice content={reading.hits} /> : null}
          {reading ? <HitSummary hits={reading.hits} /> : null}

          {reading && reading.hits.length > 1 ? (
            <label className="field-help">
              Order hits{' '}
              <select
                className="native-select native-select--compact"
                value={order}
                onChange={(event) => setOrder(event.target.value as HitOrder)}
              >
                <option value="returned">As returned</option>
                <option value="score">Highest score first</option>
                <option value="address">By address</option>
              </select>
            </label>
          ) : null}

          {orderHits(reading?.hits ?? [], order).map(({ hit, index }) => (
            <RetrievalHitCard key={`${hit.webUrl ?? 'hit'}-${index}`} hit={hit} index={index} />
          ))}

          {reading && reading.hits.length > 0 ? (
            <p className="retrieval-citation-note">
              <Info20Regular aria-hidden="true" />
              <span>
                Citation fields are exactly what this API returns: <code>webUrl</code>, requested{' '}
                <code>resourceMetadata</code>, <code>sensitivityLabel</code> and extract text. The
                reviewed Retrieval schema has no <code>citations</code> or <code>attributions</code>{' '}
                object, so this inspector does not invent one. Hits are unordered; scores are cosine
                similarity (0–1), not a probability, and may be missing (especially for connector
                extracts). {latencyLabel} latency is shown above; cost appears only when the
                response reports usage.
              </span>
            </p>
          ) : null}
        </>
      )}
    </>
  );
}

function formatScore(value: number | undefined): string {
  return value === undefined ? '—' : value.toFixed(2);
}

function formatDelta(value: number | undefined): string {
  if (value === undefined) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

function comparisonStatusLabel(status: 'shared' | 'only-a' | 'only-b'): string {
  return status === 'shared' ? 'Shared' : status === 'only-a' ? 'Only A' : 'Only B';
}

function comparisonMovement(row: { rankMovement?: number; status: string }): string {
  if (row.status !== 'shared' || row.rankMovement === undefined) return '—';
  if (row.rankMovement === 0) return 'same rank';
  return row.rankMovement > 0 ? `up ${row.rankMovement}` : `down ${Math.abs(row.rankMovement)}`;
}

function ComparisonPanel({ runs }: { runs: RetrievalRun[] }) {
  const a = runs.find((run) => run.slot === 'A');
  const b = runs.find((run) => run.slot === 'B');
  if (!a || !b) {
    return (
      <div className="retrieval-empty retrieval-empty--compact">
        <Info20Regular aria-hidden="true" />
        <p>Run requests A and B to compare their hits.</p>
      </div>
    );
  }
  const aRead = a.result ? readRetrievalHits(a.result.result) : null;
  const bRead = b.result ? readRetrievalHits(b.result.result) : null;
  const comparison = compareRetrievalHits(aRead?.hits ?? [], bRead?.hits ?? []);
  const bothSucceeded = Boolean(a.result && b.result);
  return (
    <div className="retrieval-comparison">
      <div className="retrieval-comparison-summary">
        {[a, b].map((run) => (
          <article className="retrieval-comparison-summary__item" key={run.id}>
            <span className="retrieval-comparison-summary__slot">Query {run.slot}</span>
            <p className="retrieval-comparison-summary__query">{run.payload.queryString}</p>
            <dl>
              <div>
                <dt>Data source</dt>
                <dd>{dataSourceLabel(run.payload.dataSource)}</dd>
              </div>
              <div>
                <dt>Hits</dt>
                <dd>
                  {run.result
                    ? ((run.slot === 'A' ? aRead?.hits.length : bRead?.hits.length) ?? 0)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Best score</dt>
                <dd>{formatScore(highestScore(run))}</dd>
              </div>
              <div>
                <dt>Latency</dt>
                <dd>
                  {run.durationMs} ms{run.latencyScope === 'batch' ? ' (batch)' : ''}
                </dd>
              </div>
            </dl>
            {run.error ? (
              <p className="retrieval-comparison-summary__error" role="alert">
                {run.error.message}
              </p>
            ) : null}
          </article>
        ))}
      </div>

      {bothSucceeded ? (
        <>
          <div className="retrieval-comparison-counts" aria-label="Hit diff summary">
            <span>
              <strong>{comparison.shared}</strong> shared
            </span>
            <span>
              <strong>{comparison.onlyA}</strong> only in A
            </span>
            <span>
              <strong>{comparison.onlyB}</strong> only in B
            </span>
            <span>{comparison.identicalOrder ? 'Same order' : 'Order differs'}</span>
          </div>

          {comparison.rows.length === 0 ? (
            <div className="retrieval-empty retrieval-empty--compact">
              <Info20Regular aria-hidden="true" />
              <h3>No hits to compare</h3>
              <p>Both responses contained zero retrieval hits.</p>
            </div>
          ) : (
            <div
              className="retrieval-comparison-scroll"
              role="region"
              aria-label="Side-by-side hit comparison"
              tabIndex={0}
            >
              <table className="retrieval-comparison-table">
                <caption>
                  Hit diff by normalized URL (title/extract fallback when no URL exists). Missing
                  scores are shown as a dash; Studio does not estimate them.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Presence</th>
                    <th scope="col">Hit</th>
                    <th scope="col">A rank</th>
                    <th scope="col">B rank</th>
                    <th scope="col">Movement</th>
                    <th scope="col">A score</th>
                    <th scope="col">B score</th>
                    <th scope="col">Δ score</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <span className={`retrieval-presence retrieval-presence--${row.status}`}>
                          {comparisonStatusLabel(row.status)}
                        </span>
                      </td>
                      <td className="retrieval-comparison-hit">
                        <strong>{row.title}</strong>
                        {row.webUrl ? <span>{row.webUrl}</span> : null}
                      </td>
                      <td>{row.aRank ?? '—'}</td>
                      <td>{row.bRank ?? '—'}</td>
                      <td>{comparisonMovement(row)}</td>
                      <td>{formatScore(row.aScore)}</td>
                      <td>{formatScore(row.bScore)}</td>
                      <td>{formatDelta(row.scoreDelta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="retrieval-citation-note">
            <Info20Regular aria-hidden="true" />
            <span>
              Rows are matched by normalized <code>webUrl</code>; a missing URL falls back to title
              and first-extract text. Rank movement compares each query&apos;s unsorted result array
              order. A positive Δ means query B returned a higher cosine similarity. Scores can be
              absent, and absent is not zero.
            </span>
          </p>
        </>
      ) : (
        <div className="callout callout--warning" role="status">
          <Warning20Regular aria-hidden="true" />
          <span>
            Both queries must succeed before their hits can be compared. Review each query&apos;s
            error above; no automatic retry was made.
          </span>
        </div>
      )}
    </div>
  );
}

export function RetrievalPage() {
  const profiles = useAppStore((state) => state.profiles);
  const addToast = useAppStore((state) => state.addToast);
  const addTrace = useLibraryStore((state) => state.addTrace);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);
  const [draft, setDraft] = useState<RetrievalDraft>(DEFAULT_RETRIEVAL_DRAFT);
  const [draftB, setDraftB] = useState<RetrievalDraft>(() => ({
    ...DEFAULT_RETRIEVAL_DRAFT,
    queryString: '',
  }));
  const [mode, setMode] = useState<RunMode>('demo');
  const chosenProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setChosenProfileId = (activeProfileId: string) => updateSettings({ activeProfileId });
  const [version, setVersion] = useState<GraphApiVersion>('v1.0');
  const [includeThumbnails, setIncludeThumbnails] = useState(false);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [running, setRunning] = useState(false);
  const [runs, setRuns] = useState<RetrievalRun[]>([]);
  const [error, setError] = useState<RetrievalRunError | null>(null);
  const [view, setView] = useState<ResultView>('results');
  const [activeSlot, setActiveSlot] = useState<RetrievalSlot>('A');
  // On phones the live-result limits start as one short, expandable caption.
  // Closed by default so the question leads the page. The summary line stays visible and
  // the complete text is always in the DOM inside the disclosure.
  const [limitsOpen, setLimitsOpen] = useState(false);

  const isDesktop = isTauriRuntime();
  const graphProfiles = profiles.filter(readyGraphProfile);
  const selectedProfile =
    graphProfiles.find((profile) => profile.id === chosenProfileId) ?? graphProfiles[0] ?? null;
  const problemA = retrievalDraftProblem(draft);
  const problemB = compareEnabled ? retrievalDraftProblem(draftB) : null;
  const problem = problemA ?? (problemB ? `Query B: ${problemB}` : null);
  const queryLength = Array.from(draft.queryString.trim()).length;
  const queryOverLimit = queryLength > QUERY_MAX_CHARS;
  const queryLengthB = Array.from(draftB.queryString.trim()).length;
  const queryOverLimitB = queryLengthB > QUERY_MAX_CHARS;
  const requiredScopes = requiredScopesForDataSource(draft.dataSource);
  const requiredScopesB = requiredScopesForDataSource(draftB.dataSource);
  const grantedShortScopes = new Set((selectedProfile?.scopes ?? []).map(shortScope));
  const blockerForDraft = (candidate: RetrievalDraft): string | null => {
    if (mode !== 'live') return null;
    if (!isDesktop) {
      return 'Live Microsoft Graph calls require the Work IQ Studio desktop app. The browser preview is limited to the offline synthetic demo.';
    }
    if (!selectedProfile) {
      return 'No ready Microsoft Graph profile. Create one in Connections with a valid tenant, application (client) ID, and Files.Read.All + Sites.Read.All (or ExternalItem.Read.All for connectors).';
    }
    const missing = requiredScopesForDataSource(candidate.dataSource).filter(
      (scope) => !grantedShortScopes.has(scope),
    );
    if (missing.length > 0) {
      return `The selected profile is missing ${missing.join(', ')} for ${dataSourceLabel(candidate.dataSource)}. Edit the profile in Connections to grant the required Graph scopes, then sign in again.`;
    }
    return null;
  };
  const liveBlockerA = blockerForDraft(draft);
  const liveBlockerB = compareEnabled ? blockerForDraft(draftB) : null;
  const liveBlocker = liveBlockerA ?? (liveBlockerB ? `Query B: ${liveBlockerB}` : null);
  const canRun = !running && !problem && !liveBlocker;
  const evaluationBlocked = running || liveBlockerA !== null;
  const hasComparison = runs.length > 1;
  const selectedRun = runs.find((run) => run.slot === activeSlot) ?? runs[0] ?? null;

  const updateDraft = (patch: Partial<RetrievalDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const updateDraftB = (patch: Partial<RetrievalDraft>) => {
    setDraftB((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const chooseDataSource = (next: RetrievalDataSource) => {
    // Connector connection IDs and containerTypeId are specific to their data sources.
    updateDraft({
      dataSource: next,
      ...(next === 'externalItem' ? {} : { connectionIds: '' }),
      ...(next === 'sharePointEmbedded' ? {} : { containerTypeId: '' }),
    });
  };

  const chooseDataSourceB = (next: RetrievalDataSource) => {
    updateDraftB({
      dataSource: next,
      ...(next === 'externalItem' ? {} : { connectionIds: '' }),
      ...(next === 'sharePointEmbedded' ? {} : { containerTypeId: '' }),
    });
  };

  const chooseMode = (next: RunMode) => {
    if (next === 'live' && !isDesktop) return;
    setMode(next);
    setError(null);
  };

  const toggleCompare = () => {
    const next = !compareEnabled;
    setCompareEnabled(next);
    setRuns([]);
    setView('results');
    setActiveSlot('A');
    setError(null);
    if (next && !draftB.queryString.trim()) {
      setDraftB({ ...DEFAULT_RETRIEVAL_DRAFT, queryString: '' });
    }
  };

  const recordTraces = (nextRuns: RetrievalRun[]) => {
    const settingsNow = useAppStore.getState().settings;
    const batch = nextRuns.length > 1;
    for (const item of nextRuns) {
      const apiLabel = item.apiVersion === 'beta' ? 'beta' : 'v1.0';
      const endpoint =
        item.mode === 'demo'
          ? undefined
          : `https://graph.microsoft.com/${apiLabel}/${batch ? '$batch' : 'copilot/retrieval'}`;
      const detail =
        item.mode === 'demo'
          ? 'local synthetic fixture; no network'
          : item.latencyScope === 'batch'
            ? 'Graph $batch returns only whole-batch latency; no per-item timing is exposed'
            : 'client → Microsoft Graph → client; server internals not observable';
      const trace = createTraceRecord({
        operation: batch
          ? `POST ${apiLabel}/$batch → copilot/retrieval (query ${item.slot})`
          : `POST ${apiLabel}/copilot/retrieval`,
        protocol: 'graph',
        surface: 'retrieval',
        provider:
          item.mode === 'demo'
            ? 'Copilot Retrieval · synthetic demo'
            : 'Microsoft Graph · Copilot Retrieval',
        connectionLabel:
          item.mode === 'demo'
            ? 'Offline synthetic demo'
            : `Graph profile · ${selectedProfile?.name ?? 'unknown'}`,
        synthetic: item.mode === 'demo',
        requestArguments: item.payload,
        endpoint,
        responseStatus: item.error ? 'error' : 'success',
        durationMs: item.durationMs,
        result: item.result?.result ?? item.error?.details,
        error: item.error?.message,
        includeResponseBody: settingsNow.persistResponseBodies,
        redactEmails: settingsNow.redactEmails,
        spans: [
          traceSpan(
            item.latencyScope === 'batch'
              ? 'Graph $batch round trip'
              : item.mode === 'demo'
                ? 'Simulated retrieval'
                : 'Graph retrieval round trip',
            0,
            item.durationMs,
            'transport',
            item.error ? 'error' : 'ok',
            detail,
          ),
        ],
      });
      void addTrace(trace);
    }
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
    const slots: RetrievalSlot[] = compareEnabled ? ['A', 'B'] : ['A'];
    const draftsToRun = compareEnabled ? [draft, draftB] : [draft];
    const payloads = draftsToRun.map((candidate) => retrievalPayload(candidate));
    const beta = version === 'beta';
    const wantThumbnails = beta && includeThumbnails;
    const started = nowMs();
    setRunning(true);
    setError(null);
    try {
      let nextRuns: RetrievalRun[];
      if (mode === 'demo') {
        const results = await Promise.all(
          draftsToRun.map((candidate) =>
            runSyntheticRetrieval(candidate, {
              apiVersion: version,
              includeThumbnails: wantThumbnails,
            }),
          ),
        );
        nextRuns = payloads.map((payload, index) => ({
          id: newId('run'),
          slot: slots[index]!,
          mode,
          payload,
          apiVersion: version,
          includeThumbnails: wantThumbnails,
          result: results[index]!,
          durationMs: results[index]!.durationMs,
          latencyScope: 'request' as const,
        }));
      } else if (compareEnabled) {
        const profile = selectedProfile;
        if (!profile) throw new Error('Select a ready Microsoft Graph profile.');
        const batch = await desktop.copilotRetrievalBatchRun({
          auth: buildAuthRequest(profile),
          apiVersion: version,
          includeThumbnails: wantThumbnails,
          requests: payloads,
        });
        nextRuns = payloads.map((payload, index) => {
          const slot = slots[index]!;
          const item =
            batch.responses.find((candidate) => candidate.id === String(index + 1)) ??
            batch.responses[index];
          if (!item) {
            return {
              id: newId('run'),
              slot,
              mode,
              payload,
              apiVersion: version,
              includeThumbnails: wantThumbnails,
              error: {
                message: 'Microsoft Graph returned no response for this $batch item.',
                code: 'graph_response_invalid',
              },
              durationMs: batch.durationMs,
              latencyScope: 'batch' as const,
            };
          }
          if (item.status >= 200 && item.status < 300 && isPlainRecord(item.body)) {
            return {
              id: newId('run'),
              slot,
              mode,
              payload,
              apiVersion: version,
              includeThumbnails: wantThumbnails,
              result: {
                result: item.body,
                durationMs: batch.durationMs,
                status: item.status,
              },
              durationMs: batch.durationMs,
              latencyScope: 'batch' as const,
            };
          }
          return {
            id: newId('run'),
            slot,
            mode,
            payload,
            apiVersion: version,
            includeThumbnails: wantThumbnails,
            error: batchItemError(item),
            durationMs: batch.durationMs,
            latencyScope: 'batch' as const,
          };
        });
      } else {
        const profile = selectedProfile;
        if (!profile) throw new Error('Select a ready Microsoft Graph profile.');
        const result = await desktop.copilotRetrievalRun({
          ...payloads[0]!,
          auth: buildAuthRequest(profile),
          apiVersion: version,
          includeThumbnails: wantThumbnails,
        });
        nextRuns = [
          {
            id: newId('run'),
            slot: 'A',
            mode,
            payload: payloads[0]!,
            apiVersion: version,
            includeThumbnails: wantThumbnails,
            result,
            durationMs: result.durationMs,
            latencyScope: 'request',
          },
        ];
      }
      setRuns(nextRuns);
      setActiveSlot('A');
      setView(nextRuns.length > 1 ? 'compare' : 'results');
      recordTraces(nextRuns);
    } catch (caught) {
      const failure = errorFromCaught(caught);
      const elapsed = roundMs(nowMs() - started);
      const nextRuns: RetrievalRun[] = payloads.map((payload, index) => ({
        id: newId('run'),
        slot: slots[index]!,
        mode,
        payload,
        apiVersion: version,
        includeThumbnails: wantThumbnails,
        error: failure,
        durationMs: elapsed,
        latencyScope: compareEnabled && mode === 'live' ? 'batch' : 'request',
      }));
      setRuns(nextRuns);
      setActiveSlot('A');
      setView(nextRuns.length > 1 ? 'compare' : 'results');
      recordTraces(nextRuns);
    } finally {
      setRunning(false);
    }
  };

  /** One call with the current settings and another query, for the evaluation panel. */
  const searchOnce = async (query: string) => {
    const invalid = retrievalDraftProblem({ ...draft, queryString: query });
    if (invalid) throw new Error(invalid);
    const payload = retrievalPayload({ ...draft, queryString: query });
    const base = { id: newId('run'), slot: 'A' as const, mode, payload, apiVersion: version };
    let result;
    if (mode === 'demo') {
      result = await runSyntheticRetrieval(
        { ...draft, queryString: query },
        { apiVersion: version, includeThumbnails: false },
      );
    } else {
      if (!selectedProfile) throw new Error('Select a ready Microsoft Graph profile.');
      result = await desktop.copilotRetrievalRun({
        ...payload,
        auth: buildAuthRequest(selectedProfile),
        apiVersion: version,
        includeThumbnails: false,
      });
    }
    recordTraces([
      {
        ...base,
        includeThumbnails: false,
        result,
        durationMs: result.durationMs,
        latencyScope: 'request',
      },
    ]);
    const { hits } = readRetrievalHits(result.result);
    return {
      urls: hits.flatMap((hit) => (hit.webUrl ? [hit.webUrl] : [])),
      durationMs: result.durationMs,
    };
  };

  const copyResult = async () => {
    if (runs.length === 0) return;
    const value =
      view === 'compare' && hasComparison
        ? buildRetrievalJsonReport(runs, { redactEmails })
        : (selectedRun?.result?.result ?? { error: selectedRun?.error });
    const copied = await copyText(JSON.stringify(value, null, 2));
    addToast(
      copied
        ? { tone: 'success', title: 'Result JSON copied' }
        : { tone: 'warning', title: 'Could not copy', body: 'Use Raw JSON and copy manually.' },
    );
  };

  const exportReport = (format: 'md' | 'json') => {
    if (runs.length === 0) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'md') {
      downloadText(
        `workiq-retrieval-report-${stamp}.md`,
        buildRetrievalMarkdownReport(runs, { redactEmails }),
        'text/markdown',
      );
      addToast({ tone: 'success', title: 'Markdown report exported' });
    } else {
      downloadText(
        `workiq-retrieval-report-${stamp}.json`,
        JSON.stringify(buildRetrievalJsonReport(runs, { redactEmails }), null, 2),
      );
      addToast({ tone: 'success', title: 'JSON report exported' });
    }
  };

  const loadExample = () => {
    setDraft(DEFAULT_RETRIEVAL_DRAFT);
    setError(null);
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner retrieval-page">
        <header className="page-header">
          <div>
            <h1>Copilot Retrieval Inspector</h1>
            <p className="page-subtitle">
              Inspect the Microsoft Graph Copilot Retrieval API’s grounding hits, extract text,
              similarity scores, returned metadata, latency and reported usage. Compare two requests
              side by side or export a sanitized report. This is not the Work IQ MCP{' '}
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
            The browser preview runs only the clearly labeled synthetic demo. The desktop path sends{' '}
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
            hour. Comparison mode sends both queries in one Graph JSON <code>$batch</code> (the Rust
            client accepts up to 20 requests). Graph beta adds preview-only thumbnails and page
            numbers; the beta surface can change. No automatic retries are made.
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
                  Ask for grounding evidence from one Microsoft Graph data source, or compare two
                  requests in one batch.
                </p>
              </div>
              <Button appearance="subtle" icon={<ArrowClockwise20Regular />} onClick={loadExample}>
                Load example
              </Button>
            </div>

            <ModeSegmentedControl
              mode={mode}
              onChange={chooseMode}
              desktopAvailable={isDesktop}
              liveLabel="Live Graph (desktop)"
              liveDisabledReason="Live Graph calls run only in the desktop app. The browser preview is offline."
              ariaLabel="Run mode"
            />
            <p className="field-help retrieval-mode-help">
              {mode === 'demo'
                ? 'Offline fixture data generated in the browser. Every source, name and score is synthetic; no network request is made.'
                : 'Uses the selected Microsoft Graph profile. The Rust backend obtains a Graph access token with the required scopes, calls only the fixed Graph retrieval endpoint (or its JSON $batch), and never sends the token to the webview.'}
            </p>

            <div className="retrieval-version-row">
              <div className="segmented-control" role="group" aria-label="Graph API version">
                <ToggleButton
                  size="small"
                  appearance={version === 'v1.0' ? 'primary' : 'subtle'}
                  checked={version === 'v1.0'}
                  onClick={() => setVersion('v1.0')}
                >
                  Graph v1.0
                </ToggleButton>
                <ToggleButton
                  size="small"
                  appearance={version === 'beta' ? 'primary' : 'subtle'}
                  checked={version === 'beta'}
                  onClick={() => setVersion('beta')}
                >
                  Graph beta (preview)
                </ToggleButton>
              </div>
              {version === 'beta' ? (
                <Checkbox
                  checked={includeThumbnails}
                  onChange={(_, data) => setIncludeThumbnails(Boolean(data.checked))}
                  label="Include thumbnails and page numbers (beta preview only)"
                />
              ) : (
                <Tooltip
                  content="Switch to Graph beta (preview) to request thumbnails and page numbers."
                  relationship="description"
                >
                  <span>
                    <Checkbox
                      checked={false}
                      disabled
                      label="Include thumbnails and page numbers (beta preview only)"
                    />
                  </span>
                </Tooltip>
              )}
            </div>
            {version === 'beta' ? (
              <p className="field-help retrieval-mode-help">
                Beta is preview and can change or disappear. Thumbnail bytes are displayed only for
                safe image media types (PNG, JPEG, WebP, GIF). Graph&apos;s example spells the field{' '}
                <code>mimeType</code> while the resource page documents <code>mediaType</code>;
                Studio accepts either. Per-query latency is not exposed inside a <code>$batch</code>
                ; only the whole-batch value is shown.
              </p>
            ) : null}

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
                  <Select
                    id="retrieval-profile"
                    value={selectedProfile?.id ?? ''}
                    onChange={(_, data) => {
                      setChosenProfileId(data.value);
                      setError(null);
                    }}
                  >
                    {graphProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </Select>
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

            {compareEnabled ? (
              <div className="retrieval-part-label" aria-hidden="true">
                Request A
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
                <Select
                  id="retrieval-data-source"
                  value={draft.dataSource}
                  onChange={(_, data) => chooseDataSource(data.value as RetrievalDataSource)}
                >
                  {RETRIEVAL_DATA_SOURCES.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.label}
                    </option>
                  ))}
                </Select>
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
              {queryHints(draft.queryString, draft.filterExpression).map((hint) => (
                <p className="field-help" key={hint}>
                  {hint}
                </p>
              ))}
              <KqlAssist
                label="Query A"
                filter={draft.filterExpression}
                dataSource={draft.dataSource}
                onChange={(filterExpression) => updateDraft({ filterExpression })}
              />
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

            {draft.dataSource === 'sharePointEmbedded' ? (
              <div className="form-field retrieval-field">
                <label className="field-label" htmlFor="retrieval-container-type-id">
                  SharePoint Embedded containerTypeId{' '}
                  <span className="retrieval-optional">required</span>
                </label>
                <Input
                  id="retrieval-container-type-id"
                  value={draft.containerTypeId ?? ''}
                  onChange={(_, data) => updateDraft({ containerTypeId: data.value })}
                  placeholder="00000000-0000-0000-0000-000000000000"
                  spellCheck={false}
                />
                <p className="field-help">
                  Sent as <code>dataSourceConfiguration.sharePointEmbedded.containerTypeId</code>.
                </p>
              </div>
            ) : null}

            {compareEnabled ? (
              <section
                className="retrieval-compare-draft"
                aria-labelledby="retrieval-compare-b-heading"
              >
                <div className="retrieval-compare-draft__head">
                  <div>
                    <div className="retrieval-part-label">Request B</div>
                    <h3 id="retrieval-compare-b-heading">Comparison query</h3>
                  </div>
                  <Button
                    appearance="subtle"
                    icon={<Dismiss16Regular />}
                    onClick={toggleCompare}
                    disabled={running}
                  >
                    Remove query B
                  </Button>
                </div>
                <p className="field-help">
                  Request B shares maximum results, resource metadata and the Graph API version with
                  request A. Its query, data source, filter and connector IDs are its own.
                </p>

                <div className="form-field retrieval-field">
                  <label className="field-label" htmlFor="retrieval-query-b">
                    Natural-language query B
                  </label>
                  <Textarea
                    id="retrieval-query-b"
                    value={draftB.queryString}
                    rows={3}
                    resize="vertical"
                    aria-describedby="retrieval-query-b-help"
                    aria-invalid={queryOverLimitB ? true : undefined}
                    onChange={(_, data) => updateDraftB({ queryString: data.value })}
                    placeholder="Second query to compare, for example: Where is the design access form?"
                  />
                  <p
                    className={`field-help retrieval-query-count${queryOverLimitB ? ' retrieval-query-count--over' : ''}`}
                    id="retrieval-query-b-help"
                  >
                    {queryLengthB.toLocaleString()} / {QUERY_MAX_CHARS.toLocaleString()} characters.{' '}
                    {queryOverLimitB ? 'Shorten the query to run the comparison. ' : ''}
                    Both queries count as separate retrieval requests toward the documented limit.
                  </p>
                </div>

                <div className="form-field retrieval-field">
                  <label className="field-label" htmlFor="retrieval-data-source-b">
                    Data source B
                  </label>
                  <select
                    id="retrieval-data-source-b"
                    className="native-select"
                    value={draftB.dataSource}
                    onChange={(event) =>
                      chooseDataSourceB(event.target.value as RetrievalDataSource)
                    }
                  >
                    {RETRIEVAL_DATA_SOURCES.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.label}
                      </option>
                    ))}
                  </select>
                  <p className="field-help">
                    {RETRIEVAL_DATA_SOURCES.find((source) => source.id === draftB.dataSource)?.hint}{' '}
                    One source for request B; it does not have to match request A.{' '}
                    {requiredScopesB.map((scope) => (
                      <code key={scope}>{scope} </code>
                    ))}
                  </p>
                </div>

                <div className="form-field retrieval-field">
                  <label className="field-label" htmlFor="retrieval-filter-b">
                    Filter expression B <span className="retrieval-optional">optional KQL</span>
                  </label>
                  <Input
                    id="retrieval-filter-b"
                    value={draftB.filterExpression}
                    onChange={(_, data) => updateDraftB({ filterExpression: data.value })}
                    placeholder='Path:"/sites/design" AND FileType:"docx"'
                    spellCheck={false}
                  />
                  <p className="field-help">
                    Invalid KQL may silently run without scoping. Request B has a separate filter;
                    its length is validated locally against the same{' '}
                    {MAX_FILTER_CHARS.toLocaleString()}
                    -character safety limit.
                  </p>
                  {queryHints(draftB.queryString, draftB.filterExpression).map((hint) => (
                    <p className="field-help" key={hint}>
                      {hint}
                    </p>
                  ))}
                  <KqlAssist
                    label="Query B"
                    filter={draftB.filterExpression}
                    dataSource={draftB.dataSource}
                    onChange={(filterExpression) => updateDraftB({ filterExpression })}
                  />
                </div>

                {draftB.dataSource === 'externalItem' ? (
                  <div className="form-field retrieval-field">
                    <label className="field-label" htmlFor="retrieval-connections-b">
                      Connector connection IDs B{' '}
                      <span className="retrieval-optional">optional</span>
                    </label>
                    <Textarea
                      id="retrieval-connections-b"
                      value={draftB.connectionIds}
                      rows={2}
                      onChange={(_, data) => updateDraftB({ connectionIds: data.value })}
                      placeholder="ContosoITServiceNowKB, ContosoHRServiceNowKB"
                    />
                    <p className="field-help">
                      Used only when request B&apos;s data source is Copilot connectors. Blank
                      searches every connector the app can access.
                    </p>
                  </div>
                ) : null}
              </section>
            ) : (
              <div className="retrieval-compare-add">
                <Button
                  appearance="secondary"
                  icon={<Add16Regular />}
                  onClick={toggleCompare}
                  disabled={running}
                >
                  Compare with another query
                </Button>
                <span className="field-help">
                  Runs request A and B side by side. The desktop path sends both in one Graph{' '}
                  <code>$batch</code>.
                </span>
              </div>
            )}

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
                  : compareEnabled
                    ? mode === 'demo'
                      ? 'Run synthetic comparison'
                      : 'Run live Graph batch'
                    : mode === 'demo'
                      ? 'Run synthetic retrieval'
                      : 'Run live Graph request'}
              </Button>
              {runs.length > 0 && !running ? (
                <span className="retrieval-last-run">
                  Last run:{' '}
                  {selectedRun?.mode === 'demo' ? 'synthetic demo' : 'live path (unverified here)'}{' '}
                  · {selectedRun?.durationMs ?? 0} ms
                  {selectedRun?.latencyScope === 'batch' ? ' batch total' : ''}
                </span>
              ) : null}
            </div>
            <p className="field-help">
              One explicit run per click; no automatic retries or background activity. Comparison
              sends two requests in one Graph <code>$batch</code> (the Rust client accepts up to
              20). Every run records a sanitized trace in Trace Inspector. Results live in this page
              for the session; exported reports are sanitized. Do not paste secrets or private
              tenant data into a shared export.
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
              {runs.length > 0 ? (
                <div className="retrieval-result-actions">
                  <div className="retrieval-view-switch" role="group" aria-label="Result view">
                    {hasComparison ? (
                      <>
                        <ToggleButton
                          appearance="subtle"
                          checked={view === 'compare'}
                          onClick={() => setView('compare')}
                        >
                          Compare
                        </ToggleButton>
                        <ToggleButton
                          appearance="subtle"
                          checked={view === 'results' && activeSlot === 'A'}
                          onClick={() => {
                            setActiveSlot('A');
                            setView('results');
                          }}
                        >
                          Query A
                        </ToggleButton>
                        <ToggleButton
                          appearance="subtle"
                          checked={view === 'results' && activeSlot === 'B'}
                          onClick={() => {
                            setActiveSlot('B');
                            setView('results');
                          }}
                        >
                          Query B
                        </ToggleButton>
                      </>
                    ) : (
                      <ToggleButton
                        appearance="subtle"
                        checked={view === 'results'}
                        onClick={() => setView('results')}
                      >
                        Results
                      </ToggleButton>
                    )}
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
                  <Button
                    appearance="secondary"
                    icon={<ArrowDownload20Regular />}
                    onClick={() => exportReport('md')}
                  >
                    Export MD
                  </Button>
                  <Button
                    appearance="secondary"
                    icon={<ArrowDownload20Regular />}
                    onClick={() => exportReport('json')}
                  >
                    Export JSON
                  </Button>
                </div>
              ) : null}
            </div>

            {runs.length === 0 ? (
              <div className="retrieval-empty">
                <DataUsage20Regular aria-hidden="true" />
                <h3>No retrieval request yet</h3>
                <p>
                  The default query is a synthetic demo. Choose{' '}
                  <strong>Live Graph (desktop)</strong> to call Microsoft Graph with a
                  Graph-resource profile; the browser preview keeps that option disabled. You can
                  also add a second query and compare both side by side.
                </p>
              </div>
            ) : view === 'raw' ? (
              <div className="retrieval-raw" role="region" aria-label="Raw retrieval response JSON">
                {runs.map((run) => (
                  <section className="retrieval-raw__run" key={run.id}>
                    {runs.length > 1 ? <h3>Query {run.slot}</h3> : null}
                    {run.result ? (
                      <JsonView
                        value={run.result.result}
                        label={`Raw retrieval response JSON${runs.length > 1 ? ` for query ${run.slot}` : ''}`}
                      />
                    ) : (
                      <p className="retrieval-hit__no-extract">
                        {run.error?.message ?? 'No response was recorded.'}
                      </p>
                    )}
                  </section>
                ))}
              </div>
            ) : view === 'compare' && hasComparison ? (
              <ComparisonPanel runs={runs} />
            ) : selectedRun ? (
              <RunResults run={selectedRun} />
            ) : null}
          </section>

          <SavedCalls
            surface="retrieval"
            current={() => ({ ...draft })}
            onLoad={(data) => {
              // Only known fields of the right type are taken from storage.
              const known = Object.entries(data).filter(
                ([key, value]) =>
                  typeof value === typeof DEFAULT_RETRIEVAL_DRAFT[key as keyof RetrievalDraft],
              );
              updateDraft({ ...DEFAULT_RETRIEVAL_DRAFT, ...Object.fromEntries(known) });
            }}
          />

          <RetrievalBatchMatrix
            mode={mode}
            profile={selectedProfile}
            apiVersion={version}
            includeThumbnails={includeThumbnails}
          />

          <CopilotSearchSection mode={mode} profile={selectedProfile} />

          <EvaluationPanel live={mode === 'live'} blocked={evaluationBlocked} search={searchOnce} />
        </div>
      </div>
    </div>
  );
}
