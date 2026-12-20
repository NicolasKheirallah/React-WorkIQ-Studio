#!/usr/bin/env node
// Validate a redacted live-verification record. This checks structure and obvious unsafe
// content only; it never contacts Microsoft and cannot prove that a recorded check happened.
import { existsSync, readFileSync, statSync } from 'node:fs';

const file = process.argv[2];
const requireComplete = process.argv.includes('--require-complete');
const expectedIds = new Set(
  Array.from({ length: 16 }, (_, index) => `LV-${String(index + 1).padStart(2, '0')}`),
);
const allowedResults = new Set(['pass', 'fail', 'blocked']);
const errors = [];
const fail = (message) => errors.push(message);

if (!file || file.startsWith('--')) {
  console.error('Usage: node scripts/verify-live-record.mjs <record.json> [--require-complete]');
  process.exit(1);
}
if (!existsSync(file) || !statSync(file).isFile()) {
  console.error(`LIVE RECORD FAILED: file not found: ${file}`);
  process.exit(1);
}

let record;
try {
  record = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
  console.error(
    `LIVE RECORD FAILED: not valid JSON (${error instanceof Error ? error.message : 'parse error'})`,
  );
  process.exit(1);
}

if (!record || typeof record !== 'object' || Array.isArray(record)) {
  console.error('LIVE RECORD FAILED: top level must be a JSON object.');
  process.exit(1);
}
if (record.schemaVersion !== 1) fail('schemaVersion must be 1');
if (record.kind !== 'workiq-studio.live-verification-record') {
  fail('kind must be "workiq-studio.live-verification-record"');
}
if (typeof record.commit !== 'string' || !/^[0-9a-f]{7,40}$/i.test(record.commit)) {
  fail('commit must be a 7–40 character hexadecimal git SHA');
}
if (typeof record.startedAt !== 'string' || Number.isNaN(Date.parse(record.startedAt))) {
  fail('startedAt must be an ISO date');
}
if (typeof record.finishedAt !== 'string' || Number.isNaN(Date.parse(record.finishedAt))) {
  fail('finishedAt must be an ISO date');
}
if (
  typeof record.startedAt === 'string' &&
  typeof record.finishedAt === 'string' &&
  Date.parse(record.startedAt) > Date.parse(record.finishedAt)
) {
  fail('finishedAt must not be before startedAt');
}
for (const field of ['os', 'tenantKind', 'licence']) {
  if (typeof record[field] !== 'string' || !record[field].trim())
    fail(`${field} must be a non-empty string`);
}
if (!['desktop', 'browser preview'].includes(record.runtime)) {
  fail('runtime must be "desktop" or "browser preview"');
}
if (record.secretsIncluded !== false) fail('secretsIncluded must be the boolean false');

let missing = [];
if (!Array.isArray(record.checks)) {
  fail('checks must be an array');
} else {
  const seen = new Set();
  for (const entry of record.checks) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      fail('each check must be an object');
      continue;
    }
    if (!expectedIds.has(entry.id)) fail(`unknown check id: ${String(entry.id)}`);
    if (seen.has(entry.id)) fail(`duplicate check id: ${entry.id}`);
    seen.add(entry.id);
    if (!allowedResults.has(entry.result))
      fail(`check ${entry.id} has invalid result: ${String(entry.result)}`);
    if (typeof entry.note !== 'string' || !entry.note.trim())
      fail(`check ${entry.id} needs a non-empty note`);
  }
  missing = [...expectedIds].filter((id) => !seen.has(id));
}

const serialized = JSON.stringify(record);
const secretShapes = [
  ['JWT-like value', /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['Bearer token', /Bearer\s+[A-Za-z0-9._~+/=-]{12,}/i],
  [
    'secret-named field',
    /"(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|authorization)"\s*:/i,
  ],
];
for (const [name, pattern] of secretShapes) {
  if (pattern.test(serialized)) fail(`record contains a ${name}; it must be redacted`);
}

if (errors.length) {
  console.error('LIVE RECORD FAILED:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const counts = { pass: 0, fail: 0, blocked: 0 };
for (const entry of record.checks) counts[entry.result] += 1;
console.log(
  `LIVE RECORD VALID: ${record.checks.length}/16 checks (${counts.pass} pass, ${counts.fail} fail, ${counts.blocked} blocked).`,
);
console.log(
  'This validates structure and obvious unsafe content only; it is not live verification evidence by itself.',
);
if (missing.length) console.log(`LIVE RECORD INCOMPLETE: missing ${missing.join(', ')}.`);

if (requireComplete && (missing.length > 0 || counts.fail > 0 || counts.blocked > 0)) {
  console.error(
    'LIVE RECORD NOT COMPLETE: every check must be present and pass for --require-complete.',
  );
  process.exit(2);
}
