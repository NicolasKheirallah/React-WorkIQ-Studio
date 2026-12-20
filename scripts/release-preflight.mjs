#!/usr/bin/env node
// Release preflight: verify the local, inspectable release invariants and name the evidence
// that a release still needs. No network, tenant, signing or upload is performed.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const json = process.argv.includes('--json');
const localOnly = process.argv.includes('--local');

const checks = [];
function push(id, label, status, detail) {
  checks.push({ id, label, status, detail });
}

function readText(relative) {
  try {
    return readFileSync(join(root, relative), 'utf8');
  } catch {
    return null;
  }
}

function readJson(relative) {
  try {
    return JSON.parse(readFileSync(join(root, relative), 'utf8'));
  } catch {
    return null;
  }
}

function exists(relative) {
  return existsSync(join(root, relative));
}

function fileOk(relative, minBytes = 120) {
  try {
    return (
      statSync(join(root, relative)).isFile() && statSync(join(root, relative)).size >= minBytes
    );
  } catch {
    return false;
  }
}

// 1. Versions and package metadata.
const rootPackage = readJson('package.json');
const desktopPackage = readJson('apps/desktop/package.json');
const tauriConfig = readJson('apps/desktop/src-tauri/tauri.conf.json');
const cargo = readText('apps/desktop/src-tauri/Cargo.toml') ?? '';
const cargoPackage = cargo.match(/\[package\]([\s\S]*?)(?=\n\[|$)/)?.[1] ?? '';
const cargoVersion = cargoPackage.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const versions = {
  root: rootPackage?.version,
  desktop: desktopPackage?.version,
  tauri: tauriConfig?.version,
  cargo: cargoVersion,
};
const distinct = [...new Set(Object.values(versions))];
if (distinct.length === 1 && distinct[0]) {
  push(
    'version.aligned',
    'Version aligned',
    'pass',
    `${distinct[0]} in root, desktop, Tauri and Cargo manifests.`,
  );
} else {
  push(
    'version.aligned',
    'Version aligned',
    'fail',
    `Mismatch: ${JSON.stringify(versions)}. Set one version across all four manifests.`,
  );
}

const rootLicense = rootPackage?.license;
const cargoLicense = cargoPackage.match(/^license\s*=\s*"([^"]+)"/m)?.[1];
if (rootLicense === 'Apache-2.0' && cargoLicense === 'Apache-2.0' && fileOk('LICENSE', 1000)) {
  push(
    'license.metadata',
    'License and manifests agree',
    'pass',
    'Apache-2.0 metadata and LICENSE are present.',
  );
} else {
  push(
    'license.metadata',
    'License and manifests agree',
    'fail',
    `root=${rootLicense ?? 'missing'}, Cargo=${cargoLicense ?? 'missing'}, LICENSE=${exists('LICENSE')}.`,
  );
}

if (exists('pnpm-lock.yaml') && fileOk('apps/desktop/src-tauri/Cargo.lock', 1000)) {
  push(
    'lockfiles.present',
    'Lockfiles present',
    'pass',
    'pnpm-lock.yaml and Cargo.lock are committed.',
  );
} else {
  push(
    'lockfiles.present',
    'Lockfiles present',
    'fail',
    'One or both dependency lockfiles are missing.',
  );
}

// 2. Bundle configuration and icons referenced by it.
const bundle = tauriConfig?.bundle;
const icons = Array.isArray(bundle?.icon) ? bundle.icon : [];
const missingIcons = icons.filter((icon) => !exists(`apps/desktop/src-tauri/${icon}`));
if (
  bundle?.active === true &&
  tauriConfig?.identifier &&
  icons.length > 0 &&
  missingIcons.length === 0
) {
  push(
    'bundle.config',
    'Bundle configuration and icons',
    'pass',
    `${bundle.targets ?? 'targets'} · ${icons.length} configured icon files exist · ${tauriConfig.identifier}.`,
  );
} else {
  push(
    'bundle.config',
    'Bundle configuration and icons',
    'fail',
    `active=${bundle?.active}, identifier=${tauriConfig?.identifier ?? 'missing'}, missing icons=${missingIcons.join(', ') || 'none'}.`,
  );
}

// 3. Documents that a responsible release depends on.
const requiredDocs = [
  'README.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'ARCHITECTURE.md',
  'ROADMAP.md',
  'FEATURES.md',
  'CHANGELOG.md',
  'docs/UX_SPEC.md',
  'docs/THREAT_MODEL.md',
  'docs/research/API_LIMITATIONS.md',
  'docs/research/AUTHENTICATION.md',
];
const missingDocs = requiredDocs.filter((doc) => !fileOk(doc));
if (missingDocs.length === 0) {
  push(
    'docs.release',
    'Release governance documents',
    'pass',
    `${requiredDocs.length} required documents exist and are non-empty.`,
  );
} else {
  push(
    'docs.release',
    'Release governance documents',
    'fail',
    `Missing or empty: ${missingDocs.join(', ')}.`,
  );
}

