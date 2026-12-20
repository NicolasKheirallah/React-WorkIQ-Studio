/**
 * Runs an exported collection without the app window. Write tools are never called. Speaks the
 * 2025-11-25 `initialize` handshake over Streamable HTTP; stdio servers are not supported.
 */
import { runPasses, type CallOutcome, type RunRow } from '@/lib/assertions';
import { diffCatalogs, snapshotTools, type CatalogTool } from '@/lib/catalog';
import { DEMO_TOOLS, invokeDemoTool } from '@/lib/demo';
import type { McpTool, SavedRequest } from '@/lib/ipc-types';

/** The only host a token obtained here is sent to. */
export const DEVICE_TOKEN_HOST = 'workiq.svc.cloud.microsoft';

/**
 * Device-code sign-in for a terminal or a headless machine. The token is returned to the caller
 * and never written anywhere.
 */
export async function deviceToken(options: {
  tenant: string;
  clientId: string;
  scope: string;
  say: (message: string) => void;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}): Promise<string> {
  const { tenant, clientId, scope, say, fetcher = fetch } = options;
  const sleep = options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  if (!/^[A-Za-z0-9.-]+$/.test(tenant)) throw new Error('The tenant is not a valid id or domain.');
  const base = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
  const post = async (path: string, form: Record<string, string>) => {
    const response = await fetcher(`${base}/${path}`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });
    return (await response.json()) as Record<string, unknown>;
  };

  const code = await post('devicecode', { client_id: clientId, scope });
  if (typeof code.device_code !== 'string') {
    throw new Error(`Sign-in could not start: ${String(code.error ?? 'no device code')}.`);
  }
  say(
    String(
      code.message ?? `Open ${String(code.verification_uri)} and enter ${String(code.user_code)}.`,
    ),
  );

  let wait = Number(code.interval) || 5;
  for (let left = Number(code.expires_in) || 900; left > 0; left -= wait) {
    await sleep(wait * 1000);
    const reply = await post('token', {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: clientId,
      device_code: code.device_code,
    });
    if (typeof reply.access_token === 'string') return reply.access_token;
    if (reply.error === 'slow_down') wait += 5;
    else if (reply.error !== 'authorization_pending') {
      throw new Error(`Sign-in failed: ${String(reply.error)}.`);
    }
  }
  throw new Error('The sign-in code expired.');
}

export interface RunOptions {
  collection: string;
  demo?: boolean;
  url?: string;
  token?: string;
  /** One pass of the collection per row, with the row's values as `{{variables}}`. */
  data?: Array<Record<string, string>>;
  stopOnFailure?: boolean;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];

