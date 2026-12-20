import { useState } from 'react';
import { Button } from '@fluentui/react-components';
import { routeHref } from '@/app/routes';
import { useAppStore } from '@/app/store';
import { copyText, downloadText } from '@/lib/download';
import type { TraceRecord } from '@/lib/trace';
import { classifyToolError, supportSummary } from '@/lib/tool-error';
import { citedSources, compareTraces, latencyStats, toOtlp } from '@/lib/trace-tools';
import { openExternalUrl } from '@/lib/ipc';

const label = (trace: TraceRecord) =>
  `${trace.toolName ?? trace.operation} · ${new Date(trace.timestamp).toLocaleTimeString()} · ${trace.id.slice(-6)}`;

/** Graph Explorer links for the relative paths a `fetch` call read. */
function graphLinks(trace: TraceRecord): string[] {
  const urls = (trace.request.arguments as { entityUrls?: unknown } | null)?.entityUrls;
  if (trace.toolName !== 'fetch' || !Array.isArray(urls)) return [];
  return urls
    .filter((url): url is string => typeof url === 'string' && url.startsWith('/'))
    .slice(0, 5)
    .map(
      (url) =>
        `https://developer.microsoft.com/en-us/graph/graph-explorer?method=GET&version=v1.0&request=${encodeURIComponent(url.slice(1))}`,
    );
}

const COLUMNS = [
  ['name', 'Tool'],
  ['count', 'Calls'],
  ['p50', 'Median ms'],
  ['p95', '95th ms'],
] as const;

/** Support details, replay, comparison and latency for the selected trace. */
export function TraceInsights({
  trace,
  traces,
}: {
  trace: TraceRecord;
  traces: readonly TraceRecord[];
}) {
  const [sort, setSort] = useState<(typeof COLUMNS)[number][0]>('p95');
  const addToast = useAppStore((state) => state.addToast);
  const [otherId, setOtherId] = useState('');
  const other = traces.find((entry) => entry.id === otherId && entry.id !== trace.id);
  const diff = other ? compareTraces(other, trace) : null;
  const failure = classifyToolError(trace.response.result);
  const cited = citedSources(traces);

  const copySupport = async () => {
    const ok = await copyText(
      supportSummary(failure, {
        toolName: trace.toolName ?? trace.operation,
        timestamp: trace.timestamp,
        studioCorrelationId: trace.correlationId,
      }),
    );
    addToast({ tone: ok ? 'success' : 'error', title: ok ? 'Copied' : 'Clipboard unavailable' });
  };

  return (
    <section className="detail-section">
      <div className="detail-section__head">
        <h3>More</h3>
      </div>
      {graphLinks(trace).map((link) => (
        <p key={link}>
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.preventDefault();
              void openExternalUrl(link);
            }}
          >
            Open this path in Graph Explorer
          </a>
        </p>
      ))}
      {failure.correlationIds.map((id) => (
        <p key={id.name}>
          {id.name}: <code>{id.value}</code>
        </p>
      ))}
      <div className="env-row">
        <Button size="small" onClick={() => void copySupport()}>
          Copy for support
        </Button>
        {trace.protocol === 'mcp' && trace.toolName ? (
          <a href={routeHref('mcp', `trace:${trace.id}`)}>Open in Playground to run again</a>
        ) : null}
        <Button
          size="small"
          appearance="subtle"
          onClick={() =>
            downloadText('workiq-traces-otlp.json', JSON.stringify(toOtlp(traces), null, 2))
          }
        >
          Export timings as OpenTelemetry
        </Button>
      </div>
      <details>
        <summary>Sources returned across traces</summary>
        {cited.length === 0 ? (
          <p className="field-help">No source links in the stored responses.</p>
        ) : (
          <ul>
            {cited.slice(0, 50).map((source) => (
              <li key={source.url}>
                <code>{source.url}</code> · {source.calls} call{source.calls === 1 ? '' : 's'} ·{' '}
                {source.tools.join(', ')}
              </li>
            ))}
          </ul>
        )}
      </details>
      <details>
        <summary>Compare with another trace</summary>
        <select
          className="native-select"
          aria-label="Trace to compare with"
          value={other?.id ?? ''}
          onChange={(event) => setOtherId(event.target.value)}
        >
          <option value="">Choose a trace</option>
          {traces
            .filter((entry) => entry.id !== trace.id)
            .map((entry) => (
              <option key={entry.id} value={entry.id}>
                {label(entry)}
              </option>
            ))}
        </select>
        {diff ? (
          <div aria-live="polite">
            <p>
              Duration changed by {diff.durationDeltaMs.toFixed(0)} ms.{' '}
              {diff.paths.length === 0 ? 'Nothing else differs.' : 'Differences:'}
            </p>
            <ul>
              {diff.paths.map((path) => (
                <li key={path}>
                  <code>{path}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </details>
      <details>
        <summary>Latency by tool</summary>
        <table className="check-table">
          <thead>
            <tr>
              {COLUMNS.map(([key, label]) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={sort === key ? (key === 'name' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" className="sort-button" onClick={() => setSort(key)}>
                    {label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...latencyStats(traces)]
              .sort((x, y) => (sort === 'name' ? x.name.localeCompare(y.name) : y[sort] - x[sort]))
              .map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                  </td>
                  <td>{row.count}</td>
                  <td>{row.p50.toFixed(0)}</td>
                  <td>{row.p95.toFixed(0)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
