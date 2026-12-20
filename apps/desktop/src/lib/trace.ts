import { newId, redactText, redactValue, type ToolAccess } from '@workiq-studio/core';

export type TraceSpanStatus = 'ok' | 'error' | 'cancelled';
export type TraceSpanKind = 'client' | 'transport' | 'local';

export interface TraceSpan {
  id: string;
  name: string;
  startMs: number;
  durationMs: number;
  status: TraceSpanStatus;
  kind: TraceSpanKind;
  detail?: string;
}

export type TraceResponseStatus = 'success' | 'tool_error' | 'error' | 'cancelled';
export type TraceProtocol = 'mcp' | 'graph' | 'a2a' | 'rest' | 'chat';
export type TraceSurface = 'mcp' | 'retrieval' | 'graph' | 'a2a' | 'rest' | 'chat';

export interface TracePolicySnapshot {
  access: ToolAccess;
  readOnlyMode: boolean;
  approved: boolean;
}

export interface TraceRecord {
  id: string;
  timestamp: string;
  correlationId: string;
  protocol: TraceProtocol;
  /** Optional for traces saved before this field existed; new records set it. */
  surface?: TraceSurface;
  operation: string;
  toolName?: string;
  provider: string;
  connectionLabel: string;
  synthetic: boolean;
  /** The sign-in profile and tenant used, so traces can be separated and removed per tenant. */
  profileId?: string;
  tenant?: string;
  request: {
    arguments: unknown;
    endpoint?: string;
    command?: string;
  };
  policy?: TracePolicySnapshot;
  response: {
    ok: boolean;
    status: TraceResponseStatus;
    durationMs: number;
    result?: unknown;
    error?: string;
    toolError?: boolean;
    omitted?: boolean;
  };
  spans: TraceSpan[];
}

export interface CreateTraceInput {
  profileId?: string;
  tenant?: string;
  toolName?: string;
  /** Defaults to `tools/call <toolName>`; non-MCP surfaces supply their own operation. */
  operation?: string;
  protocol?: TraceProtocol;
  surface?: TraceSurface;
  provider: string;
  connectionLabel: string;
  synthetic: boolean;
  requestArguments: unknown;
  endpoint?: string;
  command?: string;
  policy?: TracePolicySnapshot;
  responseStatus: TraceResponseStatus;
  durationMs: number;
  result?: unknown;
  error?: string;
  includeResponseBody: boolean;
  redactEmails: boolean;
  spans: Array<Omit<TraceSpan, 'id'> & { id?: string }>;
}

export function createTraceRecord(input: CreateTraceInput): TraceRecord {
  const redactionOptions = { redactEmails: input.redactEmails };
  const response: TraceRecord['response'] = {
    ok: input.responseStatus === 'success',
    status: input.responseStatus,
    durationMs: roundMs(input.durationMs),
    ...(input.responseStatus === 'tool_error' ? { toolError: true } : {}),
  };
  if (input.includeResponseBody && input.result !== undefined) {
    response.result = redactValue(input.result, redactionOptions);
  } else if (input.result !== undefined) {
    response.omitted = true;
  }
  if (input.error) {
    response.error = redactText(input.error, redactionOptions).slice(0, 4000);
  }
  return {
    id: newId('trace'),
    timestamp: new Date().toISOString(),
    correlationId: newId('corr'),
    protocol: input.protocol ?? 'mcp',
    ...(input.surface ? { surface: input.surface } : {}),
    operation:
      input.operation ??
      (input.toolName ? `tools/call ${input.toolName}` : 'request'),
    ...(input.toolName ? { toolName: input.toolName } : {}),
    provider: input.provider,
    connectionLabel: input.connectionLabel,
    synthetic: input.synthetic,
    ...(input.profileId ? { profileId: input.profileId } : {}),
    ...(input.tenant ? { tenant: input.tenant } : {}),
    request: {
      arguments: redactValue(input.requestArguments, redactionOptions),
      ...(input.endpoint ? { endpoint: redactText(input.endpoint, redactionOptions) } : {}),
      ...(input.command ? { command: redactText(input.command, redactionOptions) } : {}),
    },
    ...(input.policy ? { policy: input.policy } : {}),
    response,
    spans: input.spans.map((span) => ({
      ...span,
      id: span.id ?? newId('span'),
      startMs: roundMs(span.startMs),
      durationMs: roundMs(span.durationMs),
      ...(span.detail ? { detail: redactText(span.detail, redactionOptions).slice(0, 500) } : {}),
    })),
  };
}

export function roundMs(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

export function traceSpan(
  name: string,
  startMs: number,
  durationMs: number,
  kind: TraceSpanKind,
  status: TraceSpanStatus = 'ok',
  detail?: string,
): Omit<TraceSpan, 'id'> {
  return { name, startMs: roundMs(startMs), durationMs: roundMs(durationMs), kind, status, detail };
}

export function traceStatusLabel(trace: TraceRecord): string {
  switch (trace.response.status) {
    case 'success':
      return 'Success';
    case 'tool_error':
      return 'Tool error';
    case 'cancelled':
      return 'Cancelled';
    case 'error':
      return 'Error';
  }
}
