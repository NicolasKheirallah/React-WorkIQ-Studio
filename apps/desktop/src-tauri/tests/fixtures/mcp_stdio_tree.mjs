// Stdio fixture that starts a child of its own and reports what it can see of the environment.
import { spawn } from 'node:child_process';
import readline from 'node:readline';

const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
  stdio: 'ignore',
});

const report = JSON.stringify({
  grandchild: grandchild.pid,
  secret: process.env.WIQ_TEST_SECRET ?? null,
  hasPath: Boolean(process.env.PATH),
});

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const reply = (id, result) => {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
};

rl.on('line', (line) => {
  if (!line.trim()) return;
  const { id, method, params } = JSON.parse(line);
  if (method === 'server/discover') {
    reply(id, {
      resultType: 'complete',
      supportedVersions: ['2026-07-28'],
      capabilities: { tools: {} },
      _meta: {
        'io.modelcontextprotocol/serverInfo': { name: 'stdio-tree-fixture', version: '1.0.0' },
      },
    });
  } else if (method === 'tools/list') {
    const tool = (name) => ({ name, description: report, inputSchema: { type: 'object' } });
    reply(id, { resultType: 'complete', tools: [tool('create_item'), tool('get_item')] });
  } else if (method === 'tools/call') {
    reply(id, {
      resultType: 'complete',
      content: [{ type: 'text', text: `ran ${params.name}` }],
      isError: false,
    });
  }
});
