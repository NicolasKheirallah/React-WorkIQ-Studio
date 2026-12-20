#!/usr/bin/env node
// Docs-versus-actual gauntlet: route inventories, capability statuses and the claims ledger.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;

function fail(message) {
  console.error(`CLAIMS GATE FAILED: ${message}`);
  failed = true;
}

function read(relative) {
  try {
    return readFileSync(join(root, relative), 'utf8');
  } catch {
    fail(`could not read ${relative}`);
    return '';
  }
}

function difference(label, left, right) {
  const missing = [...left].filter((id) => !right.has(id)).sort();
  const extra = [...right].filter((id) => !left.has(id)).sort();
  if (missing.length) fail(`${label} missing: ${missing.join(', ')}`);
  if (extra.length) fail(`${label} extra: ${extra.join(', ')}`);
}

const routeSource = read('apps/desktop/src/app/routes.ts');
const routeBlock = /export const ROUTE_IDS = \[([\s\S]*?)\] as const/.exec(routeSource)?.[1] ?? '';
const routeIds = [...routeBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]);
const routeSet = new Set(routeIds);
if (routeIds.length !== routeSet.size) fail('ROUTE_IDS contains duplicate ids');
if (routeIds.length === 0) fail('could not parse ROUTE_IDS');

const docs = read('docs/UX_SPEC.md');
const routeLine = docs.split('\n').find((line) => line.includes('**Routes (hash):**')) ?? '';
const docRoutes = new Set([...routeLine.matchAll(/`#\/([a-z0-9-]+)`/g)].map((match) => match[1]));
if (docRoutes.size === 0) fail('could not find the UX_SPEC route inventory line');
else difference('UX_SPEC route inventory versus ROUTE_IDS', routeSet, docRoutes);

const chrome = read('apps/desktop/src/components/Chrome.tsx');
const navRoutes = new Set(
  [...chrome.matchAll(/\broute:\s*'([a-z0-9-]+)'/g)].map((match) => match[1]),
);
if (navRoutes.size === 0) fail('could not find sidebar routes in Chrome.tsx');
else difference('sidebar routes versus ROUTE_IDS', routeSet, navRoutes);

function sourceFiles(directory) {
  const absolute = join(root, directory);
  return readdirSync(absolute).flatMap((name) => {
    const relative = join(directory, name);
    const full = join(root, relative);
    if (statSync(full).isDirectory()) return sourceFiles(relative);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [relative] : [];
  });
}

let checkedCodeTargets = 0;
for (const file of sourceFiles('apps/desktop/src')) {
  const content = read(file);
  for (const match of content.matchAll(/\b(?:navigate|routeHref)\('([^']+)'/g)) {
    checkedCodeTargets += 1;
    if (!routeSet.has(match[1])) fail(`${file} targets unknown route '${match[1]}'`);
  }
}

const roadmap = read('apps/desktop/src/features/roadmap/RoadmapPage.tsx');
const capabilityStart = roadmap.indexOf('const CAPABILITIES');
const phaseStart = roadmap.indexOf('const PHASES', capabilityStart);
const capabilityBlock =
  capabilityStart >= 0 && phaseStart > capabilityStart
    ? roadmap.slice(capabilityStart, phaseStart)
    : '';
const capabilityPairs = [
  ...capabilityBlock.matchAll(
    /\bid:\s*'([^']+)',\s*title:\s*'[^']+',\s*phase:\s*'[^']+',\s*status:\s*'([^']+)'/g,
  ),
].map((match) => ({ id: match[1], status: match[2] }));
if (capabilityPairs.length === 0) fail('could not parse capability map id/status pairs');
const capabilityIds = new Set(capabilityPairs.map((pair) => pair.id));
if (capabilityIds.size !== capabilityPairs.length) fail('capability map contains duplicate ids');
const allowedStatus = new Set(['available', 'partial', 'core', 'planned', 'unverified', 'blocked']);
for (const pair of capabilityPairs) {
  if (!allowedStatus.has(pair.status))
    fail(`capability ${pair.id} has unknown status '${pair.status}'`);
}
const plannedCount = capabilityPairs.filter((pair) => pair.status === 'planned').length;
const features = read('FEATURES.md');
if (!features.includes(`All ${capabilityPairs.length}`)) {
  fail(`FEATURES.md does not state the capability count (All ${capabilityPairs.length})`);
}
if (!features.includes(`Planned ${plannedCount}`)) {
  fail(`FEATURES.md does not state the planned count (Planned ${plannedCount})`);
}

