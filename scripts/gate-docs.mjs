#!/usr/bin/env node
// Documentation gate: every promised deliverable exists, has real content, and avoids template placeholders.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const required = [
  'README.md',
  'ARCHITECTURE.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  'LICENSE',
  'CHANGELOG.md',
  'DEVELOPMENT.md',
  'FEATURES.md',
  'ROADMAP.md',
  'docs/DESIGN_SYSTEM.md',
  'docs/research/API_CAPABILITIES.md',
  'docs/research/API_LIMITATIONS.md',
  'docs/research/AUTHENTICATION.md',
  'docs/research/LICENSING_AND_COST.md',
  'docs/research/COMPETITIVE_ANALYSIS.md',
  'docs/research/TECHNICAL_FEASIBILITY.md',
  'docs/UX_SPEC.md',
  'docs/RELEASE.md',
  'docs/CLAIMS.md',
  'docs/ACCESSIBILITY.md',
  'docs/UPDATE_POLICY.md',
  'docs/STRESS.md',
  'docs/LEGAL_REVIEW.md',
  'docs/LIVE_VERIFICATION.md',
  'docs/THREAT_MODEL.md',
  'docs/adr/README.md',
  'docs/adr/0001-tauri-react-rust.md',
  'docs/adr/0002-dual-era-mcp.md',
  'docs/adr/0003-pkce-system-browser.md',
  'docs/adr/0004-local-first-sanitized-traces.md',
  'docs/adr/0005-read-only-policy.md',
  'docs/adr/0006-copilot-retrieval-inspector.md',
  'docs/adr/0007-rust-authority.md',
  '.github/workflows/ci.yml',
  '.github/ISSUE_TEMPLATE/bug_report.md',
  '.github/ISSUE_TEMPLATE/feature_request.md',
  '.github/pull_request_template.md',
];

const placeholderPatterns = [
  /<leaf or task name>/i,
  /<one sentence describing/i,
  /<observable outcome/i,
  /EVIDENCE: pending/,
  /REPLACE_ME/,
  /TODO[:\s]+fill/i,
];

let failed = false;
for (const relativePath of required) {
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) {
    console.error(`DOCS GATE FAILED: missing ${relativePath}`);
    failed = true;
    continue;
  }
  const stat = statSync(absolute);
  if (!stat.isFile() || stat.size < 120) {
    console.error(`DOCS GATE FAILED: ${relativePath} is empty or too short (${stat.size} bytes)`);
    failed = true;
    continue;
  }
  const content = readFileSync(absolute, 'utf8');
  if (!content.trim()) {
    console.error(`DOCS GATE FAILED: ${relativePath} has no text content`);
    failed = true;
  }
  if (placeholderPatterns.some((pattern) => pattern.test(content))) {
    console.error(`DOCS GATE FAILED: ${relativePath} still contains a template placeholder`);
    failed = true;
  }
}

// Relative Markdown links must resolve inside the repository. This catches renamed docs,
// missing screenshots and bad anchors' files; anchors themselves are not validated.
const linkedDocs = [
  'README.md',
  'ARCHITECTURE.md',
  'FEATURES.md',
  'ROADMAP.md',
  'DEVELOPMENT.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'docs',
];
function markdownFiles(path) {
  const stat = statSync(path);
  if (stat.isFile()) return path.endsWith('.md') ? [path] : [];
  if (!stat.isDirectory()) return [];
  return readdirSync(path).flatMap((name) => markdownFiles(join(path, name)));
}
let checkedLinks = 0;
for (const entry of linkedDocs) {
  const path = join(root, entry);
  if (!existsSync(path)) continue;
  for (const file of markdownFiles(path)) {
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(/\]\(([^)\n]+)\)/g)) {
      let target = match[1].trim();
      if (!target || target.startsWith('#') || /^(https?:|mailto:|data:)/i.test(target)) continue;
      target = target.replace(/^<|>$/g, '').split('#')[0].trim();
      if (!target) continue;
      let decoded = target;
      try {
        decoded = decodeURIComponent(target);
      } catch {
        // Keep the raw target; the existence check below still reports it if unresolved.
      }
      checkedLinks += 1;
      if (!existsSync(resolve(dirname(file), decoded))) {
        console.error(
          `DOCS GATE FAILED: ${file.slice(root.length + 1)} links to missing ${target}`,
        );
        failed = true;
      }
    }
  }
}

if (failed) process.exit(1);
console.log(`Checked ${required.length} deliverable documents.`);
console.log(`Checked ${checkedLinks} relative Markdown links.`);
console.log('DOCS GATE PASSED');
