# Feature inventory — evidence-based audit

_Audit date: 2026-12-19 · Companion: [MOSCOW_PRIORITIZATION.md](./MOSCOW_PRIORITIZATION.md) · Machine-readable: [feature-registry.json](./feature-registry.json) · Existing self-reported inventory: [/FEATURES.md](../../FEATURES.md)_

This document does **not** trust the repository's own claims. Every state below was checked against source, tests or a command run during this audit. "Verified" means *locally verified by automated checks*; **no state implies a live Microsoft 365 tenant verified it** (gate G5 has never been met).

## 1. Classification scheme

| State | Meaning | Features |
|---|---|---|
| 1 | Implemented, locally verified | 11 |
| 2 | Implemented, needs improvement | 21 |
| 3 | Partially implemented | 30 |
| 4 | Implemented but broken | 0 |
| 5 | Planned, not implemented | 39 |
| 6 | Missing (not planned) | 90 |
| 7 | Deprecated / obsolete | 0 |
| 8 | Unnecessary / remove | 3 |

Result of this audit: **no feature was found to be functionally broken** by tests or source inspection (state 4), and **no deprecated code path** exists (state 7), but documentation references one (`styles/global.css`, removed). Three items are classified "unnecessary / remove" (state 8). Defects found by inspection are in [TECHNICAL_DEBT.md](../engineering/TECHNICAL_DEBT.md), not hidden in feature rows.

## 2. What was actually run (2026-12-19, macOS arm64, Node 22.23.2)

| Check | Command | Result |
|---|---|---|
| Fast gate | `node scripts/gate-fast.mjs` | **PASS** — typecheck, ESLint, 70 Vitest tests (7 files), production build. Main chunk 778.96 kB (225.10 kB gzip); build also emits a 12.7 MB sourcemap for it |
| Rust gate | `node scripts/gate-rust.mjs` | **PASS** — `cargo check --all-targets`; 61 passed, 0 failed, 1 ignored (live probe) |
| E2E gate | `node scripts/gate-e2e.mjs` | **PASS** — 19 Playwright tests incl. 17 axe scans (browser preview only; IPC mocked) |
| Coverage | `pnpm test:coverage` | **PASS** vs thresholds — 83.63 % statements / 75.96 % branches / 89.06 % functions / 88.49 % lines, **`packages/core` only** |
| Format | `pnpm format:check` | **FAIL** — 46 files need Prettier (not a gate) |
| JS advisories | `pnpm audit --prod` | no known vulnerabilities |
| Rust advisories | `cargo audit` | 0 vulnerabilities; 4 "unmaintained" warnings (`chrono`, `zbus_names`, `zvariant`, `zvariant_derive`) |
| Rust warnings | `cargo check --all-targets` | 12 lib + 10 test warnings (dead code incl. unused `McpManager::shutdown`, `capability_warnings`, `ensure_object_result`, `MemoryStore`) |
| Git state | `git log` | **no commits**; entire tree untracked |

Not run: Tauri packaged build, Windows/Linux builds, any live-tenant call, manual screen-reader pass. Docs drift found: `ARCHITECTURE.md` says 65 Vitest tests (actual 70) and references `styles/global.css` (absent).

## 3. Existing capabilities — audited

| # | Capability | State | Evidence and what the audit found |
|---|---|---:|---|
| 1 | Offline synthetic 12-tool Work IQ-shaped catalog | 1 | `lib/demo.ts` (624 lines); E2E asserts 12 tools; labelled synthetic. **Remove** shipped `TRIGGER_ERROR/TRIGGER_SLOW` hooks from release builds (WIQ-DX-009, state 8) |
| 2 | Tool catalog search, categories, access chips | 1 | E2E search/selection; categories are local UX |
| 3 | Schema-aware form + raw JSON editor | 2 | Works; JSON textarea (no editor), validator is a bounded subset (`json-schema.ts`, 71 % branches) → WIQ-MCP-003, WIQ-UX-004 |
| 4 | Tool access policy (read / write / unclassified) | 1 | `packages/core/src/policy.ts` + `mcp/policy.rs`; `policy.test.ts` + Rust tests (FEATURES.md cites 22); fails closed for unknown names and ignores `readOnlyHint` loosening |
| 5 | Read-only default + per-call approval | 2 | UI flow E2E-verified. **Backend "re-check" trusts webview-supplied booleans** (`mcp/mod.rs:52-55,270-292`) → WIQ-SEC-001 (Must) |
| 6 | No automatic retries; cancel; ambiguous-write warning | 1 | E2E + Rust mock tests; good design |
| 7 | Client-observed execution timeline | 1 | Honest (total + stages); no wire breakdown → WIQ-TRC-002 |
| 8 | Retrieve/ask structured viewers | 1 | `lib/mcp-result.ts`, `ResponsePane.tsx`; shapes from public docs, unverified live |
| 9 | Streamable HTTP client, modern + legacy fallback, SSE one-shot | 1 | `mcp/http.rs` 1,492 lines + 3 in-process mock tests; live unverified |
| 10 | stdio client | 2 | Works with fixtures; inherits full env, trust is UI-only, `shutdown` unused → WIQ-SEC-003 |
| 11 | `x-mcp-header` validation/encoding | 1 | `mcp/tool_headers.rs`; unit tests in-file |
| 12 | Connection dialog (demo / HTTP / stdio) | 1 | E2E; endpoint validation HTTPS/loopback |
| 13 | Connection profiles + single-resource scopes | 1 | `store.ts`, `lib/scopes.ts` (7 tests), Rust `validate_scope_resources` |
| 14 | Entra PKCE, state/nonce, loopback, refresh | 3 | unit tests in `auth/{mod,pkce,jwt,secret_store}.rs` (RFC PKCE vector, nonce/state, mocked token endpoint); **never exercised live** → WIQ-AUTH-002 (Must) |
| 15 | Refresh token in OS keychain | 3 | `secret_store.rs` + `keyring`; macOS only; no Windows/Linux evidence → WIQ-AUTH-010 |
| 16 | CAE / claims challenge | 5 | Not implemented (`API_LIMITATIONS §2`) → WIQ-AUTH-004 |
| 17 | Work IQ CLI detection | 3 | `cli.rs` runs `workiq version`; never executed against a real CLI |
| 18 | Copilot Retrieval Inspector — synthetic | 1 | `RetrievalPage.tsx`, `lib/retrieval.ts`; 8 TS + 3 E2E tests |
| 19 | Copilot Retrieval Inspector — live Graph v1.0 | 3 | `graph.rs` 660 lines, 5 Rust tests incl. mock HTTP; only live result was 403 licence. Documentation re-verified 2026-12-19 (v1.0 endpoint, 200 req/user/hour, 20/batch, 1–25 results, 1,500 chars) |
| 20 | Trace Inspector (sanitized, search, export, delete) | 1 | E2E; hydrates 200 rows vs 500 memory cap, unbounded DB → WIQ-FND-003 |
| 21 | Collections (save/load/export/import) | 1 | E2E for save/load/export; import has no E2E (WIQ-COL-009); MCP-only shape |
| 22 | Redaction (display/storage/export) | 2 | `redaction.ts` 7 tests; pattern-based → WIQ-TRC-006 |
| 23 | Settings (theme, density, safety, data) | 1 | E2E persistence; axe both themes |
| 24 | Command palette | 1 | `design.spec.ts` combobox semantics |
| 25 | Capability map page | 8 | `RoadmapPage.tsx` (355 lines) duplicates FEATURES.md by hand → generate from manifest (WIQ-FND-013) |
| 26 | Accessibility automation (axe, 375 px reflow) | 1 | 17 scans pass; manual SR/zoom not done → WIQ-UX-009 |
| 27 | Error boundary, storage-error banner | 2 | Exists; no failure-injection tests → WIQ-FND-011 |
| 28 | SQLite document store | 2 | CRUD + caps tested; no migrations, one corrupt row fails the list → WIQ-FND-002/004 |
| 29 | Evaluation metrics library | 1 | 9 tests, 100 % lines; **no UI, no runner** → WIQ-EVL-002..005 |
| 30 | CI workflow | 3 | `.github/workflows/ci.yml` (4 jobs, Ubuntu only); never executed (no remote history); no audit/SBOM/pinning |
| 31 | Tauri desktop build | 3 | Debug binary built on macOS (per scorecard); not UI/runtime tested; no Windows/Linux, no bundle, no signing |
| 32 | Documentation set | 1 | Unusually candid; two drift items above |

