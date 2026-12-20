export const TRACE_VIEWS_STORAGE_KEY = 'workiq-studio.trace-views.v1';

export interface PrivacyCounts {
  profiles: number;
  traces: number;
  savedRequests: number;
  conversations: number;
  crashReports: number;
  approvals: number;
  catalogSnapshots: number;
  traceViews: number;
  environments: number;
}

export function readSavedViewCount(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): number {
  try {
    const value: unknown = JSON.parse(storage.getItem(TRACE_VIEWS_STORAGE_KEY) ?? '[]');
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
}

export function clearSavedTraceViews(
  storage: Pick<Storage, 'removeItem'> = window.localStorage,
): void {
  storage.removeItem(TRACE_VIEWS_STORAGE_KEY);
}

export interface PrivacyReport {
  schemaVersion: 1;
  kind: 'workiq-studio.privacy-inventory';
  generatedAt: string;
  telemetry: 'none';
  counts: PrivacyCounts;
  traceRetention: number;
  note: string;
}

/** Counts only: intentionally excludes profile names, arguments, messages and every credential. */
export function buildPrivacyReport(
  counts: PrivacyCounts,
  traceRetention: number,
  generatedAt: string,
): PrivacyReport {
  return {
    schemaVersion: 1,
    kind: 'workiq-studio.privacy-inventory',
    generatedAt,
    telemetry: 'none',
    counts,
    traceRetention,
    note: 'Local inventory counts only, not a content export. Tokens stay in the OS keychain; no telemetry or upload is included.',
  };
}
