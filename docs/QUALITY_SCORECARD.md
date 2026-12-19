# Quality scorecard — 0.1 alpha

**Measured:** 2026-12-19 on the development host (macOS arm64, Node 22.23.2, pnpm 12.29.0, Rust 1.98); initial alpha gate run 2026-12-18. Results below come from actual command runs in this working tree, not from plans. Re-run after changes. **No live Microsoft 365 tenant was available**, so any "live" path is unverified regardless of local checks.

## 1. Gate results

| Gate | Command | Actual result | Evidence / notes |
|---|---|---|---|
| G1 Fast | `node scripts/gate-fast.mjs` | PASS | typecheck, ESLint (0 errors after two React Compiler advisory rules disabled), **70** Vitest tests, production Vite build |
| G2 Rust | `node scripts/gate-rust.mjs` | PASS | `cargo check --all-targets` + **61** Rust tests, 1 ignored live probe (including MCP in-process mock HTTP tests and 5 Graph Retrieval client tests) |
| G3 E2E | `node scripts/gate-e2e.mjs` | PASS | build + **19** Playwright tests incl. 17 axe scans (Chromium 1.66 build) |
| G4 Docs | `node scripts/gate-docs.mjs` | PASS | 34 required deliverable files exist, non-trivial, no placeholders; 167 relative Markdown links resolve after the final design docs (includes ADR-0006 and Phase 4 report) |
| G5 Live tenant | manual | **ABANDONED / BLOCKED** | no tenant, registration, admin consent or billing available |
| Tauri debug binary | `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` | PASS | built `target/debug/workiq-studio` (macOS arm64); no bundle/signing; runtime not UI-tested |

Gate ledger: [GATES.md](../GATES.md). Re-running the ledger checker (`gate-check.mjs --status GATES.md`) should show G1–G4 met and G5 abandoned.

## 2. Test counts and coverage

| Suite | Count | Result | What it covers |
|---|---|---|---|
| Core unit (Vitest) | **50** | pass | redaction, policy classification, bounded JSON Schema validation/defaults, P@K/R@K/MRR@K/nDCG@K/citation metrics, error rate & supplied-usage cost only |
| Connection-scope helpers (Vitest) | **7** | pass | scope resource classification, single-resource rule (mixed/empty/foreign rejected), default Work IQ-only scopes, Graph retrieval capability criteria, OIDC normalization |
| Retrieval Inspector helpers (Vitest) | **8** | pass | form bounds; payload omission/connector shape; required scope mapping; defensive response parsing; sensitivity-label object displayName; missing relevance score; synthetic fixtures honor data source and metadata |
| SafeMarkdown parser/renderer (Vitest) | **5** | pass | untrusted grounding text: strong/em/code/lists/https links become React nodes; unsafe URLs and unknown syntax stay literal; no HTML injection path |
| Rust unit + fixture | **61** | pass | PKCE/state/nonce/auth validation incl. mixed-resource rejection and all-required Graph scope coverage, mocked token exchange/refresh, keychain abstraction, storage CRUD/caps, policy, tool-header encoding, stdio modern+legacy fixtures & crash, HTTP modern+legacy mock server, 5 Graph Retrieval client tests (validation, in-process mock HTTP, 429/status mapping, token boundary, request shape) |
| Playwright E2E | **19** | pass | MCP demo flows, policy/approval, ask unclassified, tool error, cancellation, JSON gating, connection dialog, save/redact/export/load, trace export/delete/search, theme/navigation, Work IQ profile CRUD, profile switch to Graph scopes, Retrieval Inspector synthetic/bounds/connector fields, mocked desktop-IPC live-mode path, command-palette layout/keyboard, 375px reflow all routes, capability filtering/density persistence, axe scans |
| axe (inside E2E) | 17 page/dialog scans | 0 violations | MCP initial/response, connection dialog, approval dialog, Retrieval Inspector empty + synthetic results, Traces, Collections, Connections, connection form, Settings dark/light, Capability map light, MCP light, command palette, MCP at 375px, Capability map with filters |
| Core coverage (Vitest v8) | statements **83.63%**, branches **75.96%**, functions **89.06%**, lines **88.49%** | pass against scoped thresholds 80/70/85/85 | **`packages/core/src` only**. UI components/adapters have 0% instrumented coverage; E2E exercises them functionally. `ids.ts` is uncovered; `json-schema.ts` branches 71.27%. |

