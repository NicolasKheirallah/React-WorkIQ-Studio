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

export const session: { saved: PlaygroundState | null } = { saved: null };
