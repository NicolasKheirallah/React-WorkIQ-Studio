# Dependency graph and sequencing

_Generated from the feature registry ([feature-registry.json](../product/feature-registry.json)). Scope: non-"Won't" features with at least one dependency edge. Companion documents: [IMPLEMENTATION_PLAN](./IMPLEMENTATION_PLAN.md), [PHASES](../planning/PHASES.md), [ESTIMATES](../planning/ESTIMATES.md)._

## 1. How to read this

- An edge `A --> B` means **B depends on A** (A must exist first).
- Dependencies are of five kinds, recorded together in the registry: architectural prerequisite (storage, Rust authority), authentication prerequisite, API prerequisite (live verification), shared component (editor, response viewer, trace model), and testing prerequisite (mock server, runtime E2E).
- The validator (`calc.mjs`) confirms: no dependency points at a "Won't" feature, and no feature is scheduled in an earlier phase than its dependencies.

## 2. Graph

```mermaid
flowchart LR
  FND-002["FND-002<br/>Local schema versioning + migrations f"]
  FND-003["FND-003<br/>Trace/document retention, pagination a"]
  FND-005["FND-005<br/>Environment profiles  variables tenant"]
  DX-004["DX-004<br/>Tauri runtime E2E WebDriver/tauri-driv"]
  FND-017["FND-017<br/>Cross-platform verification: Windows +"]
  DX-012["DX-012<br/>Live-tenant verification harness scrip"]
  AUTH-002["AUTH-002<br/>Live verification of sign-in/refresh/c"]
  AUTH-005["AUTH-005<br/>Consent  permission diagnostics grante"]
  AUTH-003["AUTH-003<br/>Token-bearing host/audience allow-list"]
  AUTH-007["AUTH-007<br/>Test connection step list discover → t"]
  WIQ-001["WIQ-001<br/>Live Work IQ MCP discovery  tools/list"]
  WIQ-002["WIQ-002<br/>First-class ask playground agent picke"]
  SEC-001["SEC-001<br/>Backend-enforced read-only and approva"]
  WIQ-003["WIQ-003<br/>First-class retrieve playground strate"]
  WIQ-007["WIQ-007<br/>Work IQ Doctor: tenant capability diag"]
  WIQ-008["WIQ-008<br/>Work IQ REST chat playground conversat"]
  TRC-003["TRC-003<br/>Correlation-ID capture request-id, cli"]
  WIQ-009["WIQ-009<br/>Cross-surface comparison lab same inte"]
  A2A-002["A2A-002<br/>A2A task client SendMessage/streaming/"]
  TRC-002["TRC-002<br/>Rust-side wire capture redacted header"]
  MCP-005["MCP-005<br/>Raw protocol inspector JSON-RPC frames"]
  MCP-009["MCP-009<br/>Catalog snapshot  diff across time, te"]
  MCP-014["MCP-014<br/>Tool-definition security lint tool poi"]
  A2A-001["A2A-001<br/>A2A agent card viewer v1.0 supportedIn"]
  A2A-003["A2A-003<br/>Paused-task interactions input-require"]
  GRF-001["GRF-001<br/>Scoped Graph request builder delegated"]
  GRF-002["GRF-002<br/>Per-endpoint Graph permission requirem"]
  RET-002["RET-002<br/>Retrieval runs recorded as traces sani"]
  RET-004["RET-004<br/>Retrieval $batch ≤20 requests and mult"]
  RET-005["RET-005<br/>Query comparison two queries/filters/d"]
  EVL-002["EVL-002<br/>Dataset editor/import/export JSONL, gr"]
  EVL-003["EVL-003<br/>Batch runner with rate-limit awareness"]
  EVL-004["EVL-004<br/>Baseline  regression diff report"]
  COL-004["COL-004<br/>Declarative assertions status, JSONPat"]
  COL-005["COL-005<br/>Collection runner sequence, data-drive"]
  COL-007["COL-007<br/>Headless CLI runner workiq-studio run,"]
  COL-008["COL-008<br/>CI integration GitHub Action, artifact"]
  TRC-006["TRC-006<br/>Redaction v2: allowlist-first exports,"]
  SEC-004["SEC-004<br/>Export review dialog what leaves the m"]
  SEC-005["SEC-005<br/>Tool-definition pinning and change ale"]
  UX-001["UX-001<br/>First-run onboarding checklist registe"]
  DX-005["DX-005<br/>Release automation: tauri-action, nota"]
  FND-002 --> FND-003
  FND-002 --> FND-005
  DX-004 --> FND-017
  DX-012 --> AUTH-002
  AUTH-002 --> AUTH-005
  AUTH-003 --> AUTH-007
  AUTH-002 --> WIQ-001
  AUTH-003 --> WIQ-001
  WIQ-001 --> WIQ-002
  SEC-001 --> WIQ-002
  WIQ-001 --> WIQ-003
  WIQ-001 --> WIQ-007
  AUTH-005 --> WIQ-007
  WIQ-001 --> WIQ-008
  TRC-003 --> WIQ-008
  WIQ-002 --> WIQ-009
  WIQ-008 --> WIQ-009
  A2A-002 --> WIQ-009
  TRC-002 --> MCP-005
  FND-003 --> MCP-009
  MCP-009 --> MCP-014
  AUTH-003 --> A2A-001
  A2A-001 --> A2A-002
  TRC-003 --> A2A-002
  A2A-002 --> A2A-003
  AUTH-003 --> GRF-001
  TRC-003 --> GRF-001
  SEC-001 --> GRF-001
  GRF-001 --> GRF-002
  AUTH-005 --> GRF-002
  FND-003 --> RET-002
  RET-002 --> RET-004
  RET-002 --> RET-005
  FND-003 --> TRC-002
  FND-002 --> EVL-002
  RET-002 --> EVL-002
  EVL-002 --> EVL-003
  RET-004 --> EVL-003
  EVL-003 --> EVL-004
  FND-005 --> COL-004
  COL-004 --> COL-005
  COL-005 --> COL-007
  COL-007 --> COL-008
  TRC-006 --> SEC-004
  MCP-009 --> SEC-005
  AUTH-007 --> UX-001
  DX-004 --> DX-005
  classDef must fill:#fde7e9,stroke:#a4262c;
  classDef should fill:#deecf9,stroke:#0f6cbd;
  classDef could fill:#f3f2f1,stroke:#8a8886;
class FND-002 must
class FND-003 must
class FND-005 must
class DX-004 must
class FND-017 must
class DX-012 must
class AUTH-002 must
class AUTH-005 must
class AUTH-003 must
class AUTH-007 must
class WIQ-001 must
class WIQ-002 should
class SEC-001 must
class WIQ-003 should
class WIQ-007 should
class WIQ-008 should
class TRC-003 should
class WIQ-009 should
class A2A-002 should
class TRC-002 should
class MCP-005 should
class MCP-009 should
class MCP-014 should
class A2A-001 should
class A2A-003 should
class GRF-001 should
class GRF-002 should
class RET-002 must
class RET-004 should
class RET-005 should
class EVL-002 should
class EVL-003 should
class EVL-004 should
class COL-004 should
class COL-005 should
class COL-007 should
class COL-008 should
class TRC-006 must
class SEC-004 should
class SEC-005 should
class UX-001 must
class DX-005 must
```

