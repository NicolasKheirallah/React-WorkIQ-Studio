import { useMemo, useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import {
  ArrowDownload20Regular,
  Copy20Regular,
  Delete20Regular,
  History20Regular,
  Search20Regular,
  ShieldCheckmark20Regular,
} from '@fluentui/react-icons';
import { sanitizeForExport } from '@workiq-studio/core';
import { useAppStore, TRACE_COLUMNS, type TraceColumn } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { TraceTimeline } from '@/components/TraceTimeline';
import { SignalSpine } from '@/components/SignalSpine';
import { JsonView } from '@/components/JsonView';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { copyText } from '@/lib/download';
import { formatDateTime, formatDuration, relativeTime } from '@/lib/format';
import { traceStatusLabel, type TraceRecord } from '@/lib/trace';
import { ExportReviewDialog } from './ExportReviewDialog';
import { sortTraces, type TraceOrder } from '@/lib/trace-tools';
import { TraceInsights } from './TraceInsights';
import { TraceOverview } from './TraceOverview';
import { TraceRegressionReport } from './TraceRegressionReport';
import { SavedViews } from './SavedViews';

function TraceStatusChip({ trace }: { trace: TraceRecord }) {
  const className =
    trace.response.status === 'success'
      ? 'trace-status trace-status--success'
      : trace.response.status === 'tool_error'
        ? 'trace-status trace-status--tool-error'
        : trace.response.status === 'cancelled'
          ? 'trace-status trace-status--cancelled'
          : 'trace-status trace-status--error';
  return <span className={className}>{traceStatusLabel(trace)}</span>;
}

function traceSearchText(trace: TraceRecord): string {
  return [
    trace.toolName ?? '',
    trace.operation,
    trace.provider,
    trace.connectionLabel,
    trace.response.error ?? '',
    trace.synthetic ? 'synthetic demo' : 'live',
  ]
    .join(' ')
    .toLowerCase();
}

export function TracesPage() {
  const traces = useLibraryStore((state) => state.traces);
  const deleteTrace = useLibraryStore((state) => state.deleteTrace);
  const clearTraces = useLibraryStore((state) => state.clearTraces);
  const addToast = useAppStore((state) => state.addToast);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);
  const [exporting, setExporting] = useState<TraceRecord | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tenant, setTenant] = useState('');
  const [wipeOpen, setWipeOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [order, setOrder] = useState<TraceOrder>('newest');
  const columns = useAppStore((state) => state.settings.traceColumns);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const shows = (column: TraceColumn) => columns.includes(column);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return traces.filter((trace) => {
      if (
        statusFilter === 'errors' &&
        trace.response.status !== 'error' &&
        trace.response.status !== 'tool_error' &&
        trace.response.status !== 'cancelled'
      ) {
        return false;
      }
      if (statusFilter === 'success' && trace.response.status !== 'success') return false;
      if (statusFilter === 'demo' && !trace.synthetic) return false;
      if (statusFilter === 'live' && trace.synthetic) return false;
      if (tenant && trace.tenant !== tenant) return false;
      if (!needle) return true;
      return traceSearchText(trace).includes(needle);
    });
  }, [query, statusFilter, tenant, traces]);
  const tenants = [...new Set(traces.flatMap((trace) => (trace.tenant ? [trace.tenant] : [])))];

  const listed = sortTraces(filtered, order);
  const selected = listed.find((trace) => trace.id === selectedId) ?? listed[0] ?? null;

  const errorCount = traces.filter((trace) =>
    ['error', 'tool_error'].includes(trace.response.status),
  ).length;
  const syntheticCount = traces.filter((trace) => trace.synthetic).length;

  const copyTrace = async (trace: TraceRecord) => {
    const ok = await copyText(
      JSON.stringify(sanitizeForExport(trace, { redactEmails }).value, null, 2),
    );
    addToast(
      ok
        ? { tone: 'success', title: 'Trace JSON copied' }
        : { tone: 'error', title: 'Could not copy trace JSON' },
    );
  };

  if (traces.length === 0) {
    return (
      <div className="page-scroll" tabIndex={0}>
        <div className="page-inner">
          <header className="page-header">
            <div>
              <h1>Trace Inspector</h1>
              <p className="page-subtitle">
                See exactly what the client observed — and nothing it could not observe.
              </p>
            </div>
          </header>
          <div className="large-empty">
            <div className="large-empty__icon" aria-hidden="true">
              <History20Regular />
            </div>
            <h2>No local traces yet</h2>
            <p>
              Run a tool in the MCP Playground or a request in the Retrieval Inspector to record its
              request, response metadata and client-observed timing here. Traces stay on this
              machine, are redacted before storage and never include access tokens.
            </p>
            <Button appearance="primary" onClick={() => navigate('mcp')}>
              Open MCP Playground
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner">
        <header className="page-header">
          <div>
            <h1>Trace Inspector</h1>
            <p className="page-subtitle">
              Client-observed timings, sanitized arguments and responses. No fabricated
              server-internal spans.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              icon={<Delete20Regular />}
              onClick={() => setClearOpen(true)}
            >
              Clear all traces
            </Button>
          </div>
        </header>

        <TraceOverview traces={filtered} />
        <TraceRegressionReport traces={filtered} />

        <div className="traces-layout">
          <section className="list-panel" aria-label="Trace list">
            <div className="trace-list-head">
              <h2>Local traces</h2>
              <span className="trace-list-summary">
                {traces.length} stored · {errorCount} {errorCount === 1 ? 'error' : 'errors'} ·{' '}
                {syntheticCount} synthetic
              </span>
            </div>
            <div className="list-toolbar">
              <Input
                value={query}
                onChange={(_, data) => setQuery(data.value)}
                contentBefore={<Search20Regular aria-hidden="true" />}
                placeholder="Search traces…"
                aria-label="Search traces"
              />
              <select
                className="native-select native-select--compact"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                aria-label="Filter traces by status"
              >
                <option value="all">All statuses</option>
                <option value="errors">Errors only</option>
                <option value="success">Success only</option>
                <option value="demo">Demo only</option>
                <option value="live">Live only</option>
              </select>
              {tenants.length > 0 ? (
                <select
                  className="native-select native-select--compact"
                  value={tenant}
                  onChange={(event) => setTenant(event.target.value)}
                  aria-label="Filter traces by tenant"
                >
                  <option value="">All tenants</option>
                  {tenants.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              ) : null}
              {tenant ? (
                <Button size="small" appearance="subtle" onClick={() => setWipeOpen(true)}>
                  Delete this tenant’s traces
                </Button>
              ) : null}
            </div>
            <div className="list-toolbar list-toolbar--view">
              <select
                className="native-select native-select--compact"
                value={order}
                onChange={(event) => setOrder(event.target.value as TraceOrder)}
                aria-label="Sort traces"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="slowest">Slowest first</option>
                <option value="fastest">Fastest first</option>
              </select>
              <details className="column-chooser">
                <summary>Columns</summary>
                {TRACE_COLUMNS.map((column) => (
                  <label key={column}>
                    <input
                      type="checkbox"
                      checked={shows(column)}
                      onChange={(event) =>
                        updateSettings({
                          traceColumns: event.target.checked
                            ? [...columns, column]
                            : columns.filter((entry) => entry !== column),
                        })
                      }
                    />{' '}
                    {column}
                  </label>
                ))}
              </details>
            </div>
            <SavedViews
              current={{ query, status: statusFilter, tenant }}
              onApply={(view) => {
                setQuery(view.query);
                setStatusFilter(view.status);
                setTenant(view.tenant);
              }}
            />
            <div className="trace-list">
              {filtered.length === 0 ? (
                <div className="pane-empty">
                  <strong>No traces match these filters.</strong>
                  <p>Clear the search or choose a different status.</p>
                </div>
              ) : (
                listed.map((trace) => (
                  <button
                    key={trace.id}
                    type="button"
                    className={`trace-row${selected?.id === trace.id ? ' trace-row--selected' : ''}`}
                    aria-pressed={selected?.id === trace.id}
                    onClick={() => setSelectedId(trace.id)}
                  >
                    <span
                      className={`trace-dot trace-dot--${trace.response.status}`}
                      aria-hidden="true"
                    />
                    <span className="trace-row__body">
                      <span className="trace-row__title">
                        <code>{trace.toolName ?? trace.operation}</code>
                        {trace.synthetic ? (
                          <span className="synthetic-pill synthetic-pill--small">Synthetic</span>
                        ) : null}
                      </span>
                      <span className="trace-row__meta">
                        {shows('time') ? `${relativeTime(trace.timestamp)} · ` : ''}
                        {trace.provider}
                      </span>
                      {shows('error') && trace.response.error ? (
                        <span className="trace-row__error" title={trace.response.error}>
                          {trace.response.error}
                        </span>
                      ) : null}
                    </span>
                    <span className="trace-row__aside">
                      {shows('duration') ? (
                        <span>{formatDuration(trace.response.durationMs)}</span>
                      ) : null}
                      {shows('status') ? <TraceStatusChip trace={trace} /> : null}
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="detail-panel" aria-label="Selected trace details">
            {selected ? (
              <>
                <div className="detail-head">
                  <div>
                    <div className="detail-kicker">
                      <span className="detail-stamp">
                        {selected.synthetic ? 'SYNTHETIC DEMO TRACE' : 'LIVE REQUEST TRACE'}
                      </span>
                      <span className="detail-stamp__date">
                        · {formatDateTime(selected.timestamp)}
                      </span>
                    </div>
                    <h2>
                      <code>{selected.operation}</code>
                    </h2>
                    <p className="detail-sub">
                      {selected.provider} · {selected.connectionLabel}
                    </p>
                  </div>
                  <div className="detail-actions">
                    <Button
                      appearance="secondary"
                      icon={<Copy20Regular />}
                      onClick={() => void copyTrace(selected)}
                    >
                      Copy JSON
                    </Button>
                    <Button
                      appearance="secondary"
                      icon={<ArrowDownload20Regular />}
                      onClick={() => setExporting(selected)}
                    >
                      Export
                    </Button>
                    <Button
                      appearance="subtle"
                      icon={<Delete20Regular />}
                      onClick={() => setDeleteOpen(true)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                <div className="detail-facts">
                  <div className="detail-fact detail-fact--status">
                    <span>Status</span>
                    <TraceStatusChip trace={selected} />
                  </div>
                  <div className="detail-fact detail-fact--duration">
                    <span>Client-observed duration</span>
                    <strong>{formatDuration(selected.response.durationMs)}</strong>
                  </div>
                  <div className="detail-fact detail-fact--correlation">
                    <span>Correlation ID</span>
                    <code>{selected.correlationId}</code>
                  </div>
                  <div className="detail-fact detail-fact--policy">
                    <span>Policy</span>
                    <strong>
                      {selected.policy
                        ? `${selected.policy.access} · read-only ${selected.policy.readOnlyMode ? 'on' : 'off'} · ${selected.policy.approved ? 'approved once' : 'no write approval'}`
                        : 'No policy snapshot recorded'}
                    </strong>
                  </div>
                </div>

                <TraceInsights key={selected.id} trace={selected} traces={traces} />

                <section className="detail-section">
                  <div className="detail-section__head">
                    <h3>
                      <SignalSpine className="signal-spine" />
                      Timeline
                    </h3>
                    <span>Client-observed spans</span>
                  </div>
                  <TraceTimeline trace={selected} />
                </section>

                {selected.policy ? (
                  <section className="detail-section">
                    <div className="detail-section__head">
                      <h3>Safety decision</h3>
                      <span className="inline-icon">
                        <ShieldCheckmark20Regular aria-hidden="true" /> Local policy snapshot
                      </span>
                    </div>
                    <div className="policy-summary">
                      <span className={`policy-chip policy-chip--${selected.policy.access}`}>
                        {selected.policy.access}
                      </span>
                      <span>
                        {selected.policy.readOnlyMode
                          ? 'Read-only mode was on.'
                          : 'Read-only mode was off.'}
                      </span>
                      <span>
                        {selected.policy.approved
                          ? 'The user approved this invocation once.'
                          : 'No write approval was granted.'}
                      </span>
                    </div>
                  </section>
                ) : null}

                <section className="detail-section">
                  <div className="detail-section__head">
                    <h3>Request</h3>
                    <span>Redacted before storage</span>
                  </div>
                  <div className="detail-subfacts">
                    {selected.request.endpoint ? (
                      <span>
                        Endpoint <code>{selected.request.endpoint}</code>
                      </span>
                    ) : null}
                    {selected.request.command ? (
                      <span>
                        Command <code>{selected.request.command}</code>
                      </span>
                    ) : null}
                  </div>
                  <JsonView
                    value={selected.request.arguments}
                    label="Trace request arguments"
                    maxChars={120_000}
                  />
                </section>

                <section className="detail-section">
                  <div className="detail-section__head">
                    <h3>Response</h3>
                    <span>Untrusted server data · credentials redacted</span>
                  </div>
                  {selected.response.error ? (
                    <div className="trace-error-box">{selected.response.error}</div>
                  ) : null}
                  {selected.response.omitted ? (
                    <div className="callout callout--info">
                      <span>
                        Response body was not persisted because “Persist response bodies” was off
                        for this call. Metadata and timing were still recorded.
                      </span>
                    </div>
                  ) : null}
                  {selected.response.result !== undefined ? (
                    <JsonView
                      value={selected.response.result}
                      label="Trace response result"
                      maxChars={200_000}
                    />
                  ) : !selected.response.omitted && !selected.response.error ? (
                    <div className="pane-empty">No response body was recorded.</div>
                  ) : null}
                </section>
              </>
            ) : (
              <div className="pane-empty pane-empty--roomy">
                <strong>No trace selected</strong>
                <p>Choose a trace from the list to inspect its timeline and sanitized payloads.</p>
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Clear all local traces?"
        description={`This permanently removes ${traces.length} trace${traces.length === 1 ? '' : 's'} from local storage. Saved requests, connection profiles and settings are not affected.`}
        confirmLabel="Clear traces"
        destructive
        onConfirm={async () => {
          await clearTraces();
          setSelectedId(null);
          addToast({ tone: 'success', title: 'Local traces cleared' });
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this trace?"
        description="This removes the selected trace from local storage. It cannot be undone."
        confirmLabel="Delete trace"
        destructive
        onConfirm={async () => {
          if (!selected) return;
          await deleteTrace(selected.id);
          setSelectedId(null);
          addToast({ tone: 'success', title: 'Trace deleted' });
        }}
      />
      <ConfirmDialog
        open={wipeOpen}
        onOpenChange={setWipeOpen}
        title={`Delete all traces for ${tenant}?`}
        description="This removes them from this device. It cannot be undone."
        confirmLabel="Delete traces"
        destructive
        onConfirm={async () => {
          const mine = traces.filter((trace) => trace.tenant === tenant);
          for (const trace of mine) await deleteTrace(trace.id);
          setTenant('');
          addToast({ tone: 'success', title: `${mine.length} traces deleted` });
        }}
      />
      <ExportReviewDialog trace={exporting} onClose={() => setExporting(null)} />
    </div>
  );
}