## 4. Candidate counts

| MoSCoW | Features (excluding retained existing) | Retained existing | Share of candidates |
|---|---|---|---|
| Must | 25 | 7 | 14% |
| Should | 102 | 4 | 56% |
| Could | 37 | 0 | 20% |
| Won't (for now) | 19 | 0 | 10% |

| Domain | Candidates | Must | Should | Could | Won't | Existing & verified (state 1) |
|---|---|---|---|---|---|---|
| A. Application foundation | 17 | 4 | 9 | 3 | 0 | 1 |
| B. Authentication & connections | 15 | 5 | 5 | 3 | 1 | 1 |
| C. Work IQ Explorer | 15 | 2 | 11 | 1 | 0 | 1 |
| D. MCP Explorer | 20 | 0 | 13 | 4 | 2 | 1 |
| E. A2A Explorer | 5 | 0 | 4 | 0 | 1 | 0 |
| F. Microsoft Graph | 8 | 0 | 3 | 3 | 2 | 0 |
| G. REST / API playground | 4 | 0 | 2 | 0 | 2 | 0 |
| H. Copilot context & retrieval inspector | 15 | 2 | 7 | 4 | 1 | 1 |
| I. Tracing & debugging | 11 | 1 | 6 | 2 | 1 | 1 |
| J. Evaluation & benchmarking | 8 | 0 | 5 | 1 | 1 | 1 |
| K. Collections & automation | 11 | 0 | 7 | 2 | 1 | 1 |
| L. Security & governance | 15 | 4 | 8 | 1 | 0 | 2 |
| M. UI/UX & Fluent 2 | 17 | 2 | 11 | 3 | 0 | 1 |
| N. Performance & reliability | 5 | 0 | 4 | 1 | 0 | 0 |
| O. Developer experience & open source | 14 | 5 | 7 | 2 | 0 | 0 |
| P. Innovation & differentiation | 8 | 0 | 0 | 6 | 2 | 0 |
| Q. Out-of-scope / platform | 6 | 0 | 0 | 1 | 5 | 0 |

Total candidates: **194** (≥ 100 target met). 11 are existing capabilities retained as-is; 183 are proposed new work or improvements. State 1 / 2 / 3 counts across the registry: 11 / 21 / 30.

> Counting note: registry rows are *candidate features and improvements* (some existing capabilities appear as rows 'retain'). Section 3 above audits the existing capability list independently so nothing is hidden by granularity.

## 5. Full registry

Columns: **State** = classification above; **MoSCoW** and **Phase** per [MOSCOW_PRIORITIZATION.md](./MOSCOW_PRIORITIZATION.md) and [ROADMAP](../planning/ROADMAP.md). Full scored records (all seven metrics, dependencies, rationale) live in [feature-registry.json](./feature-registry.json); the major features have complete specifications in [IMPLEMENTATION_PLAN.md](../engineering/IMPLEMENTATION_PLAN.md).

