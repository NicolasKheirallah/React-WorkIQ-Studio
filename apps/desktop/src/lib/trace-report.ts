import type { TraceRecord } from './trace';

export type RegressionVerdict = 'regression' | 'improved' | 'stable' | 'insufficient';

export interface TraceWindowStats {
  count: number;
  errorCount: number;
  errorRate: number;
  p50: number;
  p95: number;
}

export interface TraceGroupChange {
  name: string;
  baseline: TraceWindowStats;
  current: TraceWindowStats;
  p95DeltaMs: number;
  p95DeltaPercent: number | null;
  errorRateDelta: number;
  verdict: RegressionVerdict;
}

export interface TraceRegressionReport {
  schemaVersion: 1;
  kind: 'workiq-studio.trace-regression';
  generatedAt: string;
  totalTraces: number;
  baselineCount: number;
  currentCount: number;
  baselineFrom: string | null;
  baselineTo: string | null;
  currentFrom: string | null;
  currentTo: string | null;
  groups: TraceGroupChange[];
  disclaimer: string;
}

/** Heuristic thresholds for triage. They are not a statistical significance test. */
export const P95_REGRESSION_RATIO = 1.25;
export const P95_REGRESSION_MS = 50;
export const ERROR_RATE_REGRESSION = 0.1;

const DISCLAIMER =
  'Client-observed triage only. Windows are the earlier and later halves of the selected local traces; sample sizes may be small and synthetic/live runs may be mixed. A change is a signal to inspect, not proof of a regression or its cause.';

function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function windowStats(traces: readonly TraceRecord[]): TraceWindowStats {
  const durations = traces.map((trace) => trace.response.durationMs).sort((a, b) => a - b);
  const errorCount = traces.filter((trace) =>
    ['error', 'tool_error'].includes(trace.response.status),
  ).length;
  return {
    count: traces.length,
    errorCount,
    errorRate: traces.length === 0 ? 0 : errorCount / traces.length,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
  };
}

function verdictFor(
  baseline: TraceWindowStats,
  current: TraceWindowStats,
): {
  verdict: RegressionVerdict;
  p95DeltaMs: number;
  p95DeltaPercent: number | null;
  errorRateDelta: number;
} {
  const p95DeltaMs = current.p95 - baseline.p95;
  const p95DeltaPercent = baseline.p95 > 0 ? (p95DeltaMs / baseline.p95) * 100 : null;
  const errorRateDelta = current.errorRate - baseline.errorRate;
  if (baseline.count < 2 || current.count < 2) {
    return { verdict: 'insufficient', p95DeltaMs, p95DeltaPercent, errorRateDelta };
  }
  const latencyRegression =
    p95DeltaPercent !== null &&
    p95DeltaPercent >= (P95_REGRESSION_RATIO - 1) * 100 &&
    p95DeltaMs >= P95_REGRESSION_MS;
  const latencyImproved =
    p95DeltaPercent !== null &&
    p95DeltaPercent <= -(P95_REGRESSION_RATIO - 1) * 100 &&
    p95DeltaMs <= -P95_REGRESSION_MS;
  const errorRegression = errorRateDelta >= ERROR_RATE_REGRESSION;
  const errorImproved = errorRateDelta <= -ERROR_RATE_REGRESSION;
  return {
    verdict:
      latencyRegression || errorRegression
        ? 'regression'
        : latencyImproved || errorImproved
          ? 'improved'
          : 'stable',
    p95DeltaMs,
    p95DeltaPercent,
    errorRateDelta,
  };
}

function windowEdges(traces: readonly TraceRecord[]): { from: string | null; to: string | null } {
  if (traces.length === 0) return { from: null, to: null };
  return { from: traces[0]!.timestamp, to: traces[traces.length - 1]!.timestamp };
}