## 3. Dependency table

| Feature | Release | Depends on |
|---|---|---|
| WIQ-AUTH-002 Live verification of sign-in/refresh/consent against a real tenant | P1 | WIQ-DX-012 (P1) |
| WIQ-AUTH-010 Secure token storage verification on Windows/Linux (Credential Manager, Secret Service) | P1 | WIQ-FND-017 (P1) |
| WIQ-FND-003 Trace/document retention, pagination and bounded hydration | P1 | WIQ-FND-002 (P1) |
| WIQ-FND-004 Corrupt-row tolerant document reads + safe mode | P1 | WIQ-FND-002 (P1) |
| WIQ-FND-017 Cross-platform verification: Windows + Linux builds, runtime smoke | P1 | WIQ-DX-004 (P1) |
| WIQ-RET-003 Live verification of Graph retrieval success path | P1 | WIQ-AUTH-002 (P1) |
| WIQ-SEC-009 Packaged-build WebView hardening verification (CSP enforcement, no `unsafe-eval`, IPC capability audit) | P1 | WIQ-DX-004 (P1) |
| WIQ-SEC-012 Secret scanning + push protection + private vulnerability reporting enabled | P1 | WIQ-DX-001 (P1) |
| WIQ-WIQ-001 Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | P1 | WIQ-AUTH-002 (P1); WIQ-AUTH-003 (P1) |
| WIQ-AUTH-004 Claims challenge / Conditional Access / CAE handling (WWW-Authenticate claims, interaction_required) | P2 | WIQ-AUTH-002 (P1) |
| WIQ-AUTH-005 Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | P2 | WIQ-AUTH-002 (P1) |
| WIQ-AUTH-006 Token claims inspector (decoded, redacted; no raw token by default) | P2 | WIQ-AUTH-002 (P1) |
| WIQ-AUTH-007 “Test connection” step list (discover → token → tools/list → sample read call) | P2 | WIQ-AUTH-003 (P1) |
| WIQ-AUTH-012 Profile model v2: per-profile endpoint bindings, environment links, default surface | P2 | WIQ-FND-005 (P2) |
| WIQ-COL-002 Folders, tags, favorites, duplicate | P2 | WIQ-FND-002 (P1) |
| WIQ-FND-005 Environment profiles & variables ({{tenantId}}, {{endpoint}}) | P2 | WIQ-FND-002 (P1) |
| WIQ-FND-006 Active connection context bar (tenant/account/profile switcher) | P2 | WIQ-AUTH-012 (P2) |
| WIQ-PERF-002 Large-payload & stress benchmarks (16 MB responses, 500+ traces, long SSE) | P2 | WIQ-MCP-018 (P2) |
| WIQ-RET-002 Retrieval runs recorded as traces (sanitized, exportable) | P2 | WIQ-FND-003 (P1) |
| WIQ-RET-015 Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | P2 | WIQ-AUTH-005 (P2) |
| WIQ-SEC-004 Export review dialog (what leaves the machine, redaction report, default-omit bodies) | P2 | WIQ-TRC-006 (P1) |
| WIQ-UX-001 First-run onboarding checklist (register app → consent → test connection → first call) | P2 | WIQ-AUTH-007 (P2); WIQ-AUTH-009 (P2) |
| WIQ-UX-003 Permission-failure panel (required scopes, current consent, corrective actions) | P2 | WIQ-AUTH-005 (P2) |
| WIQ-UX-007 Remove “planned” placeholders from primary navigation; roadmap lives in one place | P2 | WIQ-FND-013 (P1) |
| WIQ-WIQ-011 Preview/GA/tenant-dependent badges from a maintained manifest | P2 | WIQ-FND-013 (P1) |
| WIQ-WIQ-013 Local Work IQ CLI preset (`workiq mcp`) one-click stdio profile | P2 | WIQ-SEC-003 (P1) |
| WIQ-COL-003 Typed saved requests for retrieval, REST, A2A, Graph (not MCP-only) | P3 | WIQ-FND-002 (P1); WIQ-RET-002 (P2) |
| WIQ-DX-008 Sample workspace and example collections (sanitized, synthetic) | P3 | WIQ-COL-002 (P2) |
| WIQ-FND-007 Workspace/project model with git-friendly on-disk format | P3 | WIQ-FND-002 (P1); WIQ-FND-005 (P2) |
| WIQ-FND-008 Full workspace backup / restore / portable snapshot (sanitized) | P3 | WIQ-FND-002 (P1); WIQ-SEC-004 (P2) |
| WIQ-FND-009 Global cross-entity search (traces, requests, tools, docs) | P3 | WIQ-FND-003 (P1) |
| WIQ-MCP-009 Catalog snapshot & diff (across time, tenants, servers) | P3 | WIQ-FND-003 (P1) |
| WIQ-MCP-019 Multiple concurrent connections / tabbed requests | P3 | WIQ-MCP-008 (P3) |
| WIQ-REST-002 Raw-request mode for first-party surfaces (edit body/headers on fixed host allow-list) | P3 | WIQ-AUTH-003 (P1) |
| WIQ-REST-004 Copy as code (curl, .http, TypeScript fetch, Python) with secrets as variables | P3 | WIQ-FND-005 (P2) |
| WIQ-RET-005 Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | P3 | WIQ-RET-002 (P2) |
| WIQ-RET-011 Retrieval report export (MD/HTML, sanitized) | P3 | WIQ-RET-002 (P2); WIQ-SEC-004 (P2) |
| WIQ-SEC-008 Tenant isolation: tag traces/requests with profile+tenant, per-tenant filters, wipe-on-delete | P3 | WIQ-FND-002 (P1) |
| WIQ-UX-002 Request tabs / multi-document workspace | P3 | WIQ-MCP-019 (P3) |
| WIQ-UX-004 Replace JSON textarea with CodeMirror 6 editor (schema completions, diagnostics, folding) | P3 | WIQ-MCP-003 (P3) |
| WIQ-WIQ-002 First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | P3 | WIQ-WIQ-001 (P1); WIQ-SEC-001 (P1) |
| WIQ-WIQ-003 First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | P3 | WIQ-WIQ-001 (P1) |
| WIQ-WIQ-005 Source & citation explorer (provenance of ask/retrieve outputs) | P3 | WIQ-WIQ-003 (P3); WIQ-RET-002 (P2) |
| WIQ-WIQ-006 Query/tool history with re-run and templates | P3 | WIQ-FND-003 (P1) |
| WIQ-WIQ-007 Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | P3 | WIQ-WIQ-001 (P1); WIQ-AUTH-005 (P2) |
| WIQ-WIQ-010 Documented-vs-live contract check (tool names/args drift vs known doc conflicts) | P3 | WIQ-WIQ-001 (P1) |
| WIQ-GRF-004 Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | P4 | WIQ-TRC-003 (P2) |
| WIQ-MCP-005 Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | P4 | WIQ-TRC-002 (P4) |
| WIQ-MCP-014 Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | P4 | WIQ-MCP-009 (P3) |
| WIQ-MCP-015 Structured output validation (outputSchema vs structuredContent) | P4 | WIQ-MCP-003 (P3) |
| WIQ-MCP-016 Request replay from a trace (policy-gated, never automatic) | P4 | WIQ-TRC-001 (Existing (retain)); WIQ-SEC-001 (P1) |
| WIQ-RET-007 Citation/link validation (host consistency, duplicates, label presence) | P4 | WIQ-RET-002 (P2) |
| WIQ-RET-008 Duplicate & stale-content indicators (requested lastModified metadata) | P4 | WIQ-RET-002 (P2) |
| WIQ-RET-010 Source coverage view (resourceType / site / connector distribution) | P4 | WIQ-RET-002 (P2) |
| WIQ-SEC-005 Tool-definition pinning and change alerts | P4 | WIQ-MCP-009 (P3) |
| WIQ-SEC-010 Write-operation preview (“what will change”) with exact JSON payload and tenant-policy hint | P4 | WIQ-SEC-001 (P1) |
| WIQ-TRC-002 Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | P4 | WIQ-FND-003 (P1) |
| WIQ-TRC-004 Trace comparison (diff request/response/spans/policy) | P4 | WIQ-FND-003 (P1) |
| WIQ-TRC-007 Reproducible bug-report bundle (sanitized trace + versions + steps) | P4 | WIQ-TRC-006 (P1); WIQ-FND-012 (P1) |
| WIQ-TRC-009 Write-approval audit log (append-only local record of approvals) | P4 | WIQ-SEC-001 (P1) |
| WIQ-TRC-011 Advanced trace search/filters/saved views | P4 | WIQ-FND-003 (P1) |
| WIQ-UX-006 Virtualized, sortable data tables (traces, hits) with column chooser | P4 | WIQ-FND-003 (P1) |
| WIQ-AUTH-013 Device-code flow (headless CLI runner / CI) | P5 | WIQ-COL-007 (P5) |
| WIQ-COL-004 Declarative assertions (status, JSONPath, schema, latency, source present/absent) | P5 | WIQ-FND-005 (P2) |
| WIQ-COL-005 Collection runner (sequence, data-driven iterations, stop-on-failure) | P5 | WIQ-COL-004 (P5) |
| WIQ-COL-007 Headless CLI runner (`workiq-studio run`, JSON/JUnit output, exit codes) | P5 | WIQ-COL-005 (P5); WIQ-AUTH-013 (P5) |
| WIQ-COL-008 CI integration (GitHub Action, artifacts, regression gate) | P5 | WIQ-COL-007 (P5) |
| WIQ-EVL-002 Dataset editor/import/export (JSONL, ground-truth URLs, tags) | P5 | WIQ-FND-002 (P1); WIQ-RET-002 (P2) |
| WIQ-EVL-003 Batch runner with rate-limit awareness (200/user/hour), cancel/resume | P5 | WIQ-EVL-002 (P5); WIQ-RET-004 (P5) |
| WIQ-EVL-004 Baseline & regression diff report | P5 | WIQ-EVL-003 (P5) |
| WIQ-EVL-005 Evaluation report export (MD/HTML/JSON) | P5 | WIQ-EVL-004 (P5); WIQ-SEC-004 (P2) |
| WIQ-EVL-006 Interchange schema with Copilot RAG Benchmark (dataset + run results) | P5 | WIQ-EVL-002 (P5) |
| WIQ-PERF-003 Opt-in retry/backoff policy for read-only idempotent calls (honour Retry-After, jitter, bounded) | P5 | WIQ-WIQ-012 (P2) |
| WIQ-RET-004 Retrieval $batch (≤20 requests) and multi-query runs | P5 | WIQ-RET-002 (P2) |
| WIQ-TRC-005 OpenTelemetry export (OTLP JSON/file; MCP + GenAI semconv) | P5 | WIQ-TRC-002 (P4) |
| WIQ-TRC-008 Latency percentiles / history charts per tool & surface | P5 | WIQ-FND-003 (P1) |
| WIQ-A2A-001 A2A agent card viewer (v1.0 supportedInterfaces / v0.3 url) | P6 | WIQ-AUTH-003 (P1) |
| WIQ-A2A-002 A2A task client (SendMessage/streaming/GetTask/CancelTask; v1.0 + v0.3 header matrix) | P6 | WIQ-A2A-001 (P6); WIQ-TRC-003 (P2) |
| WIQ-A2A-003 Paused-task interactions (input-required / auth-required, v1.0 only) | P6 | WIQ-A2A-002 (P6) |
| WIQ-A2A-004 A2A event/stream inspector & task timeline | P6 | WIQ-A2A-002 (P6) |
| WIQ-AUTH-011 Generic MCP OAuth discovery (protected-resource metadata, DCR/CIMD) debugger | P6 | WIQ-AUTH-003 (P1) |
| WIQ-COL-006 Request chaining (extract value → variable) | P6 | WIQ-COL-005 (P5) |
| WIQ-COL-010 Interop import/export (Postman v2.1, Bruno, .http) | P6 | WIQ-COL-003 (P3) |
| WIQ-EVL-008 Repeat-run variance / nondeterminism reporting | P6 | WIQ-EVL-003 (P5) |
| WIQ-FND-016 Extension / provider SDK (sandboxed, versioned) | P6 | WIQ-DX-006 (P1); WIQ-FND-007 (P3) |
| WIQ-GRF-001 Scoped Graph request builder (delegated Graph profile; method/url/query/headers/body; v1.0/beta) | P6 | WIQ-AUTH-003 (P1); WIQ-AUTH-012 (P2); WIQ-TRC-003 (P2); WIQ-SEC-001 (P1) |
| WIQ-GRF-002 Per-endpoint Graph permission requirements & consent state | P6 | WIQ-GRF-001 (P6); WIQ-AUTH-005 (P2) |
| WIQ-GRF-003 Paging, delta, $batch viewers | P6 | WIQ-GRF-001 (P6) |
| WIQ-INN-001 Permission dependency graph (scope → surface → tool → Graph path) from manifest | P6 | WIQ-WIQ-011 (P2); WIQ-AUTH-005 (P2) |
| WIQ-INN-002 Retrieval provenance visualization | P6 | WIQ-RET-005 (P3) |
| WIQ-INN-004 API change detection (nightly doc/live-schema diff in CI) | P6 | WIQ-WIQ-010 (P3); WIQ-MCP-009 (P3) |
| WIQ-INN-006 Agent execution visualization (A2A multi-step) | P6 | WIQ-A2A-004 (P6) |
| WIQ-INN-007 Query optimization hints (length, single sentence, filter scoping) | P6 | WIQ-RET-006 (P3) |
| WIQ-INN-008 Automated compatibility matrix (versions × transports × tenants) | P6 | WIQ-COL-005 (P5); WIQ-DX-006 (P1) |
| WIQ-MCP-004 Resources browse/read | P6 | WIQ-MCP-005 (P4) |
| WIQ-MCP-007 tools/list_changed subscription and live catalog refresh | P6 | WIQ-MCP-009 (P3) |
| WIQ-MCP-010 Elicitation / multi-round-trip (`input_required`) support | P6 | WIQ-SEC-001 (P1) |
| WIQ-MCP-011 MCP tasks (async result polling) | P6 | WIQ-MCP-010 (P6) |
| WIQ-MCP-017 Server notifications log (progress, cancelled, logging) | P6 | WIQ-MCP-005 (P4) |
| WIQ-PERF-004 Incremental SSE rendering for REST chatOverStream / A2A streams | P6 | WIQ-WIQ-008 (P6) |
| WIQ-RET-009 Permission-trimming explainer (diff same query across two profiles) | P6 | WIQ-RET-005 (P3); WIQ-FND-006 (P2) |
| WIQ-RET-012 Work IQ `retrieve` vs Graph Retrieval side-by-side | P6 | WIQ-WIQ-003 (P3); WIQ-RET-005 (P3) |
| WIQ-WIQ-004 Path explorer (search_paths → get_schema → fetch composed browser) | P6 | WIQ-WIQ-001 (P1) |
| WIQ-WIQ-008 Work IQ REST chat playground (conversations, chat, chatOverStream SSE) | P6 | WIQ-WIQ-001 (P1); WIQ-TRC-003 (P2) |
| WIQ-WIQ-009 Cross-surface comparison lab (same intent via MCP ask / REST chat / A2A) | P6 | WIQ-WIQ-002 (P3); WIQ-WIQ-008 (P6); WIQ-A2A-002 (P6) |
| WIQ-WIQ-015 Policy-governance read-only viewer (agent/tool policy as returned by Work IQ) | P6 | WIQ-WIQ-001 (P1) |
| WIQ-DX-005 Release automation: tauri-action, notarization, Windows signing, updater keys, provenance | P7 | WIQ-DX-004 (P1); WIQ-SEC-007 (P1) |
| WIQ-DX-010 Changelog/versioning automation (release-please/changesets) + SemVer policy | P7 | WIQ-DX-005 (P7) |
| WIQ-DX-014 Hosted static demo of browser preview (GitHub Pages) | P7 | WIQ-DX-005 (P7) |
| WIQ-FND-014 Auto-update with signature verification and rollback | P7 | WIQ-DX-005 (P7) |
| WIQ-GRF-008 Graph metadata ($metadata) browser | P7 | WIQ-GRF-001 (P6) |
| WIQ-OUT-005 Enterprise deployment (MSI silent install, policy/ADMX presets, feature lock-down) | P7 | WIQ-DX-005 (P7) |
| WIQ-PERF-005 Startup-time and memory budgets in packaged build | P7 | WIQ-DX-004 (P1) |
| WIQ-RET-014 Beta retrieval features (thumbnails, page numbers, SharePoint Embedded) | P7 | WIQ-RET-001 (Existing (retain)) |
| WIQ-SEC-013 Encryption at rest (SQLCipher, key in OS keychain) | P7 | WIQ-AUTH-010 (P1) |
| WIQ-SEC-014 Independent security review / penetration test before 1.0 | P7 | WIQ-SEC-001 (P1); WIQ-SEC-003 (P1); WIQ-AUTH-003 (P1) |