### A. Application foundation

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-FND-001 | Command palette (nav, theme, read-only, layouts, docs) | 1 · Implemented | components/Chrome.tsx; tests/e2e/design.spec.ts (combobox semantics, Enter nav) | Must | Existing (retain) |
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | 6 · Missing (not planned) | storage.rs uses CREATE TABLE IF NOT EXISTS only; no PRAGMA user_version (storage.rs:60-79) | Must | P1 |
| WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | 2 · Implemented | DB never pruned; UI hydrates default 200 rows (lib/storage.ts listDocuments has no limit arg; lib.rs unwrap_or(200)) while memory cap is 500 | Must | P1 |
| WIQ-FND-004 | Corrupt-row tolerant document reads + safe mode | 2 · Implemented | storage.rs list()/get() return Err on one bad JSON row; hydrate() catch leaves traces empty (library-store.ts) | Should | P1 |
| WIQ-FND-005 | Environment profiles & variables ({{tenantId}}, {{endpoint}}) | 5 · Planned | FEATURES.md lists environments as planned; SavedRequest has no variable model (ipc-types.ts) | Must | P2 |
| WIQ-FND-006 | Active connection context bar (tenant/account/profile switcher) | 3 · Partially implemented | Profiles exist (store.ts) and are chosen per connection dialog; no global active context | Should | P2 |
| WIQ-FND-007 | Workspace/project model with git-friendly on-disk format | 6 · Missing (not planned) | Data lives in SQLite + localStorage only; export is manual JSON | Should | P3 |
| WIQ-FND-008 | Full workspace backup / restore / portable snapshot (sanitized) | 6 · Missing (not planned) | Only per-collection export exists (CollectionsPage.tsx) | Should | P3 |
| WIQ-FND-009 | Global cross-entity search (traces, requests, tools, docs) | 3 · Partially implemented | Palette searches navigation actions only | Could | P3 |
| WIQ-FND-010 | Keyboard shortcut map, discoverable cheat-sheet, rebinding | 3 · Partially implemented | Only Ctrl/Cmd+K + dialog keys documented (ARCHITECTURE §8) | Should | P7 |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | 2 · Implemented | components/ErrorBoundary.tsx wraps app; no failure-injection tests (FEATURES.md) | Should | P1 |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | 6 · Missing (not planned) | app_info exists (lib.rs) but no diagnostics bundle | Should | P1 |
| WIQ-FND-013 | Feature manifest as single source for Capability map, FEATURES.md and gates | 8 · Unnecessary / remove | RoadmapPage.tsx (355 lines) hand-duplicates FEATURES.md status; doc counts already drift (65 vs 70 tests) | Should | P1 |
| WIQ-FND-014 | Auto-update with signature verification and rollback | 6 · Missing (not planned) | No updater plugin/config in tauri.conf.json | Should | P7 |
| WIQ-FND-015 | Offline/network status indicator and offline-first error copy | 6 · Missing (not planned) | Browser preview is offline demo; no connectivity state in desktop | Could | P7 |
| WIQ-FND-016 | Extension / provider SDK (sandboxed, versioned) | 5 · Planned | Phase 6 planned; no plugin boundary exists | Could | P6 |
| WIQ-FND-017 | Cross-platform verification: Windows + Linux builds, runtime smoke | 6 · Missing (not planned) | CI builds only Ubuntu Rust tests; macOS arm64 debug binary only (QUALITY_SCORECARD §4) | Must | P1 |

### B. Authentication & connections

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-AUTH-001 | Entra PKCE sign-in + refresh (system browser, loopback) | 1 · Implemented | auth/mod.rs (1,379 lines); 17 unit tests incl. RFC PKCE vector, nonce/state, mocked exchange; live unverified | Must | Existing (retain) |
| WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | 3 · Partially implemented | GATES.md G5 abandoned; only a Graph Explorer-token 403 probe done (QUALITY_SCORECARD §3) | Must | P1 |
| WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | 6 · Missing (not planned) | http.rs validate_endpoint accepts any HTTPS host and attaches bearer (http.rs:67,404,471,552); THREAT_MODEL T5/T10 accept this | Must | P1 |
| WIQ-AUTH-004 | Claims challenge / Conditional Access / CAE handling (WWW-Authenticate claims, interaction_required) | 5 · Planned | API_LIMITATIONS §2: not implemented; auth/mod.rs maps OAuth errors only | Should | P2 |
| WIQ-AUTH-005 | Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | 3 · Partially implemented | lib/scopes.ts capability heuristic; scope_missing error in auth/mod.rs:827; no granted-vs-consented view | Must | P2 |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | 3 · Partially implemented | AuthStatus exposes account/aud/scopes/expiry (ipc-types.ts); no claim viewer | Should | P2 |
| WIQ-AUTH-007 | “Test connection” step list (discover → token → tools/list → sample read call) | 6 · Missing (not planned) | ConnectionDialog connects; no staged diagnosis | Must | P2 |
| WIQ-AUTH-008 | AADSTS / Graph / Work IQ error explainer (offline rules → cause → fix) | 6 · Missing (not planned) | map_oauth_error (auth/mod.rs:760) returns codes; no knowledge base | Should | P2 |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | 6 · Missing (not planned) | README mentions profiles; no guided registration | Should | P2 |
| WIQ-AUTH-010 | Secure token storage verification on Windows/Linux (Credential Manager, Secret Service) | 3 · Partially implemented | secret_store.rs uses keyring; only macOS compiled (QUALITY_SCORECARD §4); keyring errors on headless Linux unhandled UX | Must | P1 |
| WIQ-AUTH-011 | Generic MCP OAuth discovery (protected-resource metadata, DCR/CIMD) debugger | 5 · Planned | API_LIMITATIONS §2; MCP Inspector and Postman ship OAuth debuggers | Could | P6 |
| WIQ-AUTH-012 | Profile model v2: per-profile endpoint bindings, environment links, default surface | 3 · Partially implemented | ConnectionProfile = id/name/clientId/tenant/scopes only (store.ts:7) | Should | P2 |
| WIQ-AUTH-013 | Device-code flow (headless CLI runner / CI) | 6 · Missing (not planned) | Not implemented | Could | P5 |
| WIQ-AUTH-014 | Multi-account per profile / account chooser | 6 · Missing (not planned) | Single signed-in account per profile | Could | P7 |
| WIQ-AUTH-015 | On-behalf-of / confidential client / client-secret flows | 6 · Missing (not planned) | Out of scope by design (ADR-0003) | Won't | Deferred |

