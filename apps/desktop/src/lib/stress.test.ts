import { describe, expect, it } from 'vitest';
import type { TraceRecord } from './trace';
import { buildTraceRegressionReport } from './trace-report';
import { listDocuments, pruneDocuments } from './storage';

const TOOLS = ['retrieve', 'ask', 'fetch', 'search_paths', 'get_schema', 'chat'];

function largeTraceSet(count: number): TraceRecord[] {
  return Array.from({ length: count }, (_, index) => {
    const toolName = TOOLS[index % TOOLS.length]!;
    return {
      id: `stress-${index}`,
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
      correlationId: `correlation-${index}`,
      protocol: 'mcp',
      operation: `tools/call ${toolName}`,
      toolName,
      provider: 'Offline demo',
      connectionLabel: 'Offline demo',
      synthetic: true,
      request: { arguments: { index } },
      response: { ok: true, status: 'success', durationMs: index % 900 },
      spans: [],
    };
  });
}

describe('stress smoke instead of a benchmark', () => {
  it('builds a per-tool regression report for 6,000 traces without quadratic cost', () => {
    const traces = largeTraceSet(6000);
    const started = performance.now();
    const report = buildTraceRegressionReport(traces, '2026-12-20T03:00:00.000Z');
    const elapsed = performance.now() - started;
    expect(report.totalTraces).toBe(6000);
    expect(report.groups).toHaveLength(TOOLS.length);
    expect(report.groups.every((group) => group.baseline.count === 500)).toBe(true);
    expect(report.groups.every((group) => group.current.count === 500)).toBe(true);
    // Deliberately generous: catches accidental quadratic sorts, not a slow CI runner.
    expect(elapsed).toBeLessThan(5000);
    console.info(`stress: trace report 6,000 traces in ${elapsed.toFixed(0)} ms`);
  }, 20_000);

  it('lists and prunes a 3,000-record collection without touching its sibling', async () => {
    window.localStorage.clear();
    const records = Object.fromEntries(
      Array.from({ length: 3000 }, (_, index) => [
        `stress-${index}`,
        { document: { index }, createdAt: index, updatedAt: index },
      ]),
    );
    window.localStorage.setItem('workiq-studio.documents.traces', JSON.stringify(records));
    window.localStorage.setItem(
      'workiq-studio.documents.saved_requests',
      JSON.stringify({ keep: { document: { id: 'keep' }, createdAt: 1, updatedAt: 1 } }),
    );
    const started = performance.now();
    expect(await listDocuments('traces', 500)).toHaveLength(500);
    expect(await pruneDocuments('traces', 500)).toBe(2500);
    expect(await listDocuments('traces')).toHaveLength(500);
    expect(await listDocuments('saved_requests')).toHaveLength(1);
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(5000);
    console.info(`stress: storage 3,000 → 500 records in ${elapsed.toFixed(0)} ms`);
  }, 20_000);
});
