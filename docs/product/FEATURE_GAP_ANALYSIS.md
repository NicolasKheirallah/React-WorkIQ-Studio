# Feature gap analysis by domain

_Audit date: 2026-12-19 · For every domain: existing capabilities, missing capabilities, improvement opportunities, technical debt, dependencies and research gaps. IDs refer to [feature-registry.json](./feature-registry.json); scores and classes to [MOSCOW_PRIORITIZATION.md](./MOSCOW_PRIORITIZATION.md). Technical-debt items (`TD-nn`) are in [TECHNICAL_DEBT.md](../engineering/TECHNICAL_DEBT.md); security items (`SR-nn`) in [SECURITY_REVIEW.md](../engineering/SECURITY_REVIEW.md)._

Legend: **E** existing · **M** missing · **I** improvement · **D** debt · **Dep** dependencies · **R** research gap.

## A. Application foundation

- **E:** Hash router with 7 pages (`app/routes.ts`), command palette (WIQ-FND-001), Zustand persisted preferences, SQLite document store, error boundary, theme/density, resizable panels.
- **M:** workspace/project model (WIQ-FND-007), environments (WIQ-FND-005), backup/restore (WIQ-FND-008), active-context bar (WIQ-FND-006), diagnostics bundle (WIQ-FND-012), updater (WIQ-FND-014), extension SDK (WIQ-FND-016), offline indicator (WIQ-FND-015), global search (WIQ-FND-009).
- **I:** schema versioning (WIQ-FND-002), retention/pagination (WIQ-FND-003), corrupt-row tolerance (WIQ-FND-004), per-route error recovery (WIQ-FND-011), shortcut discoverability (WIQ-FND-010), manifest-driven status (WIQ-FND-013).
- **D:** TD-03, TD-04, TD-09 (200/500 hydrate mismatch, unbounded table, no migrations); TD-12 (profiles in webview `localStorage` with no versioned migration beyond zustand `version: 1`).
- **Dep:** FND-002 gates all stored-shape changes.
- **R:** Tauri updater signing key custody; Windows WebView2 install mode (`downloadBootstrapper` configured, untested).

## B. Authentication and connections

- **E:** PKCE S256 system-browser sign-in, state/nonce/tenant/issuer checks, per-profile token cache keyed by config hash, refresh token in OS keychain, sanitized `AuthStatus`, single-resource scope rule (Rust + TS), profile CRUD (WIQ-AUTH-001).
- **M:** token-host allow-list (WIQ-AUTH-003), claims-challenge/CA handling (WIQ-AUTH-004), consent diagnostics (WIQ-AUTH-005), claims viewer (WIQ-AUTH-006), connection test (WIQ-AUTH-007), error explainer (WIQ-AUTH-008), app-registration helper (WIQ-AUTH-009), device code (WIQ-AUTH-013).
- **I:** live verification (WIQ-AUTH-002), cross-OS keychain proof (WIQ-AUTH-010), profile v2 (WIQ-AUTH-012).
- **D:** SR-04 (id_token signature not verified; documented), SR-02/SR-03.
- **Dep:** live tenant; Windows/Linux CI.
- **R:** exact CA/claims-challenge behaviour of Work IQ endpoints (not documented in reviewed pages); sovereign cloud support (Retrieval API is "global service only" per Learn); `AADSTS` catalogue source.

## C. Work IQ Explorer

- **E:** synthetic 12-tool catalog and structured retrieve/ask viewers inside the MCP Playground (WIQ-WIQ-014); local `workiq` detection.
- **M:** first-class `ask` (WIQ-WIQ-002), `retrieve` (WIQ-WIQ-003), path explorer (WIQ-WIQ-004), citation/source explorer (WIQ-WIQ-005), Doctor (WIQ-WIQ-007), REST chat (WIQ-WIQ-008), cross-surface lab (WIQ-WIQ-009), contract check (WIQ-WIQ-010), preview badges (WIQ-WIQ-011), policy viewer (WIQ-WIQ-015, research item).
- **I:** error taxonomy (WIQ-WIQ-012), CLI preset (WIQ-WIQ-013), history/templates (WIQ-WIQ-006).
- **D:** doc conflicts hard-coded as prose; no machine-readable manifest of Work IQ capabilities.
- **Dep:** live capture (WIQ-WIQ-001).
- **R:** MCP protocol version actually negotiated by Work IQ (docs only cite `2025-11-25` as a link; not stated as supported version); error body JSON for `isError` results; real `retrieve` strategy availability by tenant; policy-governance API surface; Work IQ for sovereign clouds.