### C. Work IQ Explorer

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-WIQ-001 | Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | 3 · Partially implemented | Rust http.rs/stdio.rs mock-tested only; no live server contact | Must | P1 |
| WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | 5 · Planned | Generic form only; `ask` is unclassified (policy.ts:90) | Should | P3 |
| WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | 3 · Partially implemented | Structured retrieve viewer exists (ResponsePane, lib/mcp-result.ts); input constraints only as schema form | Should | P3 |
| WIQ-WIQ-004 | Path explorer (search_paths → get_schema → fetch composed browser) | 5 · Planned | Generic tools only | Should | P6 |
| WIQ-WIQ-005 | Source & citation explorer (provenance of ask/retrieve outputs) | 5 · Planned | RetrievalPage lists hits; no cross-tool provenance | Should | P3 |
| WIQ-WIQ-006 | Query/tool history with re-run and templates | 3 · Partially implemented | Collections save/load; traces list; no one-click re-run from trace | Should | P3 |
| WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | 6 · Missing (not planned) | lib/scopes.ts local heuristic only (API_LIMITATIONS §2) | Should | P3 |
| WIQ-WIQ-008 | Work IQ REST chat playground (conversations, chat, chatOverStream SSE) | 5 · Planned | Planned Phase 5; not implemented | Should | P6 |
| WIQ-WIQ-009 | Cross-surface comparison lab (same intent via MCP ask / REST chat / A2A) | 5 · Planned | Planned “protocol comparison” (ROADMAP Phase 6) | Should | P6 |
| WIQ-WIQ-010 | Documented-vs-live contract check (tool names/args drift vs known doc conflicts) | 6 · Missing (not planned) | Doc conflicts recorded in API_LIMITATIONS §6 but not machine-checked | Should | P3 |
| WIQ-WIQ-011 | Preview/GA/tenant-dependent badges from a maintained manifest | 6 · Missing (not planned) | Hard-coded copy in demo.ts / RoadmapPage | Should | P2 |
| WIQ-WIQ-012 | Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay) | 3 · Partially implemented | lib/mcp-result.ts; policy to not auto-retry; Learn tool reference documents errors in 200 responses (verified 2026-12-19) | Must | P2 |
| WIQ-WIQ-013 | Local Work IQ CLI preset (`workiq mcp`) one-click stdio profile | 2 · Implemented | cli.rs detects `workiq version`; stdio via manual command (ConnectionDialog) | Should | P2 |
| WIQ-WIQ-014 | Synthetic offline Work IQ-shaped catalog (12 tools) + fixtures | 1 · Implemented | lib/demo.ts (624 lines); E2E-covered; labelled synthetic | Must | Existing (retain) |
| WIQ-WIQ-015 | Policy-governance read-only viewer (agent/tool policy as returned by Work IQ) | 6 · Missing (not planned) | Learn links policy-governance-mcp; not researched in depth | Could | P6 |

### D. MCP Explorer

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-MCP-001 | Streamable HTTP client (modern 2026-07-28 + legacy 2025-11-25, SSE one-shot) | 1 · Implemented | mcp/http.rs (1,492 lines) + 3 in-process mock-server tests; 61 Rust tests pass 2026-12-19 | Must | Existing (retain) |
| WIQ-MCP-002 | stdio MCP client (no shell, stderr tail, modern + legacy) | 2 · Implemented | mcp/stdio.rs; inherits full environment, no env scrub, McpManager::shutdown unused (cargo warning mod.rs:447) | Should | P1 |
| WIQ-MCP-003 | Schema-aware form + JSON editor + bounded validator | 2 · Implemented | packages/core/src/json-schema.ts (367 lines, 71% branch); unsupported keywords disclosed | Should | P3 |
| WIQ-MCP-004 | Resources browse/read | 5 · Planned | Not implemented (FEATURES.md) | Should | P6 |
| WIQ-MCP-005 | Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | 6 · Missing (not planned) | Trace spans are client-observed stages, not wire frames (lib/trace.ts) | Should | P4 |
| WIQ-MCP-006 | Prompts browse/get | 5 · Planned | Not implemented | Could | P6 |
| WIQ-MCP-007 | tools/list_changed subscription and live catalog refresh | 5 · Planned | API_LIMITATIONS §3: not subscribed | Should | P6 |
| WIQ-MCP-008 | Session persistence / auto-reconnect across routes and restarts | 5 · Planned | Sessions in-memory; reconnect prompt | Should | P3 |
| WIQ-MCP-009 | Catalog snapshot & diff (across time, tenants, servers) | 6 · Missing (not planned) | Not implemented | Should | P3 |
| WIQ-MCP-010 | Elicitation / multi-round-trip (`input_required`) support | 5 · Planned | http.rs/mod.rs reject non-complete resultType (mod.rs:379) | Should | P6 |
| WIQ-MCP-011 | MCP tasks (async result polling) | 5 · Planned | Rejected as mcp_task_unsupported | Could | P6 |
| WIQ-MCP-012 | Sampling and roots support | 6 · Missing (not planned) | Not implemented; client has no LLM | Won't | Deferred |
| WIQ-MCP-013 | MCP Apps / Skills / Events UI embedding | 6 · Missing (not planned) | Not implemented | Won't | Deferred |
| WIQ-MCP-014 | Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | 6 · Missing (not planned) | policy.ts classifies names only; descriptions untrusted but not analysed | Should | P4 |
| WIQ-MCP-015 | Structured output validation (outputSchema vs structuredContent) | 6 · Missing (not planned) | Result viewers parse shapes defensively; no outputSchema validation | Should | P4 |
| WIQ-MCP-016 | Request replay from a trace (policy-gated, never automatic) | 6 · Missing (not planned) | Collections load prefills only; trace→replay absent | Should | P4 |
| WIQ-MCP-017 | Server notifications log (progress, cancelled, logging) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-MCP-018 | Large-result handling (virtualized viewer, streaming parse, “download raw”) | 2 · Implemented | 16 MB cap in Rust; JsonView.tsx 63 lines renders truncated copy (T9 residual) | Should | P2 |
| WIQ-MCP-019 | Multiple concurrent connections / tabbed requests | 6 · Missing (not planned) | One active session, one call at a time (mod.rs call_gate) | Should | P3 |
| WIQ-MCP-020 | MCP server conformance/health run (integrate official conformance suite) | 6 · Missing (not planned) | Not implemented; AAIF “MCP Debugger” exists (web research) | Could | P6 |