**Coverage caveat:** the E2E suite does not measure code coverage and no component unit tests exist. Do not read the core numbers as whole-app coverage. Before release, add component tests and coverage for the Rust Tauri command boundary.

## 2A. Independent design review — 16 key metrics (2026-12-19)

A second, independent visual critic scored the production build against the 16-metric rubric in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Round 1 (after the first Fluent reset) failed: 5/16 metrics ≥ 9.0, mean 8.65. A targeted repair round (plus re-review) reached **PASS — all 16 metrics ≥ 9.0, mean 9.06**. Evidence: `.unslopovich/reviews/16-metric-first.md`, `.unslopovich/reviews/16-metric-round2.md` and the fresh screenshot/JSON set in `.unslopovich/reviews/critic-20261219-0244/` (90 PNGs, 7 JSON files).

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

The critic closed all ten round-1 blockers (VC-01…VC-10): Save-dialog field collapse, crushed 1280 workspace, clipped 375 nav/filters/palette, type scale, "advisoryies", raw Markdown asterisks, duplicate CTAs and repeated truth chrome, tall mobile Retrieval callout, repeated header template, and `!important` debt. Residual non-blocking polish is listed in round 2 §4. The independent QA verifier's full evidence is in `.unslopovich/qa/qa-report-round2.md` and `qa-results-round2.json` (164/164 axe contexts pass, 26/26 targeted contrast scans pass, keyboard/dialog focus return verified, 375 targets ≥ 32 px, 1280 MCP layout re-measured).

## 3. Functional verification highlights

