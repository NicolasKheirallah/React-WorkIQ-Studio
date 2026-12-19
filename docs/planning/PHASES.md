# Phases

_Seven delivery phases following the brief's structure, **re-sequenced** where repository evidence supports it (rationale: [DECISION_LOG](./DECISION_LOG.md) D-02). Phase 0 (research, audit, planning) is this document set. Counts, effort and tables below are generated from [feature-registry.json](../product/feature-registry.json); estimates are person-days for one experienced developer before overhead — see [ESTIMATES](./ESTIMATES.md) for calendar scenarios and caveats. Dependencies: [DEPENDENCY_GRAPH](../engineering/DEPENDENCY_GRAPH.md)._

## Overview

Must-Have items fall only in P1 (16), P2 (6) and P7 (3); P3–P6 are Should/Could layers, so their exit criteria are expressed against the Should scope the maintainers select for each release.

| Phase | Theme | Release | Must | Should | Could | Base person-days (non-Won’t) |
|---|---|---|---|---|---|---|
| P1 | Trust & truth: security boundary, live-verification harness, durable local data | M1 (0.2 alpha) | 16 | 14 | 0 | 107 |
| P2 | Connect & reproduce: onboarding, consent diagnostics, environments, error taxonomy | M2 (0.3 alpha) | 6 | 16 | 0 | 98 |
| P3 | Work IQ & retrieval depth: ask/retrieve playgrounds, comparison, Doctor, collections v2 | M3 (0.4 beta) | 0 | 25 | 3 | 167 |
| P4 | Debug & observe: wire inspector, tool-lint, trace comparison, replay | M4 (0.5 beta) | 0 | 14 | 2 | 81 |
| P5 | Evaluate & automate: dataset runner, assertions, CLI, CI | M5 (0.6 beta) | 0 | 11 | 3 | 94 |
| P6 | Protocol breadth & extensibility: REST chat, A2A, MCP resources/elicitation, scoped Graph, SDK | M6 (0.8 RC) | 0 | 14 | 18 | 270 |
| P7 | Premium UX & production hardening: Fluent 2 convergence, a11y, packaging, signing, pen test | M7 (1.0) | 3 | 8 | 11 | 126 |

### Differences from the brief's proposed phases

| Brief | This plan | Why |
|---|---|---|
| Phase 1 "Foundation": security, auth correctness, persistence, Fluent foundation | Same, but **adds live verification and runtime E2E**, and moves Fluent token convergence to P7 | The alpha has never been verified against a tenant, and the security boundary is advisory (SR-01/02) |
| Phase 2 includes Graph Explorer and generic REST Explorer | Phase 2 is onboarding, consent diagnostics, environments, error taxonomy, retrieval-as-trace; **Graph is scoped to P6; generic REST is Won't** | Postman/Graph Explorer already do these; token-exfiltration surface (D-04, D-05) |
| Phase 3 Work IQ schema, Retrieval Inspector, Copilot API | Work IQ ask/retrieve playgrounds, comparison, Doctor, collections v2 | Needs P1 live evidence and P2 environments |
| Phase 4 tracing | Same | — |
| Phase 5 Evaluation Lab, CLI | **Evaluation-lite** + CLI/CI; benchmark depth stays in the companion project (D-06) | Avoid duplicating Copilot RAG Benchmark |
| Phase 6 A2A, provider SDK | A2A, REST chat, MCP resources/elicitation, scoped Graph; SDK only after two adapters exist | Premature abstraction risk |
| Phase 7 premium UX, hardening | Same, plus pen test and signed release | — |

### Safe overlaps

| Phases | Why it is safe | Constraint |
|---|---|---|
| P1 ∥ P2 design work | UX/copy for onboarding can be designed while security work lands | No P2 code touching `mcp/mod.rs` or `storage.rs` until P1 changes merge |
| P3 ∥ P4 | Work IQ playgrounds (UI + commands) and trace/wire work share the Recorder only through its interface | Recorder interface frozen at end of P2 |
| P5 ∥ P6 | CLI/evaluation vs protocol breadth touch different modules | Crate split completes first |
| P7 hygiene | Token audit, hygiene items and docs can start in P1 | Visual-regression baselines wait for token convergence |

---

## Phase 1 — Trust & truth (M1 (0.2 alpha))