## 4. Root features (no prerequisites)

These can start immediately and in parallel:

| ID | Feature (no prerequisites — can start immediately) | Release | MoSCoW |
|---|---|---|---|
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | P1 | Must |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | P1 | Should |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | P1 | Should |
| WIQ-FND-013 | Feature manifest as single source for Capability map, FEATURES.md and gates | P1 | Should |
| WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | P1 | Must |
| WIQ-MCP-002 | stdio MCP client (no shell, stderr tail, modern + legacy) | P1 | Should |
| WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | P1 | Must |
| WIQ-COL-009 | Import hardening: E2E and fuzz tests for collection import | P1 | Should |
| WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | P1 | Must |
| WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | P1 | Must |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | P1 | Must |
| WIQ-SEC-011 | Release builds: disable production sourcemaps (12.7 MB map for 779 KB bundle) | P1 | Should |
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | P1 | Must |
| WIQ-DX-002 | Prettier normalisation (46 files fail format:check) + gate | P1 | Should |
| WIQ-DX-003 | Fix Rust warnings (12 lib / 10 test), add clippy -D warnings gate | P1 | Should |
| WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | P1 | Must |
| WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | P1 | Must |
| WIQ-DX-007 | Docs-drift gate (test counts, tool counts, file references checked against reality) | P1 | Should |
| WIQ-DX-009 | Move TRIGGER_ERROR/TRIGGER_SLOW test hooks out of production bundle | P1 | Should |
| WIQ-DX-011 | Remove unused mobile icon assets (android/ios) from src-tauri/icons | P1 | Should |
| WIQ-DX-012 | Live-tenant verification harness (scripted checklist → sanitized evidence artifacts) | P1 | Must |
| WIQ-AUTH-008 | AADSTS / Graph / Work IQ error explainer (offline rules → cause → fix) | P2 | Should |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | P2 | Should |
| WIQ-WIQ-012 | Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay) | P2 | Must |
| WIQ-MCP-018 | Large-result handling (virtualized viewer, streaming parse, “download raw”) | P2 | Should |
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | P2 | Should |
| WIQ-MCP-003 | Schema-aware form + JSON editor + bounded validator | P3 | Should |
| WIQ-MCP-008 | Session persistence / auto-reconnect across routes and restarts | P3 | Should |
| WIQ-GRF-005 | Open-in-Graph-Explorer deep link for supported GETs | P3 | Could |
| WIQ-RET-006 | KQL filter builder/validator (documented properties; warn: invalid KQL silently unscoped) | P3 | Should |
| WIQ-SEC-006 | Untrusted-content hardening: bidi/invisible Unicode flags, link sanitization, prompt-injection heuristics label | P3 | Should |
| WIQ-UX-005 | Response viewer v2: search, collapse, JSONPath copy, diff-ready | P3 | Should |
| WIQ-UX-013 | Streaming/skeleton progress UI for long calls (elapsed timer, cancel affordance) | P3 | Should |
| WIQ-DX-013 | Contribution on-ramp: architecture diagrams (mermaid), “good first issue” taxonomy, ADR template | P3 | Could |
| WIQ-MCP-006 | Prompts browse/get | P6 | Could |
| WIQ-MCP-020 | MCP server conformance/health run (integrate official conformance suite) | P6 | Could |
| WIQ-FND-010 | Keyboard shortcut map, discoverable cheat-sheet, rebinding | P7 | Should |
| WIQ-FND-015 | Offline/network status indicator and offline-first error copy | P7 | Could |
| WIQ-AUTH-014 | Multi-account per profile / account chooser | P7 | Could |
| WIQ-UX-008 | Forced-colors/high-contrast pass + WCAG 2.2 target-size audit (24px minimum) | P7 | Should |
| WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | P7 | Must |
| WIQ-UX-010 | Visual-regression snapshots in CI (Playwright screenshots, both themes) | P7 | Should |
| WIQ-UX-011 | Fluent 2 token convergence: audit 7.7k lines custom CSS vs Fluent tokens; remove 38 !important | P7 | Should |
| WIQ-UX-012 | Loading/empty/error state coverage audit per screen | P7 | Should |
| WIQ-UX-015 | i18n readiness (string extraction, locale-aware dates/numbers) | P7 | Could |
| WIQ-UX-016 | Resizable panels layouts + presets (horizontal/vertical/focus mode) | P7 | Could |
| WIQ-UX-017 | Motion & microinteraction guidelines (Fluent motion tokens, reduced-motion) | P7 | Could |
| WIQ-PERF-001 | Bundle budget: split Fluent/vendor chunk (main 779 kB/225 kB gz), CI size gate | P7 | Should |

