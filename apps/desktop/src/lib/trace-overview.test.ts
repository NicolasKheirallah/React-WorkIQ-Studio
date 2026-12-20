import { describe, expect, it } from 'vitest';
import { buildTraceOverview } from './trace-overview';
import {
  createTraceRecord,
  type TraceRecord,
  type TraceResponseStatus,
  type TraceSurface,
} from './trace';

function trace(
  id: string,
  durationMs: number,
  status: TraceResponseStatus,
  options: { surface?: TraceSurface; error?: string; result?: unknown } = {},
): TraceRecord {
  return {
    ...createTraceRecord({
      toolName: 'retrieve',
      provider: 'Offline demo',
      connectionLabel: 'Offline demo',
      synthetic: true,
      requestArguments: {},
      responseStatus: status,
      durationMs,
      result: options.result,
      error: options.error,
      includeResponseBody: true,
      redactEmails: false,
      spans: [],
    }),
    id,
    surface: options.surface,
  };
}

describe('trace overview aggregation', () => {
  it('counts success, error, tool-error, cancelled and failure layers', () => {
    const overview = buildTraceOverview([
      trace('s1', 100, 'success'),
      trace('s2', 200, 'success'),
      trace('e1', 300, 'error', { error: 'HTTP 403 Forbidden' }),
      trace('e2', 400, 'tool_error', { result: { structuredContent: { status: 429 } } }),
      trace('c1', 50, 'cancelled'),
    ]);
    expect(overview.total).toBe(5);
    expect(overview.success).toBe(2);
    expect(overview.errors).toBe(2);
    expect(overview.cancelled).toBe(1);
    expect(overview.successRate).toBe(0.4);
    expect(overview.errorRate).toBe(0.4);
    expect(overview.p50).toBe(200);
    expect(overview.p95).toBe(400);
    expect(overview.failures).toEqual([
      { kind: 'cancelled', label: 'Cancelled by the user', count: 1 },
      { kind: 'forbidden', label: 'Not allowed (403)', count: 1 },
      { kind: 'throttled', label: 'Throttled', count: 1 },
    ]);
  });

  it('groups by surface with count, error rate and p95', () => {
    const overview = buildTraceOverview([
      trace('a', 100, 'success', { surface: 'retrieval' }),
      trace('b', 300, 'error', { surface: 'retrieval', error: 'HTTP 500 server error' }),
      trace('c', 50, 'success', { surface: 'chat' }),
    ]);
    expect(overview.surfaces).toEqual([
      {
        name: 'retrieval',
        count: 2,
        errors: 1,
        errorRate: 0.5,
        p95: 300,
      },
      { name: 'chat', count: 1, errors: 0, errorRate: 0, p95: 50 },
    ]);
  });

  it('returns empty aggregates without dividing by zero', () => {
    expect(buildTraceOverview([])).toMatchObject({
      total: 0,
      successRate: 0,
      errorRate: 0,
      failures: [],
      surfaces: [],
    });
  });
});