**Objectives.** Make the alpha *correct and provable*: authority in Rust, durable local data, a cross-platform runtime test, a reusable mock server, a live-verification harness, and a repository with history.
**Implementation order.** WIQ-DX-001 → (WIQ-FND-002 ∥ WIQ-SEC-001 ∥ hygiene) → WIQ-AUTH-003 → WIQ-SEC-003 → WIQ-DX-006 → WIQ-DX-004 → WIQ-FND-017 → WIQ-SEC-009 → WIQ-FND-003/004/011/012 → WIQ-TRC-006; WIQ-DX-012 and WIQ-AUTH-002/WIQ-WIQ-001/WIQ-RET-003/WIQ-AUTH-010 as soon as a tenant is available.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | Must | M (8d) | — |
| WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | Must | M (6d) | — |
| WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | Must | M (6d) | — |
| WIQ-DX-012 | Live-tenant verification harness (scripted checklist → sanitized evidence artifacts) | Must | M (5d) | — |
| WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | Must | M (6d) | WIQ-DX-012 |
| WIQ-WIQ-001 | Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | Must | M (4d) | WIQ-AUTH-002, WIQ-AUTH-003 |
| WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | Must | M (4d) | — |
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | Must | S (1d) | — |
| WIQ-RET-003 | Live verification of Graph retrieval success path | Must | S (3d) | WIQ-AUTH-002 |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | Must | S (3d) | — |
| WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | Must | M (10d) | — |
| WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | Must | M (5d) | — |
| WIQ-FND-017 | Cross-platform verification: Windows + Linux builds, runtime smoke | Must | M (6d) | WIQ-DX-004 |
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | Must | S (3d) | — |
| WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | Must | M (4d) | WIQ-FND-002 |
| WIQ-AUTH-010 | Secure token storage verification on Windows/Linux (Credential Manager, Secret Service) | Must | M (4d) | WIQ-FND-017 |
| WIQ-MCP-002 | stdio MCP client (no shell, stderr tail, modern + legacy) | Should | M (4d) | — |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | Should | S (2d) | — |
| WIQ-SEC-009 | Packaged-build WebView hardening verification (CSP enforcement, no `unsafe-eval`, IPC capability audit) | Should | M (4d) | WIQ-DX-004 |
| WIQ-SEC-012 | Secret scanning + push protection + private vulnerability reporting enabled | Should | S (1d) | WIQ-DX-001 |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | Should | S (3d) | — |
| WIQ-FND-004 | Corrupt-row tolerant document reads + safe mode | Should | S (2d) | WIQ-FND-002 |
| WIQ-COL-009 | Import hardening: E2E and fuzz tests for collection import | Should | S (3d) | — |
| WIQ-FND-013 | Feature manifest as single source for Capability map, FEATURES.md and gates | Should | S (3d) | — |
| WIQ-DX-007 | Docs-drift gate (test counts, tool counts, file references checked against reality) | Should | S (2d) | — |
| WIQ-DX-003 | Fix Rust warnings (12 lib / 10 test), add clippy -D warnings gate | Should | S (2d) | — |
| WIQ-SEC-011 | Release builds: disable production sourcemaps (12.7 MB map for 779 KB bundle) | Should | XS (0.5d) | — |
| WIQ-DX-002 | Prettier normalisation (46 files fail format:check) + gate | Should | S (1d) | — |
| WIQ-DX-009 | Move TRIGGER_ERROR/TRIGGER_SLOW test hooks out of production bundle | Should | S (1d) | — |
| WIQ-DX-011 | Remove unused mobile icon assets (android/ios) from src-tauri/icons | Should | XS (0.5d) | — |