## 5. What each foundational feature unblocks

| ID | Feature | Needs live-tenant evidence from |
|---|---|---|
| WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | WIQ-DX-012 |
| WIQ-AUTH-004 | Claims challenge / Conditional Access / CAE handling (WWW-Authenticate claims, interaction_required) | WIQ-AUTH-002 |
| WIQ-AUTH-005 | Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | WIQ-AUTH-002 |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | WIQ-AUTH-002 |
| WIQ-WIQ-001 | Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | WIQ-AUTH-002 |
| WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | WIQ-WIQ-001 |
| WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | WIQ-WIQ-001 |
| WIQ-WIQ-004 | Path explorer (search_paths → get_schema → fetch composed browser) | WIQ-WIQ-001 |
| WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | WIQ-WIQ-001 |
| WIQ-WIQ-008 | Work IQ REST chat playground (conversations, chat, chatOverStream SSE) | WIQ-WIQ-001 |
| WIQ-WIQ-010 | Documented-vs-live contract check (tool names/args drift vs known doc conflicts) | WIQ-WIQ-001 |
| WIQ-WIQ-015 | Policy-governance read-only viewer (agent/tool policy as returned by Work IQ) | WIQ-WIQ-001 |
| WIQ-RET-003 | Live verification of Graph retrieval success path | WIQ-AUTH-002 |

