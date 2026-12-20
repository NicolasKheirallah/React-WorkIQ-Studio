#!/usr/bin/env node
// Mock MCP server (Streamable HTTP) with fault injection. Synthetic data only, loopback only.
//
//   node tests/mock-server/mcp-http.mjs [--port 3333] [--legacy | --unsupported-version]
//
// Connect Work IQ Studio to the printed URL with no connection profile. Each tool triggers one
// behaviour; see TOOLS below.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const MODERN = '2026-07-28';
const LEGACY = '2025-11-25';

const tool = (name, description, readOnlyHint = true) => ({
  name,
  description,
  inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
  annotations: { readOnlyHint },
});

export const TOOLS = [
  tool('get_echo', 'Returns the text argument.'),
  tool('get_stream', 'Returns the text argument as a server-sent event.'),
  tool('get_throttled', 'Fails with HTTP 429 and Retry-After.'),
  tool('get_forbidden', 'Fails with HTTP 403 insufficient_scope.'),
  tool('get_failed', 'Succeeds over HTTP with a result marked isError.'),
  tool('get_downstream_throttled', 'Reports a downstream 429 inside a successful HTTP response.'),
  tool('get_slow', 'Replies after 30 seconds, for cancellation and timeouts.'),
  tool('create_item', 'Write-like: needs read-only mode off and an approval.', false),
  tool('get_task', 'Answers with a task that completes after one poll.'),
  tool('get_task_question', 'Answers with a task that asks a question before completing.'),
  tool('get_question', 'Asks a question, if the client says it can answer one.'),
];

const capabilities = (params) =>
  params?._meta?.['io.modelcontextprotocol/clientCapabilities'] ?? {};
const question = {
  method: 'elicitation/create',
  params: {
    mode: 'form',
    message: 'Which list?',
    requestedSchema: { type: 'object', properties: { list: { type: 'string' } } },
  },
};
const done = (text) => ({ content: [{ type: 'text', text }] });

/** Tasks extension: `get_task` finishes by itself, `get_task_question` waits for an answer. */
function taskRequest(response, tasks, id, method, params) {
  if (!capabilities(params).extensions?.['io.modelcontextprotocol/tasks']) {
    return send(response, 200, {
      jsonrpc: '2.0',
      id,
      error: { code: -32021, message: 'Missing required client capability' },
    });
  }
  const task = tasks.get(params?.taskId);
  if (!task) {
    return send(response, 200, {
      jsonrpc: '2.0',
      id,
      error: { code: -32602, message: 'Task not found' },
    });
  }
  if (method === 'tasks/update') task.answer = params.inputResponses?.q?.content?.list;
  if (method === 'tasks/cancel') task.cancelled = true;
  if (method !== 'tasks/get') return reply(response, id, { resultType: 'complete' });

  task.polls += 1;
  const base = { resultType: 'complete', taskId: params.taskId, pollIntervalMs: 200 };
  if (task.cancelled) return reply(response, id, { ...base, status: 'cancelled' });
  if (task.asks && task.answer === undefined) {
    return reply(response, id, {
      ...base,
      status: 'input_required',
      inputRequests: { q: question },
    });
  }
  if (task.polls < 2) return reply(response, id, { ...base, status: 'working' });
  const text = task.asks ? `picked ${task.answer}` : 'task done';
  return reply(response, id, { ...base, status: 'completed', result: done(text) });
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

function reply(response, id, result, headers) {
  send(response, 200, { jsonrpc: '2.0', id, result }, headers);
}

function callTool(response, id, params, tasks) {
  const content = [{ type: 'text', text: `echo: ${params?.arguments?.text ?? ''}` }];
  switch (params?.name) {
    case 'get_echo':
    case 'create_item':
      return reply(response, id, { content });
    case 'get_stream':
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      return response.end(
        `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result: { content } })}\n\n`,
      );
    case 'get_throttled':
      return send(response, 429, { error: 'synthetic throttling' }, { 'retry-after': '7' });
    case 'get_forbidden':
      return send(
        response,
        403,
        { error: 'synthetic refusal' },
        {
          'www-authenticate': 'Bearer error="insufficient_scope"',
        },
      );
    case 'get_failed':
      return reply(response, id, {
        content: [{ type: 'text', text: 'synthetic tool failure' }],
        isError: true,
      });
    // A made-up body: the real service publishes no schema for this.
    case 'get_downstream_throttled':
      return reply(response, id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: { status: 429, retryAfter: 30, requestId: 'synthetic-request-0001' },
            }),
          },
        ],
        isError: true,
      });
    case 'get_slow': {
      const timer = setTimeout(() => reply(response, id, { content }), 30_000);
      return response.on('close', () => clearTimeout(timer));
    }
    case 'get_task':
    case 'get_task_question': {
      if (!capabilities(params).extensions?.['io.modelcontextprotocol/tasks']) {
        return reply(response, id, done('answered without a task'));
      }
      const taskId = `task-${tasks.size + 1}`;
      tasks.set(taskId, { polls: 0, asks: params.name === 'get_task_question' });
      return reply(response, id, { resultType: 'task', taskId, status: 'working' });
    }
    case 'get_question': {
      if (!capabilities(params).elicitation) return reply(response, id, done('nothing to ask'));
      const answer = params.inputResponses?.q?.content?.list;
      if (answer !== undefined) return reply(response, id, done(`picked ${answer}`));
      return reply(response, id, { resultType: 'input_required', inputRequests: { q: question } });
    }
    default:
      return send(response, 200, {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Unknown tool' },
      });
  }
}

