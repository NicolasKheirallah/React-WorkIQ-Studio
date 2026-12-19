import { sanitizeForExport } from '@workiq-studio/core';
import type { ConnectionProfile } from '@/app/store';
import type { AppInfo } from './ipc-types';
import type { TraceRecord } from './trace';

/**
 * What goes into a bug report: versions, settings, requested scopes and recent failures.
 * Never tokens, profile names, client or tenant ids, endpoints, arguments or results.
 */
export function buildDiagnostics(input: {
  app: AppInfo | null;
  userAgent: string;
  settings: object;
  profiles: ConnectionProfile[];
  traces: TraceRecord[];
}): string {
  const report = {
    app: input.app ?? 'browser preview',
    userAgent: input.userAgent,
    settings: input.settings,
    profiles: input.profiles.map((profile) => ({ scopes: profile.scopes })),
    recentErrors: input.traces
      .filter((trace) => !trace.response.ok)
      .slice(0, 5)
      .map((trace) => ({
        at: trace.timestamp,
        operation: trace.operation,
        status: trace.response.status,
        message: trace.response.error?.slice(0, 300),
      })),
  };
  return JSON.stringify(sanitizeForExport(report, { redactEmails: true }).value, null, 2);
}