### E. A2A Explorer

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-A2A-001 | A2A agent card viewer (v1.0 supportedInterfaces / v0.3 url) | 5 · Planned | Not implemented | Should | P6 |
| WIQ-A2A-002 | A2A task client (SendMessage/streaming/GetTask/CancelTask; v1.0 + v0.3 header matrix) | 5 · Planned | Planned Phase 5 | Should | P6 |
| WIQ-A2A-003 | Paused-task interactions (input-required / auth-required, v1.0 only) | 5 · Planned | Planned | Should | P6 |
| WIQ-A2A-004 | A2A event/stream inspector & task timeline | 5 · Planned | Planned | Should | P6 |
| WIQ-A2A-005 | A2A REST/gRPC bindings | 6 · Missing (not planned) | Work IQ docs: REST binding “might” be exposed in future | Won't | Deferred |

### F. Microsoft Graph

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-GRF-001 | Scoped Graph request builder (delegated Graph profile; method/url/query/headers/body; v1.0/beta) | 5 · Planned | Phase 5 planned; Graph code limited to graph.rs fixed retrieval endpoint | Should | P6 |
| WIQ-GRF-002 | Per-endpoint Graph permission requirements & consent state | 6 · Missing (not planned) | Not implemented | Should | P6 |
| WIQ-GRF-003 | Paging, delta, $batch viewers | 5 · Planned | Planned | Could | P6 |
| WIQ-GRF-004 | Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | 6 · Missing (not planned) | graph.rs maps 429 + Retry-After detail for retrieval only | Should | P4 |
| WIQ-GRF-005 | Open-in-Graph-Explorer deep link for supported GETs | 6 · Missing (not planned) | Not implemented | Could | P3 |
| WIQ-GRF-006 | Graph connectors / Search API / admin management consoles | 6 · Missing (not planned) | Out of scope | Won't | Deferred |
| WIQ-GRF-007 | Change notifications / webhooks | 6 · Missing (not planned) | Out of scope | Won't | Deferred |
| WIQ-GRF-008 | Graph metadata ($metadata) browser | 6 · Missing (not planned) | Not implemented | Could | P7 |

### G. REST / API playground

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-REST-001 | Generic HTTP client (any URL, auth schemes, scripts) | 6 · Missing (not planned) | Explicit non-goal (ROADMAP) | Won't | Deferred |
| WIQ-REST-002 | Raw-request mode for first-party surfaces (edit body/headers on fixed host allow-list) | 6 · Missing (not planned) | Retrieval fields are form-only; raw JSON is response-only | Should | P3 |
| WIQ-REST-003 | Pre-request/post-response scripting sandbox | 6 · Missing (not planned) | Not implemented | Won't | Deferred |
| WIQ-REST-004 | Copy as code (curl, .http, TypeScript fetch, Python) with secrets as variables | 6 · Missing (not planned) | copy sanitized JSON only | Should | P3 |

### H. Copilot context & retrieval inspector

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-RET-001 | Copilot Retrieval Inspector — synthetic demo + Graph v1.0 client | 1 · Implemented | features/retrieval/RetrievalPage.tsx (780), lib/retrieval.ts, graph.rs; 8 TS + 5 Rust + 3 E2E tests | Must | Existing (retain) |
| WIQ-RET-002 | Retrieval runs recorded as traces (sanitized, exportable) | 6 · Missing (not planned) | ADR-0006/ARCHITECTURE §3a: results are page state only | Must | P2 |
| WIQ-RET-003 | Live verification of Graph retrieval success path | 3 · Partially implemented | Only 403 licence response observed (phase-4 report) | Must | P1 |
| WIQ-RET-004 | Retrieval $batch (≤20 requests) and multi-query runs | 5 · Planned | Explicitly not implemented | Should | P5 |
| WIQ-RET-005 | Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | 5 · Planned | ROADMAP Phase 4 | Should | P3 |
| WIQ-RET-006 | KQL filter builder/validator (documented properties; warn: invalid KQL silently unscoped) | 6 · Missing (not planned) | Free-text filter field only (RetrievalPage.tsx) | Should | P3 |
| WIQ-RET-007 | Citation/link validation (host consistency, duplicates, label presence) | 6 · Missing (not planned) | No citation object exists in API; webUrl https-only check (lib/retrieval.ts) | Should | P4 |
| WIQ-RET-008 | Duplicate & stale-content indicators (requested lastModified metadata) | 6 · Missing (not planned) | Not implemented | Could | P4 |
| WIQ-RET-009 | Permission-trimming explainer (diff same query across two profiles) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-RET-010 | Source coverage view (resourceType / site / connector distribution) | 6 · Missing (not planned) | Not implemented | Could | P4 |
| WIQ-RET-011 | Retrieval report export (MD/HTML, sanitized) | 5 · Planned | Not implemented | Should | P3 |
| WIQ-RET-012 | Work IQ `retrieve` vs Graph Retrieval side-by-side | 5 · Planned | Different APIs (ADR-0006) | Should | P6 |
| WIQ-RET-013 | Unsupported-claim / groundedness detection for generated answers | 6 · Missing (not planned) | Not implemented; needs an LLM judge | Won't | Deferred |
| WIQ-RET-014 | Beta retrieval features (thumbnails, page numbers, SharePoint Embedded) | 5 · Planned | Explicitly excluded; beta not for production | Could | P7 |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 3 · Partially implemented | graph_forbidden message mentions licensing (graph.rs:251) | Should | P2 |

