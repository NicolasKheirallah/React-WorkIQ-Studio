import type { McpConnectResult, McpServerInfo, McpTool } from '@/lib/ipc-types';
import type { TraceRecord } from '@/lib/trace';
import type { Failure } from '@/lib/tool-error';

export type ConnectionKind = 'demo' | 'http' | 'stdio';

export interface ActiveConnection {
  kind: ConnectionKind;
  label: string;
  endpoint?: string;
  profileId?: string;
  command?: string;
  args?: string[];
  sessionId?: string;
  protocolVersion: string;
  era: 'modern' | 'legacy';
  server: McpServerInfo;
  capabilities: unknown;
  instructions?: string;
  tools: McpTool[];
  warnings: string[];
  connectedAt: string;
  synthetic: boolean;
}

export function activeConnectionFromResult(
  kind: 'http' | 'stdio',
  result: McpConnectResult,
  extras: { endpoint?: string; profileId?: string; command?: string; args?: string[] },
): ActiveConnection {
  const label =
    result.server.title ||
    result.server.name ||
    (kind === 'http' ? extras.endpoint : extras.command) ||
    'MCP server';
  return {
    kind,
    label,
    endpoint: extras.endpoint,
    profileId: extras.profileId,
    command: extras.command,
    args: extras.args,
    sessionId: result.sessionId,
    protocolVersion: result.protocolVersion,
    era: result.era,
    server: result.server,
    capabilities: result.capabilities,
    instructions: result.instructions,
    tools: result.tools,
    warnings: result.warnings,
    connectedAt: result.connectedAt,
    synthetic: false,
  };
}

export interface McpOutcome {
  status: 'success' | 'tool_error' | 'error' | 'cancelled';
  toolName: string;
  result?: Record<string, unknown>;
  error?: string;
  /** Which layer failed and what to do about it; set whenever the call did not succeed. */
  failure?: Failure;
  trace: TraceRecord | null;
  durationMs: number;
}