_Phase total: 30 items, 107 person-days of build/test/docs for one experienced developer (Must: 78d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.**
1. No webview-supplied flag can authorize a write; no bearer token reaches a host outside its allow-list; stdio runs only with a Rust trust record.
2. Database opens at schema v1 from the current format with a pre-migration backup; a corrupt row no longer hides the library.
3. A runtime smoke test passes on macOS, Windows and Linux in CI.
4. Mock server supports 429, 403, 200+`isError`, SSE and both MCP eras.
5. Live harness produces a sanitized evidence artifact for sign-in, Work IQ `tools/list`, one read call and one Retrieval call — **or the phase records "tenant unavailable" and keeps those items open**.
**Test requirements.** Rust unit + replay tests; fixture-DB upgrade tests; runtime E2E; redaction golden corpus; supply-chain checks in CI.
**Risks.** Tenant/licence access (R-01); Windows/Linux keychain differences (R-04); refactor churn in `mcp/*` (R-08).
**Exit criteria.** All P1 Musts closed; SR-01..SR-03 closed; TD-09, TD-13, TD-23, TD-24 closed; CI green on three OSes; evidence artifact(s) committed.

## Phase 2 — Connect & reproduce (M2 (0.3 alpha))

**Objectives.** First-run success and honest status: onboarding, consent and permission diagnostics, "Test connection", environments/variables, error taxonomy for Work IQ/Graph, retrieval runs recorded as traces, manifest-driven badges.
**Implementation order.** WIQ-FND-005 → WIQ-AUTH-005 ∥ WIQ-WIQ-012 → WIQ-AUTH-007 → WIQ-UX-001; WIQ-RET-002; then WIQ-AUTH-008/009, WIQ-UX-003, WIQ-TRC-003, WIQ-UX-007.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-AUTH-005 | Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | Must | M (8d) | WIQ-AUTH-002 |
| WIQ-RET-002 | Retrieval runs recorded as traces (sanitized, exportable) | Must | M (4d) | WIQ-FND-003 |
| WIQ-AUTH-007 | “Test connection” step list (discover → token → tools/list → sample read call) | Must | M (4d) | WIQ-AUTH-003 |
| WIQ-WIQ-012 | Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay) | Must | M (4d) | — |
| WIQ-FND-005 | Environment profiles & variables ({{tenantId}}, {{endpoint}}) | Must | M (8d) | WIQ-FND-002 |
| WIQ-UX-001 | First-run onboarding checklist (register app → consent → test connection → first call) | Must | M (6d) | WIQ-AUTH-007, WIQ-AUTH-009 |
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | Should | S (3d) | — |
| WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | Should | M (5d) | WIQ-AUTH-005 |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | Should | S (3d) | WIQ-AUTH-005 |
| WIQ-SEC-004 | Export review dialog (what leaves the machine, redaction report, default-omit bodies) | Should | M (4d) | WIQ-TRC-006 |
| WIQ-AUTH-008 | AADSTS / Graph / Work IQ error explainer (offline rules → cause → fix) | Should | M (6d) | — |
| WIQ-AUTH-004 | Claims challenge / Conditional Access / CAE handling (WWW-Authenticate claims, interaction_required) | Should | M (7d) | WIQ-AUTH-002 |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | Should | S (3d) | — |
| WIQ-MCP-018 | Large-result handling (virtualized viewer, streaming parse, “download raw”) | Should | M (6d) | — |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | Should | S (3d) | WIQ-AUTH-002 |
| WIQ-FND-006 | Active connection context bar (tenant/account/profile switcher) | Should | M (4d) | WIQ-AUTH-012 |
| WIQ-PERF-002 | Large-payload & stress benchmarks (16 MB responses, 500+ traces, long SSE) | Should | M (5d) | WIQ-MCP-018 |
| WIQ-AUTH-012 | Profile model v2: per-profile endpoint bindings, environment links, default surface | Should | M (4d) | WIQ-FND-005 |
| WIQ-WIQ-011 | Preview/GA/tenant-dependent badges from a maintained manifest | Should | S (3d) | WIQ-FND-013 |
| WIQ-COL-002 | Folders, tags, favorites, duplicate | Should | M (5d) | WIQ-FND-002 |
| WIQ-WIQ-013 | Local Work IQ CLI preset (`workiq mcp`) one-click stdio profile | Should | S (2d) | WIQ-SEC-003 |
| WIQ-UX-007 | Remove “planned” placeholders from primary navigation; roadmap lives in one place | Should | S (1d) | WIQ-FND-013 |