## D. MCP Explorer

- **E:** Streamable HTTP + stdio, modern/legacy, pagination, header bindings, cancellation, no-retry, form/JSON editor, policy, approval, timeline, structured viewers.
- **M:** raw protocol inspector (MCP-005), catalog snapshot/diff (MCP-009), tool lint (MCP-014), resources/prompts (MCP-004/006), list_changed (MCP-007), session persistence (MCP-008), elicitation (MCP-010), tasks (MCP-011), output-schema validation (MCP-015), replay (MCP-016), notifications log (MCP-017), tabs (MCP-019), conformance run (MCP-020).
- **I:** full JSON Schema validation (MCP-003), large result handling (MCP-018), stdio hardening (MCP-002/SEC-003).
- **D:** TD-05 (dead code incl. `capability_warnings`, `ensure_object_result`), TD-07 (bounded validator).
- **R:** which of MCP `2026-07-28`'s extensions (MCP Apps, others) matter to Work IQ; how list-changed works in the stateless era.

## E. A2A Explorer

- **E:** none (research only).
- **M:** agent card (A2A-001), task client with two version modes (A2A-002), paused interactions (A2A-003), event inspector (A2A-004).
- **Won't:** REST/gRPC bindings (A2A-005).
- **Dep:** token host policy (AUTH-003), correlation IDs (TRC-003), mock A2A server (DX-006).
- **R:** Work IQ A2A GA/preview label (not shown on fetched pages); multitenant parent/child issuer rule (documented: home-tenant issuer required or `400 AuthenticationError`).

## F. Microsoft Graph Explorer

- **E:** fixed Graph retrieval client only (`graph.rs`).
- **M:** scoped request builder (GRF-001), permission requirements (GRF-002), paging/delta/batch (GRF-003), throttling diagnostics (GRF-004), deep link to Graph Explorer (GRF-005).
- **Won't:** connectors/search/admin consoles (GRF-006), change notifications (GRF-007).
- **Position:** Microsoft Graph Explorer already covers sample queries, permission consent, history and snippets. Studio should add only what is specific to Work IQ/Copilot context and delegate the rest.
- **R:** Graph Search/Copilot Search API surfaces not researched in this audit (WIQ-OUT-006).

## G. REST and API playground

- **E:** none generic (deliberate).
- **M:** raw-request mode on fixed first-party hosts (REST-002), copy-as-code (REST-004).
- **Won't:** generic HTTP client (REST-001), scripting sandbox (REST-003).
- **Decision:** generic REST would duplicate Postman/Bruno/Insomnia and create a token-exfiltration surface; see DECISION_LOG D-04.

## H. Copilot context and retrieval inspector

