# Quality scorecard — 0.1 alpha

**Measured:** 2026-12-19 on the development host (macOS arm64, Node 22.23.2, pnpm 12.29.0, Rust 1.98); initial alpha gate run 2026-12-18. Results below come from actual command runs in this working tree, not from plans. Re-run after changes. **No licensed Microsoft 365 tenant was available for a successful live verification** (one live probe returned a 403 licensing refusal; see below), so any successful "live" path remains unverified regardless of local checks.

## 1. Gate results

| Gate | Command | Actual result | Evidence / notes |
|---|---|---|---|
| G1 Fast | `node scripts/gate-fast.mjs` | PASS | typecheck, ESLint (0 errors after two React Compiler advisory rules disabled), **80** Vitest tests in 11 files, production Vite build |
| G2 Rust | `node scripts/gate-rust.mjs` | PASS | `cargo clippy --all-targets -D warnings` + **75** Rust tests, 1 ignored live probe (including MCP in-process mock HTTP tests and 5 Graph Retrieval client tests) |
| G3 E2E | `node scripts/gate-e2e.mjs` | PASS | build + **19** Playwright tests incl. 17 axe scans (Chromium 1.66 build) |
| G4 Docs | `node scripts/gate-docs.mjs` | PASS | 34 required deliverable files exist, non-trivial, no placeholders; 675 relative Markdown links resolve (includes ADR-0006 and Phase 4 report) |
| G5 Live tenant | manual | **ABANDONED / BLOCKED** | no tenant, registration, admin consent or billing available |
| Tauri debug binary | `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` | PASS | built `target/debug/workiq-studio` (macOS arm64); no bundle/signing; runtime not UI-tested |

Gate ledger: [GATES.md](../GATES.md). Re-running the ledger checker (`gate-check.mjs --status GATES.md`) should show G1–G4 met and G5 abandoned.

## 2. Test counts and coverage

| Suite | Count | Result | What it covers |
|---|---|---|---|
| Core unit (Vitest) | **52** | pass | redaction, policy classification, bounded JSON Schema validation/defaults, P@K/R@K/MRR@K/nDCG@K/citation metrics, error rate & supplied-usage cost only |
| Connection-scope helpers (Vitest) | **7** | pass | scope resource classification, single-resource rule (mixed/empty/foreign rejected), default Work IQ-only scopes, Graph retrieval capability criteria, OIDC normalization |
| Retrieval Inspector helpers (Vitest) | **8** | pass | form bounds; payload omission/connector shape; required scope mapping; defensive response parsing; sensitivity-label object displayName; missing relevance score; synthetic fixtures honor data source and metadata |
| SafeMarkdown parser/renderer (Vitest) | **5** | pass | untrusted grounding text: strong/em/code/lists/https links become React nodes; unsafe URLs and unknown syntax stay literal; no HTML injection path |
| Storage / WebView hardening / diagnostics (Vitest) | **5** | pass | versioned storage migrations and unreadable-row handling (2); release WebView configuration hardening (2); sanitized diagnostics copy (1) |
| MCP ConnectionDialog (Vitest + Testing Library) | **3** | pass | trust is cleared when the local command changes; connection errors are shown; form submission behavior |
| Rust unit + fixture | **75** | pass | PKCE/state/nonce/auth validation incl. mixed-resource rejection and all-required Graph scope coverage, mocked token exchange/refresh, keychain abstraction, storage CRUD/caps/migrations, policy and Rust-side write approval, tool-header encoding, stdio modern+legacy fixtures & crash, HTTP modern+legacy mock server with fault injection, 5 Graph Retrieval client tests |
| Playwright E2E | **19** | pass | MCP demo flows, policy/approval, ask unclassified, tool error, cancellation, JSON gating, connection dialog, save/redact/export/load, trace export/delete/search, theme/navigation, Work IQ profile CRUD, profile switch to Graph scopes, Retrieval Inspector synthetic/bounds/connector fields, mocked desktop-IPC live-mode path, command-palette layout/keyboard, 375px reflow all routes, capability filtering/density persistence, axe scans |
| axe (inside E2E) | 17 page/dialog scans | 0 violations | MCP initial/response, connection dialog, approval dialog, Retrieval Inspector empty + synthetic results, Traces, Collections, Connections, connection form, Settings dark/light, Capability map light, MCP light, command palette, MCP at 375px, Capability map with filters |
| Core coverage (Vitest v8) | statements **85.57%**, branches **76.61%**, functions **92.64%**, lines **90.39%** | pass against scoped thresholds 80/70/85/85 | **`packages/core/src` only**. UI components/adapters are not part of this coverage figure; E2E and focused component tests exercise them functionally. `ids.ts` is the least-covered core module. |

