/**
 * Keeps the MCP session and unsent drafts while other pages are open. Memory only: nothing here is
 * written to disk, so a restart starts clean.
 */
import type { ToolWithPolicy } from '@/lib/ipc-types';
import type { ActiveConnection, McpOutcome } from './mcp-types';

export interface PlaygroundState {
  connection: ActiveConnection;
  tools: ToolWithPolicy[];
  selectedName: string | null;
  drafts: Record<string, string>;
  argsText: string;
  outcome: McpOutcome | null;
}

export const session: { saved: PlaygroundState | null; parked: PlaygroundState[] } = {
  saved: null,
  /** Other live sessions kept open, newest first. */
  parked: [],
};

export const MAX_PARKED = 3;

/** Keeps the newest sessions and returns the ones that no longer fit, to be disconnected. */
export function setParkedSessions(next: PlaygroundState[]): PlaygroundState[] {
  session.parked = next.slice(0, MAX_PARKED);
  return next.slice(MAX_PARKED);
}

/** What is connected now, for the top bar. */
export interface ActiveSummary {
  label: string;
  synthetic: boolean;
}

let active: ActiveSummary | null = null;
const listeners = new Set<() => void>();

export const activeSession = {
  get: () => active,
  set(next: ActiveSummary | null) {
    active = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
