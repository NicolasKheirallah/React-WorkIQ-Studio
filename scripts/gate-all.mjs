#!/usr/bin/env node
// Runs every validation script in order. Live Microsoft 365 tenant verification is manual and blocked.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gates = [
  'gate-fast.mjs',
  'gate-rust.mjs',
  'gate-e2e.mjs',
  'gate-docs.mjs',
  'gate-claims.mjs',
  'gate-privacy.mjs',
];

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

console.log('\nALL RUNNABLE GATES PASSED (fast, rust, e2e, docs, claims, privacy).');
console.log('Live Microsoft 365 tenant verification remains blocked; no live claim is made.');
