#!/usr/bin/env node
// Static guard for the "no default telemetry" claim. This is a tripwire, not a network monitor:
// it checks the webview source for direct egress primitives, the app shell for external assets,
// and the declarations for analytics/update dependencies. Procedural network use lives in Rust.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;

function fail(message) {
  console.error(`PRIVACY GATE FAILED: ${message}`);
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

function sourceFiles(directory) {
  return readdirSync(join(root, directory)).flatMap((name) => {
    const relative = join(directory, name);
    const full = join(root, relative);
    if (statSync(full).isDirectory()) return sourceFiles(relative);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [relative] : [];
  });
}

// A generated code sample contains the word fetch; it is text shown for copy, not executed.
const codeSamplesOnly = new Set(['apps/desktop/src/lib/code-snippets.ts']);
const egressPatterns = [
  ['direct fetch()', /\bfetch\s*\(/],
  ['navigator.sendBeacon()', /navigator\.sendBeacon\s*\(/],
  ['XMLHttpRequest', /new\s+XMLHttpRequest\s*\(/],
  ['WebSocket', /new\s+WebSocket\s*\(/],
  ['EventSource', /new\s+EventSource\s*\(/],
  ['service worker registration', /serviceWorker\.register\s*\(/],
];
let scanned = 0;
for (const directory of ['apps/desktop/src', 'packages/core/src']) {
  for (const file of sourceFiles(directory)) {
    if (codeSamplesOnly.has(file)) continue;
    scanned += 1;
    const source = read(file);
    for (const [name, pattern] of egressPatterns) {
      if (pattern.test(source)) fail(`${file} contains direct egress primitive: ${name}`);
    }
  }
}

const analyticsDependencies =
  /^(?:@sentry|@posthog|posthog-js|mixpanel|amplitude-js|@amplitude|@datadog|dd-trace|react-ga|gtag|firebase|@bugsnag|rollbar|@appcenter|@segment|analytics-node|@opentelemetry\/api)/i;
for (const manifest of ['package.json', 'apps/desktop/package.json']) {
  const pkg = JSON.parse(read(manifest));
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(pkg[field] ?? {})) {
      if (analyticsDependencies.test(name)) {
        fail(`${manifest} declares a telemetry/analytics package: ${name}`);
      }
    }
  }
}

const html = read('apps/desktop/index.html');
if (/<script[^>]+\bsrc\s*=\s*["'](?:https?:)?\/\//i.test(html)) {
  fail('apps/desktop/index.html loads an external script');
}
if (/<link[^>]+\bhref\s*=\s*["'](?:https?:)?\/\//i.test(html)) {
  fail('apps/desktop/index.html loads an external stylesheet or resource');
}

for (const manifest of ['package.json', 'apps/desktop/package.json']) {
  if (/tauri-plugin-updater|@tauri-apps\/plugin-updater/i.test(read(manifest))) {
    fail(`${manifest} includes an updater package, but updates are manual-only`);
  }
}
if (/tauri-plugin-updater/.test(read('apps/desktop/src-tauri/Cargo.toml'))) {
  fail('apps/desktop/src-tauri/Cargo.toml includes tauri-plugin-updater');
}

if (failed) process.exit(1);
console.log(
  'PRIVACY GATE PASSED: no webview direct-egress primitive, analytics dependency, external app-shell resource or updater plugin found.',
);
console.log(
  `Scanned ${scanned} source files plus app shell and dependency manifests. Rust transport code is reviewed separately.`,
);
