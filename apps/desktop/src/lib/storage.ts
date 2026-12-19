import type { StoredDocument } from './ipc-types';
import { desktop, isTauriRuntime } from './ipc';

const LOCAL_PREFIX = 'workiq-studio.documents.';

type LocalMap = Record<string, { document: unknown; createdAt: number; updatedAt: number }>;

function readLocalMap(collection: string): LocalMap {
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${collection}`);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as LocalMap) : {};
  } catch {
    return {};
  }
}

function writeLocalMap(collection: string, map: LocalMap): void {
  window.localStorage.setItem(`${LOCAL_PREFIX}${collection}`, JSON.stringify(map));
}

/**
 * Documents (traces, saved requests) are stored in SQLite in the desktop app and localStorage in
 * the browser preview. Both implementations receive only sanitized JSON; secrets never belong here.
 */
export async function listDocuments<T>(collection: string): Promise<StoredDocument<T>[]> {
  if (isTauriRuntime()) {
    return desktop.documentsList<T>(collection);
  }
  const map = readLocalMap(collection);
  return Object.entries(map)
    .map(([id, entry]) => ({
      collection,
      id,
      document: entry.document as T,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

export async function putDocument<T>(collection: string, id: string, document: T): Promise<StoredDocument<T>> {
  if (isTauriRuntime()) {
    return desktop.documentsPut(collection, id, document);
  }
  const map = readLocalMap(collection);
  const now = Date.now();
  const existing = map[id];
  map[id] = { document, createdAt: existing?.createdAt ?? now, updatedAt: now };
  writeLocalMap(collection, map);
  return {
    collection,
    id,
    document,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export async function deleteDocument(collection: string, id: string): Promise<boolean> {
  if (isTauriRuntime()) {
    return desktop.documentsDelete(collection, id);
  }
  const map = readLocalMap(collection);
  if (!(id in map)) return false;
  delete map[id];
  writeLocalMap(collection, map);
  return true;
}

export async function clearDocuments(collection: string): Promise<number> {
  if (isTauriRuntime()) {
    return desktop.documentsClear(collection);
  }
  const map = readLocalMap(collection);
  const count = Object.keys(map).length;
  window.localStorage.removeItem(`${LOCAL_PREFIX}${collection}`);
  return count;
}