const claims = read('docs/CLAIMS.md');
if (!claims) fail('docs/CLAIMS.md is missing');
const allowedClaimStatus = new Set(['local', 'partial', 'live-blocked', 'planned']);
const rows = [];
for (const line of claims.split('\n')) {
  if (!line.startsWith('|')) continue;
  const cells = line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
  if (cells.length !== 3 || cells[0] === 'Claim' || /^-+$/.test(cells[1] ?? '')) continue;
  const [claim, status, evidence] = cells;
  if (!claim || claim.length < 12) fail(`claim is missing or too short: ${line.slice(0, 80)}`);
  if (!allowedClaimStatus.has(status)) fail(`claim has unknown status '${status}': ${claim}`);
  if (!evidence) fail(`claim has no evidence: ${claim}`);
  rows.push({ claim, status, evidence });
}

const evidencePaths = new Set();
for (const row of rows) {
  const tokens = [...row.evidence.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  const fileTokens = tokens.filter((token) => !/\s/.test(token));
  if (fileTokens.length === 0) fail(`claim lists no file evidence: ${row.claim}`);
  for (const token of fileTokens) {
    if (!existsSync(join(root, token)) || !statSync(join(root, token)).isFile()) {
      fail(`claimed evidence does not exist: ${token} (for: ${row.claim})`);
    }
    evidencePaths.add(token);
  }
}
if (rows.length < 20) fail(`claims ledger has only ${rows.length} claims; expected at least 20`);

for (const id of routeSet) {
  if (!claims.includes(`\`#/${id}\``)) fail(`route #/${id} is absent from docs/CLAIMS.md`);
}
for (const id of capabilityIds) {
  if (!claims.includes(`\`${id}\``)) fail(`capability ${id} is absent from docs/CLAIMS.md`);
}

// After later features landed, these capability-map/feature-table claims became false.
// Keep them out so a stale "planned" sentence cannot silently return.
const staleClaims = [
  'Trace comparison, advanced filtering and server-side/OpenTelemetry export are planned',
  'Folders, tags, favorites, duplicate and environment variables are planned',
  'no MCP tasks extension',
  'no sampling, roots, elicitation or multi-round-trip continuation',
  'Explicitly not implemented; non-complete resultType rejected',
  'CI and release automation are being added as the repository matures',
  'MCP tasks, elicitation, sampling, roots',
  'A2A message send/stream, task get/list/cancel/subscribe',
];
const claimSurface = `${roadmap}\n${features}\n${claims}\n${read('ARCHITECTURE.md')}`;
for (const phrase of staleClaims) {
  if (claimSurface.includes(phrase)) fail(`stale capability claim returned: “${phrase}”`);
}

if (failed) process.exit(1);

const statusCounts = [...new Set(rows.map((row) => row.status))]
  .map((status) => `${rows.filter((row) => row.status === status).length} ${status}`)
  .join(', ');
console.log(`CLAIMS GATE PASSED: ${rows.length} claims (${statusCounts}).`);
console.log(
  `${routeIds.length} routes agree across ROUTE_IDS, UX_SPEC, sidebar and ${checkedCodeTargets} code targets.`,
);
console.log(
  `${capabilityPairs.length} capability cards parse cleanly (${plannedCount} planned); ` +
    `${evidencePaths.size} distinct evidence files exist.`,
);
