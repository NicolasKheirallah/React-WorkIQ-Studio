/**
 * Says which layer a failed tool call failed in, from what the server actually returned.
 * Work IQ can report a downstream 429 or 403 inside a successful HTTP response, and the shape of
 * that body is not a published contract, so it is read defensively: a value is used only when it is
 * clearly labelled as a status, a delay or a request id.
 */
import { contentText } from './mcp-result';
import type { ApiErrorShape } from './ipc-types';

export type FailureKind =
  | 'throttled'
  | 'forbidden'
  | 'sign_in'
  | 'server_error'
  | 'network'
  | 'protocol'
  | 'not_sent'
  | 'tool_error'
  | 'other';

export interface Failure {
  kind: FailureKind;
  label: string;
  advice: string;
  status?: number;
  retryAfterSeconds?: number;
  correlationIds: Array<{ name: string; value: string }>;
}

interface Facts {
  status?: number;
  retryAfterSeconds?: number;
  ids: Map<string, string>;
}

const STATUS_KEYS = new Set(['status', 'statuscode', 'status_code', 'httpstatus', 'code']);
const RETRY_KEYS = new Set([
  'retryafter',
  'retry_after',
  'retry-after',
  'retryafterseconds',
  'retrydelay',
]);
const ID_NAMES: Record<string, string> = {
  'request-id': 'request-id',
  requestid: 'request-id',
  'client-request-id': 'client-request-id',
  clientrequestid: 'client-request-id',
  correlationid: 'correlation-id',
  'correlation-id': 'correlation-id',
  'x-ms-correlation-id': 'correlation-id',
};
const ID_VALUE = /^[A-Za-z0-9._:-]{6,128}$/;

function asNumber(value: unknown): number | undefined {
  const number =
    typeof value === 'string' && /^\d{1,5}$/.test(value.trim()) ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 ? number : undefined;
}

function readObject(value: unknown, facts: Facts, depth: number): void {
  if (depth > 4 || !value || typeof value !== 'object') return;
  for (const [rawKey, entry] of Object.entries(value)) {
    const key = rawKey.toLowerCase();
    const number = asNumber(entry);
    if (STATUS_KEYS.has(key) && number !== undefined && number >= 400 && number < 600) {
      facts.status ??= number;
    } else if (RETRY_KEYS.has(key) && number !== undefined) {
      facts.retryAfterSeconds ??= number;
    } else if (Object.hasOwn(ID_NAMES, key) && typeof entry === 'string' && ID_VALUE.test(entry)) {
      const name = ID_NAMES[key]!;
      if (!facts.ids.has(name)) facts.ids.set(name, entry);
    } else {
      readObject(entry, facts, depth + 1);
    }
  }
}

function readText(text: string, facts: Facts): void {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      readObject(JSON.parse(trimmed), facts, 0);
      return;
    } catch {
      // Not JSON after all; fall through to the labelled-phrase patterns.
    }
  }
  const status =
    /\b(?:HTTP|status(?: code)?)[\s:=/]{1,3}([45]\d\d)\b/i.exec(text) ??
    /\b(429) Too Many Requests\b|\b(403) Forbidden\b|\b(401) Unauthorized\b|\b(503) Service Unavailable\b/i.exec(
      text,
    );
  if (status) facts.status ??= Number(status.slice(1).find(Boolean));
  const retry = /\bretry[- ](?:after|in)[\s:=]{1,3}(\d{1,5})\b/i.exec(text);
  if (retry) facts.retryAfterSeconds ??= Number(retry[1]);
  for (const match of text.matchAll(
    /\b(client-request-id|request-id|correlation[- ]?id)["']?\s*[:=]\s*["']?([A-Za-z0-9._:-]{6,128})/gi,
  )) {
    const name = ID_NAMES[match[1]!.toLowerCase().replace(' ', '-')]!;
    if (!facts.ids.has(name)) facts.ids.set(name, match[2]!.replace(/[.:]+$/, ''));
  }
}

function kindForStatus(status: number | undefined, fallback: FailureKind): FailureKind {
  if (status === 429) return 'throttled';
  if (status === 403) return 'forbidden';
  if (status === 401) return 'sign_in';
  if (status !== undefined && status >= 500) return 'server_error';
  return fallback;
}

