import { describe, expect, it } from 'vitest';
import {
  buildTraceRegressionHtml,
  buildTraceRegressionMarkdown,
  buildTraceRegressionReport,
} from './trace-report';
import { createTraceRecord, type TraceRecord, type TraceResponseStatus } from './trace';

function trace(
  id: string,
  durationMs: number,
  timestamp: string,
  status: TraceResponseStatus = 'success',
): TraceRecord {
  const created = createTraceRecord({
    toolName: 'retrieve',
    provider: 'Offline demo',
    connectionLabel: 'Offline demo',
    synthetic: true,
    requestArguments: { sensitive: 'Bearer should-not-appear' },
    responseStatus: status,
    durationMs,
    includeResponseBody: false,
    redactEmails: false,
    spans: [],
  });
  return { ...created, id, timestamp };
}

function window(
  startHour: number,
  durations: number[],
  statuses?: TraceResponseStatus[],
): TraceRecord[] {
  return durations.map((durationMs, index) =>
    trace(
      `t${startHour}-${index}`,
      durationMs,
      `2026-12-20T0${startHour}:0${index}:00.000Z`,
      statuses?.[index] ?? 'success',
    ),
  );
}

describe('trace regression report', () => {
  it('flags a later-window p95 increase and sorts the newest window after the earlier one', () => {
    const report = buildTraceRegressionReport(
      [...window(5, [200, 210, 220]), ...window(1, [100, 110, 120])],
      '2026-12-20T02:00:00.000Z',
    );
    expect(report.baselineCount).toBe(3);
    expect(report.currentCount).toBe(3);
    const group = report.groups[0]!;
    expect(group.name).toBe('retrieve');
    expect(group.baseline.p95).toBe(120);
    expect(group.current.p95).toBe(220);
    expect(group.p95DeltaMs).toBe(100);
    expect(group.p95DeltaPercent).toBeCloseTo(83.33, 2);
    expect(group.verdict).toBe('regression');
    expect(report.baselineFrom).toBe('2026-12-20T01:00:00.000Z');
    expect(report.currentTo).toBe('2026-12-20T05:02:00.000Z');
  });

  it('flags an error-rate increase even when latency is unchanged', () => {
    const report = buildTraceRegressionReport(
      [
        ...window(1, [100, 100, 100, 100]),
        ...window(2, [100, 100, 100, 100], ['success', 'success', 'error', 'tool_error']),
      ],
      '2026-12-20T02:00:00.000Z',
    );
    const group = report.groups[0]!;
    expect(group.baseline.errorRate).toBe(0);
    expect(group.current.errorRate).toBe(0.5);
    expect(group.errorRateDelta).toBe(0.5);
    expect(group.verdict).toBe('regression');
  });

  it('marks a clear latency decrease as improved and calls sparse groups insufficient', () => {
    const improved = buildTraceRegressionReport([
      ...window(1, [200, 210, 220]),
      ...window(2, [100, 100, 100]),
    ]);
    expect(improved.groups[0]!.verdict).toBe('improved');
    const sparse = buildTraceRegressionReport([...window(1, [100]), ...window(2, [500])]);
    expect(sparse.groups[0]!.verdict).toBe('insufficient');
    expect(sparse.groups[0]!.baseline.count).toBe(1);
    expect(sparse.groups[0]!.current.count).toBe(1);
  });

  it('writes a Markdown table with the verdict and refuses to include arguments', () => {
    const report = buildTraceRegressionReport(
      [...window(1, [100, 110, 120]), ...window(2, [200, 210, 220])],
      '2026-12-20T02:00:00.000Z',
    );
    const markdown = buildTraceRegressionMarkdown(report);
    expect(markdown).toContain('# Trace regression report');
    expect(markdown).toContain('| retrieve | 3 | 120 | 3 | 220 | +100 ms (+83%) |');
    expect(markdown).toContain('REGRESSION');
    expect(markdown).toContain('Client-observed triage only.');
    expect(markdown).not.toContain('Bearer');
    expect(markdown).not.toContain('should-not-appear');
  });

  it('writes a script-free, escaped HTML report with a restrictive CSP', () => {
    const report = buildTraceRegressionReport(
      [...window(1, [100, 110, 120]), ...window(2, [200, 210, 220])],
      '2026-12-20T02:00:00.000Z',
    );
    report.groups[0]!.name = '<img src=x onerror=alert(1)> & co';
    const html = buildTraceRegressionHtml(report);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<h1>Trace regression report</h1>');
    expect(html).toContain('REGRESSION');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain("default-src 'none'; style-src 'unsafe-inline'");
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; co');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('Bearer');
    expect(html).not.toContain('should-not-appear');
  });
});
