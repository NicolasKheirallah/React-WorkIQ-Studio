# Development guide

This guide covers local setup, running the web preview and desktop app, testing against the local mock MCP server, and navigating the repository.

## Prerequisites

- **Node.js 22 or newer** (tested on 22.23.2) and **pnpm 12.29.0** (pinned via `packageManager`). Run `corepack enable` or install pnpm globally.
- **Rust stable** (tested on 1.98) with Cargo, plus the OS prerequisites listed in the [Tauri 2 prerequisites guide](https://v2.tauri.app/start/prerequisites/): Xcode Command Line Tools on macOS, Build Tools and WebView2 on Windows, or WebKitGTK libraries on Linux.
- **Playwright Chromium** matching the pinned Playwright version for end-to-end tests (~300 MB cache; browsers are not committed).
- **Optional:** a local `workiq` CLI binary if you want to test CLI detection on the Connections page.

## Install and run

```bash
pnpm install
pnpm dev                    # Vite dev server at http://127.0.0.1:1420 (offline demo only)
pnpm tauri dev              # Tauri desktop app (Rust + webview; starts Vite on 1420)
pnpm build                  # Production web bundle in apps/desktop/dist
pnpm preview                # Static preview at http://127.0.0.1:4173
pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle
```

The browser preview deliberately disables real HTTP/stdio MCP transports and Microsoft Entra sign-in. The webview CSP blocks external network access, and the Rust backend performs all outbound requests. Use `pnpm tauri dev` when working on live transports or authentication.

## Local mock MCP server

Use the built-in mock HTTP server to test real MCP client flows without a Microsoft 365 tenant:

```bash
node tests/mock-server/mcp-http.mjs
```

Connect Studio to the printed URL with no connection profile. The mock server exposes tools that trigger throttling, refusals, `isError` responses, SSE streams, and slow replies. Pass `--legacy` or `--unsupported-version` to test MCP version negotiation.

## Verification commands

| Command | Purpose |
|---|---|
| `pnpm typecheck` | Run `tsc -p tsconfig.json --noEmit` across the app, core package, tests, and configs |
| `pnpm lint` | Run ESLint 10 flat config (TypeScript, React hooks rules, refresh warnings) |
| `pnpm test` | Run Vitest unit tests for core and desktop helpers |
| `pnpm test:coverage` | Check core package coverage against thresholds in `vitest.config.ts` |
| `pnpm format:check` | Verify Prettier formatting (`pnpm format` fixes files in place) |
| `pnpm exec playwright install chromium` | Download Chromium for Playwright (once per machine or Playwright upgrade) |
| `pnpm test:e2e` | Run the Chromium Playwright suite against port 4173 |
| `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml -- --test-threads=2` | Run Rust unit, fixture, and in-process HTTP mock tests |
| `pnpm gate:fast` | Run typecheck, lint, Vitest, and production web build |
| `pnpm gate:rust` | Run `cargo clippy --all-targets -D warnings` and Rust tests |
| `pnpm gate:e2e` | Run a fresh production build and Playwright suite with `CI=1` on an ephemeral port |
| `pnpm gate:docs` | Verify required documentation files exist, contain no placeholders, and have valid relative links |
| `pnpm gate:claims` | Cross-check route inventories, capability map counts, and claims ledger evidence paths |
| `pnpm gate:privacy` | Static check ensuring no direct webview network egress, external app-shell assets, analytics packages, or updater plugins |
| `pnpm gate:all` | Run all local validation gates in sequence |
| `node scripts/verify-live-record.mjs <record.json>` | Validate a redacted manual live-verification record (`--require-complete` requires all 16 checks to pass; never contacts Microsoft) |

### Playwright port note

`pnpm gate:e2e` sets `CI=1` and chooses an ephemeral `WORKIQ_E2E_PORT` so it always builds and tests a fresh server. Running `pnpm exec playwright test` directly with `CI` unset reuses any server already listening on port 4173, so stop stale preview servers first. When iterating on a single spec against a running preview, pass a filter such as:

```bash
pnpm exec playwright test tests/e2e/mcp.spec.ts -g "cancelled"
```

Local gate scripts mirror `.github/workflows/ci.yml`, which is the source of truth for CI. Passing all automated tests does not verify behavior against a live Microsoft 365 tenant.

## Repository layout

```text
apps/desktop/                 React app (Vite) and Tauri shell (src-tauri)
  src/app/                    Zustand stores and route registry
  src/components/             App chrome, timeline, JSON view, dialogs, error boundary
  src/features/               Feature pages (mcp, workiq, retrieval, chat, workiq-rest, graph, a2a, compare, access, traces, collections, connections, privacy, settings, roadmap)
  src/lib/                    Demo fixtures, protocol helpers, IPC wrappers/types, storage, scopes, tracing, formatting
  src/styles/studio/          Studio tokens and per-area CSS layered under Fluent UI v9
  src-tauri/src/              Rust backend (auth, mcp, graph, chat, workiq_rest, graph_explorer, a2a, storage, cli, lib commands)
  src-tauri/tests/fixtures/   Node stdio MCP fixture servers (modern, legacy, crash)
packages/core/src/            Shared TypeScript logic: redaction, policy, JSON Schema validation, evaluation metrics, IDs
tests/e2e/                    Playwright specs and axe accessibility helper
tests/mock-server/            Local mock MCP HTTP server
scripts/                      Validation gates and release preflight runners
docs/                         Specs, threat model, ADRs, research, and screenshots
```

Path aliases: `@workiq-studio/core` maps to `packages/core/src/index.ts`, and `@/` maps to `apps/desktop/src/`.

## Testing notes

- **Playwright defaults:** `playwright.config.ts` runs one Chromium project with `workers: 1`, reduced motion enabled, and a 1440×900 viewport. Each test starts with clean browser storage.
- **Axe accessibility checks:** `expectNoAxeViolations` in `tests/e2e/helpers.ts` excludes only `i[data-tabster-dummy]` (Fluent UI's hidden focus sentinels). Do not broaden exclusions without documenting why. Wait roughly 250 ms after opening Fluent dialogs before scanning so entrance transitions settle.
- **Synthetic demo hooks:** placing `TRIGGER_ERROR` anywhere in demo arguments returns a synthetic 429 tool error; `TRIGGER_SLOW` adds a 1.5-second delay for cancellation tests. Never add hooks like these to live transport paths.
- **Browser preview storage:** traces and saved requests live in `localStorage` under `workiq-studio.documents.traces` and `workiq-studio.documents.saved_requests`. Desktop mode uses SQLite through Tauri commands. E2E specs inspect `localStorage` directly to confirm redaction.
- **Rust and mocked-IPC tests:** Rust auth tests mock network calls at the service-function boundary. MCP HTTP and Graph Retrieval tests spin up in-process `tokio::net::TcpListener` servers to verify headers, bodies, pagination, cancellation, and error mapping. No automated test contacts Microsoft. The Retrieval Inspector live-mode E2E test injects a mock `window.__TAURI_INTERNALS__` handler to verify that no token crosses IPC and that results display the unverified live banner.
- **Debug binaries:** a local Tauri debug build links the web bundle and Rust binary on your host OS, but it is not a signed or distributable release.

## Code map hints

- **Policy parity:** tool classification lives in both `packages/core/src/policy.ts` and `apps/desktop/src-tauri/src/mcp/policy.rs`. Keep them aligned and update both test suites together. `ask` is intentionally unclassified, and server annotations may only tighten classification.
- **Execution pipeline:** `performCall` in `apps/desktop/src/features/mcp/McpPlayground.tsx` handles validation, policy evaluation, execution, and trace recording. Record only client-observed spans; never fabricate server-internal stages.
- **MCP protocol negotiation:** version logic lives in `apps/desktop/src-tauri/src/mcp/{protocol,http,stdio}.rs`, with HTTP mock tests at the bottom of `http.rs`.
- **Redaction:** `packages/core/src/redaction.ts` sanitizes values before display, storage, and export. Add a unit test whenever you add a new sensitive key or pattern.
- **Saved request prefill:** loading a saved request navigates to `#/mcp?focus=request:<id>` and prefills form fields without executing.
- **Stores:** `apps/desktop/src/app/store.ts` persists settings, profiles, and layouts via Zustand. `apps/desktop/src/app/library-store.ts` manages traces and saved requests and surfaces storage failures via `storageError`.
- **Styles:** studio CSS lives in `apps/desktop/src/styles/studio/` behind `index.css`. Fluent theme tokens come from `theme.ts`, and `tokens.css` mirrors the stock Fluent values. Keep muted text (`--faint`) and status colors readable on selected backgrounds so axe contrast checks pass.
- **ESLint rules:** two React Compiler advisory rules (`set-state-in-effect` and `preserve-manual-memoization`) are disabled for intentional dialog-reset effects and optional-chain memo keys. Correctness rules remain active.

## Known development caveats

- Vite warns that the main JavaScript chunk exceeds 500 kB (~795 kB minified / 231 kB gzip). Non-MCP routes are already lazy-loaded (route chunks are under 46 kB); deeper component splitting remains open work.
- Rust must build cleanly under `cargo clippy --all-targets -D warnings`.
- Run `pnpm format` before committing so `pnpm format:check` passes in CI.
- Rust build artifacts under `apps/desktop/src-tauri/target` can grow to several gigabytes, and Playwright caches use roughly 500 MB. Run `cargo clean` when you need disk space, not during an active build.
- Never commit `dist/`, `target/`, `coverage/`, or Playwright report directories.

## Changing protocol or auth assumptions

Before modifying endpoint defaults, scopes, audience/issuer checks, storage, or redaction rules, read [AUTHENTICATION.md](docs/research/AUTHENTICATION.md), [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md), and [THREAT_MODEL.md](docs/THREAT_MODEL.md). Cite official URLs and page dates when updating research docs, keep official documentation conflicts visible, and add tests. Never claim a live verification you did not run. If you test against a consenting tenant, record only redacted evidence.

## Release status

This repository is a 0.1 alpha. No release tags, signed installers, or published artifacts exist. Any release requires maintainer approval, completion of the hardening checklist in [docs/RELEASE.md](docs/RELEASE.md), and live tenant verification. See [ROADMAP.md](ROADMAP.md).
