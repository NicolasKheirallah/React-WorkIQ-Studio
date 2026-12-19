# Implementation plan

_This document turns the prioritized inventory into an execution plan for developers and autonomous coding agents. **Nothing in this plan has been implemented.** Feature IDs resolve in [FEATURE_INVENTORY](../product/FEATURE_INVENTORY.md); priorities in [MOSCOW_PRIORITIZATION](../product/MOSCOW_PRIORITIZATION.md); phase scope in [PHASES](../planning/PHASES.md); estimates in [ESTIMATES](../planning/ESTIMATES.md)._

## 1. Principles

1. **Preserve what works.** The 32 audited existing capabilities (see [FEATURE_INVENTORY](../product/FEATURE_INVENTORY.md)) keep their behaviour; changes are additive or migrations with tests.
2. **Move authority before adding surface.** New Microsoft surfaces (REST chat, A2A, Graph) are built on the Rust-owned policy, host allow-list and recorder, not beside them.
3. **Evidence over assertion.** A feature is "done" only when its acceptance criteria are met by an automated test, and, for Microsoft-facing behaviour, by a sanitized live-tenant evidence artifact ([WIQ-DX-012](../product/FEATURE_INVENTORY.md)). Mock-only success is recorded as "mock-verified".
4. **Small vertical slices.** One feature per branch; each slice touches Rust, IPC types, UI and tests together.
5. **No speculative abstraction.** The provider/extension SDK ([WIQ-FND-016](../product/FEATURE_INVENTORY.md)) is not designed until two adapters (MCP, REST chat) exist.

## 2. Work breakdown by phase

| Phase | Theme | Release | Must | Should | Could | Base person-days (non-Won’t) |
|---|---|---|---|---|---|---|
| P1 | Trust & truth: security boundary, live-verification harness, durable local data | M1 (0.2 alpha) | 16 | 14 | 0 | 107 |
| P2 | Connect & reproduce: onboarding, consent diagnostics, environments, error taxonomy | M2 (0.3 alpha) | 6 | 16 | 0 | 98 |
| P3 | Work IQ & retrieval depth: ask/retrieve playgrounds, comparison, Doctor, collections v2 | M3 (0.4 beta) | 0 | 25 | 3 | 167 |
| P4 | Debug & observe: wire inspector, tool-lint, trace comparison, replay | M4 (0.5 beta) | 0 | 14 | 2 | 81 |
| P5 | Evaluate & automate: dataset runner, assertions, CLI, CI | M5 (0.6 beta) | 0 | 11 | 3 | 94 |
| P6 | Protocol breadth & extensibility: REST chat, A2A, MCP resources/elicitation, scoped Graph, SDK | M6 (0.8 RC) | 0 | 14 | 18 | 270 |
| P7 | Premium UX & production hardening: Fluent 2 convergence, a11y, packaging, signing, pen test | M7 (1.0) | 3 | 8 | 11 | 126 |

Per-phase tables with dependencies, effort and acceptance live in [PHASES](../planning/PHASES.md). The order inside a phase follows [DEPENDENCY_GRAPH](./DEPENDENCY_GRAPH.md) §7–8.

## 3. Standard slice template (for every feature)

| Step | Output | Gate |
|---|---|---|
| 1. Read | Feature record (registry + any detailed record below), related ADRs, touched modules | — |
| 2. Test first | Failing unit/integration tests encoding acceptance criteria; mock-server scenario if a network surface is involved | tests fail for the right reason |
| 3. Rust | Command/model/policy changes; typed errors; no `unwrap` on request paths | `node scripts/gate-rust.mjs` |
| 4. IPC types | Update `lib/ipc.ts` types and a contract test | `node scripts/gate-fast.mjs` |
| 5. UI | Fluent v9 components first; custom CSS only for layout; loading/empty/error states; keyboard path | gate-fast + axe scan |
| 6. E2E | Playwright (browser preview) for UI flow; runtime E2E ([WIQ-DX-004](../product/FEATURE_INVENTORY.md)) once available | `node scripts/gate-e2e.mjs` |
| 7. Security note | Does it add a network host, a process, a persisted field, or an export field? If yes, update [SECURITY_REVIEW](./SECURITY_REVIEW.md) and threat model | reviewer sign-off |
| 8. Docs | FEATURES.md/manifest, CHANGELOG, ADR if a decision was made | docs gate ([WIQ-DX-007](../product/FEATURE_INVENTORY.md)) |
| 9. Evidence | If Microsoft-facing: run live harness, attach sanitized artifact | evidence file committed |

## 4. Guidance for autonomous coding agents

- **Scope each agent to one feature ID and one write-zone** (see conflict zones in [DEPENDENCY_GRAPH](./DEPENDENCY_GRAPH.md) §7). Two agents must not edit `mcp/http.rs`, `storage.rs`, `McpPlayground.tsx` or `styles/studio/*` concurrently.
- **Give agents the acceptance criteria verbatim** and require tests that fail before the change.
- **Never let an agent mark Microsoft behaviour as verified without live evidence.** The existing alpha reports overstated confidence in places; the gate is evidence files, not prose.
- **Human review is mandatory** for: anything in [SECURITY_REVIEW](./SECURITY_REVIEW.md) §2, token/policy code, redaction rules, release/signing workflows, and any new network host.
- **Forbidden without explicit human approval:** adding a dependency with a network client, new Tauri capabilities, telemetry, auto-update endpoints, widening CSP, loosening the host allow-list.
- **Integration effort is real.** Agent estimates in [ESTIMATES](../planning/ESTIMATES.md) apply a factor below 1.0 only to implementation and tests; review, integration, live verification and security review are not compressed.

## 5. First 30 working days (recommended order)

| Days | Work | Why first |
|---|---|---|
| 1 | [WIQ-DX-001](../product/FEATURE_INVENTORY.md) git history, branch protection; [WIQ-DX-002](../product/FEATURE_INVENTORY.md) format; start tenant-access request | Enables review and CI; tenant access is the real long pole |
| 2–6 | [WIQ-FND-002](../product/FEATURE_INVENTORY.md) migrations; [WIQ-SEC-011](../product/FEATURE_INVENTORY.md), [WIQ-DX-009](../product/FEATURE_INVENTORY.md), [WIQ-DX-011](../product/FEATURE_INVENTORY.md), [WIQ-DX-003](../product/FEATURE_INVENTORY.md) hygiene | Data safety; remove noise |
| 3–12 | [WIQ-SEC-001](../product/FEATURE_INVENTORY.md) approval tokens; [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md) host allow-list | Closes SR-01, SR-02 |
| 8–14 | [WIQ-SEC-003](../product/FEATURE_INVENTORY.md) stdio hardening | Closes SR-03 and TD-06 |
| 10–16 | [WIQ-DX-006](../product/FEATURE_INVENTORY.md) mock server (Rust, reusable) | Enables E2E and fault-injection tests |
| 12–22 | [WIQ-DX-004](../product/FEATURE_INVENTORY.md) runtime E2E on three OSes; [WIQ-FND-017](../product/FEATURE_INVENTORY.md) | Verifies the above on user platforms |
| 14–20 | [WIQ-TRC-006](../product/FEATURE_INVENTORY.md) redaction v2; [WIQ-FND-003](../product/FEATURE_INVENTORY.md)/[WIQ-FND-004](../product/FEATURE_INVENTORY.md) retention and tolerant reads | Safe exports and bounded data |
| as soon as access exists | [WIQ-DX-012](../product/FEATURE_INVENTORY.md) live harness → [WIQ-AUTH-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-001](../product/FEATURE_INVENTORY.md), [WIQ-RET-003](../product/FEATURE_INVENTORY.md) | Turns documentation claims into evidence |