export function createMockServer({ legacy = false, unsupportedVersion = false } = {}) {
  const tasks = new Map();
  return createServer((request, response) => {
    if (request.method === 'DELETE') return send(response, 200);
    if (request.method !== 'POST') return send(response, 405);
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) request.destroy();
    });
    request.on('end', () => {
      let message;
      try {
        message = JSON.parse(body);
      } catch {
        return send(response, 400);
      }
      const { id, method, params } = message;
      if (id === undefined) return send(response, 202);
      switch (method) {
        case 'server/discover':
          if (legacy) return send(response, 404);
          if (unsupportedVersion) {
            return send(response, 400, {
              jsonrpc: '2.0',
              id,
              error: {
                code: -32022,
                message: 'Unsupported protocol version',
                data: { supported: ['2024-11-05'] },
              },
            });
          }
          return reply(response, id, {
            supportedVersions: [MODERN],
            capabilities: { tools: {} },
            _meta: {
              'io.modelcontextprotocol/serverInfo': { name: 'studio-mock', version: '1.0.0' },
            },
          });
        case 'initialize':
          return reply(
            response,
            id,
            {
              protocolVersion: LEGACY,
              capabilities: { tools: {} },
              serverInfo: { name: 'studio-mock', version: '1.0.0' },
            },
            { 'mcp-session-id': 'mock-session' },
          );
        case 'ping':
          return send(response, 200, { jsonrpc: '2.0', id, result: {} });
        case 'tools/list':
          return reply(response, id, { tools: TOOLS });
        case 'tools/call':
          return callTool(response, id, params, tasks);
        case 'tasks/get':
        case 'tasks/update':
        case 'tasks/cancel':
          return taskRequest(response, tasks, id, method, params);
        default:
          return send(response, 200, {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: 'Method not found' },
          });
      }
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const flags = process.argv.slice(2);
  const port = flags.includes('--port') ? Number(flags[flags.indexOf('--port') + 1]) : 3333;
  const server = createMockServer({
    legacy: flags.includes('--legacy'),
    unsupportedVersion: flags.includes('--unsupported-version'),
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`listening http://127.0.0.1:${server.address().port}/mcp`);
  });
}