### I. Tracing & debugging

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-TRC-001 | Sanitized local trace store + inspector | 1 · Implemented | features/traces/TracesPage.tsx, lib/trace.ts; E2E trace search/export/delete | Must | Existing (retain) |
| WIQ-TRC-002 | Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | 6 · Missing (not planned) | Only total duration client-observed (lib/trace.ts) | Should | P4 |
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 3 · Partially implemented | Graph request ID recorded only in retrieval errors (phase-4 report) | Should | P2 |
| WIQ-TRC-004 | Trace comparison (diff request/response/spans/policy) | 5 · Planned | ROADMAP Phase 6 | Should | P4 |
| WIQ-TRC-005 | OpenTelemetry export (OTLP JSON/file; MCP + GenAI semconv) | 5 · Planned | GenAI/MCP semantic conventions still “Development” status (web research 2026-12-19) | Could | P5 |
| WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | 2 · Implemented | packages/core/src/redaction.ts pattern-based (THREAT_MODEL T2 residual) | Must | P1 |
| WIQ-TRC-007 | Reproducible bug-report bundle (sanitized trace + versions + steps) | 6 · Missing (not planned) | Not implemented | Should | P4 |
| WIQ-TRC-008 | Latency percentiles / history charts per tool & surface | 5 · Planned | Not implemented | Could | P5 |
| WIQ-TRC-009 | Write-approval audit log (append-only local record of approvals) | 3 · Partially implemented | Trace has policy snapshot {approved} (lib/trace.ts); no dedicated log | Should | P4 |
| WIQ-TRC-010 | Token-usage/cost analytics from observed API data | 6 · Missing (not planned) | Evaluation lib supports supplied usage only (evaluation.ts) | Won't | Deferred |
| WIQ-TRC-011 | Advanced trace search/filters/saved views | 5 · Planned | Basic search + status/source filters only | Should | P4 |

### J. Evaluation & benchmarking

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-EVL-001 | Evaluation metrics library (P@K, R@K, MRR, nDCG, citation P/R, error rate) | 1 · Implemented | packages/core/src/evaluation.ts; 9 tests; 100% lines | Should | Existing (retain) |
| WIQ-EVL-002 | Dataset editor/import/export (JSONL, ground-truth URLs, tags) | 5 · Planned | Planned Phase 6 | Should | P5 |
| WIQ-EVL-003 | Batch runner with rate-limit awareness (200/user/hour), cancel/resume | 5 · Planned | Planned | Should | P5 |
| WIQ-EVL-004 | Baseline & regression diff report | 5 · Planned | Planned | Should | P5 |
| WIQ-EVL-005 | Evaluation report export (MD/HTML/JSON) | 5 · Planned | Planned | Should | P5 |
| WIQ-EVL-006 | Interchange schema with Copilot RAG Benchmark (dataset + run results) | 6 · Missing (not planned) | ASSUMPTION: that project was not available in this audit; schema must be agreed | Should | P5 |
| WIQ-EVL-007 | LLM-judge evaluators (groundedness, faithfulness, answer relevance) with local models | 6 · Missing (not planned) | Not implemented | Won't | Deferred |
| WIQ-EVL-008 | Repeat-run variance / nondeterminism reporting | 6 · Missing (not planned) | Not implemented | Could | P6 |

### K. Collections & automation

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-COL-001 | Saved MCP requests (save/load/copy/import/export, sanitized) | 1 · Implemented | features/collections/CollectionsPage.tsx; E2E save/redact/export/load | Must | Existing (retain) |
| WIQ-COL-002 | Folders, tags, favorites, duplicate | 5 · Planned | Planned | Should | P2 |
| WIQ-COL-003 | Typed saved requests for retrieval, REST, A2A, Graph (not MCP-only) | 3 · Partially implemented | SavedRequest.toolName/transportKind MCP-specific (ipc-types.ts) | Should | P3 |
| WIQ-COL-004 | Declarative assertions (status, JSONPath, schema, latency, source present/absent) | 6 · Missing (not planned) | Not implemented | Should | P5 |
| WIQ-COL-005 | Collection runner (sequence, data-driven iterations, stop-on-failure) | 5 · Planned | Planned | Should | P5 |
| WIQ-COL-006 | Request chaining (extract value → variable) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-COL-007 | Headless CLI runner (`workiq-studio run`, JSON/JUnit output, exit codes) | 5 · Planned | cli.rs only detects Work IQ CLI | Should | P5 |
| WIQ-COL-008 | CI integration (GitHub Action, artifacts, regression gate) | 6 · Missing (not planned) | Not implemented | Should | P5 |
| WIQ-COL-009 | Import hardening: E2E and fuzz tests for collection import | 2 · Implemented | FEATURES.md: import “lightly verified”, no E2E | Should | P1 |
| WIQ-COL-010 | Interop import/export (Postman v2.1, Bruno, .http) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-COL-011 | Scheduled/background runs | 6 · Missing (not planned) | Not implemented | Won't | Deferred |