_Phase total: 22 items, 98 person-days of build/test/docs for one experienced developer (Must: 34d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.**
1. With the mock server, a new user reaches a successful read-only call using only the in-app checklist; each failure mode (no consent, missing scope, expired token, 403 entitlement, 429) produces a specific explanation and next action.
2. Status badges derive from observed evidence, not selected options.
3. Every retrieval run (demo or live) is a trace with surface=retrieval.
4. Environments resolve `{{tenantId}}`/`{{endpoint}}` in saved requests; secrets never serialized.
**Test requirements.** Mock scenarios per failure mode; migration test for profiles and settings; axe scan per new state.
**Risks.** Error strings changing without notice (R-06); licence conflict leaking into copy (R-05).
**Exit criteria.** P2 Musts closed; onboarding test passes on three OSes; no "configured" wording remains.

## Phase 3 — Work IQ & retrieval depth (M3 (0.4 beta))

**Objectives.** Purpose-built Work IQ ask/retrieve playgrounds, retrieval query comparison and KQL validation, Work IQ Doctor, typed collections, workspace-as-folder format (WIQ-FND-007), editor/response viewer upgrades, tabs.
**Implementation order.** WIQ-COL-003 → WIQ-WIQ-003/002 → WIQ-RET-005/006 → WIQ-WIQ-007 → WIQ-UX-004/005/002 → WIQ-FND-007.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | Should | L (15d) | WIQ-WIQ-001, WIQ-AUTH-005 |
| WIQ-RET-005 | Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | Should | M (8d) | WIQ-RET-002 |
| WIQ-MCP-009 | Catalog snapshot & diff (across time, tenants, servers) | Should | M (6d) | WIQ-FND-003 |
| WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | Should | M (9d) | WIQ-WIQ-001, WIQ-SEC-001 |
| WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | Should | M (7d) | WIQ-WIQ-001 |
| WIQ-FND-007 | Workspace/project model with git-friendly on-disk format | Should | L (12d) | WIQ-FND-002, WIQ-FND-005 |
| WIQ-WIQ-005 | Source & citation explorer (provenance of ask/retrieve outputs) | Should | M (10d) | WIQ-WIQ-003, WIQ-RET-002 |
| WIQ-RET-006 | KQL filter builder/validator (documented properties; warn: invalid KQL silently unscoped) | Should | M (4d) | — |
| WIQ-SEC-006 | Untrusted-content hardening: bidi/invisible Unicode flags, link sanitization, prompt-injection heuristics label | Should | M (4d) | — |
| WIQ-WIQ-010 | Documented-vs-live contract check (tool names/args drift vs known doc conflicts) | Should | M (5d) | WIQ-WIQ-001 |
| WIQ-COL-003 | Typed saved requests for retrieval, REST, A2A, Graph (not MCP-only) | Should | M (6d) | WIQ-FND-002, WIQ-RET-002 |
| WIQ-MCP-003 | Schema-aware form + JSON editor + bounded validator | Should | M (6d) | — |
| WIQ-REST-002 | Raw-request mode for first-party surfaces (edit body/headers on fixed host allow-list) | Should | M (5d) | WIQ-AUTH-003 |
| WIQ-SEC-008 | Tenant isolation: tag traces/requests with profile+tenant, per-tenant filters, wipe-on-delete | Should | M (5d) | WIQ-FND-002 |
| WIQ-UX-004 | Replace JSON textarea with CodeMirror 6 editor (schema completions, diagnostics, folding) | Should | M (7d) | WIQ-MCP-003 |
| WIQ-UX-005 | Response viewer v2: search, collapse, JSONPath copy, diff-ready | Should | M (6d) | — |
| WIQ-REST-004 | Copy as code (curl, .http, TypeScript fetch, Python) with secrets as variables | Should | M (4d) | WIQ-FND-005 |
| WIQ-WIQ-006 | Query/tool history with re-run and templates | Should | M (4d) | WIQ-FND-003 |
| WIQ-MCP-019 | Multiple concurrent connections / tabbed requests | Should | M (8d) | WIQ-MCP-008 |
| WIQ-MCP-008 | Session persistence / auto-reconnect across routes and restarts | Should | M (5d) | — |
| WIQ-RET-011 | Retrieval report export (MD/HTML, sanitized) | Should | S (3d) | WIQ-RET-002, WIQ-SEC-004 |
| WIQ-UX-002 | Request tabs / multi-document workspace | Should | M (8d) | WIQ-MCP-019 |
| WIQ-FND-008 | Full workspace backup / restore / portable snapshot (sanitized) | Should | M (5d) | WIQ-FND-002, WIQ-SEC-004 |
| WIQ-UX-013 | Streaming/skeleton progress UI for long calls (elapsed timer, cancel affordance) | Should | S (3d) | — |
| WIQ-DX-008 | Sample workspace and example collections (sanitized, synthetic) | Should | S (3d) | WIQ-COL-002 |
| WIQ-FND-009 | Global cross-entity search (traces, requests, tools, docs) | Could | M (5d) | WIQ-FND-003 |
| WIQ-DX-013 | Contribution on-ramp: architecture diagrams (mermaid), “good first issue” taxonomy, ADR template | Could | S (3d) | — |
| WIQ-GRF-005 | Open-in-Graph-Explorer deep link for supported GETs | Could | S (1d) | — |

_Phase total: 28 items, 167 person-days of build/test/docs for one experienced developer (Must: 0d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.**
1. Ask and retrieve work against the mock server and, where tenant access exists, against live Work IQ with evidence artifacts.
2. Two retrieval runs can be compared by URL with rank and score deltas; invalid KQL is warned before sending.
3. Doctor lists each check with evidence or "not checked".
4. Tabs preserve drafts across navigation and restart.
**Test requirements.** Diff unit tests; Doctor scenario tests; Playwright flows; large-response perf test.
**Risks.** Work IQ behaviour differs from docs (R-02); preview features change (R-07).
**Exit criteria.** (P3 has no Must items.) The P3 Should items chosen for the release shipped or deferred in the decision log; each "Work IQ" capability labelled mock-verified or live-verified in the manifest.

## Phase 4 — Debug & observe (M4 (0.5 beta))

**Objectives.** Rust-side wire capture, correlation IDs, protocol inspector, tool-definition lint and pinning, structured-output validation, replay, error analysis.
**Implementation order.** WIQ-TRC-002 → WIQ-TRC-003 → WIQ-MCP-005 → WIQ-MCP-014/WIQ-SEC-005 → WIQ-MCP-015 → WIQ-MCP-016 → WIQ-GRF-004 → WIQ-TRC-007.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-MCP-005 | Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | Should | M (10d) | WIQ-TRC-002 |
| WIQ-MCP-014 | Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | Should | M (8d) | WIQ-MCP-009 |
| WIQ-GRF-004 | Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | Should | M (4d) | WIQ-TRC-003 |
| WIQ-TRC-002 | Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | Should | M (8d) | WIQ-FND-003 |
| WIQ-SEC-005 | Tool-definition pinning and change alerts | Should | M (4d) | WIQ-MCP-009 |
| WIQ-MCP-016 | Request replay from a trace (policy-gated, never automatic) | Should | M (4d) | WIQ-TRC-001, WIQ-SEC-001 |
| WIQ-TRC-007 | Reproducible bug-report bundle (sanitized trace + versions + steps) | Should | M (4d) | WIQ-TRC-006, WIQ-FND-012 |
| WIQ-TRC-004 | Trace comparison (diff request/response/spans/policy) | Should | M (7d) | WIQ-FND-003 |
| WIQ-TRC-009 | Write-approval audit log (append-only local record of approvals) | Should | S (3d) | WIQ-SEC-001 |
| WIQ-SEC-010 | Write-operation preview (“what will change”) with exact JSON payload and tenant-policy hint | Should | M (4d) | WIQ-SEC-001 |
| WIQ-RET-007 | Citation/link validation (host consistency, duplicates, label presence) | Should | M (4d) | WIQ-RET-002 |
| WIQ-MCP-015 | Structured output validation (outputSchema vs structuredContent) | Should | M (4d) | WIQ-MCP-003 |
| WIQ-UX-006 | Virtualized, sortable data tables (traces, hits) with column chooser | Should | M (6d) | WIQ-FND-003 |
| WIQ-TRC-011 | Advanced trace search/filters/saved views | Should | M (4d) | WIQ-FND-003 |
| WIQ-RET-010 | Source coverage view (resourceType / site / connector distribution) | Could | M (4d) | WIQ-RET-002 |
| WIQ-RET-008 | Duplicate & stale-content indicators (requested lastModified metadata) | Could | S (3d) | WIQ-RET-002 |

_Phase total: 16 items, 81 person-days of build/test/docs for one experienced developer (Must: 0d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.**
1. A failed call shows request/response metadata (headers masked), phase timings and correlation IDs; "Copy for support" contains no content.
2. Replay is policy-gated and never automatic.
3. Tool-definition changes between sessions raise a visible alert.
**Test requirements.** Golden `Exchange` fixtures; replay-gating tests; lint corpus of known poisoning patterns.
**Risks.** Capturing too much (R-09); OTel conventions not stable (R-10).
**Exit criteria.** (P4 has no Must items.) Every P4 Should item shipped or deferred in the decision log.

## Phase 5 — Evaluate & automate (M5 (0.6 beta))

**Objectives.** Evaluation-lite (datasets, batch runner paced to documented limits, baselines, reports), collection assertions/runner, headless CLI, CI integration, OpenTelemetry export, interchange with Copilot RAG Benchmark.
**Implementation order.** Crate split → WIQ-COL-004 → WIQ-COL-005 → WIQ-COL-007 → WIQ-COL-008; WIQ-EVL-002/003/004/005 → WIQ-EVL-006.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-COL-004 | Declarative assertions (status, JSONPath, schema, latency, source present/absent) | Should | M (8d) | WIQ-FND-005 |
| WIQ-EVL-004 | Baseline & regression diff report | Should | M (6d) | WIQ-EVL-003 |
| WIQ-EVL-003 | Batch runner with rate-limit awareness (200/user/hour), cancel/resume | Should | M (10d) | WIQ-EVL-002, WIQ-RET-004 |
| WIQ-COL-005 | Collection runner (sequence, data-driven iterations, stop-on-failure) | Should | M (8d) | WIQ-COL-004 |
| WIQ-EVL-006 | Interchange schema with Copilot RAG Benchmark (dataset + run results) | Should | S (3d) | WIQ-EVL-002 |
| WIQ-COL-007 | Headless CLI runner (`workiq-studio run`, JSON/JUnit output, exit codes) | Should | L (15d) | WIQ-COL-005, WIQ-AUTH-013 |
| WIQ-EVL-002 | Dataset editor/import/export (JSONL, ground-truth URLs, tags) | Should | M (8d) | WIQ-FND-002, WIQ-RET-002 |
| WIQ-COL-008 | CI integration (GitHub Action, artifacts, regression gate) | Should | M (6d) | WIQ-COL-007 |
| WIQ-RET-004 | Retrieval $batch (≤20 requests) and multi-query runs | Should | M (6d) | WIQ-RET-002 |
| WIQ-PERF-003 | Opt-in retry/backoff policy for read-only idempotent calls (honour Retry-After, jitter, bounded) | Should | M (4d) | WIQ-WIQ-012 |
| WIQ-EVL-005 | Evaluation report export (MD/HTML/JSON) | Should | M (4d) | WIQ-EVL-004, WIQ-SEC-004 |
| WIQ-TRC-008 | Latency percentiles / history charts per tool & surface | Could | M (5d) | WIQ-FND-003 |
| WIQ-TRC-005 | OpenTelemetry export (OTLP JSON/file; MCP + GenAI semconv) | Could | M (6d) | WIQ-TRC-002 |
| WIQ-AUTH-013 | Device-code flow (headless CLI runner / CI) | Could | M (5d) | WIQ-COL-007 |

_Phase total: 14 items, 94 person-days of build/test/docs for one experienced developer (Must: 0d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.**
1. `workiq-studio run` executes a collection headlessly with identical assertions and JSON/JUnit output; exit code reflects failures.
2. Batch runs honour 200 requests/user/hour by default and are cancellable/resumable.
3. Regression report compares a run against a baseline and flags metric drops.
**Test requirements.** CLI golden outputs; rate-limit pacing tests; CI example workflow executed in the repo.
**Risks.** Scope creep into a benchmark platform (R-11); live quota consumption (R-12).
**Exit criteria.** (P5 has no Must items.) The P5 Should items chosen for the release shipped or deferred; a sample CI workflow passing against the mock server.

## Phase 6 — Protocol breadth & extensibility (M6 (0.8 RC))

**Objectives.** Work IQ REST chat, A2A client, MCP resources/prompts/elicitation/list-changed, scoped Graph diagnostics, comparison lab, provider SDK (only if two adapters exist).
**Implementation order.** WIQ-A2A-001 → WIQ-A2A-002 → WIQ-A2A-003/004; WIQ-WIQ-008 → WIQ-WIQ-009; MCP-004/006/007/010; GRF-001..003; FND-016 last (workspace-as-folder, WIQ-FND-007, lands in P3).

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-A2A-001 | A2A agent card viewer (v1.0 supportedInterfaces / v0.3 url) | Should | M (4d) | WIQ-AUTH-003 |
| WIQ-WIQ-009 | Cross-surface comparison lab (same intent via MCP ask / REST chat / A2A) | Should | M (10d) | WIQ-WIQ-002, WIQ-WIQ-008, WIQ-A2A-002 |
| WIQ-A2A-002 | A2A task client (SendMessage/streaming/GetTask/CancelTask; v1.0 + v0.3 header matrix) | Should | L (15d) | WIQ-A2A-001, WIQ-TRC-003 |
| WIQ-RET-012 | Work IQ `retrieve` vs Graph Retrieval side-by-side | Should | M (8d) | WIQ-WIQ-003, WIQ-RET-005 |
| WIQ-WIQ-004 | Path explorer (search_paths → get_schema → fetch composed browser) | Should | L (12d) | WIQ-WIQ-001 |
| WIQ-GRF-002 | Per-endpoint Graph permission requirements & consent state | Should | M (8d) | WIQ-GRF-001, WIQ-AUTH-005 |
| WIQ-WIQ-008 | Work IQ REST chat playground (conversations, chat, chatOverStream SSE) | Should | M (10d) | WIQ-WIQ-001, WIQ-TRC-003 |
| WIQ-A2A-003 | Paused-task interactions (input-required / auth-required, v1.0 only) | Should | M (8d) | WIQ-A2A-002 |
| WIQ-MCP-007 | tools/list_changed subscription and live catalog refresh | Should | M (5d) | WIQ-MCP-009 |
| WIQ-MCP-004 | Resources browse/read | Should | M (7d) | WIQ-MCP-005 |
| WIQ-A2A-004 | A2A event/stream inspector & task timeline | Should | M (7d) | WIQ-A2A-002 |
| WIQ-MCP-010 | Elicitation / multi-round-trip (`input_required`) support | Should | M (8d) | WIQ-SEC-001 |
| WIQ-PERF-004 | Incremental SSE rendering for REST chatOverStream / A2A streams | Should | M (6d) | WIQ-WIQ-008 |
| WIQ-GRF-001 | Scoped Graph request builder (delegated Graph profile; method/url/query/headers/body; v1.0/beta) | Should | L (15d) | WIQ-AUTH-003, WIQ-AUTH-012, WIQ-TRC-003, WIQ-SEC-001 |
| WIQ-INN-001 | Permission dependency graph (scope → surface → tool → Graph path) from manifest | Could | M (8d) | WIQ-WIQ-011, WIQ-AUTH-005 |
| WIQ-INN-004 | API change detection (nightly doc/live-schema diff in CI) | Could | M (6d) | WIQ-WIQ-010, WIQ-MCP-009 |
| WIQ-RET-009 | Permission-trimming explainer (diff same query across two profiles) | Could | M (8d) | WIQ-RET-005, WIQ-FND-006 |
| WIQ-EVL-008 | Repeat-run variance / nondeterminism reporting | Could | M (4d) | WIQ-EVL-003 |
| WIQ-INN-002 | Retrieval provenance visualization | Could | M (8d) | WIQ-RET-005 |
| WIQ-INN-007 | Query optimization hints (length, single sentence, filter scoping) | Could | S (3d) | WIQ-RET-006 |
| WIQ-INN-006 | Agent execution visualization (A2A multi-step) | Could | M (7d) | WIQ-A2A-004 |
| WIQ-INN-008 | Automated compatibility matrix (versions × transports × tenants) | Could | M (8d) | WIQ-COL-005, WIQ-DX-006 |
| WIQ-FND-016 | Extension / provider SDK (sandboxed, versioned) | Could | XL (25d) | WIQ-DX-006, WIQ-FND-007 |
| WIQ-AUTH-011 | Generic MCP OAuth discovery (protected-resource metadata, DCR/CIMD) debugger | Could | L (15d) | WIQ-AUTH-003 |
| WIQ-COL-010 | Interop import/export (Postman v2.1, Bruno, .http) | Could | M (8d) | WIQ-COL-003 |
| WIQ-COL-006 | Request chaining (extract value → variable) | Could | M (5d) | WIQ-COL-005 |
| WIQ-GRF-003 | Paging, delta, $batch viewers | Could | M (10d) | WIQ-GRF-001 |
| WIQ-MCP-017 | Server notifications log (progress, cancelled, logging) | Could | M (4d) | WIQ-MCP-005 |
| WIQ-WIQ-015 | Policy-governance read-only viewer (agent/tool policy as returned by Work IQ) | Could | M (6d) | WIQ-WIQ-001 |
| WIQ-MCP-011 | MCP tasks (async result polling) | Could | M (10d) | WIQ-MCP-010 |
| WIQ-MCP-020 | MCP server conformance/health run (integrate official conformance suite) | Could | M (8d) | — |
| WIQ-MCP-006 | Prompts browse/get | Could | M (4d) | — |

_Phase total: 32 items, 270 person-days of build/test/docs for one experienced developer (Must: 0d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.** Each surface uses the Rust allow-list, recorder and approval path; version-matrix tests (A2A v1.0 header vs 0.3 default) pass against the mock server; no surface is labelled available without live evidence or an explicit "mock-verified" tag.
**Test requirements.** Protocol conformance fixtures; streaming tests; SDK contract tests.
**Risks.** Protocol churn (R-07); effort underestimation for A2A and SDK (R-13).
**Exit criteria.** (P6 has no Must items.) Each P6 Should shipped or re-planned; SDK decision recorded.

## Phase 7 — Premium UX & production hardening (M7 (1.0))

**Objectives.** Fluent 2 token convergence, accessibility completion, performance budgets, packaging/signing/updater, independent security review, documentation and release readiness.
**Implementation order.** WIQ-UX-011 → WIQ-UX-010 → WIQ-UX-008 → WIQ-UX-009; WIQ-PERF-001/005; WIQ-DX-005 → WIQ-FND-014 → WIQ-SEC-014.

| ID | Feature | MoSCoW | Effort | Depends on |
|---|---|---|---|---|
| WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | Must | M (8d) | — |
| WIQ-DX-005 | Release automation: tauri-action, notarization, Windows signing, updater keys, provenance | Must | L (12d) | WIQ-DX-004, WIQ-SEC-007 |
| WIQ-SEC-014 | Independent security review / penetration test before 1.0 | Must | M (10d) | WIQ-SEC-001, WIQ-SEC-003, WIQ-AUTH-003 |
| WIQ-UX-011 | Fluent 2 token convergence: audit 7.7k lines custom CSS vs Fluent tokens; remove 38 !important | Should | M (8d) | — |
| WIQ-FND-010 | Keyboard shortcut map, discoverable cheat-sheet, rebinding | Should | M (4d) | — |
| WIQ-UX-008 | Forced-colors/high-contrast pass + WCAG 2.2 target-size audit (24px minimum) | Should | M (6d) | — |
| WIQ-FND-014 | Auto-update with signature verification and rollback | Should | M (8d) | WIQ-DX-005 |
| WIQ-UX-012 | Loading/empty/error state coverage audit per screen | Should | M (4d) | — |
| WIQ-UX-010 | Visual-regression snapshots in CI (Playwright screenshots, both themes) | Should | M (4d) | — |
| WIQ-PERF-001 | Bundle budget: split Fluent/vendor chunk (main 779 kB/225 kB gz), CI size gate | Should | S (3d) | — |
| WIQ-DX-010 | Changelog/versioning automation (release-please/changesets) + SemVer policy | Should | S (2d) | WIQ-DX-005 |
| WIQ-DX-014 | Hosted static demo of browser preview (GitHub Pages) | Could | S (2d) | WIQ-DX-005 |
| WIQ-UX-016 | Resizable panels layouts + presets (horizontal/vertical/focus mode) | Could | M (4d) | — |
| WIQ-OUT-005 | Enterprise deployment (MSI silent install, policy/ADMX presets, feature lock-down) | Could | M (10d) | WIQ-DX-005 |
| WIQ-FND-015 | Offline/network status indicator and offline-first error copy | Could | S (3d) | — |
| WIQ-RET-014 | Beta retrieval features (thumbnails, page numbers, SharePoint Embedded) | Could | M (4d) | WIQ-RET-001 |
| WIQ-SEC-013 | Encryption at rest (SQLCipher, key in OS keychain) | Could | M (8d) | WIQ-AUTH-010 |
| WIQ-UX-017 | Motion & microinteraction guidelines (Fluent motion tokens, reduced-motion) | Could | S (3d) | — |
| WIQ-PERF-005 | Startup-time and memory budgets in packaged build | Could | M (4d) | WIQ-DX-004 |
| WIQ-AUTH-014 | Multi-account per profile / account chooser | Could | M (5d) | — |
| WIQ-UX-015 | i18n readiness (string extraction, locale-aware dates/numbers) | Could | M (8d) | — |
| WIQ-GRF-008 | Graph metadata ($metadata) browser | Could | M (6d) | WIQ-GRF-001 |

_Phase total: 22 items, 126 person-days of build/test/docs for one experienced developer (Must: 30d) before the overhead factor in [ESTIMATES.md](./ESTIMATES.md)._

**Acceptance criteria.** Zero hard-coded colours outside tokens; forced-colors and both themes reviewed; manual screen-reader report with fixes; signed/notarized installers for three platforms; updater rollback tested; independent review findings (Critical/High) closed.
**Test requirements.** Visual regression; manual assistive-technology sessions; installer/updater tests on clean VMs; startup and memory budgets in packaged builds.
**Risks.** Signing/notarization lead time (R-14); pen-test findings late (R-15).
**Exit criteria.** 1.0 definition in [PRODUCT_VISION](../product/PRODUCT_VISION.md) met; scorecard ≥ 9.3 **with evidence**, or the gap documented ([QUALITY_SCORECARD](./QUALITY_SCORECARD.md)).