## 6. Detailed feature records

The 20 features below are specified to the full §6 template of the product brief (description, workflow, technical approach, APIs, auth, maturity, dependencies, security, UX, acceptance criteria, tests, scores, rationale, evidence). All other features carry the condensed record in [FEATURE_INVENTORY](../product/FEATURE_INVENTORY.md) with ID, status, evidence, MoSCoW, phase, effort, dependencies and rationale; their acceptance criteria are derived from the registry rationale and the phase exit criteria in [PHASES](../planning/PHASES.md) and must be expanded to the full record before implementation starts.

### WIQ-SEC-001 — Backend-enforced read-only and approval (Rust holds state; single-use approval tokens)

| Field | Value |
|---|---|
| **Category** | L. Security & governance |
| **Description** | Move the read-only switch and the “approved” decision out of webview-supplied request flags into Rust-owned state, with single-use approval tokens minted by a Rust command after a user gesture. |
| **User problem** | Today `mcp_call_tool` accepts `readOnlyMode` and `allowWrite` from the webview (`mcp/mod.rs:52-55`), so the “backend re-check” cannot defend against a compromised or buggy webview; any script that can call `invoke` can run write-like tools. |
| **Primary user** | Every user; security reviewers. |
| **Current implementation status** | State 2 (Implemented, needs improvement). McpCallToolRequest.read_only_mode/allow_write come from webview (mcp/mod.rs:52-55,270-292); THREAT_MODEL Boundary A treats webview as less trusted |
| **Proposed improvement** | Rust holds `read_only` (persisted by a `settings_set_read_only` command that requires a native confirmation when turning it off). `mcp_request_approval(tool, args_hash)` returns a one-time token bound to session, tool, argument hash and a 60 s TTL; `mcp_call_tool` accepts the token, never booleans. |
| **User workflow** | User presses “Review & run” → webview asks Rust for an approval challenge → ApprovalDialog shows Rust-rendered tool/args/reasons → user confirms → Rust issues token → webview calls the tool with the token → Rust consumes it. |
| **Technical approach** | New `policy_state` in `AppState` (Mutex<PolicyState>) + `ApprovalStore` (HashMap<token,(session,tool,args_sha256,expiry)>). Keep TS policy for UI hints only. Reuse `classify_tool`. For defence in depth use a native dialog (`tauri-plugin-dialog`) for the “turn off read-only” transition. |
| **Microsoft APIs** | None (local). Applies to MCP tool calls and any future write-capable surface (Graph POST/PATCH/DELETE, A2A SendMessage with actions). |
| **Authentication & permissions** | Independent of OAuth; explicitly does not change the Entra grant. |
| **API maturity** | N/A (local design). |
| **Dependencies** | none |
| **Security considerations** | Closes the largest gap against THREAT_MODEL Boundary A. Residual risk: a compromised webview can still lure the user into approving; mitigated by Rust-rendered approval content and args hash binding. |
| **UI/UX requirements** | No new screens; Approval dialog text sourced from the Rust challenge response; clear “approval expired” state. |
| **Acceptance criteria** | 1) Calling `mcp_call_tool` for a write-like tool without a valid token fails with `write_approval_required` even if the request body claims otherwise. 2) Token is single-use, bound to args hash (changing one argument invalidates it) and expires. 3) Turning read-only off requires Rust-side confirmation. 4) Existing E2E approval flows still pass. |
| **Testing strategy** | Rust unit tests for token lifecycle/replay/expiry/hash mismatch; Playwright with mocked IPC asserting no booleans are sent; negative tests that forge the old request shape; security regression test in CI. |
| **Estimated complexity (1–10)** | 6 |
| **Estimated effort** | M — 6 person-days (assumes TS UI changes ≈ 40% of effort; excludes native-dialog packaging work) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 9 / 8 / 6 / 6 / 10 / 7 |
| **Priority score (0–100)** | 81.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | The most important correction: the “backend re-check” trusts flags the webview supplies, so a compromised webview bypasses read-only entirely. |
| **Evidence** | mcp/mod.rs:258-292; THREAT_MODEL §2 Boundary A; SECURITY.md in-scope list. |

### WIQ-AUTH-003 — Token-bearing host/audience allow-list enforced in Rust

| Field | Value |
|---|---|
| **Category** | B. Authentication & connections |
| **Description** | A Rust-side allow-list binding each OAuth resource audience to the hosts that may receive its bearer token; any other host requires an explicit per-connection “send my token here” consent stored in Rust. |
| **User problem** | `HttpTransport` attaches `bearer_auth(token)` to whatever HTTPS endpoint the webview passes (`mcp/http.rs:67,404,471,552`). A mistyped endpoint, a malicious collection or a compromised webview exfiltrates a Work IQ/Graph token. |
| **Primary user** | Every user connecting with a profile. |
| **Current implementation status** | State 6 (Missing (not planned)). http.rs validate_endpoint accepts any HTTPS host and attaches bearer (http.rs:67,404,471,552); THREAT_MODEL T5/T10 accept this |
| **Proposed improvement** | Map: Work IQ audience → `workiq.svc.cloud.microsoft`; Graph audience → `graph.microsoft.com` (+ documented sovereign clouds if supported). For other hosts: no token unless consent record exists (host, profile, audience) created through a Rust-rendered dialog. |
| **User workflow** | Connect dialog → Rust validates host↔audience → on mismatch returns `token_host_not_allowed` with a one-click “Allow for this host” action that requires explicit confirmation. |
| **Technical approach** | Add `AudiencePolicy` in `auth/`; check in `HttpTransport::connect` and in `graph.rs`; persist consents in SQLite `documents` (collection `token_host_consents`) via Rust only. |
| **Microsoft APIs** | Work IQ MCP/A2A/REST (`workiq.svc.cloud.microsoft`), Microsoft Graph (`graph.microsoft.com`). Sovereign-cloud hosts are a research gap (Retrieval is global-only per Learn). |
| **Authentication & permissions** | Uses existing profiles; validates `aud` of the access token against the destination. |
| **API maturity** | Stable design; host list verified against Learn pages 2026-12-19. |
| **Dependencies** | none |
| **Security considerations** | Removes token-exfiltration path (THREAT_MODEL T5/T10 residual). Must not break loopback dev servers (no token by default). |
| **UI/UX requirements** | Inline warning chip on the connection dialog (“token will be sent to host X”) and a consents list in Settings. |
| **Acceptance criteria** | Token is never attached to hosts outside the allow-list without a stored consent; unit tests cover subdomain look-alikes (`workiq.svc.cloud.microsoft.evil.test`), IDN/punycode, trailing dot, userinfo tricks, redirects (still disabled). |
| **Testing strategy** | Rust table-driven host-matching tests; mock-server integration test asserting no Authorization header on denied host; E2E for the consent dialog. |
| **Estimated complexity (1–10)** | 4 |
| **Estimated effort** | M — 4 person-days (one backend developer, one UI dialog) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 8 / 9 / 5 / 3 / 10 / 8 |
| **Priority score (0–100)** | 76.5 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Webview-supplied endpoint + profile can exfiltrate a Work IQ/Graph token to an arbitrary HTTPS host; backend must bind audience↔host. |
| **Evidence** | http.rs:61-100,768-797; auth/mod.rs access_token_requiring_all; THREAT_MODEL T5,T10. |

