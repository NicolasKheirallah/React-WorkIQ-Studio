// Deterministic MCP 2026-07-28 stdio fixture for Rust integration tests.
import readline from 'node:readline';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const MODERN = '2026-07-28';

const reply = (id, result) => {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
};
const error = (id, code, message, data) => {
  process.stdout.write(
    JSON.stringify({ jsonrpc: '2.0', id, error: { code, message, data } }) + '\n',
  );
};

rl.on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = message;
  if (method === 'server/discover') {
    reply(id, {
      resultType: 'complete',
      supportedVersions: [MODERN],
      capabilities: { tools: {} },
      _meta: {
        'io.modelcontextprotocol/serverInfo': { name: 'stdio-modern-fixture', version: '1.0.0' },
      },
    });
    return;
  }
  if (method === 'tools/list') {
    reply(id, {
      resultType: 'complete',
      tools: [
        {
          name: 'read_echo',
          description: 'Echoes text. Synthetic fixture.',
          inputSchema: {
            type: 'object',
            properties: { text: { type: 'string' } },
            required: ['text'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true, destructiveHint: false },
        },
      ],
    });
    return;
  }
  if (method === 'tools/call') {
    if (params?.name === 'read_echo') {
      reply(id, {
        resultType: 'complete',
        content: [{ type: 'text', text: `echo: ${params.arguments?.text ?? ''}` }],
        isError: false,
      });
    } else if (params?.name === 'fail') {
      reply(id, {
        resultType: 'complete',
        content: [{ type: 'text', text: 'Synthetic tool failure' }],
        isError: true,
      });
    } else {
      error(id, -32602, 'Unknown tool');
    }
    return;
  }
  if (method === 'notifications/cancelled') {
    return;
  }
  if (id !== undefined) error(id, -32601, 'Method not found');
});