// 4. CI surface: tests, docs gate, supply-chain audit and SBOM.
const ci = readText('.github/workflows/ci.yml') ?? '';
const ciNeeds = [
  ['typecheck', 'pnpm typecheck'],
  ['lint', 'pnpm lint'],
  ['unit tests', 'pnpm test:coverage'],
  ['Playwright gate', 'pnpm gate:e2e'],
  ['cargo clippy', 'cargo clippy'],
  ['cargo test', 'cargo test'],
  ['docs gate', 'gate-docs.mjs'],
];
const missingCi = ciNeeds.filter(([, token]) => !ci.includes(token)).map(([label]) => label);
const supplyNeeds = ['pnpm audit', 'cargo audit', 'sbom-action'];
const missingSupply = supplyNeeds.filter((token) => !ci.includes(token));
if (missingCi.length === 0 && missingSupply.length === 0) {
  push(
    'ci.checks',
    'CI tests and docs gate',
    'pass',
    'The CI workflow contains all required test and docs gates.',
  );
  push(
    'ci.supply',
    'Supply chain: audits and SBOM',
    'pass',
    'CI runs pnpm audit, cargo audit and the anchore SBOM action.',
  );
} else {
  push(
    'ci.checks',
    'CI tests and docs gate',
    missingCi.length ? 'fail' : 'pass',
    missingCi.join(', ') || 'All required test/docs tokens present.',
  );
  push(
    'ci.supply',
    'Supply chain: audits and SBOM',
    missingSupply.length ? 'fail' : 'pass',
    missingSupply.join(', ') || 'Audit and SBOM steps present.',
  );
}

// 5. Working tree state — only checked when this is a git checkout.
const gitStatus = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
if (gitStatus.status === 0) {
  const dirty = gitStatus.stdout.trim();
  push(
    'git.clean',
    'Working tree clean',
    dirty ? 'blocked' : 'pass',
    dirty
      ? 'Uncommitted files exist; tag only from a reviewed, clean commit.'
      : 'No uncommitted files at preflight time.',
  );
}

// 6. Artifacts and evidence that this local script cannot produce.
const bundleDir = 'apps/desktop/src-tauri/target/release/bundle';
push(
  'artifacts.signed',
  'Signed/notarized bundles',
  'blocked',
  `${exists(bundleDir) ? 'A bundle directory exists, but no signing/notarization evidence is recorded.' : 'No release bundle directory exists.'} Run \`tauri build\` with certificate credentials and attach macOS notarization evidence before release.`,
);
const hasReleaseNotes =
  distinct.length === 1 &&
  new RegExp(`^## \\[${String(distinct[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'm').test(
    readText('CHANGELOG.md') ?? '',
  );
push(
  'release.notes',
  'Release notes for this version',
  hasReleaseNotes ? 'pass' : 'blocked',
  hasReleaseNotes
    ? `CHANGELOG.md has a heading for ${distinct[0]}.`
    : `CHANGELOG.md has no heading for ${distinct.length === 1 ? distinct[0] : 'the release version'}; promote a dated version section after review.`,
);
push(
  'platforms.verified',
  'Windows/Linux runtime evidence',
  'blocked',
  `This check ran on ${process.platform}. No Windows or Linux runtime evidence or installer has been recorded.`,
);
push(
  'tenant.live',
  'Live tenant verification',
  'blocked',
  'No verified tenant sign-in, consent, Graph, Work IQ or A2A success path exists. The only live retrieval probe returned HTTP 403 for licensing.',
);
push(
  'release.published',
  'Published release',
  'blocked',
  'No release has been tagged or published. Publishing requires maintainer go-ahead after the blockers above are cleared.',
);

const counts = {
  pass: checks.filter((check) => check.status === 'pass').length,
  fail: checks.filter((check) => check.status === 'fail').length,
  blocked: checks.filter((check) => check.status === 'blocked').length,
};
const exitCode = counts.fail > 0 || (!localOnly && counts.blocked > 0) ? 1 : 0;

if (json) {
  process.stdout.write(
    `${JSON.stringify({ version: distinct.length === 1 ? distinct[0] : null, localOnly, exitCode, counts, checks }, null, 2)}\n`,
  );
} else {
  console.log(
    `Work IQ Studio release preflight — local static checks${localOnly ? ' (--local)' : ''}`,
  );
  console.log('');
  for (const check of checks) {
    const marker = { pass: 'PASS   ', fail: 'FAIL   ', blocked: 'BLOCKED' }[check.status];
    console.log(`${marker}  ${check.label} — ${check.detail}`);
  }
  console.log('');
  console.log(`${counts.pass} passed · ${counts.fail} failed · ${counts.blocked} blocked`);
  if (localOnly) {
    console.log('Local checks only: blocked evidence checks do not change this exit code.');
  } else if (counts.blocked > 0) {
    console.log(
      'NOT RELEASE-READY: resolve or explicitly accept each blocked evidence item first.',
    );
  }
  if (counts.fail > 0) console.log('Fix failed checks before attempting a release.');
}

process.exit(exitCode);