## 6. Critical path

**Must-only longest dependency chain:** WIQ-DX-004 (10d) → WIQ-DX-005 (12d) = **22 days**

**Must + Should longest dependency chain:** WIQ-FND-002 (3d) → WIQ-FND-005 (8d) → WIQ-COL-004 (8d) → WIQ-COL-005 (8d) → WIQ-COL-007 (15d) → WIQ-COL-008 (6d) = **48 days**

Calendar critical path is dominated by something the dependency graph cannot show: **access to a licensed Microsoft 365 tenant** (WIQ-AUTH-002, WIQ-WIQ-001, WIQ-RET-003 are blocked on it, and nine P3–P6 features depend on their results). Treat tenant availability as the schedule's real critical resource.

The Must-only chain is short; the longer M+S chain runs through the data model (schema versioning → environments → collections → assertions → runner → CLI). **The true critical path for the product is not in this graph: it is access to a licensed Microsoft 365 tenant** for [WIQ-DX-012](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-001](../product/FEATURE_INVENTORY.md) and [WIQ-RET-003](../product/FEATURE_INVENTORY.md). Everything labelled "works against Microsoft" is gated on it, and engineering cannot compress that wait.

## 7. Parallel tracks

| Track | Scope | Needs from other tracks | Can run alongside |
|---|---|---|---|
| **A — Trust** | [WIQ-SEC-001](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md), [WIQ-SEC-003](../product/FEATURE_INVENTORY.md), [WIQ-TRC-006](../product/FEATURE_INVENTORY.md) | Git history (WIQ-DX-001) | B, C, D |
| **B — Data** | [WIQ-FND-002](../product/FEATURE_INVENTORY.md) → [WIQ-FND-003](../product/FEATURE_INVENTORY.md)/[WIQ-FND-004](../product/FEATURE_INVENTORY.md) → [WIQ-FND-005](../product/FEATURE_INVENTORY.md) | none | A, C, D |
| **C — Proof** | [WIQ-DX-006](../product/FEATURE_INVENTORY.md) mock server, [WIQ-DX-004](../product/FEATURE_INVENTORY.md) runtime E2E, [WIQ-FND-017](../product/FEATURE_INVENTORY.md) cross-platform | A and B land first to be tested; scaffolding can start early | A, B |
| **D — Reality** | [WIQ-DX-012](../product/FEATURE_INVENTORY.md) live harness, [WIQ-AUTH-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-001](../product/FEATURE_INVENTORY.md), [WIQ-RET-003](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-010](../product/FEATURE_INVENTORY.md) | Tenant access (external) | A, B, C |
| **E — Hygiene** | [WIQ-DX-002](../product/FEATURE_INVENTORY.md), [WIQ-DX-003](../product/FEATURE_INVENTORY.md), [WIQ-DX-007](../product/FEATURE_INVENTORY.md), [WIQ-SEC-011](../product/FEATURE_INVENTORY.md), [WIQ-DX-009](../product/FEATURE_INVENTORY.md), [WIQ-DX-011](../product/FEATURE_INVENTORY.md) | none | everything |
| **F — Design system** | [WIQ-UX-011](../product/FEATURE_INVENTORY.md), [WIQ-UX-007](../product/FEATURE_INVENTORY.md), [WIQ-UX-012](../product/FEATURE_INVENTORY.md) | none for token audit | everything except big page refactors |