- **E:** synthetic + Graph v1.0 Inspector (WIQ-RET-001): 1–25 results, 1,500-char query, KQL filter, connector IDs, hits with similarity scores and label display names.
- **M:** retrieval traces (RET-002), comparison (RET-005), batch (RET-004), KQL builder (RET-006), citation checks (RET-007), stale/duplicate (RET-008), coverage (RET-010), report export (RET-011), Work IQ vs Graph comparison (RET-012), licence diagnostics (RET-015).
- **I:** live success verification (RET-003).
- **Verified facts used (Learn, 2026-12-19):** results/extracts are **unordered**; `relevanceScore` may be absent (connectors); incorrect KQL runs **unscoped**; one data source per call; PAYG retrieval is **preview** and excludes OneDrive; global cloud only; ≤ 200 requests/user/hour; ≤ 20 per `$batch`; `retrievalHits` empty = no relevant results.
- **Observable vs private:** the Inspector shows API output only. No claim about Copilot ranking or reasoning is made anywhere (WIQ-RET-013 groundedness detection is Won't for that reason).

## I. Execution tracing and debugging

- **E:** sanitized local traces with client-observed spans, policy snapshot, export (WIQ-TRC-001).
- **M:** wire capture (TRC-002), correlation IDs (TRC-003), comparison (TRC-004), OTel export (TRC-005), bug bundle (TRC-007), latency history (TRC-008), approval audit (TRC-009), advanced search (TRC-011).
- **I:** redaction v2 (TRC-006).
- **Won't:** cost/token-usage analytics (TRC-010): Work IQ publishes no per-call usage data.
- **R:** OpenTelemetry GenAI/MCP semantic conventions are still "Development" status and moved to a separate repository in June 2026 — build a thin versioned mapper.

## J. AI evaluation and benchmarking

- **E:** metrics library only (EVL-001).
- **M:** datasets (EVL-002), batch runner (EVL-003), regression report (EVL-004), export (EVL-005), interchange (EVL-006), variance reporting (EVL-008).
- **Won't:** LLM-judge evaluators (EVL-007).
- **Boundary:** Studio provides *lightweight, reproducible retrieval evaluation*; advanced benchmarking stays in the separate benchmark project. **Assumption:** that project's format is unknown to this audit.

## K. Collections and automation

- **E:** flat saved-request list with sanitized import/export (COL-001).
- **M:** folders/tags (COL-002), typed requests (COL-003), assertions (COL-004), runner (COL-005), chaining (COL-006), CLI (COL-007), CI (COL-008), interop (COL-010).
- **I:** import hardening (COL-009).
- **Won't:** scheduled runs (COL-011).
- **Dep:** environments (FND-005) → assertions → runner → CLI → CI is the automation critical path.

## L. Security and governance

- **E:** read-only default, fail-closed classification, approval dialog, redaction, CSP, fixed Graph endpoint, 0600 DB file, `open_external` HTTPS-only (SEC-002, SEC-015).
- **M/I:** SEC-001 (backend-enforced policy), SEC-003 (stdio), AUTH-003 (token host binding), SEC-004 (export review), SEC-005 (tool pinning), SEC-006 (untrusted-content hardening), SEC-007 (supply chain), SEC-008 (tenant isolation), SEC-009 (WebView verification), SEC-010 (write preview), SEC-011 (sourcemaps), SEC-012 (repo controls), SEC-014 (independent review), SEC-013 (encryption at rest, Could).
- **D:** see [SECURITY_REVIEW](../engineering/SECURITY_REVIEW.md) (SR-01…SR-12).

## M. UI/UX and Fluent 2

- **E:** Fluent UI v9 shell, light/dark/system, density, 375 px reflow, axe-clean, command palette, skip link, focus return (documented independent QA: 164/164 axe contexts).
- **M/I:** onboarding (UX-001), request tabs (UX-002), permission panel (UX-003), code editor (UX-004), response viewer v2 (UX-005), tables (UX-006), nav cleanup (UX-007), forced-colors (UX-008), manual SR audit (UX-009), visual regression (UX-010), token convergence (UX-011), state audit (UX-012), progress UI (UX-013), i18n (UX-015).
- **D:** ~7.9k lines of hand-written CSS in `styles/studio/`, 38 `!important`, 7 dead classes, 14 unused custom properties; large page components (`ConnectionsPage.tsx` 985 lines, `McpPlayground.tsx` 796, `RetrievalPage.tsx` 782).
- See the four documents in [docs/design](../design/UX_AUDIT.md).

## N. Performance and reliability

- **E:** 16 MB response caps, 64 KB error caps, 30 s/60 s timeouts, no redirects, cancellation, route-level lazy loading, measured browser FCP/LCP ≈ 90 ms.
- **M/I:** large-payload benchmarks (PERF-002), opt-in retry policy (PERF-003), SSE streaming render (PERF-004), packaged startup/memory (PERF-005), bundle budget (PERF-001).
- **D:** TD-01 (sourcemaps), TD-02 (779 kB main chunk).

## O. Developer experience and open source

- **E:** CONTRIBUTING, DEVELOPMENT, ADRs 0001–0006, issue/PR templates, gate scripts, CI workflow source, Apache-2.0.
- **M/I:** git history (DX-001), Prettier (DX-002), Rust warnings/clippy (DX-003), desktop E2E (DX-004), release pipeline (DX-005), mock server (DX-006), docs-drift gate (DX-007), samples (DX-008), test-hook removal (DX-009), changelog automation (DX-010), icon cleanup (DX-011), live harness (DX-012).

## P. Innovation and differentiation

Evaluated critically in [DIFFERENTIATION_STRATEGY](./DIFFERENTIATION_STRATEGY.md): Doctor and tool-lint/pinning are *Should* with strong rationale; permission graph, provenance visualization, compatibility matrix, query hints, API-change detection are *Could*; visual workflow composition and LLM error explanations are *Won't*.
