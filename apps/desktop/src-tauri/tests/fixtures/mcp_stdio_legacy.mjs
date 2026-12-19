// Deterministic MCP 2025-11-25 stdio fixture for Rust dual-era fallback tests.
import readline from 'node:readline';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let initialized = false;

const reply = (id, result) => {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
};

rl.on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method } = message;
  if (method === 'server/discover') {
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } }) +
        '\n',
    );
    return;
  }
  if (method === 'initialize') {
    initialized = true;
    reply(id, {
      protocolVersion: '2025-11-25',
      capabilities: { tools: {} },
      serverInfo: { name: 'stdio-legacy-fixture', version: '1.0.0' },
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    if (!initialized) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: 'Not initialized' },
        }) + '\n',
      );
      return;
    }
    reply(id, {
      tools: [
        {
          name: 'ping',
          description: 'Legacy ping fixture',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    });
    return;
  }
  if (method === 'tools/call') {
    reply(id, { content: [{ type: 'text', text: 'pong' }], isError: false });
    return;
  }
  if (id !== undefined) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } }) +
        '\n',
    );
  }
});
