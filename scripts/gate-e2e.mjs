#!/usr/bin/env node
// End-to-end gate: functional Playwright flows and automated accessibility checks.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

function freePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.unref();
    server.on('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => (error ? rejectPort(error) : resolvePort(port)));
    });
  });
}

// Never let a leftover preview from an earlier manual run be mistaken for a fresh build.
const e2ePort = await freePort();
console.log(`Using ephemeral E2E preview port ${e2ePort}`);

for (const [label, args] of [
  ['production web build', ['build']],
  ['Playwright end-to-end + accessibility suite', ['exec', 'playwright', 'test']],
]) {
  console.log(`\n▶ ${label}: pnpm ${args.join(' ')}`);
  const result = spawnSync(pnpm, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CI: process.env.CI ?? '1', WORKIQ_E2E_PORT: String(e2ePort) },
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`E2E GATE FAILED: could not start ${label}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`E2E GATE FAILED at step “${label}” (exit ${result.status ?? 'signal'})`);
    process.exit(result.status && result.status > 0 ? result.status : 1);
  }
}

console.log('\nE2E GATE PASSED');