### WIQ-DX-012 — Live-tenant verification harness (scripted checklist → sanitized evidence artifacts)

| Field | Value |
|---|---|
| **Category** | O. Developer experience & open source |
| **Description** | A scripted live-verification harness: a checklist runner that executes the minimum real-tenant scenarios (sign-in, refresh, `tools/list`, `retrieve`, Graph retrieval success, consent error, 403 licence) and writes sanitized evidence files under `docs/evidence/`. |
| **User problem** | Gate G5 is “abandoned”; nothing live has succeeded, and a contributor with a tenant has no procedure to retire the unknowns. |
| **Primary user** | Maintainers and anyone with a licensed test tenant. |
| **Current implementation status** | State 6 (Missing (not planned)). GATES.md G5 manual and abandoned |
| **Proposed improvement** | Add `scripts/live-verify/` (Rust integration tests behind `--features live` plus a Node orchestrator) that reads tenant config from environment/keychain, never prints tokens, and records: HTTP status, protocol era negotiated, tool names/schemas hash, retrieval shape, request IDs. |
| **User workflow** | Maintainer exports `WORKIQ_TENANT`, `WORKIQ_CLIENT_ID`, signs in once via the app, runs `pnpm verify:live`; the tool emits an evidence bundle and updates a `verified.json` consumed by the in-app manifest. |
| **Technical approach** | Rust `#[ignore]` tests already exist (`live_graph_retrieval_probe` in `graph.rs`); generalise into a `live` module with typed scenario results; evidence files are redacted by `@workiq-studio/core` rules before writing. |
| **Microsoft APIs** | Work IQ MCP, Graph Retrieval, Entra token endpoints. |
| **Authentication & permissions** | Delegated user token via the app’s own PKCE flow (no token passing via env). |
| **API maturity** | Depends on tenant (GA/preview mixture). |
| **Dependencies** | none |
| **Security considerations** | Evidence must be redacted; refuse to run against production tenants unless `--i-understand` flag; no tokens in logs. |
| **UI/UX requirements** | Optional “Verification status” card in About (verified/unverified/blocked per surface). |
| **Acceptance criteria** | Running the harness on a licensed tenant produces an evidence bundle for each scenario and flips corresponding manifest entries; failures produce actionable error classes. |
| **Testing strategy** | Harness dry-run against the mock server (WIQ-DX-006) in CI; real-tenant execution is manual and logged. |
| **Estimated complexity (1–10)** | 5 |
| **Estimated effort** | M — 5 person-days (excludes tenant procurement; assumes one successful tenant session) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 10 / 7 / 8 / 4 / 8 / 7 |
| **Priority score (0–100)** | 80.5 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Turns “blocked” into a repeatable procedure someone with a tenant can run in an hour. |
| **Evidence** | GATES.md G5; graph.rs ignored live probe; QUALITY_SCORECARD §4. |

### WIQ-DX-006 — Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation)