**Coverage caveat:** the E2E suite does not measure code coverage and no component unit tests exist. Do not read the core numbers as whole-app coverage. Before release, add component tests and coverage for the Rust Tauri command boundary.

## 2A. Independent design review — 16 key metrics (2026-12-19)

An internal visual critic reviewed earlier builds against the 16-metric rubric in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md); an independent QA sweep covered axe contexts, focus return, responsive overflow and contrast. Their raw working screenshots and scripts were temporary development evidence and are **not shipped**. Those reviews predate the final stock-Fluent/ledger changes, so the numbers below are historical and do **not** certify the merged tree. Current automated evidence is in §1–2.

| # | Metric | Round 1 | Round 2 |
|---:|---|---:|---:|
| 1 | Visual hierarchy | 8.5 | **9.1** |
| 2 | Microsoft first-party identity | 8.7 | **9.1** |
| 3 | Fluent 2 consistency | 8.4 | **9.0** |
| 4 | Typography | 8.5 | **9.1** |
| 5 | Colour and theming | 9.1 | **9.1** |
| 6 | Layout, spacing and alignment | 8.2 | **9.0** |
| 7 | Component and data-display craft | 8.1 | **9.1** |
| 8 | Interaction and motion | 9.0 | **9.1** |
| 9 | Information architecture | 8.7 | **9.0** |
| 10 | Onboarding and discoverability | 8.5 | **9.0** |
| 11 | Developer productivity | 8.7 | **9.0** |
| 12 | State coverage | 9.0 | **9.1** |
| 13 | Accessibility | 9.0 | **9.1** |
| 14 | Responsive and zoom | 8.3 | **9.0** |
| 15 | Performance | 9.1 | **9.1** |
| 16 | Design-system maintainability | 8.6 | **9.0** |

The historical QA sweep recorded 164/164 axe contexts passing, 26/26 targeted contrast scans, dialog focus return and 375 px targets ≥ 32 px. None of those results replaces the current gate run above or the explicit unverified list in §4.

## 3. Functional verification highlights

