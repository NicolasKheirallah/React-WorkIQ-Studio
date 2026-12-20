import { describe, expect, it, vi } from 'vitest';
import { checkHealth, checkTools, deviceToken, healthMatrix, junit, runFile } from './run';

const collection = JSON.stringify({
  kind: 'workiq-studio-collection',
  requests: [
    {
      name: 'echo',
      toolName: 'get_echo',
      arguments: { text: '{{word}}' },
      assertions: ['contains hi'],
    },
    { name: 'write', toolName: 'create_item', arguments: {} },
  ],
});

function server() {
  const sent: Array<{ method: string; params?: unknown; auth: string | null }> = [];
  const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const message = JSON.parse(init!.body as string) as {
      id?: number;
      method: string;
      params?: { arguments?: { text?: string } };
    };
    sent.push({
      method: message.method,
      params: message.params,
      auth: new Headers(init!.headers).get('authorization'),
    });
    if (message.id === undefined) return new Response(null, { status: 202 });
    const result =
      message.method === 'tools/list'
        ? {
            tools: ['get_echo', 'create_item'].map((name) => ({
              name,
              inputSchema: { type: 'object' },
              annotations: { readOnlyHint: name === 'get_echo' },
            })),
          }
        : message.method === 'tools/call'
          ? { content: [{ type: 'text', text: message.params?.arguments?.text }] }
          : {};
    return new Response(`data: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n\n`, {
      headers: { 'content-type': 'text/event-stream' },
    });
  });
  return { fetcher, sent };
}

describe('command-line runner', () => {
  it('runs read requests once per data row and never calls a write tool', async () => {
    const { fetcher, sent } = server();
    const rows = await runFile({
      collection,
      url: 'https://mcp.example/mcp',
      token: 'synthetic-token',
      data: [{ word: 'hi' }, { word: 'bye' }],
      fetcher,
    });
    expect(rows.map((row) => row.state)).toEqual(['passed', 'skipped', 'failed', 'skipped']);
    expect(sent.filter((entry) => entry.method === 'tools/call')).toHaveLength(2);
    expect(sent.every((entry) => entry.auth === 'Bearer synthetic-token')).toBe(true);
    expect(junit(rows)).toContain('tests="4" failures="1" skipped="2"');
  });

  it('refuses to send a token over plain HTTP to another computer', async () => {
    await expect(
      runFile({ collection, url: 'http://mcp.example/mcp', token: 't', fetcher: server().fetcher }),
    ).rejects.toThrow('https');
  });

  it('reports tool definitions that changed since they were saved', async () => {
    const { tools } = await checkTools({ demo: true });
    const saved = tools.map((tool, index) =>
      index === 0 ? { ...tool, description: 'was' } : tool,
    );
    expect((await checkTools({ demo: true }, JSON.stringify(saved))).changes).toEqual([
      `changed: ${tools[0]!.name} (description)`,
    ]);
    expect((await checkTools({ demo: true }, JSON.stringify(tools))).changes).toEqual([]);
  });

  it('reports health per server, including one that cannot be reached', async () => {
    const good = await checkHealth({ url: 'https://mcp.example/mcp', fetcher: server().fetcher });
    expect(good.every((check) => check.ok)).toBe(true);
    const bad = await checkHealth({
      url: 'https://down.example/mcp',
      fetcher: async () => new Response('', { status: 503 }),
    });
    const matrix = healthMatrix([
      { url: 'a', checks: good },
      { url: 'b', checks: bad },
    ]);
    expect(matrix).toContain('| ping | ok: answered | — |');
    expect(matrix).toContain('FAIL: The server answered 503');
  });

  it('signs in with a device code and stops on a refusal', async () => {
    const replies = [
      { device_code: 'd', message: 'Enter ABC', interval: 1, expires_in: 60 },
      { error: 'authorization_pending' },
      { access_token: 'synthetic-token' },
    ];
    const said: string[] = [];
    const sign = (queue: object[]) =>
      deviceToken({
        tenant: 'contoso.example',
        clientId: 'c',
        scope: 's',
        say: (message) => said.push(message),
        sleep: async () => undefined,
        fetcher: async () => new Response(JSON.stringify(queue.shift())),
      });
    await expect(sign([...replies])).resolves.toBe('synthetic-token');
    expect(said).toEqual(['Enter ABC']);
    await expect(sign([replies[0]!, { error: 'access_denied' }])).rejects.toThrow('access_denied');
  });

  it('refuses a file that is not a collection', async () => {
    await expect(runFile({ collection: '{}', demo: true })).rejects.toThrow('collection');
  });
});
