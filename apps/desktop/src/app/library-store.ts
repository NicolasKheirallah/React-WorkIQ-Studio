import { create } from 'zustand';
import type { SavedRequest } from '@/lib/ipc-types';
import type { TraceRecord } from '@/lib/trace';
import { useAppStore } from './store';
import {
  clearDocuments,
  countQuarantined,
  deleteDocument,
  listDocuments,
  pruneDocuments,
  putDocument,
} from '@/lib/storage';

const TRACES = 'traces';
const SAVED_REQUESTS = 'saved_requests';
const MAX_TRACES_IN_MEMORY = 500;

interface LibraryState {
  traces: TraceRecord[];
  savedRequests: SavedRequest[];
  hydrated: boolean;
  storageError: string | null;
  hydrate: () => Promise<void>;
  addTrace: (trace: TraceRecord) => Promise<void>;
  deleteTrace: (traceId: string) => Promise<void>;
  clearTraces: () => Promise<void>;
  /** Permanently deletes stored traces beyond the newest `keep`. */
  pruneTraces: (keep: number) => Promise<void>;
  saveRequest: (request: SavedRequest) => Promise<void>;
  deleteRequest: (requestId: string) => Promise<void>;
  clearSavedRequests: () => Promise<void>;
  dismissStorageError: () => void;
}

let hydratePromise: Promise<void> | null = null;

export const useLibraryStore = create<LibraryState>((set, get) => ({
  traces: [],
  savedRequests: [],
  hydrated: false,
  storageError: null,
  hydrate: async () => {
    if (get().hydrated) return;
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const [traceDocuments, requestDocuments] = await Promise.all([
          listDocuments<TraceRecord>(TRACES, MAX_TRACES_IN_MEMORY),
          listDocuments<SavedRequest>(SAVED_REQUESTS),
        ]);
        const traces = traceDocuments
          .map((entry) => entry.document)
          .filter(isTraceRecord)
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        const savedRequests = requestDocuments
          .map((entry) => entry.document)
          .filter(isSavedRequest)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const unreadable = await countQuarantined();
        const storageError =
          unreadable > 0
            ? `${unreadable} stored record${unreadable === 1 ? ' was' : 's were'} unreadable and set aside. Everything else loaded. Clearing that history deletes them.`
            : null;
        set({ traces, savedRequests, hydrated: true, storageError });
      } catch (error) {
        set({
          hydrated: true,
          storageError: error instanceof Error ? error.message : 'Local storage could not be read.',
        });
      } finally {
        hydratePromise = null;
      }
    })();
    return hydratePromise;
  },
  addTrace: async (trace) => {
    set((state) => ({
      traces: [trace, ...state.traces.filter((item) => item.id !== trace.id)].slice(
        0,
        MAX_TRACES_IN_MEMORY,
      ),
    }));
    try {
      await putDocument(TRACES, trace.id, trace);
      const keep = useAppStore.getState().settings.traceRetention;
      if (keep > 0) await pruneDocuments(TRACES, keep);
    } catch (error) {
      set({
        storageError: `Trace was kept in memory but could not be saved locally: ${messageOf(error)}`,
      });
    }
  },
  deleteTrace: async (traceId) => {
    set((state) => ({ traces: state.traces.filter((trace) => trace.id !== traceId) }));
    try {
      await deleteDocument(TRACES, traceId);
    } catch (error) {
      set({ storageError: `Could not delete the stored trace: ${messageOf(error)}` });
    }
  },
  clearTraces: async () => {
    set({ traces: [] });
    try {
      await clearDocuments(TRACES);
    } catch (error) {
      set({ storageError: `Could not clear stored traces: ${messageOf(error)}` });
    }
  },
  pruneTraces: async (keep) => {
    set((state) => ({ traces: state.traces.slice(0, keep) }));
    try {
      await pruneDocuments(TRACES, keep);
    } catch (error) {
      set({ storageError: `Could not remove older traces: ${messageOf(error)}` });
    }
  },
  saveRequest: async (request) => {
    set((state) => ({
      savedRequests: [
        request,
        ...state.savedRequests.filter((item) => item.id !== request.id),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }));
    try {
      await putDocument(SAVED_REQUESTS, request.id, request);
    } catch (error) {
      set({
        storageError: `The request was kept in memory but could not be saved locally: ${messageOf(error)}`,
      });
    }
  },
  deleteRequest: async (requestId) => {
    set((state) => ({
      savedRequests: state.savedRequests.filter((request) => request.id !== requestId),
    }));
    try {
      await deleteDocument(SAVED_REQUESTS, requestId);
    } catch (error) {
      set({ storageError: `Could not delete the saved request: ${messageOf(error)}` });
    }
  },
  clearSavedRequests: async () => {
    set({ savedRequests: [] });
    try {
      await clearDocuments(SAVED_REQUESTS);
    } catch (error) {
      set({ storageError: `Could not clear saved requests: ${messageOf(error)}` });
    }
  },
  dismissStorageError: () => set({ storageError: null }),
}));

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isTraceRecord(value: unknown): value is TraceRecord {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as TraceRecord).id === 'string' &&
    typeof (value as TraceRecord).timestamp === 'string' &&
    !!(value as TraceRecord).response
  );
}

function isSavedRequest(value: unknown): value is SavedRequest {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as SavedRequest).id === 'string' &&
    typeof (value as SavedRequest).toolName === 'string' &&
    typeof (value as SavedRequest).name === 'string'
  );
}
