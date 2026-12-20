import { describe, expect, it } from 'vitest';
import { compareTraces, latencyStats, toOtlp } from './trace-tools';
import type { TraceRecord } from './trace';

const trace = (id: string, ms: number, result: unknown, ok = true) =>
  ({
    id,
    timestamp: '2026-12-20T10:00:00.000Z',
    correlationId: 'corr-1',
    operation: 'tools/call',
    toolName: 'fetch',
    protocol: 'mcp',
    synthetic: true,
    request: { arguments: { a: 1 } },
    response: { ok, status: ok ? 'success' : 'error', durationMs: ms, result },
    spans: [],
  }) as unknown as TraceRecord;

describe('compareTraces', () => {
  it('lists the paths that differ and the change in duration', () => {
    const diff = compareTraces(trace('a', 10, { x: [1, 2] }), trace('b', 25, { x: [1, 3], y: 0 }));
    expect(diff.durationDeltaMs).toBe(15);
    expect(diff.paths).toEqual(['response.result.x.1', 'response.result.y']);
  });
});

describe('latencyStats', () => {
  it('reports count, median and 95th percentile per tool', () => {
    const traces = [10, 20, 30, 40].map((ms, i) => trace(String(i), ms, null));
    expect(latencyStats(traces)).toEqual([{ name: 'fetch', count: 4, p50: 20, p95: 40 }]);
  });
});

describe('toOtlp', () => {
  it('writes one span per trace with hex ids and no payloads', () => {
    const out = toOtlp([trace('a', 5, { secret: 'x' }, false)]);
    const span = out.resourceSpans[0]!.scopeSpans[0]!.spans[0]!;
    expect(span.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(span.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(span.status.code).toBe(2);
    expect(JSON.stringify(out)).not.toContain('secret');
  });
});
