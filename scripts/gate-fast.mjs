#!/usr/bin/env node
// Fast gate: static checks, pure-logic tests and the production web bundle.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

const steps = [
  ['typecheck', ['typecheck']],
  ['lint', ['lint']],
  ['unit tests', ['exec', 'vitest', 'run']],
  ['production web build', ['build']],
  ['bundle budget', ['exec', 'node', 'scripts/check-bundle.mjs']],
];

for (const [label, args] of steps) {
  console.log(`\n▶ ${label}: pnpm ${args.join(' ')}`);
  const result = spawnSync(pnpm, args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`FAST GATE FAILED: could not start ${label}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`FAST GATE FAILED at step “${label}” (exit ${result.status ?? 'signal'})`);
    process.exit(result.status && result.status > 0 ? result.status : 1);
  }
}

console.log('\nFAST GATE PASSED');