- **Read-only default:** selecting `create_entity` disables `Review & run`; policy banner explains. Toggling read-only off + `Approve once and run` runs and marks outcome success, trace policy `{access: write, readOnlyMode: false, approved: true}`. A second click reopens approval; cancelling adds no trace.
- **Unclassified `ask`:** server annotation `readOnlyHint: true` is shown but does not downgrade; read-only blocks; with read-only off it still asks for approval; trace policy says `unclassified`.
- **No auto retry:** synthetic tool error shows tool-error banner; exactly one trace despite error. `TRIGGER_ERROR` path covered.
- **Cancellation:** `TRIGGER_SLOW` holds a synthetic call for 1.5 s; cancel records cancelled state, trace transport span cancelled. No automatic retry.
- **Validation:** invalid JSON disables run and form tab; `{}` reports missing query and disables run; valid args enable run.
- **Redaction:** saved query containing Bearer/JWT is redacted before localStorage; exported collection is sanitized; loading prefilled arguments does not run the tool.
- **Persistence:** trace and saved requests round-trip through browser localStorage in E2E; Rust SQLite tests verify CRUD/limits/reopen; no live SQLite-via-Tauri E2E was run.
- **Theme & navigation:** light setting persists across reload; theme menu switches dark and persists; command palette navigates to Trace Inspector; planned sidebar navigation focuses the capability map card; responsive E2E covers 375 px reflow across all routes in addition to 1440×900 screenshots.
- **Connection resource rule:** default profile selects Work IQ only (`WorkIQ.Read` + OIDC, no Graph `User.Read`). E2E verifies Graph checkboxes are disabled while Work IQ is selected, switching by clearing Work IQ scopes enables Graph and disables Work IQ, selecting `Files.Read.All` + `Sites.Read.All` shows the Copilot Retrieval capability as configured and Work IQ read as not configured. Rust rejects mixed, empty-resource and foreign-resource scope sets. This corrects a design bug that would have sent mixed-resource scopes in one token request; no live Entra error was observed.
- **Copilot Retrieval Inspector:** default synthetic demo returns three SharePoint hits, labelled `SYNTHETIC DEMO — NOT MICROSOFT 365`, with cosine scores, sensitivity-label display name, requested metadata and raw JSON. Bounds reject query >1,500 and max >25; connector fields appear only for `externalItem`; switching data source clears stale connector IDs; one synthetic connector extract shows `no relevanceScore returned`. A separate Playwright test injects a fake Tauri runtime and saved Graph profile: the page posts exactly one `copilot_retrieval_run` with Graph scopes and no token, blocks `externalItem` because `ExternalItem.Read.All` is missing, and displays the mocked IPC hit as live path/unverified. Rust tests cover the fixed path/body/bearer/content type against an in-process mock HTTP server, 429 mapping and all-required Graph scope rejection; the later live probe is described in the next bullet.
- **Live Graph probe (2026-12-19):** with a delegated Graph-audience token obtained via Microsoft Graph Explorer from a signed-in test browser profile, a direct Graph Explorer POST and the ignored Rust `live_graph_retrieval_probe` both reached `https://graph.microsoft.com/v1.0/copilot/retrieval` and returned HTTP 403 `Forbidden — Authorization Failed - User does not have valid license` (Rust result: `graph_forbidden`, retryable false, request ID `5e9072c1-5741-44b7-9a11-610cd2796077`). This validates live HTTPS reachability and 403 mapping only; it is not a successful retrieval. The token was not printed or committed and the temporary file was deleted. See [Phase 4 report](reports/phase-4-retrieval.md). **All earlier bullets in this scorecard describe non-live runs.**
- **Accessibility:** the current Playwright suite runs **17 axe contexts** with zero violations (the Fluent tabster dummy focus sentinels are the only excluded selector) and includes a 375 px reflow/axe pass. Dialog focus return and keyboard navigation are covered by unit/E2E tests. A **manual screen-reader pass (VoiceOver/NVDA), real browser 200% zoom interaction test and cross-browser pass are not done**; the historical QA sweep above used a 720×450 reflow-equivalent viewport and is not a substitute.

## 4. Verification I could not do (and why)

| Gap | Reason | Consequence |
|---|---|---|
| Entra sign-in, token exchange, refresh, consent/403 wording | No tenant/app registration/admin consent | PKCE/auth code is unit-tested with mocks only; real tenant may reveal claim/CA/authority issues |
| Live Work IQ MCP discovery, `tools/list`, `tools/call`, cancel | No tenant/billing/enablement; external network calls not attempted | Live-era negotiation (2026-07-28 vs 2025-11-25), actual tool schemas and errors are unknown; mock tests only establish client behaviour |
| Live Work IQ `ask`/`retrieve` content/citation shape | Same | Demo shapes follow public docs; real payload differences possible |
| Packaged Tauri app runtime, WebView CSP enforcement, keychain round-trip | Only debug binary built; no installer/signed bundle; browser E2E used preview | Runtime UI in WebView and keychain flows remain unverified |
| Windows/Linux builds | macOS arm64 host only | CI workflow added but not run; platform-specific behaviour unverified |
| Live Copilot Retrieval API success path (Graph v1.0) | Live probe returned HTTP 403 `Authorization Failed - User does not have valid license`; no Studio app registration or entitlement available | Live request shape + 403 mapping verified; synthetic demo + Rust client mock-tested. Real success responses, response-shape variance, throttling and licence/entitlement setup remain unverified |
| A2A, REST chat, Copilot Chat API, Graph Explorer, Evaluation lab | Not implemented in alpha | Capability map labels planned; no tests exist because there is no code |
| Numeric rate limits/cost estimate | Not published; no billing API | Studio intentionally shows no cost/quota calculation |
| Large payload/performance/stress | Load profiled; stress not measured | Independent Chromium 161 production profile: median FCP/LCP 88–92 ms, 0 unthrottled long tasks, 446 DOM nodes, 7.3 MiB JS heap, 242,890 B initial transfer, click→paint 195.6–197.5 ms. Entry JS is 779 KB minified / 225 KB gzip and still triggers the Vite size warning; CSS 108 KB / 18 KB gzip; six lazy route chunks. 4× CPU runs were host-contended and are not claimed as a clean result. Size caps exist but no large-payload/stress benchmark has been run. |
| Independent security review / penetration test | Not performed | Threat model is internal; no certification |

