import { useMemo } from 'react';
import { Button } from '@fluentui/react-components';
import { ArrowDownload20Regular } from '@fluentui/react-icons';
import { downloadText } from '@/lib/download';
import type { TraceRecord } from '@/lib/trace';
import {
  buildTraceRegressionHtml,
  buildTraceRegressionMarkdown,
  buildTraceRegressionReport,
  type RegressionVerdict,
} from '@/lib/trace-report';

const VERDICT_LABEL: Record<RegressionVerdict, string> = {
  regression: 'Inspect',
  improved: 'Improved',
  stable: 'Stable',
  insufficient: 'Insufficient data',
};

function when(timestamp: string | null): string {
  return timestamp
    ? new Date(timestamp).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';
}

/** A tool/operation-level comparison of the earlier and later halves of the selected traces. */
export function TraceRegressionReport({ traces }: { traces: readonly TraceRecord[] }) {
  const report = useMemo(() => buildTraceRegressionReport(traces), [traces]);

  const download = (format: 'md' | 'json' | 'html') => {
    if (format === 'md') {
      downloadText(
        'workiq-trace-regression.md',
        buildTraceRegressionMarkdown(report),
        'text/markdown',
      );
    } else if (format === 'json') {
      downloadText(
        'workiq-trace-regression.json',
        JSON.stringify(report, null, 2),
        'application/json',
      );
    } else {
      downloadText('workiq-trace-regression.html', buildTraceRegressionHtml(report), 'text/html');
    }
  };

  return (
    <details className="trace-report">
      <summary>Per-tool regression report</summary>
      <p className="field-help">
        Compares the earlier and later halves of the currently filtered traces, grouped by tool or
        operation. This is a triage heuristic, not a statistical test: small samples, mixed
        synthetic/live runs and different queries can change results. It never includes arguments or
        response bodies.
      </p>
      <p className="trace-report__windows">
        Baseline: <strong>{report.baselineCount}</strong> traces ({when(report.baselineFrom)} –{' '}
        {when(report.baselineTo)}) · Current: <strong>{report.currentCount}</strong> traces (
        {when(report.currentFrom)} – {when(report.currentTo)})
      </p>
      <div className="env-row">
        <Button
          appearance="secondary"
          size="small"
          icon={<ArrowDownload20Regular />}
          onClick={() => download('md')}
          disabled={report.groups.length === 0}
        >
          Download report (Markdown)
        </Button>
        <Button
          appearance="subtle"
          size="small"
          onClick={() => download('html')}
          disabled={report.groups.length === 0}
        >
          Download report (HTML)
        </Button>
        <Button
          appearance="subtle"
          size="small"
          onClick={() => download('json')}
          disabled={report.groups.length === 0}
        >
          Download report (JSON)
        </Button>
      </div>
      {report.groups.length === 0 ? (
        <p className="field-help">There are no selected traces to compare.</p>
      ) : (
        <div className="trace-report__scroll" tabIndex={0}>
          <table className="check-table trace-report__table">
            <thead>
              <tr>
                <th scope="col">Tool or operation</th>
                <th scope="col">Baseline calls</th>
                <th scope="col">Baseline p95</th>
                <th scope="col">Current calls</th>
                <th scope="col">Current p95</th>
                <th scope="col">p95 change</th>
                <th scope="col">Error rate, baseline → current</th>
                <th scope="col">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {report.groups.map((group) => (
                <tr key={group.name} data-verdict={group.verdict}>
                  <th scope="row">
                    <code>{group.name}</code>
                  </th>
                  <td>{group.baseline.count}</td>
                  <td>{group.baseline.p95.toFixed(0)} ms</td>
                  <td>{group.current.count}</td>
                  <td>{group.current.p95.toFixed(0)} ms</td>
                  <td>
                    {group.p95DeltaMs >= 0 ? '+' : ''}
                    {group.p95DeltaMs.toFixed(0)} ms
                    {group.p95DeltaPercent === null
                      ? ' (n/a)'
                      : ` (${group.p95DeltaPercent >= 0 ? '+' : ''}${group.p95DeltaPercent.toFixed(0)}%)`}
                  </td>
                  <td>
                    {(group.baseline.errorRate * 100).toFixed(0)}% →{' '}
                    {(group.current.errorRate * 100).toFixed(0)}%
                  </td>
                  <td>
                    <span
                      className={`trace-report__verdict trace-report__verdict--${group.verdict}`}
                    >
                      {VERDICT_LABEL[group.verdict]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="field-help">
        Flags: p95 up ≥25% and ≥50 ms, or error rate up ≥10 percentage points. Each window needs at
        least two calls for the same tool. Always open the relevant traces before acting.
      </p>
    </details>
  );
}
