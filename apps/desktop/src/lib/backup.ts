/**
 * Backup of profiles, saved requests and environments. Tokens are not in the app window, so they
 * cannot be included. Safety settings are deliberately not restored from a file.
 */
import { sanitizeForExport } from '@workiq-studio/core';
import type { ConnectionProfile } from '@/app/store';
import type { SavedRequest } from './ipc-types';
import { variableProblem, type Environment } from './variables';

export interface Backup {
  profiles: ConnectionProfile[];
  requests: SavedRequest[];
  environments: Environment[];
}

const KIND = 'workiq-studio-backup';

export function buildBackup(data: Backup): string {
  return JSON.stringify(
    {
      kind: KIND,
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      ...sanitizeForExport(data).value,
    },
    null,
    2,
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const strings = (value: Record<string, unknown>, keys: string[]) =>
  keys.every((key) => typeof value[key] === 'string');

export function readBackup(text: string): Backup {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || data.kind !== KIND) throw new Error('This is not a WorkIQ Studio backup.');
  const list = (key: string) => (Array.isArray(data[key]) ? data[key].filter(isRecord) : []);
  return {
    profiles: list('profiles').filter(
      (entry) =>
        strings(entry, ['id', 'name', 'clientId', 'tenant']) && Array.isArray(entry.scopes),
    ) as unknown as ConnectionProfile[],
    requests: list('requests').filter(
      (entry) =>
        strings(entry, ['id', 'name', 'toolName', 'createdAt']) &&
        ['demo', 'http', 'stdio'].includes(entry.transportKind as string) &&
        isRecord(entry.arguments),
    ) as unknown as SavedRequest[],
    environments: list('environments').flatMap((entry) => {
      if (!strings(entry, ['id', 'name']) || !isRecord(entry.variables)) return [];
      const variables = Object.fromEntries(
        Object.entries(entry.variables).filter(
          (pair): pair is [string, string] =>
            typeof pair[1] === 'string' && variableProblem(pair[0], pair[1]) === null,
        ),
      );
      return [{ id: entry.id as string, name: entry.name as string, variables }];
    }),
  };
}
