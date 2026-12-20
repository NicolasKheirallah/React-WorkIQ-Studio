import { useMemo } from 'react';
import type { TraceRecord } from '@/lib/trace';
import { buildTraceOverview } from '@/lib/trace-overview';

const pct = (value: number) => `${(value * 100).toFixed(0)}%`;

/** Aggregates over the traces currently shown by the filters; client-observed only. */
export function TraceOverview({ traces }: { traces: readonly TraceRecord[] }) {
  const overview = useMemo(() => buildTraceOverview(traces), [traces]);

  return (
    <section className="trace-overview" aria-labelledby="trace-overview-heading">
      <div className="trace-overview__head">
        <h2 id="trace-overview-heading">Trace health overview</h2>
        <span>{overview.total} selected traces</span>
      </div>
      <dl className="trace-overview__metrics">
        <div>
          <dt>Success rate</dt>
          <dd>
            {pct(overview.successRate)}
            <small>
              {overview.success} of {overview.total}
            </small>
          </dd>
        </div>
        <div>
          <dt>Error rate</dt>
          <dd>
            {pct(overview.errorRate)}
            <small>{overview.errors} errors or tool errors</small>
          </dd>
        </div>
        <div>
          <dt>Median latency</dt>
          <dd>
            {overview.p50.toFixed(0)} ms
            <small>client-observed duration</small>
          </dd>
        </div>
        <div>
          <dt>95th percentile</dt>
          <dd>
            {overview.p95.toFixed(0)} ms
            <small>not a server-side trace</small>
          </dd>
        </div>
      </dl>
      <p className="field-help">
        Cancelled: {overview.cancelled}. These figures describe the selected local traces only,
        including synthetic runs. Cost and usage are not stored on traces; response-reported usage
        appears only in Retrieval Inspector reports when the API supplies it.
      </p>
      <details>
        <summary>Failure breakdown by layer</summary>
        {overview.failures.length === 0 ? (
          <p className="field-help">No failures in the selected traces.</p>
        ) : (
          <ul className="trace-overview__failures">
            {overview.failures.map((failure) => (
              <li key={failure.kind}>
                <span>{failure.label}</span>
                <strong>{failure.count}</strong>
              </li>
            ))}
          </ul>
        )}
      </details>
      <details>
        <summary>Latency and errors by surface</summary>
        <div className="trace-overview__scroll" tabIndex={0}>
          <table className="check-table trace-overview__table">
            <caption>Selected traces grouped by recorded surface (fallback: protocol)</caption>
            <thead>
              <tr>
                <th scope="col">Surface</th>
                <th scope="col">Calls</th>
                <th scope="col">Errors</th>
                <th scope="col">Error rate</th>
                <th scope="col">p95</th>
              </tr>
            </thead>
            <tbody>
              {overview.surfaces.map((surface) => (
                <tr key={surface.name}>
                  <th scope="row">
                    <code>{surface.name}</code>
                  </th>
                  <td>{surface.count}</td>
                  <td>{surface.errors}</td>
                  <td>{pct(surface.errorRate)}</td>
                  <td>{surface.p95.toFixed(0)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
