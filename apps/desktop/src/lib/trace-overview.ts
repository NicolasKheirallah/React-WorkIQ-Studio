import type { TraceRecord } from './trace';
import { classifyToolError, type FailureKind } from './tool-error';

export type OverviewFailureKind = FailureKind | 'cancelled';

export interface TraceOverviewFailure {
  kind: OverviewFailureKind;
  label: string;
  count: number;
}

export interface TraceOverviewSurface {
  name: string;
  count: number;
  errors: number;
  errorRate: number;
  p95: number;
}

export interface TraceOverview {
  total: number;
  success: number;
  errors: number;
  cancelled: number;
  successRate: number;
  errorRate: number;
  p50: number;
  p95: number;
  failures: TraceOverviewFailure[];
  surfaces: TraceOverviewSurface[];
}

const FAILURE_LABEL: Record<OverviewFailureKind, string> = {
  throttled: 'Throttled',
  forbidden: 'Not allowed (403)',
  sign_in: 'Sign-in (401)',
  server_error: 'Server error (5xx)',
  network: 'Network / timeout',
  protocol: 'Protocol / bad request',
  not_sent: 'Blocked before sending',
  tool_error: 'Tool error',
  other: 'Other error',
  cancelled: 'Cancelled by the user',
};

function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function failureKind(trace: TraceRecord): OverviewFailureKind | null {
  if (trace.response.status === 'success') return null;
  if (trace.response.status === 'cancelled') return 'cancelled';
  if (trace.response.status === 'tool_error') return classifyToolError(trace.response.result).kind;
  const message = trace.response.error ?? '';
  if (/429|too many requests|throttl/i.test(message)) return 'throttled';
  if (/403|forbidden/i.test(message)) return 'forbidden';
  if (/401|unauthori[sz]ed|invalid.*token|expired/i.test(message)) return 'sign_in';
  if (/network|timed? ?out|econn|abort/i.test(message)) return 'network';
  if (/\b5\d\d\b|service unavailable|server error/i.test(message)) return 'server_error';
  return 'other';
}

/** Fast, read-only aggregate over the local traces. It never reads inside arguments or results. */
export function buildTraceOverview(traces: readonly TraceRecord[]): TraceOverview {
  const durations = traces.map((trace) => trace.response.durationMs).sort((a, b) => a - b);
  const failureCounts = new Map<OverviewFailureKind, number>();
  const surfaceCounts = new Map<string, { count: number; errors: number; durations: number[] }>();
  let success = 0;
  let errors = 0;
  let cancelled = 0;
  for (const trace of traces) {
    const failure = failureKind(trace);
    if (failure) failureCounts.set(failure, (failureCounts.get(failure) ?? 0) + 1);
    if (trace.response.status === 'success') success += 1;
    else if (trace.response.status === 'cancelled') cancelled += 1;
    else errors += 1;
    const name = trace.surface ?? trace.protocol;
    const surface = surfaceCounts.get(name) ?? { count: 0, errors: 0, durations: [] };
    surface.count += 1;
    surface.durations.push(trace.response.durationMs);
    if (failure && failure !== 'cancelled') surface.errors += 1;
    surfaceCounts.set(name, surface);
  }
  const total = traces.length;
  const failures = [...failureCounts]
    .map(([kind, count]) => ({ kind, label: FAILURE_LABEL[kind], count }))
    .sort((left, right) => right.count - left.count || left.kind.localeCompare(right.kind));
  const surfaces = [...surfaceCounts]
    .map(([name, value]) => {
      const sorted = value.durations.sort((a, b) => a - b);
      return {
        name,
        count: value.count,
        errors: value.errors,
        errorRate: value.count === 0 ? 0 : value.errors / value.count,
        p95: percentile(sorted, 0.95),
      };
    })
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));
  return {
    total,
    success,
    errors,
    cancelled,
    successRate: total === 0 ? 0 : success / total,
    errorRate: total === 0 ? 0 : errors / total,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    failures,
    surfaces,
  };
}