## 5. Code quality observations

- **Positive:** strict TypeScript, shared core semantics mirrored in Rust with tests, explicit typed errors, no token in IPC models, doc comments where non-obvious, no dead code markers presented as features, gates scripts portable.
- **Debt / warnings:** Rust builds clean under `cargo clippy --all-targets -D warnings`; React Compiler advisory rules `set-state-in-effect` and `preserve-manual-memoization` are disabled in ESLint (documented in config) because they flag intentional UI-state resets/optional-chain memo keys; the main JS chunk is ~795 KB / 231 KB gzip and still triggers the >500 KB warning despite route-level lazy loading (route chunks under 46 KB; studio CSS ~113 KB / 19 KB gzip); `responsive.css` retains `!important` overrides for narrow-screen stacking; demo fixture special triggers (`TRIGGER_ERROR`, `TRIGGER_SLOW`) are synthetic test hooks; no i18n. Dependabot, `pnpm audit`, `cargo audit` and a CycloneDX SBOM workflow are configured in `.github/` but have not yet run on GitHub Actions.
- **Formatting:** `pnpm format` normalized the TypeScript/JS/CSS/scripts sources during cleanup; `pnpm format:check` passes and runs in CI. Markdown under `docs/` is excluded from Prettier by `.prettierignore`.
- **Documentation:** Phase 0 research is sourced with dates and conflicts; docs point out their own limits. The gate checks required-file existence/non-triviality/placeholders plus relative link targets, not the factual accuracy of prose; manual review and the independent audit remain the check for that.

## 6. Readiness verdict

| Target | Verdict |
|---|---|
| Working local alpha for review/demo | **Yes** — synthetic MCP playground, synthetic Retrieval Inspector, traces, collections, profiles UI, settings, capability map run in browser preview; Rust transports/auth/storage/Graph Retrieval client compile and pass isolated/mock tests; Tauri debug binary builds |
| Live Work IQ client | **No / unverified** — no tenant round trip; G5 abandoned |
| Live Copilot Retrieval (Graph) client | **No / unverified** — path wired and mock-tested; no tenant round trip; G5 abandoned |
| Production-ready release | **No** — no signing/bundles, live verification, CAE, cross-platform runs, independent security/accessibility review or performance evidence |
| Ready to publish | **Prepared for commit** — working tree cleaned, secrets/tenant identifiers removed from docs, internal working directories excluded; no remote is configured and no push or GitHub release has been performed |

## 7. Reproduce

```bash
pnpm install
pnpm exec playwright install chromium   # only needed once for browser E2E
node scripts/gate-fast.mjs
node scripts/gate-rust.mjs
node scripts/gate-e2e.mjs
node scripts/gate-docs.mjs
pnpm test:coverage
```

Gate scripts require pnpm/cargo on PATH and an installed Playwright Chromium matching the pinned version. If you use an external gate-ledger checker, point it at `GATES.md` from your own tooling installation.