### L. Security & governance

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | 2 · Implemented | McpCallToolRequest.read_only_mode/allow_write come from webview (mcp/mod.rs:52-55,270-292); THREAT_MODEL Boundary A treats webview as less trusted | Must | P1 |
| WIQ-SEC-002 | Per-call approval dialog with redacted args and reasons | 1 · Implemented | features/mcp/ApprovalDialog.tsx; E2E single-use | Should | Existing (retain) |
| WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | 2 · Implemented | stdio.rs:54-68 spawns webview-supplied command with inherited env; trust checkbox is UI-only | Must | P1 |
| WIQ-SEC-004 | Export review dialog (what leaves the machine, redaction report, default-omit bodies) | 3 · Partially implemented | Exports sanitize silently (download.ts, trace.ts) | Should | P2 |
| WIQ-SEC-005 | Tool-definition pinning and change alerts | 6 · Missing (not planned) | Not implemented | Should | P4 |
| WIQ-SEC-006 | Untrusted-content hardening: bidi/invisible Unicode flags, link sanitization, prompt-injection heuristics label | 3 · Partially implemented | SafeMarkdown parser; no invisible-character detection | Should | P3 |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 6 · Missing (not planned) | ci.yml has no audit/SBOM; manual runs 2026-12-19: pnpm audit clean, cargo audit 0 vulns / 4 unmaintained warnings (chrono, zbus_names, zvariant, zvariant_derive) | Must | P1 |
| WIQ-SEC-008 | Tenant isolation: tag traces/requests with profile+tenant, per-tenant filters, wipe-on-delete | 6 · Missing (not planned) | TraceRecord has connectionLabel only | Should | P3 |
| WIQ-SEC-009 | Packaged-build WebView hardening verification (CSP enforcement, no `unsafe-eval`, IPC capability audit) | 3 · Partially implemented | tauri.conf.json CSP present (style-src unsafe-inline); capability = core:default; not tested in a real WebView | Should | P1 |
| WIQ-SEC-010 | Write-operation preview (“what will change”) with exact JSON payload and tenant-policy hint | 3 · Partially implemented | Approval dialog shows args; no diff/preview | Should | P4 |
| WIQ-SEC-011 | Release builds: disable production sourcemaps (12.7 MB map for 779 KB bundle) | 2 · Implemented | vite.config.ts:37 build.sourcemap:true; dist index map 12,775,244 B (verified 2026-12-19) | Should | P1 |
| WIQ-SEC-012 | Secret scanning + push protection + private vulnerability reporting enabled | 3 · Partially implemented | SECURITY.md describes process; repo has no commits yet | Should | P1 |
| WIQ-SEC-013 | Encryption at rest (SQLCipher, key in OS keychain) | 6 · Missing (not planned) | THREAT_MODEL T11: none | Could | P7 |
| WIQ-SEC-014 | Independent security review / penetration test before 1.0 | 6 · Missing (not planned) | Not performed (QUALITY_SCORECARD §4) | Must | P7 |
| WIQ-SEC-015 | Read-only mode semantics: fail closed for unknown tools and server-claimed read hints | 1 · Implemented | policy.ts + Rust mirror; ask unclassified | Should | Existing (retain) |

### M. UI/UX & Fluent 2

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-UX-001 | First-run onboarding checklist (register app → consent → test connection → first call) | 6 · Missing (not planned) | No onboarding; connection form only (ConnectionsPage.tsx) | Must | P2 |
| WIQ-UX-002 | Request tabs / multi-document workspace | 6 · Missing (not planned) | Single request pane per page | Should | P3 |
| WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | 3 · Partially implemented | Error banners with codes; no structured panel | Should | P2 |
| WIQ-UX-004 | Replace JSON textarea with CodeMirror 6 editor (schema completions, diagnostics, folding) | 3 · Partially implemented | RequestPane.tsx textarea; no editor dependency | Should | P3 |
| WIQ-UX-005 | Response viewer v2: search, collapse, JSONPath copy, diff-ready | 3 · Partially implemented | JsonView.tsx basic copy/truncate | Should | P3 |
| WIQ-UX-006 | Virtualized, sortable data tables (traces, hits) with column chooser | 3 · Partially implemented | Lists are plain; 500-row cap | Should | P4 |
| WIQ-UX-007 | Remove “planned” placeholders from primary navigation; roadmap lives in one place | 2 · Implemented | Sidebar shows 4 “planned” items (docs/images/mcp-playground.png) | Should | P2 |
| WIQ-UX-008 | Forced-colors/high-contrast pass + WCAG 2.2 target-size audit (24px minimum) | 6 · Missing (not planned) | Not verified; custom CSS 7.7k lines (styles/studio) | Should | P7 |
| WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | 6 · Missing (not planned) | Automated axe only; manual not done (QUALITY_SCORECARD §3) | Must | P7 |
| WIQ-UX-010 | Visual-regression snapshots in CI (Playwright screenshots, both themes) | 6 · Missing (not planned) | No screenshot diffs (FEATURES.md) | Should | P7 |
| WIQ-UX-011 | Fluent 2 token convergence: audit 7.7k lines custom CSS vs Fluent tokens; remove 38 !important | 2 · Implemented | responsive.css 38 !important; 7 dead classes/14 unused props (scorecard §5) | Should | P7 |
| WIQ-UX-012 | Loading/empty/error state coverage audit per screen | 2 · Implemented | Many states present; ErrorBoundary and storage banner lack failure-injection E2E | Should | P7 |
| WIQ-UX-013 | Streaming/skeleton progress UI for long calls (elapsed timer, cancel affordance) | 3 · Partially implemented | Execution timeline exists; spinner semantics basic | Should | P3 |
| WIQ-UX-014 | Theme (system/light/dark) and density modes | 1 · Implemented | store.ts; E2E persistence; axe both themes | Should | Existing (retain) |
| WIQ-UX-015 | i18n readiness (string extraction, locale-aware dates/numbers) | 6 · Missing (not planned) | No i18n | Could | P7 |
| WIQ-UX-016 | Resizable panels layouts + presets (horizontal/vertical/focus mode) | 2 · Implemented | react-resizable-panels; reset layout; no E2E for drag | Could | P7 |
| WIQ-UX-017 | Motion & microinteraction guidelines (Fluent motion tokens, reduced-motion) | 2 · Implemented | prefers-reduced-motion honoured (ARCH §8) | Could | P7 |

