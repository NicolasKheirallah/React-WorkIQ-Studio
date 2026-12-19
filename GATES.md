# Gates: Work IQ Studio 0.1 alpha

OWNS: apps/**, packages/**, tests/**, scripts/**, docs/**, .github/**, package.json, pnpm-lock.yaml, pnpm-workspace.yaml, GATES.md, README.md, ARCHITECTURE.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, LICENSE, CHANGELOG.md, DEVELOPMENT.md, FEATURES.md, ROADMAP.md

Scope: Deliver a truthful, locally verified Work IQ Studio 0.1 alpha: research and architecture deliverables, a working React + Fluent UI workbench, a Rust/Tauri MCP + Entra PKCE backend, automated checks, and honest limitations about anything that requires a live Microsoft 365 tenant.

- [x] G1: Desktop typecheck, lint, unit tests, and production web build pass
  CHECK: node scripts/gate-fast.mjs
  EXPECT: FAST GATE PASSED
  EVIDENCE: 2026-12-19 (after the Fluent 2 reset) — `node scripts/gate-fast.mjs` exited 0 and printed FAST GATE PASSED. pnpm typecheck, pnpm lint, 65 Vitest unit tests (6 files: 50 core + 7 connection-scope helpers + 8 Retrieval Inspector helpers), and the Vite production build all passed. Route-level lazy loading + split studio CSS produce route chunks (1–45 kB); the main JS chunk is ~775 kB minified / 224 kB gzip (CSS 105 kB / 18 kB gzip) and still triggers Vite's >500 kB warning, but the build succeeds.

- [x] G2: Rust backend unit and fixture tests plus all-target compilation pass
  CHECK: node scripts/gate-rust.mjs
  EXPECT: RUST GATE PASSED
  EVIDENCE: 2026-12-19 — `node scripts/gate-rust.mjs` exited 0 and printed RUST GATE PASSED. cargo check --all-targets passed; cargo test finished with 61 passed, 0 failed, 1 ignored (includes 3 in-process MCP HTTP mock tests, stdio fixture tests, mixed-resource scope rejection, all-required Graph scope coverage, and 5 Graph Retrieval client tests incl. in-process mock HTTP success/429). The ignored `live_graph_retrieval_probe` reached real Graph with a delegated token and observed HTTP 403 `Authorization Failed - User does not have valid license` (mapped to `graph_forbidden`; see G5); compiler warnings only.

- [x] G3: Playwright functional and axe accessibility tests pass against the production preview
  CHECK: node scripts/gate-e2e.mjs
  EXPECT: E2E GATE PASSED
  EVIDENCE: 2026-12-19 (after the Fluent 2 reset) — `node scripts/gate-all.mjs` reached `gate-e2e.mjs`, which exited 0 and printed E2E GATE PASSED. The gate picked an ephemeral loopback port (not the manual preview port) for a fresh production build + Vite preview; 19 Playwright Chromium tests passed in 36.0s, including 17 axe scans with zero violations (15 in a11y.spec + 2 in design.spec; only Fluent tabster dummy focus sentinels excluded). Tests cover a profile switch from Work IQ to Microsoft Graph scopes, 3 Retrieval Inspector tests (synthetic, bounds/connector fields, mocked desktop-IPC live path), a mocked Graph-profile scope gate, command-palette single-column layout and keyboard semantics, 375px reflow across all routes (no document/scroller overflow), and capability status filtering/persisted density. Browser preview only; the live Graph probe is separate (G5). The gate uses an ephemeral `WORKIQ_E2E_PORT` + `--bypass-lock` so a stale or manual preview cannot be mistaken for the fresh build. A leftover unused `app` variable in the palette memo was removed before this green run.

- [x] G4: Phase 0 and community deliverables exist and contain no template placeholders
  CHECK: node scripts/gate-docs.mjs
  EXPECT: DOCS GATE PASSED
  EVIDENCE: 2026-12-19 — `node scripts/gate-docs.mjs` exited 0 after 34 required deliverables were present, non-empty, and free of template placeholders, and 164 relative Markdown links resolved; printed DOCS GATE PASSED. The gate now also includes ADR-0006 and the Phase 4 report in the required set, and fails on missing relative links/screenshots. `node scripts/gate-all.mjs` then passed all runnable gates (fast, rust, e2e, docs) after the Retrieval Inspector addition and contrast fix. See docs/QUALITY_SCORECARD.md and docs/reports/phase-4-retrieval.md for the full verification record.

- [ ] G5: Live Microsoft 365 sign-in, token refresh, Work IQ MCP discovery/call and consent error flows verified against a real tenant
  EVIDENCE: Not met. Initial alpha had no tenant. On 2026-12-19, with the user's Avarante Chrome profile and a delegated Graph token via Microsoft Graph Explorer (no Studio app registration or PKCE sign-in), a live probe reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` and got HTTP 403 `Forbidden — Authorization Failed - User does not have valid license` (Rust: `graph_forbidden`; request ID `5e9072c1-5741-44b7-9a11-610cd2796077`). This verified reachability and 403 mapping only. Successful retrieval, Studio PKCE/refresh, Work IQ MCP calls, consent flows and admin consent errors remain unverified; no token was stored in the repo.
ABANDON: G5 requires a licensed Microsoft 365 tenant, an Entra app registration/admin consent, Work IQ enablement and credentials/entitlement this environment cannot supply. The live Graph probe was blocked by a licensing 403; live behaviour remains explicitly unverified.
