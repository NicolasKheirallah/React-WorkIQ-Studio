#!/usr/bin/env node
// Rust gate: all-target lint with warnings as errors, then the backend's unit/fixture test suite.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = 'apps/desktop/src-tauri/Cargo.toml';
const cargo = process.env.CARGO ?? 'cargo';

const steps = [
  [
    'cargo clippy --all-targets -D warnings',
    [cargo, 'clippy', '--all-targets', '--manifest-path', manifest, '--', '-D', 'warnings'],
  ],
  [
    'cargo test (unit + transport fixtures)',
    [cargo, 'test', '--manifest-path', manifest, '--', '--test-threads=2'],
  ],
];

for (const [label, [command, ...args]] of steps) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env: process.env });
  if (result.error) {
    console.error(`RUST GATE FAILED: could not start ${label}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`RUST GATE FAILED at step “${label}” (exit ${result.status ?? 'signal'})`);
    process.exit(result.status && result.status > 0 ? result.status : 1);
  }
}

console.log('\nRUST GATE PASSED');