### N. Performance & reliability

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-PERF-001 | Bundle budget: split Fluent/vendor chunk (main 779 kB/225 kB gz), CI size gate | 2 · Implemented | Vite warns >500 kB (verified 2026-12-19); route chunks already lazy | Should | P7 |
| WIQ-PERF-002 | Large-payload & stress benchmarks (16 MB responses, 500+ traces, long SSE) | 6 · Missing (not planned) | “Not benchmarked” (FEATURES.md) | Should | P2 |
| WIQ-PERF-003 | Opt-in retry/backoff policy for read-only idempotent calls (honour Retry-After, jitter, bounded) | 6 · Missing (not planned) | No auto-retry by design | Should | P5 |
| WIQ-PERF-004 | Incremental SSE rendering for REST chatOverStream / A2A streams | 5 · Planned | Rust parses one-shot SSE only | Should | P6 |
| WIQ-PERF-005 | Startup-time and memory budgets in packaged build | 6 · Missing (not planned) | Browser profile only: FCP 88–92 ms (scorecard) | Could | P7 |

### O. Developer experience & open source

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | 6 · Missing (not planned) | git log: no commits; every file untracked (gitStatus 2026-12-19) | Must | P1 |
| WIQ-DX-002 | Prettier normalisation (46 files fail format:check) + gate | 2 · Implemented | pnpm format:check fails 2026-12-19 | Should | P1 |
| WIQ-DX-003 | Fix Rust warnings (12 lib / 10 test), add clippy -D warnings gate | 2 · Implemented | cargo check 2026-12-19: dead code in auth/mcp/graph | Should | P1 |
| WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | 6 · Missing (not planned) | Playwright runs browser preview only; IPC mocked | Must | P1 |
| WIQ-DX-005 | Release automation: tauri-action, notarization, Windows signing, updater keys, provenance | 6 · Missing (not planned) | No release workflow; CHANGELOG only | Must | P7 |
| WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | 3 · Partially implemented | Rust tests embed ad-hoc mock servers (http.rs tests); Node stdio fixtures | Must | P1 |
| WIQ-DX-007 | Docs-drift gate (test counts, tool counts, file references checked against reality) | 2 · Implemented | ARCHITECTURE cites 65 tests (actual 70) and styles/global.css (absent) | Should | P1 |
| WIQ-DX-008 | Sample workspace and example collections (sanitized, synthetic) | 6 · Missing (not planned) | No samples beyond demo fixtures | Should | P3 |
| WIQ-DX-009 | Move TRIGGER_ERROR/TRIGGER_SLOW test hooks out of production bundle | 8 · Unnecessary / remove | lib/demo.ts:494,604 ship in release | Should | P1 |
| WIQ-DX-010 | Changelog/versioning automation (release-please/changesets) + SemVer policy | 3 · Partially implemented | CHANGELOG.md manual | Should | P7 |
| WIQ-DX-011 | Remove unused mobile icon assets (android/ios) from src-tauri/icons | 8 · Unnecessary / remove | apps/desktop/src-tauri/icons/android, ios present; product is desktop-only | Should | P1 |
| WIQ-DX-012 | Live-tenant verification harness (scripted checklist → sanitized evidence artifacts) | 6 · Missing (not planned) | GATES.md G5 manual and abandoned | Must | P1 |
| WIQ-DX-013 | Contribution on-ramp: architecture diagrams (mermaid), “good first issue” taxonomy, ADR template | 3 · Partially implemented | CONTRIBUTING/ADRs exist | Could | P3 |
| WIQ-DX-014 | Hosted static demo of browser preview (GitHub Pages) | 6 · Missing (not planned) | Offline preview exists | Could | P7 |

### P. Innovation & differentiation

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-INN-001 | Permission dependency graph (scope → surface → tool → Graph path) from manifest | 6 · Missing (not planned) | Scope capability heuristic only | Could | P6 |
| WIQ-INN-002 | Retrieval provenance visualization | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-INN-003 | LLM-based error explanation | 6 · Missing (not planned) | Not implemented | Won't | Deferred |
| WIQ-INN-004 | API change detection (nightly doc/live-schema diff in CI) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-INN-005 | Visual workflow composition (node graph) | 6 · Missing (not planned) | Not implemented | Won't | Deferred |
| WIQ-INN-006 | Agent execution visualization (A2A multi-step) | 6 · Missing (not planned) | Not implemented | Could | P6 |
| WIQ-INN-007 | Query optimization hints (length, single sentence, filter scoping) | 6 · Missing (not planned) | RetrievalPage shows static guidance | Could | P6 |
| WIQ-INN-008 | Automated compatibility matrix (versions × transports × tenants) | 6 · Missing (not planned) | Not implemented | Could | P6 |

### Q. Out-of-scope / platform

| ID | Feature | State | Evidence (verified 2026-12-19) | MoSCoW | Phase |
|---|---|---|---|---|---|
| WIQ-OUT-001 | Graph-hosted Copilot Chat API playground (beta only, broad permissions) | 5 · Planned | Planned; beta endpoints only; permission set includes Mail.Read, Chat.Read, ChannelMessage.Read.All, etc. | Won't | Deferred |
| WIQ-OUT-002 | Agent authoring/deployment, tenant administration, Copilot Studio | 6 · Missing (not planned) | Non-goal (ROADMAP) | Won't | Deferred |
| WIQ-OUT-003 | Cloud sync, team collaboration, plugin marketplace | 6 · Missing (not planned) | Non-goal | Won't | Deferred |
| WIQ-OUT-004 | Default telemetry / crash upload | 6 · Missing (not planned) | None by design | Won't | Deferred |
| WIQ-OUT-005 | Enterprise deployment (MSI silent install, policy/ADMX presets, feature lock-down) | 6 · Missing (not planned) | Not implemented | Could | P7 |
| WIQ-OUT-006 | Copilot Search API integration | 6 · Missing (not planned) | Not researched in this audit (research gap) | Won't | Deferred |