async function connect({ url, token, timeoutMs = 30_000, fetcher = fetch }: RunOptions) {
  const target = new URL(url!);
  if (
    target.protocol !== 'https:' &&
    !(target.protocol === 'http:' && LOOPBACK.includes(target.hostname))
  ) {
    throw new Error('Use https, or http on this computer only.');
  }
  let session = '';
  let nextId = 0;

  const send = async (method: string, params: unknown, notify = false) => {
    const id = notify ? undefined : (nextId += 1);
    const response = await fetcher(target, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(session ? { 'mcp-session-id': session } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    session = response.headers.get('mcp-session-id') ?? session;
    if (!response.ok) throw new Error(`The server answered ${response.status} to ${method}.`);
    if (notify) return undefined;
    const text = await response.text();
    const messages = response.headers.get('content-type')?.includes('event-stream')
      ? text.split('\n').flatMap((line) => (line.startsWith('data:') ? [line.slice(5)] : []))
      : [text];
    const reply = messages
      .map(
        (line) =>
          JSON.parse(line) as { id?: number; result?: unknown; error?: { message?: string } },
      )
      .find((message) => message.id === id);
    if (!reply) throw new Error(`No reply to ${method}.`);
    if (reply.error) throw new Error(reply.error.message ?? 'The server returned an error.');
    return reply.result;
  };

  const hello = (await send('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'workiq-studio-cli', version: '0.1.0' },
  })) as { protocolVersion?: string; capabilities?: Record<string, unknown> } | undefined;
  await send('notifications/initialized', {}, true);

  const tools: McpTool[] = [];
  let cursor: string | undefined;
  do {
    const page = (await send('tools/list', cursor ? { cursor } : {})) as {
      tools?: McpTool[];
      nextCursor?: string;
    };
    tools.push(...(page.tools ?? []));
    cursor = page.nextCursor;
  } while (cursor && tools.length < 1000);

  return {
    tools,
    protocolVersion: hello?.protocolVersion ?? 'not stated',
    capabilities: hello?.capabilities ?? {},
    send: (method: string) => send(method, {}),
    call: (name: string, args: Record<string, unknown>) =>
      send('tools/call', { name, arguments: args }),
  };
}

function readRequests(text: string): SavedRequest[] {
  const file = JSON.parse(text) as { kind?: string; requests?: unknown };
  if (file?.kind !== 'workiq-studio-collection' || !Array.isArray(file.requests)) {
    throw new Error('This is not a collection exported by WorkIQ Studio.');
  }
  return (file.requests as SavedRequest[]).map((entry, index) => {
    if (typeof entry?.toolName !== 'string' || typeof entry.arguments !== 'object') {
      throw new Error(`Request ${index + 1} has no tool name or arguments.`);
    }
    return { ...entry, id: String(index), name: String(entry.name ?? entry.toolName) };
  });
}

const demoServer = {
  tools: DEMO_TOOLS as McpTool[],
  call: (name: string, args: Record<string, unknown>) =>
    invokeDemoTool(name, args) as Promise<unknown>,
};

/**
 * The server's tool definitions, and how they differ from a saved copy. A changed description or
 * argument list is how a server can quietly change what a tool does.
 */
export async function checkTools(options: Omit<RunOptions, 'collection'>, baseline?: string) {
  if (!options.demo && !options.url) throw new Error('Give --demo or --url.');
  const server = options.demo ? demoServer : await connect({ ...options, collection: '' });
  const tools = snapshotTools(server.tools);
  if (baseline === undefined) return { tools, changes: [] as string[] };
  const before: unknown = JSON.parse(baseline);
  if (!Array.isArray(before)) throw new Error('The baseline is not a saved tool list.');
  const diff = diffCatalogs(before as CatalogTool[], tools);
  return {
    tools,
    changes: [
      ...diff.added.map((name) => `added: ${name}`),
      ...diff.removed.map((name) => `removed: ${name}`),
      ...diff.changed.map((entry) => `changed: ${entry.name} (${entry.fields.join(', ')})`),
    ],
  };
}

export interface HealthCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/**
 * A quick look at whether a server behaves: not the official conformance suite, and no tool is
 * called.
 */
export async function checkHealth(options: Omit<RunOptions, 'collection'>): Promise<HealthCheck[]> {
  const checks: HealthCheck[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  let server: Awaited<ReturnType<typeof connect>>;
  try {
    server = await connect({ ...options, collection: '' });
  } catch (error) {
    add('handshake and tools/list', false, (error as Error).message);
    return checks;
  }
  add('handshake and tools/list', true, `${server.protocolVersion}, ${server.tools.length} tools`);
  const names = server.tools.map((tool) => tool.name);
  add('unique tool names', new Set(names).size === names.length, `${names.length} names`);
  const loose = server.tools.filter(
    (tool) => (tool.inputSchema as { type?: string })?.type !== 'object',
  );
  add(
    'object input schemas',
    loose.length === 0,
    loose.map((tool) => tool.name).join(', ') || 'all',
  );
  for (const [method, needed] of [
    ['ping', true],
    ['resources/list', 'resources' in server.capabilities],
    ['prompts/list', 'prompts' in server.capabilities],
  ] as const) {
    if (!needed) continue;
    try {
      await server.send(method);
      add(method, true, 'answered');
    } catch (error) {
      add(method, false, (error as Error).message);
    }
  }
  return checks;
}

/** One column per server, one row per check. */
export function healthMatrix(
  results: ReadonlyArray<{ url: string; checks: HealthCheck[] }>,
): string {
  const names = [...new Set(results.flatMap((result) => result.checks.map((check) => check.name)))];
  return [
    `| Check | ${results.map((result) => result.url).join(' | ')} |`,
    `| --- | ${results.map(() => '---').join(' | ')} |`,
    ...names.map(
      (name) =>
        `| ${name} | ${results
          .map((result) => {
            const check = result.checks.find((entry) => entry.name === name);
            return check
              ? `${check.ok ? 'ok' : 'FAIL'}: ${check.detail.replaceAll('|', '\\|')}`
              : '—';
          })
          .join(' | ')} |`,
    ),
  ].join('\n');
}

export async function runFile(options: RunOptions): Promise<RunRow[]> {
  const requests = readRequests(options.collection);
  if (!options.demo && !options.url) throw new Error('Give --demo or --url.');
  const server = options.demo ? demoServer : await connect(options);

  const call = async (name: string, args: Record<string, unknown>): Promise<CallOutcome> => {
    const started = performance.now();
    const result = (await server.call(name, args)) as { isError?: boolean };
    return { result, isError: result?.isError === true, durationMs: performance.now() - started };
  };

  return runPasses(requests, server.tools, call, options);
}

const xml = (text: string) => text.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function junit(rows: readonly RunRow[]): string {
  const count = (state: RunRow['state']) => rows.filter((row) => row.state === state).length;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="workiq-studio" tests="${rows.length}" failures="${count('failed')}" skipped="${count('skipped')}">`,
    ...rows.map((row) => {
      const inner =
        row.state === 'passed'
          ? ''
          : `<${row.state === 'failed' ? 'failure' : 'skipped'} message="${xml(row.detail)}"/>`;
      return `  <testcase name="${xml(row.name)}" time="${((row.durationMs ?? 0) / 1000).toFixed(3)}">${inner}</testcase>`;
    }),
    '</testsuite>',
  ].join('\n');
}