function adviceFor(kind: FailureKind, retryAfterSeconds?: number): string {
  switch (kind) {
    case 'throttled':
      return retryAfterSeconds === undefined
        ? 'Wait before running this again, and wait longer each time. Studio never retries on its own.'
        : `Wait ${retryAfterSeconds} seconds before running this again. Studio never retries on its own.`;
    case 'forbidden':
      return 'The account is signed in but is not allowed to do this. Check the profile’s scopes, administrator consent and licence.';
    case 'sign_in':
      return 'Sign in again from Connections, or pick a signed-in profile for this connection.';
    case 'server_error':
      return 'The service failed. A read-only call is safe to run again later. Check what a write did before repeating it.';
    case 'network':
      return 'No answer arrived. Check the endpoint and your network. A write may still have happened.';
    case 'protocol':
      return 'The server rejected the request itself. Check the tool name and arguments against its schema.';
    case 'not_sent':
      return 'Nothing left this machine.';
    case 'tool_error':
      return 'The server ran the call and reported a failure. Its message is below, with secrets removed.';
    case 'other':
      return 'See the message below and the trace for details.';
  }
}

const KIND_TITLE: Record<FailureKind, string> = {
  throttled: 'Throttled',
  forbidden: 'Not allowed',
  sign_in: 'Sign-in needed',
  server_error: 'Server error',
  network: 'No response',
  protocol: 'Protocol error',
  not_sent: 'Not sent',
  tool_error: 'Tool error',
  other: 'Failed',
};

function build(kind: FailureKind, label: string, facts: Facts): Failure {
  return {
    kind,
    label:
      facts.retryAfterSeconds === undefined
        ? label
        : `${label} · retry after ${facts.retryAfterSeconds} s`,
    advice: adviceFor(kind, facts.retryAfterSeconds),
    ...(facts.status === undefined ? {} : { status: facts.status }),
    ...(facts.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: facts.retryAfterSeconds }),
    correlationIds: [...facts.ids].map(([name, value]) => ({ name, value })),
  };
}

/** For a result the server returned with `isError: true`. Pass the redacted result. */
export function classifyToolError(result: unknown): Failure {
  const facts: Facts = { ids: new Map() };
  const record = (result ?? {}) as Record<string, unknown>;
  readObject(record.structuredContent, facts, 0);
  readText(contentText(result), facts);
  const label =
    facts.status === undefined ? 'Tool error' : `Tool error · downstream ${facts.status}`;
  return build(kindForStatus(facts.status, 'tool_error'), label, facts);
}

const NOT_SENT = new Set([
  'write_approval_declined',
  'read_only_violation',
  'confirmation_pending',
]);
const NETWORK = new Set([
  'network_timeout',
  'network_connect_failed',
  'network_error',
  'mcp_stdio_timeout',
  'mcp_stdio_closed',
]);

/** For a call that did not produce a result. */
export function classifyCallError(error: ApiErrorShape): Failure {
  const facts: Facts = { ids: new Map() };
  const details = (error.details ?? {}) as Record<string, unknown>;
  const status = asNumber(details.status);
  if (status !== undefined) facts.status = status;
  const retry = asNumber(details.retryAfter);
  if (retry !== undefined) facts.retryAfterSeconds = retry;

  if (NOT_SENT.has(error.code)) return build('not_sent', KIND_TITLE.not_sent, facts);
  if (NETWORK.has(error.code)) return build('network', KIND_TITLE.network, facts);
  if (typeof details.jsonRpcCode === 'number') {
    return build('protocol', `${KIND_TITLE.protocol} · JSON-RPC ${details.jsonRpcCode}`, facts);
  }
  const fallback: FailureKind =
    error.code === 'mcp_auth_required' || error.code === 'auth_required' ? 'sign_in' : 'other';
  const kind = kindForStatus(facts.status, error.code === 'rate_limited' ? 'throttled' : fallback);
  const label =
    facts.status === undefined ? KIND_TITLE[kind] : `${KIND_TITLE[kind]} · HTTP ${facts.status}`;
  return build(kind, label, facts);
}

/** Text to paste into a support ticket: identifiers and the outcome, never server text or arguments. */
export function supportSummary(
  failure: Failure,
  context: { toolName: string; timestamp?: string; studioCorrelationId?: string },
): string {
  return [
    `Tool: ${context.toolName}`,
    ...(context.timestamp ? [`Time: ${context.timestamp}`] : []),
    `Outcome: ${failure.label}`,
    ...failure.correlationIds.map((id) => `${id.name}: ${id.value}`),
    ...(context.studioCorrelationId ? [`Studio trace: ${context.studioCorrelationId}`] : []),
  ].join('\n');
}