- **Read-only default:** selecting `create_entity` disables `Review & run`; policy banner explains. Toggling read-only off + `Approve once and run` runs and marks outcome success, trace policy `{access: write, readOnlyMode: false, approved: true}`. A second click reopens approval; cancelling adds no trace.
- **Unclassified `ask`:** server annotation `readOnlyHint: true` is shown but does not downgrade; read-only blocks; with read-only off it still asks for approval; trace policy says `unclassified`.
- **No auto retry:** synthetic tool error shows tool-error banner; exactly one trace despite error. `TRIGGER_ERROR` path covered.
- **Cancellation:** `TRIGGER_SLOW` holds a synthetic call for 1.5 s; cancel records cancelled state, trace transport span cancelled. No automatic retry.
- **Validation:** invalid JSON disables run and form tab; `{}` reports missing query and disables run; valid args enable run.
- **Redaction:** saved query containing Bearer/JWT is redacted before localStorage; exported collection is sanitized; loading prefilled arguments does not run the tool.
- **Persistence:** trace and saved requests round-trip through browser localStorage in E2E; Rust SQLite tests verify CRUD/limits/reopen; no live SQLite-via-Tauri E2E was run.
- **Theme & navigation:** light setting persists across reload; command palette navigates to Trace Inspector; planned sidebar navigation focuses capability map card; responsive rules exist but E2E runs 1440×900 only.
- **Connection resource rule:** default profile selects Work IQ only (`WorkIQ.Read` + OIDC, no Graph `User.Read`). E2E verifies Graph checkboxes are disabled while Work IQ is selected, switching by clearing Work IQ scopes enables Graph and disables Work IQ, selecting `Files.Read.All` + `Sites.Read.All` shows the Copilot Retrieval capability as configured and Work IQ read as not configured. Rust rejects mixed, empty-resource and foreign-resource scope sets. This corrects a design bug that would have sent mixed-resource scopes in one token request; no live Entra error was observed.
- **Copilot Retrieval Inspector:** default synthetic demo returns three SharePoint hits, labelled `SYNTHETIC DEMO — NOT MICROSOFT 365`, with cosine scores, sensitivity-label display name, requested metadata and raw JSON. Bounds reject query >1,500 and max >25; connector fields appear only for `externalItem`; switching data source clears stale connector IDs; one synthetic connector extract shows `no relevanceScore returned`. A separate Playwright test injects a fake Tauri runtime and saved Graph profile: the page posts exactly one `copilot_retrieval_run` with Graph scopes and no token, blocks `externalItem` because `ExternalItem.Read.All` is missing, and displays the mocked IPC hit as live path/unverified. Rust tests cover the fixed path/body/bearer/content type against an in-process mock HTTP server, 429 mapping and all-required Graph scope rejection; the later live probe is described in the next bullet.
- **Live Graph probe (2026-12-19):** with a delegated Graph-audience token obtained via Microsoft Graph Explorer in the signed-in Avarante Chrome profile, a direct Graph Explorer POST and the ignored Rust `live_graph_retrieval_probe` both reached `https://graph.microsoft.com/v1.0/copilot/retrieval` and returned HTTP 403 `Forbidden — Authorization Failed - User does not have valid license` (Rust result: `graph_forbidden`, retryable false, request ID `5e9072c1-5741-44b7-9a11-610cd2796077`). This validates live HTTPS reachability and 403 mapping only; it is not a successful retrieval. The token was not printed or committed and the temporary file was deleted. See [Phase 4 report](reports/phase-4-retrieval.md). **All earlier bullets in this scorecard describe non-live runs.**
- **Accessibility (independent QA, final build):** **164/164 axe contexts pass** (84 baseline: 7 routes × 6 viewports × 2 themes; 80 stateful: 20 states × 1440/375 × 2 themes), 26/26 targeted hover/selected contrast scans pass, dialog focus returns to the opener in all 4 dialogs plus command palette, 375 px targets ≥ 32 px (0 baseline/stateful hits), 49 route×viewport overflow rows clean, typography floor 0 runs < 11.5 px. 21/195 tab stops use native Fluent focus indicators instead of a 2px ring; all 195 have visible focus. A **manual screen-reader pass (VoiceOver/NVDA) and real browser zoom UI test are not done**; 200% coverage is the 720×450 reflow-equivalent viewport (DPR 2).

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
- **Debt / warnings:** Rust emits dead-code warnings (unused helper fields/methods, capability_warnings, shutdown etc.; 11–12 in current builds); React Compiler advisory rules `set-state-in-effect` and `preserve-manual-memoization` are disabled in ESLint (documented in config) because they flag intentional UI-state resets/optional-chain memo keys; after the Fluent 2 reset the main JS chunk is ~779 KB and still triggers the >500 KB warning despite route-level lazy loading (route chunks 1–46 KB; studio CSS split, 108 KB / 18 KB gzip); 38 responsive `!important` overrides and two similar stacking blocks remain in `responsive.css` (down from 84); 7 dead CSS classes and 14 unused custom properties remain; demo fixture special triggers (TRIGGER_ERROR/TRIGGER_SLOW) are test hooks; no automated dependency update/audit config yet; comments reference a lot of feature state; no i18n.
- **Formatting:** Prettier is configured; `pnpm format:check` has not been used as a gate and likely reports differences across hand-written files. Treat formatting as debt until normalized.
- **Documentation:** Phase 0 research is sourced with dates and conflicts; docs point out their own limits. The gate checks required-file existence/non-triviality/placeholders plus relative link targets, not the factual accuracy of prose; manual review and the independent audit remain the check for that.

## 6. Readiness verdict

| Target | Verdict |
|---|---|
| Working local alpha for review/demo | **Yes** — synthetic MCP playground, synthetic Retrieval Inspector, traces, collections, profiles UI, settings, capability map run in browser preview; Rust transports/auth/storage/Graph Retrieval client compile and pass isolated/mock tests; Tauri debug binary builds |
| Live Work IQ client | **No / unverified** — no tenant round trip; G5 abandoned |
| Live Copilot Retrieval (Graph) client | **No / unverified** — path wired and mock-tested; no tenant round trip; G5 abandoned |
| Production-ready release | **No** — no signing/bundles, live verification, CAE, cross-platform runs, independent security/accessibility review or performance evidence |
| Ready to publish | **No** — user authorization to publish was not requested; no commit/push/publish was done |

## 7. Reproduce

```bash
pnpm install
pnpm exec playwright install chromium   # only needed once for browser E2E
node scripts/gate-fast.mjs
node scripts/gate-rust.mjs
node scripts/gate-e2e.mjs
node scripts/gate-docs.mjs
pnpm test:coverage
node /Users/nicolaskheirallah/.dsh/skills/unlazy/scripts/gate-check.mjs --status GATES.md
```

(The unlazy checker path is environment-specific; use your own checkout if unavailable. Gate scripts require pnpm/cargo on PATH and an installed Playwright Chromium matching the pinned version.)