/** Compare the earlier and later halves of the current local traces, grouped by tool/operation. */
export function buildTraceRegressionReport(
  traces: readonly TraceRecord[],
  generatedAt = new Date().toISOString(),
): TraceRegressionReport {
  const ordered = [...traces].sort(
    (left, right) =>
      left.timestamp.localeCompare(right.timestamp) || left.id.localeCompare(right.id),
  );
  const splitAt = Math.floor(ordered.length / 2);
  const baseline = ordered.slice(0, splitAt);
  const current = ordered.slice(splitAt);
  const names = [...new Set(ordered.map((trace) => trace.toolName ?? trace.operation))].sort(
    (left, right) => left.localeCompare(right),
  );
  const groups = names.map((name) => {
    const baselineStats = windowStats(
      baseline.filter((trace) => (trace.toolName ?? trace.operation) === name),
    );
    const currentStats = windowStats(
      current.filter((trace) => (trace.toolName ?? trace.operation) === name),
    );
    return {
      name,
      baseline: baselineStats,
      current: currentStats,
      ...verdictFor(baselineStats, currentStats),
    };
  });
  const baselineEdges = windowEdges(baseline);
  const currentEdges = windowEdges(current);
  return {
    schemaVersion: 1,
    kind: 'workiq-studio.trace-regression',
    generatedAt,
    totalTraces: ordered.length,
    baselineCount: baseline.length,
    currentCount: current.length,
    baselineFrom: baselineEdges.from,
    baselineTo: baselineEdges.to,
    currentFrom: currentEdges.from,
    currentTo: currentEdges.to,
    groups: groups.sort(
      (left, right) => right.p95DeltaMs - left.p95DeltaMs || left.name.localeCompare(right.name),
    ),
    disclaimer: DISCLAIMER,
  };
}

function cell(value: string): string {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

const VERDICT_LABEL: Record<RegressionVerdict, string> = {
  regression: 'REGRESSION',
  improved: 'improved',
  stable: 'stable',
  insufficient: 'insufficient data',
};

const percent = (value: number | null) =>
  value === null ? 'n/a' : `${value >= 0 ? '+' : ''}${value.toFixed(0)}%`;

const rate = (value: number) => `${(value * 100).toFixed(0)}%`;

export function buildTraceRegressionMarkdown(report: TraceRegressionReport): string {
  const lines = [
    '# Trace regression report',
    '',
    `Generated ${report.generatedAt}. Client-observed triage only.`,
    '',
    `${report.totalTraces} local traces: baseline ${report.baselineCount} (earlier half), current ${report.currentCount} (later half).`,
    report.baselineFrom
      ? `- Baseline: ${report.baselineFrom} → ${report.baselineTo}`
      : '- Baseline: empty',
    report.currentFrom
      ? `- Current: ${report.currentFrom} → ${report.currentTo}`
      : '- Current: empty',
    '',
    'A flagged change means “inspect this”, not a proven regression. Rules: p95 +25% and +50 ms, or error rate +10 percentage points. Groups with fewer than two calls in either window are insufficient data.',
    '',
    '| Tool or operation | Baseline calls | Baseline p95 | Current calls | Current p95 | p95 change | Error rate (baseline → current) | Verdict |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const group of report.groups) {
    lines.push(
      `| ${cell(group.name)} | ${group.baseline.count} | ${group.baseline.p95.toFixed(0)} | ${group.current.count} | ${group.current.p95.toFixed(0)} | ${group.p95DeltaMs >= 0 ? '+' : ''}${group.p95DeltaMs.toFixed(0)} ms (${percent(group.p95DeltaPercent)}) | ${rate(group.baseline.errorRate)} → ${rate(group.current.errorRate)} (${(group.errorRateDelta * 100 >= 0 ? '+' : '') + (group.errorRateDelta * 100).toFixed(0)} pp) | ${VERDICT_LABEL[group.verdict]} |`,
    );
  }
  lines.push(
    '',
    report.disclaimer,
    '',
    'No request arguments, response bodies or credentials are included in this report.',
  );
  return `${lines.join('\n')}\n`;
}