| Field | Value |
|---|---|
| **Category** | O. Developer experience & open source |
| **Description** | A reusable mock server package (`packages/mock-server`) that speaks Work IQ MCP (modern + legacy, JSON and SSE), A2A (v1.0 + v0.3), Work IQ REST chat and Graph `/copilot/retrieval`, with a fault-injection control plane. |
| **User problem** | Rust tests embed three ad-hoc mock HTTP servers (`mcp/http.rs` tests) and Node stdio fixtures; contributors and CI cannot exercise end-to-end flows or error paths without a tenant. |
| **Primary user** | Contributors, CI, demo users. |
| **Current implementation status** | State 3 (Partially implemented). Rust tests embed ad-hoc mock servers (http.rs tests); Node stdio fixtures |
| **Proposed improvement** | Extract fixtures into one package with scenarios: success, 401/403 (licence vs consent), 429 with/without Retry-After, `200 + isError` with downstream 429 (documented Work IQ behaviour), slow responses, SSE splits, version-negotiation 4xx fallbacks, tool list changes. |
| **User workflow** | `pnpm mock` starts on loopback; the app connects with a “Local mock” preset; Playwright desktop E2E uses it. |
| **Technical approach** | TypeScript (Node 22, no framework) or Rust binary reused by Rust tests; scenarios as JSON; control endpoint `/__scenario`. Fixtures captured from live runs (sanitized) once WIQ-DX-012 produces them. |
| **Microsoft APIs** | Mocks the above; mocks are not claims about live behaviour. |
| **Authentication & permissions** | Accepts any bearer, validates presence, optionally asserts audience. |
| **API maturity** | N/A. |
| **Dependencies** | none |
| **Security considerations** | Binds to loopback only; never serves real data; clearly labelled in UI. |
| **UI/UX requirements** | “Local mock” appears in the connection dialog alongside demo/HTTP/stdio. |
| **Acceptance criteria** | All existing Rust mock-server tests migrate to the shared server; ≥ 12 named fault scenarios; desktop E2E (WIQ-DX-004) runs against it. |
| **Testing strategy** | Self-tests per scenario; contract tests comparing mock responses to documented schemas. |
| **Estimated complexity (1–10)** | 6 |
| **Estimated effort** | M — 8 person-days (builds on existing mock logic in http.rs tests) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 9 / 8 / 9 / 6 / 7 / 7 |
| **Priority score (0–100)** | 82.5 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Single biggest enabler: contributors and CI can exercise every surface without a tenant. |
| **Evidence** | mcp/http.rs tests (spawn_mock_server); tests/fixtures/*.mjs. |

### WIQ-FND-002 — Local schema versioning + migrations for SQLite

| Field | Value |
|---|---|
| **Category** | A. Application foundation |
| **Description** | Versioned SQLite schema using `PRAGMA user_version` with forward-only migrations, pre-migration backup and a typed document `schemaVersion` per collection. |
| **User problem** | `storage.rs` creates a generic `documents` table with `IF NOT EXISTS`; there is no versioning, so any change to stored shapes (folders, environments, eval datasets) cannot be migrated safely. |
| **Primary user** | Every user with existing local data after upgrades. |
| **Current implementation status** | State 6 (Missing (not planned)). storage.rs uses CREATE TABLE IF NOT EXISTS only; no PRAGMA user_version (storage.rs:60-79) |
| **Proposed improvement** | Introduce migration runner + backup copy (`workiq-studio.sqlite3.bak-<version>`), per-collection schema versions, and quarantine of unreadable rows (WIQ-FND-004). |
| **User workflow** | Silent on startup; if a migration fails, the app starts in safe mode with a recovery dialog (restore backup / export raw / reset). |
| **Technical approach** | Rust `migrations/` module with ordered `fn(&Transaction)`; unit tests with fixture DBs of each historical version. |
| **Microsoft APIs** | None. |
| **Authentication & permissions** | None. |
| **API maturity** | N/A. |
| **Dependencies** | none |
| **Security considerations** | Backup files inherit 0600 permissions; never store secrets in DB (unchanged). |
| **UI/UX requirements** | Recovery dialog with Fluent MessageBar and two clear actions. |
| **Acceptance criteria** | Opening a v1 DB with the migration runner yields v2 with data intact; failed migration leaves original untouched; downgrade is refused with a clear message. |
| **Testing strategy** | Fixture-DB migration tests, crash-injection tests (kill between steps), property tests for idempotence. |
| **Estimated complexity (1–10)** | 3 |
| **Estimated effort** | S — 3 person-days (excludes UI for recovery dialog (≈1 day)) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 7 / 7 / 9 / 5 / 2 / 9 / 8 |
| **Priority score (0–100)** | 67.5 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Every later feature (envs, folders, eval datasets) changes stored shapes; without migrations upgrades corrupt or strand user data. |
| **Evidence** | storage.rs:60-79; ARCHITECTURE §7 (“No database migration framework yet”). |

### WIQ-AUTH-005 — Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions)

| Field | Value |
|---|---|
| **Category** | B. Authentication & connections |
| **Description** | A permission and consent diagnostics panel that compares requested scopes, scopes actually present in the token (`scp`), the resource audience, and known failure signatures, then recommends the next action (request admin consent, check Work IQ tenant enablement, check licence). |
| **User problem** | UI shows “configured” based on selected scopes only (docs/images/connections.png) and the research notes call it a heuristic; the commonest failure is consent/licence, which currently surfaces as generic 401/403 text. |
| **Primary user** | Integrators, solution architects. |
| **Current implementation status** | State 3 (Partially implemented). lib/scopes.ts capability heuristic; scope_missing error in auth/mod.rs:827; no granted-vs-consented view |
| **Proposed improvement** | After sign-in, decode `scp`/`aud`/`tid`/`exp` in Rust (already decoded for status), compute `requested − granted`, show admin-consent URL (`/adminconsent` for the tenant + client), and map known response bodies (Work IQ 401/403 guidance, Graph 403 licence) to next steps. |
| **User workflow** | Connections → Session health → “Diagnose” → table of scopes (requested/granted/admin-consent-required) + tenant/audience checks + “Copy admin consent link”. |
| **Technical approach** | Extend `AuthStatus` with `grantedScopes`, `missingScopes`, `audience`, `tenantId`, `consentUrl`; static manifest of Work IQ permission IDs/consent-required flags (from Learn permissions page); do not expose tokens. |
| **Microsoft APIs** | Entra token response/claims; Learn permissions reference (0b1715fd…/54b3dd6b…/c3c950a1… IDs verified 2026-12-19). |
| **Authentication & permissions** | Delegated; no extra scopes. |
| **API maturity** | Stable (Entra); Work IQ permissions GA-documented; admin consent required for all three. |
| **Dependencies** | WIQ-AUTH-002 |
| **Security considerations** | Never display raw tokens; admin-consent URL must be built from validated tenant/client IDs only. |
| **UI/UX requirements** | Fluent DataGrid or table with status icons; “what to do next” callout; copy buttons; fully keyboard accessible. |
| **Acceptance criteria** | For a token missing `WorkIQ.Read` the panel states which scope is missing and links consent; for audience mismatch it names the expected vs actual `aud`; tested with synthetic JWT fixtures. |
| **Testing strategy** | Rust tests with forged JWT payloads; Vitest for rendering rules; Playwright mocked-IPC scenarios (missing scope, wrong audience, expired). |
| **Estimated complexity (1–10)** | 6 |
| **Estimated effort** | M — 8 person-days (live behaviour verification deferred to harness) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 10 / 8 / 7 / 9 / 7 / 8 / 6 |
| **Priority score (0–100)** | 83.0 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | First failure every new user hits is consent/403; showing required scopes, token claims and the admin-consent URL is the highest-leverage onboarding feature. |
| **Evidence** | auth/mod.rs:827-845; lib/scopes.ts; docs.microsoft Work IQ permissions page (fetched 2026-12-19). |

### WIQ-AUTH-007 — “Test connection” step list (discover → token → tools/list → sample read call)

| Field | Value |
|---|---|
| **Category** | B. Authentication & connections |
| **Description** | A “Test connection” action that runs staged checks and reports each stage with timing and a remedy: endpoint validity → audience/host policy → token acquisition → discovery/probe → `tools/list` → optional sample read call. |
| **User problem** | A failed connect returns a single error; users cannot tell DNS/TLS failure from consent failure from protocol-era mismatch. |
| **Primary user** | Everyone connecting for the first time. |
| **Current implementation status** | State 6 (Missing (not planned)). ConnectionDialog connects; no staged diagnosis |
| **Proposed improvement** | Staged diagnostics with sticky results, copyable support bundle (sanitized). |
| **User workflow** | Connection dialog → “Test” → checklist animates; failing stage expands with cause, remedy and docs link. |
| **Technical approach** | New Rust command `mcp_diagnose_http` that returns `Vec<Stage{name,status,durationMs,detail,remedyKey}>` using existing transport pieces; remedies are keys into the offline explainer (WIQ-AUTH-008). |
| **Microsoft APIs** | MCP endpoint probes; Entra token endpoint. |
| **Authentication & permissions** | Uses selected profile. |
| **API maturity** | Depends on Work IQ endpoint behaviour; staged design is protocol-agnostic. |
| **Dependencies** | WIQ-AUTH-003 |
| **Security considerations** | No tool calls executed except optional read-only sample. |
| **UI/UX requirements** | Fluent Steps/List with live regions for screen readers. |
| **Acceptance criteria** | Each documented failure mode (DNS, TLS, 401, 403, 404, 406, 429, 5xx, timeout) is mapped to a stage + remedy in tests using the mock server. |
| **Testing strategy** | Mock-server scenarios; unit tests on stage classification. |
| **Estimated complexity (1–10)** | 4 |
| **Estimated effort** | M — 4 person-days (builds on transport code) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 7 / 9 / 9 / 4 / 6 / 9 |
| **Priority score (0–100)** | 78.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | Turns opaque failures into a ranked checklist; essential for fundamental usability. |
| **Evidence** | mcp/http.rs connect(); ConnectionDialog.tsx. |

### WIQ-UX-001 — First-run onboarding checklist (register app → consent → test connection → first call)

| Field | Value |
|---|---|
| **Category** | M. UI/UX & Fluent 2 |
| **Description** | A first-run checklist that takes a new user from the offline demo to a first successful live call: register app → set redirect URI → grant/admin-consent → create profile → test connection → run `list_agents`/`retrieve`. |
| **User problem** | Setup requires Entra app registration, admin consent and Work IQ enablement; today the user must infer this from Connections text and docs. |
| **Primary user** | New integrators. |
| **Current implementation status** | State 6 (Missing (not planned)). No onboarding; connection form only (ConnectionsPage.tsx) |
| **Proposed improvement** | Dismissible checklist with persistent progress, copy-paste `az` commands, links to Learn, and automatic detection of completed steps. |
| **User workflow** | Home empty state → “Connect your tenant” → 6 steps; each step shows state and next action. |
| **Technical approach** | Static step definitions + derived state from profiles/auth status/test results; no network required. |
| **Microsoft APIs** | None directly; links to documentation. |
| **Authentication & permissions** | None. |
| **API maturity** | N/A. |
| **Dependencies** | WIQ-AUTH-007, WIQ-AUTH-009 |
| **Security considerations** | Command snippets must never embed secrets; redirect URI guidance must match `http://localhost:{port}` behaviour verified in auth code. |
| **UI/UX requirements** | Fluent card + progress; reachable from palette; keyboard accessible. |
| **Acceptance criteria** | User with an existing app registration reaches a green “test connection” in under 5 minutes in usability test (n≥5); all steps screen-reader navigable. |
| **Testing strategy** | Playwright journey tests; usability sessions; axe. |
| **Estimated complexity (1–10)** | 4 |
| **Estimated effort** | M — 6 person-days (content writing included) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 8 / 8 / 8 / 5 / 3 / 7 |
| **Priority score (0–100)** | 74.0 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | Adoption hinges on getting from zero to a successful call; offline demo should hand off to live setup. |
| **Evidence** | ConnectionsPage.tsx; README; docs/research/AUTHENTICATION.md. |

### WIQ-FND-005 — Environment profiles & variables ({{tenantId}}, {{endpoint}})

| Field | Value |
|---|---|
| **Category** | A. Application foundation |
| **Description** | Environments with typed variables (`{{tenant}}`, `{{endpoint}}`, `{{profile}}`), secret-reference variables resolved in Rust from the OS keychain, and per-request substitution preview. |
| **User problem** | Saved requests hard-code endpoints and arguments; reproducing across tenants requires manual edits; collections cannot be shared safely. |
| **Primary user** | Consultants, teams. |
| **Current implementation status** | State 5 (Planned, not implemented). FEATURES.md lists environments as planned; SavedRequest has no variable model (ipc-types.ts) |
| **Proposed improvement** | Environment records (non-secret values in SQLite; secret refs resolved in Rust), `{{var}}` syntax in arguments/endpoints/headers, environment switcher in the topbar. |
| **User workflow** | Create “Contoso dev” env → set variables → run saved requests; preview shows resolved arguments with secrets masked. |
| **Technical approach** | Resolver in `packages/core` (pure) + Rust resolver for secret refs; schemaVersion 2 for saved requests (needs WIQ-FND-002). |
| **Microsoft APIs** | None. |
| **Authentication & permissions** | Secret variables never cross IPC unresolved/unmasked. |
| **API maturity** | N/A. |
| **Dependencies** | WIQ-FND-002 |
| **Security considerations** | Secret values only in keychain; exports contain references, not values. |
| **UI/UX requirements** | Topbar environment chip, Settings panel, inline variable highlighting in editors. |
| **Acceptance criteria** | Same collection runs against two environments with different outputs; export omits secrets; missing variable blocks run with clear message. |
| **Testing strategy** | Core unit tests (nesting, escaping, cycles); Rust resolver tests; Playwright flow. |
| **Estimated complexity (1–10)** | 5 |
| **Estimated effort** | M — 8 person-days (excludes git-based workspace format) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 8 / 8 / 9 / 5 / 4 / 6 |
| **Priority score (0–100)** | 76.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | Required for reproducible, shareable requests across tenants/dev/prod; prerequisite of runner and CLI. |
| **Evidence** | FEATURES.md collections; ipc-types.ts SavedRequest. |

### WIQ-WIQ-012 — Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay)

| Field | Value |
|---|---|
| **Category** | C. Work IQ Explorer |
| **Description** | A normalized error taxonomy for Work IQ MCP results that distinguishes transport errors, JSON-RPC errors, `isError: true` tool errors and downstream HTTP failures reported inside HTTP 200 responses, extracting retry delay and correlation IDs when present. |
| **User problem** | Learn documents tool failures returned with HTTP 200 and `isError: true`, including downstream 429 with retry delay and correlation IDs (verified 2026-12-19); the UI treats `isError` as a banner only. |
| **Primary user** | Integrators building reliable clients. |
| **Current implementation status** | State 3 (Partially implemented). lib/mcp-result.ts; policy to not auto-retry; Learn tool reference documents errors in 200 responses (verified 2026-12-19) |
| **Proposed improvement** | Parser in `lib/mcp-result.ts` + Rust counterpart; badge “Tool error · downstream 429 · retry after 30 s”; correlation IDs captured to the trace (WIQ-TRC-003). |
| **User workflow** | Run tool → error → response pane shows classification, guidance (“honour retry delay or back off with jitter; Studio never retries automatically”) and copy-for-support. |
| **Technical approach** | Pure TS classifier with fixture-driven tests; consumes `structuredContent`/text blocks defensively because the error body format is not a stable schema. |
| **Microsoft APIs** | Work IQ MCP tool results. |
| **Authentication & permissions** | N/A. |
| **API maturity** | Documented behaviour; exact error JSON shape is an unknown until live capture. |
| **Dependencies** | none |
| **Security considerations** | Error text is untrusted; render as text. |
| **UI/UX requirements** | Error taxonomy chip + remedy panel consistent with WIQ-UX-003. |
| **Acceptance criteria** | Fixtures for 429-in-200, 403-in-200, validation error and policy denial each produce distinct classes; no automatic retry added. |
| **Testing strategy** | Vitest table tests from sanitized live captures (once available) and synthetic fixtures now. |
| **Estimated complexity (1–10)** | 4 |
| **Estimated effort** | M — 4 person-days (shape discovery may require follow-up after live capture) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 7 / 9 / 8 / 4 / 7 / 9 |
| **Priority score (0–100)** | 77.5 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | Work IQ surfaces throttling inside successful HTTP responses; Studio must classify them or users misread outcomes. |
| **Evidence** | Learn MCP tool reference (error-handling section, fetched 2026-12-19); lib/mcp-result.ts. |

### WIQ-RET-002 — Retrieval runs recorded as traces (sanitized, exportable)

| Field | Value |
|---|---|
| **Category** | H. Copilot context & retrieval inspector |
| **Description** | Record each Copilot Retrieval run (request, requested metadata, hits, timings, HTTP status, request ID) as a sanitized trace shown in the Trace Inspector with surface = `graph.retrieval`. |
| **User problem** | Retrieval results live in page state only (ARCHITECTURE §3a), so they cannot be compared, replayed, exported or evaluated; MCP calls are traceable but retrieval is not. |
| **Primary user** | Retrieval quality engineers. |
| **Current implementation status** | State 6 (Missing (not planned)). ADR-0006/ARCHITECTURE §3a: results are page state only |
| **Proposed improvement** | Extend `TraceRecord` with `surface` and generic `request/response`; reuse redaction; link “Open in Trace Inspector” from results. |
| **User workflow** | Run retrieval → trace appears automatically; select two traces to compare (WIQ-RET-005). |
| **Technical approach** | TS only: `lib/trace.ts` builder for retrieval; schemaVersion bump with migration (WIQ-FND-002); store hits without extract text when “persist response bodies” is off. |
| **Microsoft APIs** | Graph `/copilot/retrieval` (v1.0). |
| **Authentication & permissions** | Graph profile (existing). |
| **API maturity** | v1.0 documented; live success unverified. |
| **Dependencies** | WIQ-FND-003 |
| **Security considerations** | Extract text is enterprise content; honour persist-bodies setting and show label presence only. |
| **UI/UX requirements** | Trace list gains a surface filter chip. |
| **Acceptance criteria** | Each run produces exactly one trace; export respects redaction; disabling bodies leaves metadata/timing only. |
| **Testing strategy** | Vitest builder tests; Playwright mocked-IPC run → trace appears. |
| **Estimated complexity (1–10)** | 3 |
| **Estimated effort** | M — 4 person-days (requires migration framework first) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 8 / 9 / 9 / 4 / 7 / 9 |
| **Priority score (0–100)** | 81.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P2 (M2 (0.3 alpha)) |
| **Rationale** | Inconsistent today: MCP calls are traceable, retrieval is not; blocks comparison and evaluation. |
| **Evidence** | RetrievalPage.tsx; ARCHITECTURE §3a point 5. |

### WIQ-RET-005 — Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas)

| Field | Value |
|---|---|
| **Category** | H. Copilot context & retrieval inspector |
| **Description** | Compare two retrieval runs (different queries, filters, data sources or profiles): hits aligned by `webUrl`, showing added/removed hits, rank/score deltas and extract text diffs. |
| **User problem** | Tuning queries or KQL filters is trial-and-error; Retrieval API results are documented as unordered, so naive eyeballing misleads. |
| **Primary user** | Retrieval engineers, evaluators. |
| **Current implementation status** | State 5 (Planned, not implemented). ROADMAP Phase 4 |
| **Proposed improvement** | Side-by-side view with URL-keyed alignment, score delta chips, “only in A/B” lanes, and a note that order is not meaningful. |
| **User workflow** | Select two retrieval traces → Compare → toggle “group by site/resource type”. |
| **Technical approach** | Pure TS diff in `packages/core` (`diffRetrievalHits`), virtualized lists, optional export (WIQ-RET-011). |
| **Microsoft APIs** | Graph `/copilot/retrieval`. |
| **Authentication & permissions** | Existing. |
| **API maturity** | v1.0. |
| **Dependencies** | WIQ-RET-002 |
| **Security considerations** | Comparison stays local; export sanitized. |
| **UI/UX requirements** | Two-pane resizable layout with linked scrolling; keyboard navigation between aligned hits. |
| **Acceptance criteria** | Alignment correct for duplicate URLs (multiple extracts) and missing scores; deterministic output for same inputs. |
| **Testing strategy** | Property tests for alignment; Playwright comparison flow; axe. |
| **Estimated complexity (1–10)** | 5 |
| **Estimated effort** | M — 8 person-days (builds on WIQ-RET-002) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 9 / 7 / 8 / 9 / 3 / 6 |
| **Priority score (0–100)** | 78.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Should |
| **Recommended release** | P3 (M3 (0.4 beta)) |
| **Rationale** | Highest-value retrieval debugging workflow: “why did this change help or hurt?” |
| **Evidence** | Learn retrieval overview (“unordered” note, fetched 2026-12-19). |

### WIQ-WIQ-007 — Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes)

| Field | Value |
|---|---|
| **Category** | C. Work IQ Explorer |
| **Description** | “Work IQ Doctor”: a guided diagnostic that infers, from a signed-in profile, which Work IQ capabilities actually work in this tenant: endpoint reachable, tools present (incl. preview `retrieve`), mutation policy effects, scopes granted, licence/billing signals, A2A version support. |
| **User problem** | Docs state tools, schemas and tenant policy vary (retrieve is tenant-dependent; policy changes take up to 24 h; licensing statements conflict). Developers cannot tell why something works elsewhere. |
| **Primary user** | Integrators, consultants, support engineers. |
| **Current implementation status** | State 6 (Missing (not planned)). lib/scopes.ts local heuristic only (API_LIMITATIONS §2) |
| **Proposed improvement** | Scenario-based probes (all read-only by default), a capability matrix with evidence per row, exportable report. |
| **User workflow** | Connections → “Run Work IQ Doctor” → progress list → matrix (works / blocked / unknown) with remedies and links. |
| **Technical approach** | Probe definitions as data; each probe records raw status (redacted) and maps to explainer keys; reuses WIQ-AUTH-007 stages. |
| **Microsoft APIs** | Work IQ MCP (`tools/list`, `list_agents`, `search_paths`), A2A agent card, Graph retrieval (optional). |
| **Authentication & permissions** | Delegated Work IQ and/or Graph profiles. |
| **API maturity** | Tenant-dependent; some probes preview. |
| **Dependencies** | WIQ-WIQ-001, WIQ-AUTH-005 |
| **Security considerations** | No write probes; no `ask` unless user opts in; report excludes content. |
| **UI/UX requirements** | Matrix with Fluent status badges, expandable evidence, copy report. |
| **Acceptance criteria** | On the mock server each scenario yields correct classification; on a live tenant (harness) at least MCP discovery + list_agents + retrieve presence are classified with evidence. |
| **Testing strategy** | Mock scenarios; live runs via harness; snapshot tests of report format. |
| **Estimated complexity (1–10)** | 7 |
| **Estimated effort** | L — 15 person-days (excludes A2A probes (+3d)) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 10 / 10 / 6 / 9 / 9 / 6 / 4 |
| **Priority score (0–100)** | 84.5 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Should |
| **Recommended release** | P3 (M3 (0.4 beta)) |
| **Rationale** | Answers “why does it work for them but not me?” — the central Work IQ support question; unique to this tool. |
| **Evidence** | API_LIMITATIONS §1,§2; Learn Work IQ docs (retrieve tenant-dependent). |

### WIQ-MCP-005 — Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted)

| Field | Value |
|---|---|
| **Category** | D. MCP Explorer |
| **Description** | Wire-level protocol inspector: redacted JSON-RPC request/response frames, HTTP headers, SSE events, protocol-era negotiation transcript (probe → fallback reason), notification traffic. |
| **User problem** | The trace shows client-observed stages only; it cannot explain why a modern probe fell back to legacy, nor show headers like `Mcp-Method`/`Mcp-Name`. |
| **Primary user** | Protocol engineers, server authors. |
| **Current implementation status** | State 6 (Missing (not planned)). Trace spans are client-observed stages, not wire frames (lib/trace.ts) |
| **Proposed improvement** | Rust emits `WireEvent`s (direction, time, kind, redacted payload) per session; UI renders a filterable frame list tied to trace spans. |
| **User workflow** | Open a trace → “Wire” tab → filter by method/status/direction → copy as curl (secrets masked). |
| **Technical approach** | Ring buffer per session in Rust (bounded size), redaction via a Rust port of core rules (or run in webview after masking tokens in Rust), emit through `tauri::Emitter` channel. |
| **Microsoft APIs** | MCP over HTTP/stdio. |
| **Authentication & permissions** | Authorization header values always masked. |
| **API maturity** | Spec 2026-07-28 shipped (web research); live Work IQ era unverified. |
| **Dependencies** | WIQ-TRC-002 |
| **Security considerations** | Wire logs may contain enterprise content; follow persist-bodies setting; never persist raw tokens. |
| **UI/UX requirements** | Virtualized table + detail drawer; mimic MCP Inspector affordances. |
| **Acceptance criteria** | For both eras, frames and headers match mock-server logs; sensitive header values are masked; memory bounded under 16 MB responses. |
| **Testing strategy** | Rust tests asserting masking and bounds; Playwright frame-list rendering. |
| **Estimated complexity (1–10)** | 7 |
| **Estimated effort** | M — 10 person-days (assumes Rust redaction port or shared WASM; adds 2d if WASM) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 9 / 7 / 9 / 7 / 6 / 5 |
| **Priority score (0–100)** | 80.0 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Should |
| **Recommended release** | P4 (M4 (0.5 beta)) |
| **Rationale** | Core MCP Inspector parity and the best tool for “why did it fall back to legacy?”; requires Rust-side capture with redaction. |
| **Evidence** | lib/trace.ts spans; mcp/http.rs post_message headers; MCP Inspector docs. |

### WIQ-MCP-014 — Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert)

| Field | Value |
|---|---|
| **Category** | D. MCP Explorer |
| **Description** | Static analysis of tool definitions: hidden/bidi Unicode, instruction-like phrases (“ignore previous”), suspicious URLs, name-vs-behaviour mismatches (read name + destructive annotation), and description hash pinning with change alerts between sessions. |
| **User problem** | Tool descriptions and annotations are untrusted server data (THREAT_MODEL T7) but are displayed without analysis; a server can silently change a tool between sessions. |
| **Primary user** | Security-conscious integrators; reviewers of third-party MCP servers. |
| **Current implementation status** | State 6 (Missing (not planned)). policy.ts classifies names only; descriptions untrusted but not analysed |
| **Proposed improvement** | Lint panel in the catalog (findings with severity), pinned hash per (server, tool) in SQLite, “definition changed since last connect” banner. |
| **User workflow** | Connect → catalog shows lint badges → click badge → explanation and recommended manual review. |
| **Technical approach** | Pure TS rules in `packages/core/lint`, hash = SHA-256 of canonical JSON of name/description/inputSchema/annotations; store pins via Rust documents command. |
| **Microsoft APIs** | MCP `tools/list`. |
| **Authentication & permissions** | N/A. |
| **API maturity** | N/A. |
| **Dependencies** | WIQ-MCP-009 |
| **Security considerations** | Heuristics only; documentation must state it cannot detect all injection. |
| **UI/UX requirements** | Badges with accessible names; no color-only signalling. |
| **Acceptance criteria** | Fixture corpus of poisoned definitions yields expected findings; unchanged definitions produce no alert; changed schema produces a diff. |
| **Testing strategy** | Corpus-based unit tests; E2E “changed tool” scenario via mock server. |
| **Estimated complexity (1–10)** | 5 |
| **Estimated effort** | M — 8 person-days (rules curated from public guidance; update cadence not included) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 8 / 9 / 8 / 6 / 9 / 9 / 6 |
| **Priority score (0–100)** | 80.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Should |
| **Recommended release** | P4 (M4 (0.5 beta)) |
| **Rationale** | Differentiating, cheap relative to value, and directly addresses the documented untrusted-server threat (T7). |
| **Evidence** | policy.ts; THREAT_MODEL T7 + §4 abuse cases. |

### WIQ-EVL-003 — Batch runner with rate-limit awareness (200/user/hour), cancel/resume

| Field | Value |
|---|---|
| **Category** | J. Evaluation & benchmarking |
| **Description** | A batch runner that executes a dataset of retrieval/ask cases with bounded concurrency, respects documented rate limits (Retrieval: 200 requests/user/hour), supports cancel/resume and records each case as a trace. |
| **User problem** | Evaluation metrics exist (`evaluation.ts`) but nothing generates inputs; running by hand does not scale and risks throttling. |
| **Primary user** | Evaluation engineers. |
| **Current implementation status** | State 5 (Planned, not implemented). Planned |
| **Proposed improvement** | Runner with token-bucket pacing, manual-only retry for failures, progress UI, run records with seed/config/version metadata. |
| **User workflow** | Evaluations → choose dataset + surface + profile → estimate requests/time → run → live progress → results (WIQ-EVL-004). |
| **Technical approach** | Rust scheduler (async) emitting progress events; per-surface rate policy config; results stored as documents with schemaVersion. |
| **Microsoft APIs** | Graph retrieval (and batch up to 20 sub-requests), Work IQ MCP retrieve. |
| **Authentication & permissions** | Delegated; token refresh handled by `AuthService`. |
| **API maturity** | Retrieval v1.0; MCP retrieve preview. Whether batch sub-requests count individually against the hourly limit is undocumented (verified 2026-12-19). |
| **Dependencies** | WIQ-EVL-002, WIQ-RET-004 |
| **Security considerations** | Read-only operations only; `ask` excluded by default. |
| **UI/UX requirements** | Progress with ETA and throttle indicator; pause/cancel; resumable runs. |
| **Acceptance criteria** | A 100-case run completes under the limit with correct pacing against the mock server’s throttle scenario; cancel stops within 2 s; resume skips completed cases. |
| **Testing strategy** | Rust scheduler tests with virtual time; mock-server throttle scenarios; Playwright flow. |
| **Estimated complexity (1–10)** | 7 |
| **Estimated effort** | M — 10 person-days (excludes LLM-judge evaluators (Won’t)) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 8 / 8 / 7 / 7 / 5 / 5 / 5 |
| **Priority score (0–100)** | 69.5 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Should |
| **Recommended release** | P5 (M5 (0.6 beta)) |
| **Rationale** | Respecting documented throttles is the main engineering constraint. |
| **Evidence** | packages/core/src/evaluation.ts; Learn retrieval overview limits. |

### WIQ-COL-007 — Headless CLI runner (`workiq-studio run`, JSON/JUnit output, exit codes)

| Field | Value |
|---|---|
| **Category** | K. Collections & automation |
| **Description** | A headless runner binary/command that executes collections/evaluations from the terminal or CI with JSON and JUnit outputs and meaningful exit codes. |
| **User problem** | `cli.rs` only detects the Microsoft `workiq` CLI; there is no way to run Studio collections without the GUI, so regression tests cannot gate CI. |
| **Primary user** | Teams with CI/CD. |
| **Current implementation status** | State 5 (Planned, not implemented). cli.rs only detects Work IQ CLI |
| **Proposed improvement** | Second Cargo binary `workiq-studio-cli` sharing `auth`, `mcp`, `graph` modules; subcommands `run`, `eval`, `verify`. |
| **User workflow** | `workiq-studio-cli run collection.json --env dev --report junit.xml`. |
| **Technical approach** | Workspace split: `crates/core` (auth, mcp, graph) used by app and CLI; token acquisition through device-code (WIQ-AUTH-013) or cached refresh token from keychain. |
| **Microsoft APIs** | Same as GUI. |
| **Authentication & permissions** | Delegated only (Work IQ has no app-only). CI use needs a long-lived refresh token strategy — a real design risk. |
| **API maturity** | N/A. |
| **Dependencies** | WIQ-COL-005, WIQ-AUTH-013 |
| **Security considerations** | Never print tokens; refresh-token use in CI needs explicit threat review. |
| **UI/UX requirements** | Docs + example GitHub Action. |
| **Acceptance criteria** | Same collection yields the same assertions in GUI and CLI; exit code nonzero on assertion failure; no secrets in logs. |
| **Testing strategy** | Golden-file tests against the mock server. |
| **Estimated complexity (1–10)** | 7 |
| **Estimated effort** | L — 15 person-days (includes crate extraction (≈4d)) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 8 / 8 / 6 / 7 / 6 / 5 / 4 |
| **Priority score (0–100)** | 68.5 |
| **Implementation confidence** | Low |
| **MoSCoW** | Should |
| **Recommended release** | P5 (M5 (0.6 beta)) |
| **Rationale** | Delegated-only auth makes unattended runs hard; requires careful device-code/token story. |
| **Evidence** | cli.rs; Cargo.toml (single crate). |

### WIQ-A2A-002 — A2A task client (SendMessage/streaming/GetTask/CancelTask; v1.0 + v0.3 header matrix)

| Field | Value |
|---|---|
| **Category** | E. A2A Explorer |
| **Description** | A2A task client supporting both A2A 1.0 (`A2A-Version: 1.0`) and 0.3 (default when header absent) with SendMessage/streaming/GetTask/CancelTask, agent-card discovery and task timeline. |
| **User problem** | Work IQ exposes A2A with two incompatible versions selected by a header; pasting JSON into Postman hides version mismatches (`-32601`). |
| **Primary user** | Agent builders. |
| **Current implementation status** | State 5 (Planned, not implemented). Planned Phase 5 |
| **Proposed improvement** | Version selector with live method-name mapping, state machine visualization, stream events, cancel, JSON-RPC error explainer. |
| **User workflow** | A2A tab → load card (`/.well-known/agent-card.json`) → compose message → send → watch task states. |
| **Technical approach** | Rust client module `a2a/` reusing HTTP stack; TypeScript state reducer for events. |
| **Microsoft APIs** | Work IQ A2A endpoint; agent card. |
| **Authentication & permissions** | Work IQ delegated scopes; multitenant home-tenant issuer requirement noted in Learn. |
| **API maturity** | Documented; maturity labels not shown on fetched pages; tenant-dependent. |
| **Dependencies** | WIQ-A2A-001, WIQ-TRC-003 |
| **Security considerations** | Agent output untrusted; no auto actions. |
| **UI/UX requirements** | Timeline + state chips, consistent with trace. |
| **Acceptance criteria** | Mock server verifies header behaviour for both versions; paused states handled in WIQ-A2A-003. |
| **Testing strategy** | Mock A2A scenarios; spec-derived fixtures. |
| **Estimated complexity (1–10)** | 7 |
| **Estimated effort** | L — 15 person-days (excludes paused interactions) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 7 / 8 / 5 / 6 / 7 / 5 / 4 |
| **Priority score (0–100)** | 64.0 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Should |
| **Recommended release** | P6 (M6 (0.8 RC)) |
| **Rationale** | Documented Work IQ surface; protocol has two incompatible versions selected by A2A-Version header. |
| **Evidence** | Work IQ API overview (fetched 2026-12-19); A2A v1.0 notes (web research). |

### WIQ-TRC-006 — Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report

| Field | Value |
|---|---|
| **Category** | I. Tracing & debugging |
| **Description** | Redaction v2: allowlist-first export (only known-safe fields leave the machine), secret-shape and entropy detection for unknown fields, a redaction report listing what was masked, and preview before export. |
| **User problem** | Redaction is pattern-based; an opaque secret in an unrecognised field can escape (THREAT_MODEL T2). Exports are the main leakage path. |
| **Primary user** | Everyone sharing traces/bug reports. |
| **Current implementation status** | State 2 (Implemented, needs improvement). packages/core/src/redaction.ts pattern-based (THREAT_MODEL T2 residual) |
| **Proposed improvement** | Switch export mode to allowlist schemas per record type with an opt-in “include raw payload” mode; add high-entropy detector; mandatory preview with diff of redactions. |
| **User workflow** | Export → review dialog (WIQ-SEC-004) → confirm. |
| **Technical approach** | `packages/core/redaction.ts` extension + tests; keep display redaction as is. |
| **Microsoft APIs** | None. |
| **Authentication & permissions** | None. |
| **API maturity** | N/A. |
| **Dependencies** | none |
| **Security considerations** | False-negative rate measured with a secrets corpus (e.g., gitleaks test patterns). |
| **UI/UX requirements** | Highlighted redactions in preview. |
| **Acceptance criteria** | Corpus of 100 synthetic secrets across 15 formats: zero escape in allowlist mode; entropy detector flags ≥ 90% in raw mode with documented false-positive rate. |
| **Testing strategy** | Corpus tests; fuzz tests on nested JSON. |
| **Estimated complexity (1–10)** | 5 |
| **Estimated effort** | M — 6 person-days (corpus curation 1d) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 9 / 8 / 8 / 8 / 5 / 10 / 7 |
| **Priority score (0–100)** | 81.0 |
| **Implementation confidence** | High |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Pattern-based redaction can miss opaque secrets in unknown fields; exports are the main leakage path. |
| **Evidence** | packages/core/src/redaction.ts (215 lines, 7 tests). |

### WIQ-SEC-003 — stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit

| Field | Value |
|---|---|
| **Category** | L. Security & governance |
| **Description** | Rust-owned stdio trust: a trust record keyed by SHA-256 of (resolved command path + args), env allow-list (default: minimal PATH/HOME/locale), working directory control, and guaranteed process-tree termination on disconnect and on app exit. |
| **User problem** | `StdioTransport::connect` spawns the webview-supplied command with the full inherited environment; the “trust” checkbox is UI-only; `McpManager::shutdown` is unused (cargo warning) so children rely on `kill_on_drop`. |
| **Primary user** | Users launching local MCP servers (including `npx -y @microsoft/workiq mcp`). |
| **Current implementation status** | State 2 (Implemented, needs improvement). stdio.rs:54-68 spawns webview-supplied command with inherited env; trust checkbox is UI-only |
| **Proposed improvement** | First launch of a (command,args) pair requires a Rust-rendered confirmation; trust is remembered per hash; env is scrubbed unless user lists variables; on exit all sessions are shut down. |
| **User workflow** | Connect stdio → Rust returns `trust_required{hash, resolvedPath}` → user confirms → connect proceeds. |
| **Technical approach** | Resolve command via `which`, record canonical path; use `Command::env_clear()` + allow-list; register Tauri `RunEvent::Exit` handler calling `shutdown`; process groups on Unix, Job Objects on Windows. |
| **Microsoft APIs** | None. |
| **Authentication & permissions** | N/A. |
| **API maturity** | N/A. |
| **Dependencies** | none |
| **Security considerations** | Closes arbitrary-command execution from a compromised webview; documents residual risk of trusting a user-approved command. |
| **UI/UX requirements** | Confirmation dialog shows resolved path, args, hash; manageable trust list in Settings. |
| **Acceptance criteria** | Unapproved command never spawns; env does not leak `*_TOKEN`/`*_KEY` by default; children terminated within 3 s of app exit on all OSes. |
| **Testing strategy** | Rust tests with fixture scripts echoing env; cross-platform CI job; process-leak test. |
| **Estimated complexity (1–10)** | 6 |
| **Estimated effort** | M — 5 person-days (Windows Job Object handling +1d) |
| **User value / Strategic / Feasibility / Dev-productivity / Differentiation / Security-reliability / Efficiency** | 8 / 8 / 8 / 5 / 3 / 10 / 7 |
| **Priority score (0–100)** | 72.0 |
| **Implementation confidence** | Medium |
| **MoSCoW** | Must |
| **Recommended release** | P1 (M1 (0.2 alpha)) |
| **Rationale** | Webview-supplied command = arbitrary code execution if the webview is compromised. |
| **Evidence** | mcp/stdio.rs:54-68; cargo check warnings (mod.rs:447 `shutdown` unused). |


## 7. Definition of done

- Acceptance criteria met by automated tests; tests fail on the pre-change tree.
- `gate-fast`, `gate-rust`, `gate-e2e` pass on macOS, Windows and Linux (once [WIQ-DX-004](../product/FEATURE_INVENTORY.md) exists).
- No new `unwrap`/`expect` on request paths; no new `!important`; no new untyped IPC.
- Security checklist (§3 step 7) completed.
- Documentation and manifest updated; CHANGELOG entry.
- For Microsoft-facing behaviour: live evidence artifact or an explicit "mock-verified only" label in the UI and docs.
