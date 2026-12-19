# Phase 1–3 alpha report — implementation & verification

**Date:** 2026-12-18 · **Version:** 0.1.0-alpha (working tree, uncommitted) · **Verdict:** working local alpha; live tenant verification blocked; not production-ready.

## 1. What was built

- **Phase 1 foundation:** React 19/Fluent v9/Vite shell, hash router, sidebar/topbar, command palette, theming, responsive collapse, error boundary, local Zustand stores, Skip link, Playwright + axe infrastructure, docs/gates, CI workflow source.
- **Phase 2 connections/backend:** Rust Entra PKCE (S256/state/nonce/loopback/token/refresh mocked tests), OS keychain refresh store, sanitized auth status, profile CRUD/scope UI, browser guard, CLI detection hook, capability heuristics, [setup guide in-app].
- **Phase 3 MCP alpha:** synthetic 12-tool demo catalog; dual-era Rust MCP transports (Streamable HTTP + stdio), schema form/JSON editor and bounded validation, read-only policy + one-off approval + backend enforcement, cancellation, no auto retry, structured result/retrieval/answer views, client-observed timeline, Trace Inspector, Collections, Settings, capability map.

The exhaustive status is in [FEATURES.md](../../FEATURES.md); design in [ARCHITECTURE.md](../../ARCHITECTURE.md). Screens and states were manually inspected in Chromium and paced through Playwright.

## 2. Evidence actually run

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass. (ESLint has two React Compiler advisory rules disabled; documented in config/scorecard.)
- **65 Vitest unit tests** pass (50 core + 7 connection-scope helpers + 8 Retrieval Inspector helpers); scoped core coverage statements 83.63%, branches 75.96%, functions 89.06%, lines 88.49%. No UI instrumented coverage. (Counts updated after the Retrieval Inspector addition; see [Phase 4 report](phase-4-retrieval.md).)
- **61 Rust tests** pass; includes in-process Streamable HTTP mock-server tests for modern + legacy eras (headers, per-request metadata, pagination, SSE call result, legacy session id, initialized notification, cancel, DELETE, modern no-DELETE), single-resource scope validation, all-required Graph coverage and 5 Graph Retrieval client tests. Node stdio modern+legacy+cursor fixtures pass.
- **19 Playwright E2E tests** pass (Chromium 1.66, production preview): demo retrieve → source cards → trace; write-like block → switch read-only → approve once → success → second approval required; unclassified ask despite annotation; tool error no auto retry; in-flight cancel with `TRIGGER_SLOW`; invalid JSON/missing required gating; connection dialog; save/redact/export/load; theme persistence/command palette/planned links; profile CRUD; switching a profile from Work IQ to Graph scopes; Retrieval Inspector synthetic/bounds/connector fields; mocked desktop-IPC live-mode path; command-palette single-column layout/keyboard; 375 px reflow all routes; capability filtering + density persistence; trace search/export/delete; axe scans (0 violations, 17 contexts incl. dialogs, both themes, 375 px and filtered map; only Fluent tabster dummy sentinels excluded).
- **`pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle`** succeeded on macOS arm64 (output: target/debug/workiq-studio). No bundles/signing; runtime UI not E2E-tested.
- Runnable gates G1–G4 have scripts; see [GATES.md](../../GATES.md)/[QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md) for the recorded final status. **G5 live tenant — abandoned.**

## 3. Not verified / not built

- **Live Entra/Work IQ:** sign-in, token refresh, admin consent errors, live `tools/list`, Work IQ protocol era negotiation, real `tools/call`/`ask`/`retrieve` data, CA/claims challenge. **None tested live.**
- **No tenant** for billing/enablement; Studio doesn't display cost/quota/licence status.
- **Not implemented:** Work IQ Explorer UI, Graph Explorer, Copilot Chat API, A2A/REST playgrounds, evaluation lab UI/batch runner, trace comparison/protocol comparison, tenant policy admin, packaging/signing/notarization, cross-platform verification. Copilot Retrieval Inspector was added after this snapshot (see [phase-4-retrieval.md](phase-4-retrieval.md)); it is synthetic-demo complete but live-unverified, with no batching/beta/comparison/export.
- **Not stress-tested:** large payloads, huge traces, x-mcp-header edge cases against a live server, 200% zoom/screen-reader/target size.
- No commits, push, package publication or release was performed. No Microsoft approval/affiliation.

