import { describe, expect, it } from 'vitest';
import {
  buildPrivacyReport,
  clearSavedTraceViews,
  readSavedViewCount,
  TRACE_VIEWS_STORAGE_KEY,
  type PrivacyCounts,
} from './privacy-inventory';

const counts: PrivacyCounts = {
  profiles: 2,
  traces: 5,
  savedRequests: 3,
  conversations: 1,
  crashReports: 0,
  approvals: 4,
  catalogSnapshots: 2,
  traceViews: 1,
  environments: 1,
};

describe('privacy inventory helpers', () => {
  it('counts saved trace views and tolerates malformed storage', () => {
    const storage = {
      getItem: (key: string) =>
        key === TRACE_VIEWS_STORAGE_KEY ? JSON.stringify([{ name: 'a' }, { name: 'b' }]) : null,
    };
    expect(readSavedViewCount(storage)).toBe(2);
    expect(readSavedViewCount({ getItem: () => '{"not":"an array"}' })).toBe(0);
    expect(readSavedViewCount({ getItem: () => 'not json' })).toBe(0);
    expect(readSavedViewCount({ getItem: () => null })).toBe(0);
  });

  it('clears only the saved trace-view key', () => {
    const calls: string[] = [];
    clearSavedTraceViews({ removeItem: (key) => calls.push(key) });
    expect(calls).toEqual([TRACE_VIEWS_STORAGE_KEY]);
  });

  it('builds a counts-only privacy report with no content or credential fields', () => {
    const report = buildPrivacyReport(counts, 0, '2026-12-20T02:00:00.000Z');
    expect(report.schemaVersion).toBe(1);
    expect(report.kind).toBe('workiq-studio.privacy-inventory');
    expect(report.telemetry).toBe('none');
    expect(report.counts).toEqual(counts);
    expect(report.note).toContain('not a content export');
    expect(JSON.stringify(report)).not.toMatch(
      /accessToken|refreshToken|clientSecret|message|arguments/,
    );
  });
});
