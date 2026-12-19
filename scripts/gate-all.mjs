#!/usr/bin/env node
// Runs every runnable gate in order. The live-tenant gate (G5) is manual and explicitly abandoned.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gates = ['gate-fast.mjs', 'gate-rust.mjs', 'gate-e2e.mjs', 'gate-docs.mjs'];

for (const gate of gates) {
  console.log(`\n═════ ${gate} ═════`);
  const result = spawnSync(process.execPath, [resolve(root, 'scripts', gate)], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    console.error(`\nGATE ALL STOPPED at ${gate}. The remaining gates were not run.`);
    process.exit(result.status && result.status > 0 ? result.status : 1);
  }
}

console.log('\nALL RUNNABLE GATES PASSED (fast, rust, e2e, docs).');
console.log(
  'G5 live-tenant verification remains explicitly abandoned; no live Microsoft 365 claim is made.',
);
