# Development guide

## Mock MCP server

```bash
node tests/mock-server/mcp-http.mjs
```

Connect Studio to the printed URL with no connection profile. Tools inject throttling, refusal, `isError`, SSE and slow replies; `--legacy` and `--unsupported-version` exercise version negotiation.

## Prerequisites

- Node.js **≥22** (tested on 22.23.2) and the pnpm version in `packageManager` (**12.29.0**). `corepack enable` or install pnpm globally.
- Rust stable (tested with 1.98) with Cargo. Tauri 2 builds need the platform prerequisites from the [Tauri guide](https://v2.tauri.app/start/prerequisites/): on macOS Xcode command line tools; Windows Build Tools/WebView2; Linux WebKitGTK and related libs.
- Playwright Chromium matching the pinned Playwright version for E2E (cache ~300 MB; browsers are not committed).
- Optional: a local `workiq` CLI for the Connections detection feature.

## Install and run

```bash
pnpm install
pnpm dev                    # Vite dev server on http://127.0.0.1:1420 (browser preview, offline demo only)
pnpm tauri dev              # desktop app (Rust + webview); starts Vite on 1420 via Tauri
pnpm build                  # production web bundle -> apps/desktop/dist
pnpm preview                # preview at http://127.0.0.1:4173
pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle
```

The browser preview cannot use real HTTP/stdio MCP or Entra sign-in. That is intentional. Use the desktop app for those flows. The webview CSP blocks external network access; Rust makes outbound requests.

## Checks

| Command | What it does |
|---|---|
| `pnpm typecheck` | `tsc -p tsconfig.json --noEmit` (strict; covers app, core, tests, configs) |
| `pnpm lint` | ESLint 10 flat config (TypeScript, React hooks correctness rules, refresh warnings) |
| `pnpm test` | Vitest unit tests (core and desktop helpers) |
| `pnpm test:coverage` | Core coverage (scoped thresholds; see `vitest.config.ts`) |
| `pnpm exec playwright install chromium` | Once per machine/Playwright version: browser for E2E |
| `pnpm test:e2e` / `pnpm exec playwright test` | Builds via configured webServer and runs the full Chromium Playwright suite; uses port 4173 by default. Gate/unset-CI behaviour: `gate-e2e` sets `CI=1` and an ephemeral `WORKIQ_E2E_PORT` (fresh build + server, cannot accidentally reuse a stale preview; `--bypass-lock` still allows a manual preview to stay open on 4173). Direct `playwright test` with `CI` unset reuses an existing server on 4173, so stop any stale preview first or the suite may test an older build. |
| `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml -- --test-threads=2` | Rust unit + fixture + in-process HTTP mock tests |
| `pnpm gate:fast` / `gate:rust` / `gate:e2e` / `gate:all` | Validation runners (`scripts/gate-*.mjs`) printing PASS markers; gate-fast runs all Vitest tests |
| `node scripts/gate-docs.mjs` | Required docs exist/nonempty/no placeholders |
| `node scripts/gate-claims.mjs` | Docs-versus-actual gauntlet: route inventory agreement, capability-map parse/counts, claims ledger evidence paths |
| `node scripts/gate-privacy.mjs` | No-default-telemetry tripwire: direct webview egress primitives, external app-shell assets, analytics dependencies, updater plugin |
| `node scripts/verify-live-record.mjs <record.json>` | Validate a redacted manual live-verification record; add `--require-complete` to require all 16 checks passing. Never contacts Microsoft. |

`pnpm gate:e2e` sets `CI=1`, so Playwright runs its own build and starts a fresh preview on 4173. Stop any other server on that port first. When iterating, `pnpm exec playwright test tests/e2e/mcp.spec.ts -g "cancelled"` with an existing preview is faster.

The scripts are local developer conveniences; `.github/workflows/ci.yml` is the continuous-integration source of truth. A passing test suite does not verify a live Microsoft 365 tenant.

## Repository layout

```
apps/desktop/                 React app (Vite), Tauri shell (src-tauri)
  src/app/                    Zustand stores, routes
  src/components/             Chrome (sidebar/topbar/palette/toasts), timeline, JSON view, dialogs, error boundary
  src/features/               mcp, retrieval, traces, collections, connections, settings, roadmap
  src/lib/                    demo catalog, retrieval helpers/fixtures, IPC wrappers/types, storage, scopes, trace, result extraction, format
  src/styles/studio/          Studio token layer + app CSS (layered under Fluent v9)
  src-tauri/src/              Rust: auth, mcp, storage, cli, lib commands
  src-tauri/tests/fixtures/   Node stdio MCP fixture servers (modern/legacy/crash)
  src-tauri/src/graph.rs      Fixed Graph v1.0 Copilot Retrieval client (validation, bounded HTTP, error mapping)
packages/core/src/            Pure shared TS: redaction, policy, json-schema, evaluation, ids (+ tests)
tests/e2e/                    Playwright specs + axe helper
scripts/                      Validation runners
docs/                         Research, ADRs, UX spec, design system, threat model, screenshots
```

Path aliases: `@workiq-studio/core` → `packages/core/src/index.ts`; `@/` → `apps/desktop/src/`.

## Testing notes

- Playwright `webServer` command builds and previews on 4173. Config uses one Chromium project, `workers: 1`, reduced motion, 1440×900. Tests start from a clean browser context (fresh localStorage) except the helper imports.
- **Axe:** `expectNoAxeViolations` in `tests/e2e/helpers.ts` uses `@axe-core/playwright` and excludes only `i[data-tabster-dummy]` — Fluent UI's focus sentinel elements (aria-hidden `<i tabindex=0>`). Those are library focus guards, not application controls. Do not broaden exclusions without documenting why. Wait ~250 ms after opening Fluent dialogs before axe scans because entrance animations lower contrast transiently.
- **Demo hooks:** `TRIGGER_ERROR` anywhere in arguments returns a synthetic `isError: true` 429 tool result; `TRIGGER_SLOW` makes a synthetic call wait 1.5 s. No network. Only the demo uses these; never add such shortcuts to live paths.
- **Trace/search/collections storage** in the browser preview uses `localStorage` keys `workiq-studio.documents.traces` and `.saved_requests`. Desktop uses SQLite commands. Tests read localStorage to verify redaction.
- Rust auth tests mock network at the service-function boundary; MCP HTTP mock tests start a tiny in-process HTTP/1.1 server (tokio TcpListener) and assert headers/body/pagination/session/cancel/DELETE on both MCP eras. Graph Retrieval tests use a one-shot in-process HTTP server to assert POST path, bearer, content type, body and 429 mapping. No test contacts Microsoft. The Retrieval Inspector E2E "live mode" test injects a fake `window.__TAURI_INTERNALS__` that handles only `documents_list` and `copilot_retrieval_run`; it verifies the IPC payload contains no token and displays the returned hit as "LIVE PATH (UNVERIFIED IN THIS BUILD)" — it does not contact Tauri or Graph.
- A Tauri debug build was run on macOS arm64. A debug binary is not a distributable release.

## Code map hints

- A tool is classified in `packages/core/src/policy.ts` and `apps/desktop/src-tauri/src/mcp/policy.rs`; keep both in sync and update tests. `ask` is intentionally unclassified. Annotations must only tighten.
- `performCall` in `features/mcp/McpPlayground.tsx` handles validation → policy → run → trace. It builds only client-observed spans; do not add fake internal stages.
- Transport version logic is in `src-tauri/src/mcp/{protocol,http,stdio}.rs`. HTTP mock tests live at the bottom of `http.rs`.
- Redaction lives in `packages/core/src/redaction.ts`; sanitize before display/storage/export. Adding a new credential key? Add a redaction test.
- Saved request loading uses `#/mcp?focus=request:<id>` and an effect watching current connection + hydrated saved requests; it only prefills.
- `app/store.ts` persists settings/profiles/layouts via zustand; `app/library-store.ts` persists traces/saved requests and sets `storageError` on failure. Surface new storage errors in UI.
- Styles live under `apps/desktop/src/styles/studio/` (`tokens`, `base`, `shell`, `workspace`, `pages`, `retrieval`, `ledger`, `responsive`, imported through `index.css`). Fluent theme tokens come from `theme.ts`; `tokens.css` mirrors the stock Fluent values used by the studio stylesheet. Keep `--faint` and status colours readable on selected backgrounds; axe will catch regressions.
- ESLint disables two React Compiler advisory rules (`set-state-in-effect`, `preserve-manual-memoization`) because of intentional dialog-reset effects and optional-chain memo keys; correctness rules remain on. If you remove those disables, refactor to derived state/keys instead of suppressing.

## Known development caveats

- Vite warns the main JS chunk is >500 kB (about 795 kB minified / 231 kB gzip). Route-level lazy loading is in place (route chunks under 46 kB); further component-level splitting is debt.
- Rust builds clean under `cargo clippy --all-targets -D warnings`; keep it that way.
- `pnpm format:check` runs in CI; run `pnpm format` before committing to avoid style churn.
- Disk use: Rust `target/` can reach several GB; browser caches ~0.5 GB. If disk is tight, run `cargo clean` / remove `apps/desktop/src-tauri/target` after collecting evidence, not during an active build.
- Keep generated build output (`dist/`, `target/`, coverage, Playwright reports) out of commits; `.gitignore` covers them.

## Changing protocol/auth assumptions

Before altering endpoint defaults, scopes, aud/issuer checks, storage or redaction, read [AUTHENTICATION.md](docs/research/AUTHENTICATION.md), [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) and [THREAT_MODEL.md](docs/THREAT_MODEL.md). Update research docs with source URLs and dates, keep official conflicts visible, and add tests. Never claim a live verification you did not perform. If you gain a tenant, record only sanitized evidence (no real tokens or tenant data in the repo).

## Release status

This is a 0.1 alpha repository. No tags, packages, installers, signing or publishing/release artifacts exist yet. Any release requires explicit maintainer/user authorization and completion of the hardening phase plus live verification. See [ROADMAP.md](ROADMAP.md).
