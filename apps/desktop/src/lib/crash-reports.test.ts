import { beforeEach, describe, expect, it } from 'vitest';
import {
  CRASH_REPORTS_COLLECTION,
  captureCrash,
  clearCrashReports,
  deleteCrashReport,
  isCrashReport,
  listCrashReports,
  MAX_LOCAL_CRASH_REPORTS,
  toCrashReport,
} from './crash-reports';

describe('local crash reports', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('redacts credentials and caps strings before saving a report', () => {
    const report = toCrashReport(
      'render-error',
      new Error(`Bearer secret-token-value ${'x'.repeat(1000)}`),
      `at App (https://x.test/app.js) ${'y'.repeat(7000)}`,
      '2026-12-20T02:00:00.000Z',
      'crash_1',
    );
    expect(report.kind).toBe('render-error');
    expect(report.occurredAt).toBe('2026-12-20T02:00:00.000Z');
    expect(report.message.length).toBeLessThanOrEqual(600);
    expect(report.stack.length).toBeLessThanOrEqual(6000);
    expect(report.message).not.toContain('secret-token-value');
    expect(report.message).toContain('[REDACTED]');
    expect(isCrashReport(report)).toBe(true);
    expect(isCrashReport({ ...report, kind: 'other' })).toBe(false);
  });

  it('stores, sorts, deletes and clears redacted reports', async () => {
    await captureCrash('window-error', new Error('first'), 'stack first');
    await captureCrash('unhandled-rejection', 'plain string reason', 'stack second');
    const reports = await listCrashReports();
    expect(reports).toHaveLength(2);
    expect(reports.map((report) => report.message)).toEqual(
      expect.arrayContaining(['first', 'plain string reason']),
    );
    expect(await deleteCrashReport(reports[0]!.id)).toBe(true);
    expect(await listCrashReports()).toHaveLength(1);
    expect(await clearCrashReports()).toBe(1);
    expect(await listCrashReports()).toEqual([]);
  });

  it('keeps only the newest configured number of reports', async () => {
    await Promise.all(
      Array.from({ length: MAX_LOCAL_CRASH_REPORTS + 3 }, (_, index) =>
        captureCrash('window-error', new Error(`report ${index}`), ''),
      ),
    );
    const reports = await listCrashReports();
    expect(reports).toHaveLength(MAX_LOCAL_CRASH_REPORTS);
    expect(
      localStorage.getItem(`workiq-studio.documents.${CRASH_REPORTS_COLLECTION}`),
    ).not.toBeNull();
  });
});
