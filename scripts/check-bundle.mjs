#!/usr/bin/env node
// Bundle budget: fails when the built JavaScript grows past the limits below.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'apps/desktop/dist/assets');
const LIMITS = { largestGzipKb: 280, totalGzipKb: 450 };

const sizes = readdirSync(dir)
  .filter((name) => name.endsWith('.js'))
  .map((name) => gzipSync(readFileSync(join(dir, name))).length / 1024);
const largest = Math.max(...sizes);
const total = sizes.reduce((sum, size) => sum + size, 0);

console.log(`JavaScript gzip: largest ${largest.toFixed(0)} kB, total ${total.toFixed(0)} kB`);
if (largest > LIMITS.largestGzipKb || total > LIMITS.totalGzipKb) {
  console.error(
    `Bundle budget exceeded (largest ${LIMITS.largestGzipKb} kB, total ${LIMITS.totalGzipKb} kB).`,
  );
  process.exit(1);
}