## 4. Notable fixes found during alpha verification

- Contrast: faint metadata on selected rows, active theme/mode cards and primary button white-on-azure were below 4.5:1; fixed by darker accessible brand surface token and selected-state overrides. `--faint` raised in both themes.
- Accessibility: brand/nav/command accessible names did not include visible text; source cards skipped heading level (h3 after h1); roadmap scroll region was not focusable; Fluent tabster focus sentinels flagged by axe (excluded as library guard). All fixed/scoped; final axe scans zero.
- Safety tests: `ask` was originally read-classified; changed to unclassified/review-required (TS + Rust mirror) and tests updated. VerifyDescription logic covers fake read-only hints.
- UX/behavior: save-request/connection dialogs reset via effects (Compiler advisory rules disabled with documentation); storage errors now shown via a banner; saved request focus loads arguments without execution; trace view export re-redacts.

## 5. Residual risks (top)

1. Live flows may fail from claim/consent/billing/protocol differences; docs conflicts are real.
2. Pattern redaction can miss opaque secrets; no DB encryption; no independent security review.
3. Read-only/approval is local UX, not authorization; broad OAuth grants (`WorkIQAgent.Ask`) can still allow writes outside Studio.
4. Tauri packaged runtime/OS keychain/cross-platform unverified; debug binary isn't a deliverable installer.
5. Many planned features could be mistaken for shipped because the sidebar lists them—labels say PLAN and map cards state gaps, but user testing is needed.
6. Bundle size, dependency drift, no SCA/SBOM, no release governance.

## 6. Recommended next steps (in order)

1. **Tenant verification spike** (Phase 2 exit): test tenant, own app registration, admin consent, Work IQ enablement, billing/spending policy, live sign-in/refresh and MCP `server/discover`/legacy negotiate. Capture sanitized evidence; update docs/contracts.
2. Add CAE handling/retest auth; packaged app keychain tests across platforms.
3. Add missing component test coverage and manual accessibility audit; fix remaining UX spec gaps.
4. Build direct Retrieval Inspector/Graph Explorer/A2A/REST incrementally with their own live verification and mocks; add evaluation lab and trace comparison after.
5. Production hardening in Phase 7 (signing, SBOM, migrations, performance/code splitting, incident/reporting).

## 6a. Post-alpha review follow-up — 2026-12-19

**Corrected auth resource bug.** Code review found the draft profile form let `User.Read` (Microsoft Graph) and `WorkIQ.Read` be selected together and normalized both into one token request. Microsoft identity platform access tokens have one audience; a token request mixing scopes from multiple resources is invalid (e.g. AADSTS28000). This was not observed live (no tenant); it is a correctness fix from documented platform behaviour.

- Default profile scopes changed to `WorkIQ.Read` + OIDC (removed `User.Read`).
- The Connections form now groups scopes by Work IQ / Microsoft Graph resource, shows the active resource, disables the other resource group until current scopes are cleared, and warns appropriately. TS `scopeSelectionProblem` + Rust `validate_scope_resources` reject mixed, empty-resource and unsupported-resource scope sets before any network request.
- Added opt-in Graph scopes for the planned Copilot Retrieval Inspector: `Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All`, plus a capability row requiring Files+Sites or ExternalItem. **No Graph API request client was added.**
- Tests added: 7 Vitest scope-helper tests (57 total), 1 Rust regression test (55 total), 1 Playwright profile-switch/a11y-covered test (13 total). `gate-fast` now runs all Vitest tests. Docs/ADRs/UX/scorecard and gates were updated; all runnable gates re-run and passed after the change.

**Next step (done in the subsequent round):** Copilot Retrieval Inspector using a Graph-resource profile and a fixed, backend-validated Graph Retrieval call, tested against an in-process mock. See [phase-4-retrieval.md](phase-4-retrieval.md); live tenant verification remains blocked.

## 7. Final status

**Delivered:** a truthful Phase 0 doc set; a usable local alpha for one Work IQ-adjacent workflow (MCP) with strong security defaults and observable client-side evidence; mock/fixture-tested Rust protocol/auth/storage seams; a built debug Tauri binary; executable gates and scorecard.
**Not delivered:** live verified Work IQ client, other protocol playgrounds, production packaging/signing/audit. **Do not use "production-ready" or "live-verified" to describe this tree.**