**Conflict zones (do not run two writers at once):** `mcp/mod.rs` and `mcp/http.rs` (SEC-001, AUTH-003, MCP-005, TRC-002); `storage.rs` and `lib/storage.ts` (FND-002/003/004); `McpPlayground.tsx` (UX-002, UX-004, UX-005, MCP-003); `styles/studio/*` (UX-011 against any page work).

## 8. Sequencing rules

1. History first ([WIQ-DX-001](../product/FEATURE_INVENTORY.md)); nothing else is reviewable without it.
2. Schema versioning ([WIQ-FND-002](../product/FEATURE_INVENTORY.md)) before any new persisted shape.
3. Rust-side authority ([WIQ-SEC-001](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md)) before any new network surface (REST chat, A2A, Graph) so new surfaces inherit it.
4. Mock server ([WIQ-DX-006](../product/FEATURE_INVENTORY.md)) before features whose tests would otherwise need a tenant.
5. Live verification results feed the manifest ([WIQ-FND-013](../product/FEATURE_INVENTORY.md)) before any "supported" claim is added to docs.
6. Crate split ([architecture AW-03](./ARCHITECTURE_REVIEW.md)) before the CLI ([WIQ-COL-007](../product/FEATURE_INVENTORY.md)).
7. Visual-regression baselines ([WIQ-UX-010](../product/FEATURE_INVENTORY.md)) after token convergence, not before.
