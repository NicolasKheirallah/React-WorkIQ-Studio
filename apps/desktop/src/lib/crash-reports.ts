import { newId, redactText } from '@workiq-studio/core';
import {
  clearDocuments,
  deleteDocument,
  listDocuments,
  pruneDocuments,
  putDocument,
} from './storage';

export const CRASH_REPORTS_COLLECTION = 'crash_reports';
export const MAX_LOCAL_CRASH_REPORTS = 10;
const MAX_MESSAGE_CHARS = 600;
const MAX_STACK_CHARS = 6000;

export type CrashKind = 'render-error' | 'window-error' | 'unhandled-rejection';

export interface CrashReport {
  id: string;
  kind: CrashKind;
  occurredAt: string;
  message: string;
  stack: string;
}

const KINDS: CrashKind[] = ['render-error', 'window-error', 'unhandled-rejection'];

function clean(value: string, max: number): string {
  return redactText(value.replace(/\r\n/g, '\n')).slice(0, max);
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return 'An unexpected error occurred.';
  }
}

/** Turn an error into the small, redacted record that may be saved locally with opt-in. */
export function toCrashReport(
  kind: CrashKind,
  error: unknown,
  stack: string | undefined,
  occurredAt = new Date().toISOString(),
  id = newId('crash'),
): CrashReport {
  const ownStack = error instanceof Error ? (error.stack ?? '') : '';
  return {
    id,
    kind,
    occurredAt,
    message: clean(messageOf(error), MAX_MESSAGE_CHARS) || 'An unexpected error occurred.',
    stack: clean(stack || ownStack, MAX_STACK_CHARS),
  };
}

export function isCrashReport(value: unknown): value is CrashReport {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<CrashReport>;
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.kind === 'string' &&
    KINDS.includes(record.kind as CrashKind) &&
    typeof record.occurredAt === 'string' &&
    typeof record.message === 'string' &&
    typeof record.stack === 'string'
  );
}

export async function listCrashReports(): Promise<CrashReport[]> {
  const documents = await listDocuments<CrashReport>(CRASH_REPORTS_COLLECTION);
  return documents
    .map((entry) => entry.document)
    .filter(isCrashReport)
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt));
}

/** Captures one redacted report; caller decides whether the opt-in allows calling this. */
export async function captureCrash(kind: CrashKind, error: unknown, stack?: string): Promise<void> {
  const report = toCrashReport(kind, error, stack);
  await putDocument(CRASH_REPORTS_COLLECTION, report.id, report);
  await pruneDocuments(CRASH_REPORTS_COLLECTION, MAX_LOCAL_CRASH_REPORTS);
}

export async function deleteCrashReport(id: string): Promise<boolean> {
  return deleteDocument(CRASH_REPORTS_COLLECTION, id);
}

export async function clearCrashReports(): Promise<number> {
  return clearDocuments(CRASH_REPORTS_COLLECTION);
}
