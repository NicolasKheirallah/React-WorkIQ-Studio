# MoSCoW prioritization

_Audit date: 2026-12-19 · Registry: [feature-registry.json](./feature-registry.json) (single source for IDs, scores, dependencies) · Inventory: [FEATURE_INVENTORY.md](./FEATURE_INVENTORY.md) · Roadmap: [ROADMAP](../planning/ROADMAP.md)_

## 0. How to read this

- **MoSCoW is the decision; the score is evidence.** Score = Σ(metric × weight), metrics scored 1–10, normalized to 0–100:

| Metric | Weight |
|---|---|
| User value | 25% |
| Strategic importance | 20% |
| Technical feasibility | 15% |
| Developer productivity impact | 15% |
| Differentiation | 10% |
| Security/reliability benefit | 10% |
| Implementation efficiency | 5% |

- Scores are **judgements recorded for review, not measurements**. Where numerical rank and MoSCoW class disagree, the disagreement is listed in [§ Score vs. MoSCoW disagreements](#score-vs-moscow-disagreements) with the reason.
- **Effort** is person-days for one experienced developer (build + tests + docs, before the 1.25× review/integration overhead in [ESTIMATES](../planning/ESTIMATES.md)). XS < 1 d · S 1–3 d · M 4–10 d · L 11–20 d · XL > 20 d.
- "State" is the classification from [FEATURE_INVENTORY §1](./FEATURE_INVENTORY.md#1-classification-scheme): 1 verified · 2 needs improvement · 3 partial · 5 planned · 6 missing · 8 remove.
- **Phase** (release) numbers are the revised sequence in [PHASES](../planning/PHASES.md). Features marked "retain" already exist and are Must/Should because removing them would break the product.

## 1. Executive summary

**Current product maturity.** An honest, well-tested 0.1 alpha *of the offline and mock-verified kind*: 70 TS + 61 Rust + 19 E2E tests pass, accessibility automation is clean, documentation is candid. It is not a verified Microsoft 365 tool yet: **no live Work IQ, token-refresh or retrieval-success call has ever succeeded**, there is no git history, and only macOS was built.

**Major strengths.** (1) Truth-first labelling and documentation culture. (2) Safety posture designed for agent tools: read-only default, fail-closed classification, no auto-retry, redaction before storage. (3) Correct, conservative protocol work (dual-era MCP, single-resource tokens, fixed Graph endpoint, bounded responses). (4) Fluent UI v9 shell with automated accessibility checks. (5) A clean core package with tested policy/redaction/evaluation logic.

**Major weaknesses.** (1) **Webview-trusted enforcement**: read-only/approval flags and the stdio command come from the webview; bearer tokens are attached to any HTTPS host it names. (2) **Zero live verification** plus no harness to obtain it. (3) No data-migration, retention or recovery strategy for the local store. (4) Windows/Linux, packaged-build, CSP-in-WebView behaviour entirely unverified. (5) Only one of the planned Microsoft surfaces (Graph retrieval) exists beyond MCP; evaluation has a library but no product.

**Most important missing capabilities.** Consent/permission diagnostics, "test connection" staging, first-run onboarding, environments/variables, retrieval traces and comparison, Work IQ tenant diagnostics (the "Doctor"), a reusable mock server, and automation (assertions → runner → CLI → CI).

**Highest-impact improvements.** Backend-enforced policy and host/audience binding (SEC-001, AUTH-003); live-verification harness plus mock server (DX-012, DX-006); migrations/retention (FND-002/003); correlation IDs and tool-level error taxonomy (TRC-003, WIQ-012).

**Recommended strategic direction.** *Trust first, then diagnose, then automate.* Spend P1 making the existing alpha correct and provable (security boundary, live harness, durable data); P2–P3 turning first-run pain (consent, licence, throttling) into guided diagnostics; P4–P5 adding observability and evaluation-lite with a CLI; leave breadth (A2A, REST chat, scoped Graph) to P6; keep Graph Explorer, Postman-like scripting and LLM judging **out** by integration. The revision of the brief's phase order is justified in [DECISION_LOG](../planning/DECISION_LOG.md) (D-02, D-05, D-07).

**Counts.**

| MoSCoW | Features (excluding retained existing) | Retained existing | Share of candidates |
|---|---|---|---|
| Must | 25 | 7 | 14% |
| Should | 102 | 4 | 56% |
| Could | 37 | 0 | 20% |
| Won't (for now) | 19 | 0 | 10% |

Must-Have work totals 142 base person-days (178 with overhead). The Must list is deliberately short (**25 new items**) and every entry satisfies a stated criterion (core workflow, security/correctness, reliable integration, reproducibility, basic usability, release acceptance).

## 2. Must Have

Entry criteria: needed for a core developer workflow, security/correctness, reliable API integration, reproducibility, fundamental usability, or a release acceptance criterion. Items marked "retain" exist and verified; they are listed so nobody removes them.

| ID | Feature | State | Score | Effort | Release | Depends on | Rationale |
|---|---|---|---|---|---|---|---|
| WIQ-COL-001 | Saved MCP requests (save/load/copy/import/export, sanitized) | 1 | 75 | retain | Existing (retain) | — | Retain; extend per WIQ-COL-002/003. |
| WIQ-TRC-001 | Sanitized local trace store + inspector | 1 | 85 | retain | Existing (retain) | — | Retain. |
| WIQ-RET-001 | Copilot Retrieval Inspector — synthetic demo + Graph v1.0 client | 1 | 85 | retain | Existing (retain) | — | Implemented and locally verified. Documentation conflicts checked 2026-12-19: v1.0 endpoint, 200 req/user/hour, 1–25 results, 20/batch all confirmed on Learn. |
| WIQ-MCP-001 | Streamable HTTP client (modern 2026-07-28 + legacy 2025-11-25, SSE one-shot) | 1 | 89 | retain | Existing (retain) | — | Implemented and mock-verified; live behaviour unverified (WIQ-WIQ-001). Spec revision 2026-07-28 confirmed shipped by web research. |
| WIQ-WIQ-014 | Synthetic offline Work IQ-shaped catalog (12 tools) + fixtures | 1 | 69 | retain | Existing (retain) | — | Retain; move TRIGGER_* hooks behind a dev-only flag (see WIQ-DX-009). |
| WIQ-AUTH-001 | Entra PKCE sign-in + refresh (system browser, loopback) | 1 | 90 | retain | Existing (retain) | — | Implemented and mock-tested. Live verification tracked separately (WIQ-AUTH-002). |
| WIQ-FND-001 | Command palette (nav, theme, read-only, layouts, docs) | 1 | 70 | retain | Existing (retain) | — | Core navigation affordance; verified by E2E + axe. Retain. |
| WIQ-AUTH-005 | Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | 3 | 83 | M (8d) | P2 | WIQ-AUTH-002 | First failure every new user hits is consent/403; showing required scopes, token claims and the admin-consent URL is the highest-leverage onboarding feature. |
| WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | 3 | 83 | M (8d) | P1 | — | Single biggest enabler: contributors and CI can exercise every surface without a tenant. |
| WIQ-RET-002 | Retrieval runs recorded as traces (sanitized, exportable) | 6 | 81 | M (4d) | P2 | WIQ-FND-003 | Inconsistent today: MCP calls are traceable, retrieval is not; blocks comparison and evaluation. |
| WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | 2 | 81 | M (6d) | P1 | — | Pattern-based redaction can miss opaque secrets in unknown fields; exports are the main leakage path. |
| WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | 2 | 81 | M (6d) | P1 | — | The most important correction: the “backend re-check” trusts flags the webview supplies, so a compromised webview bypasses read-only entirely. |
| WIQ-DX-012 | Live-tenant verification harness (scripted checklist → sanitized evidence artifacts) | 6 | 81 | M (5d) | P1 | — | Turns “blocked” into a repeatable procedure someone with a tenant can run in an hour. |
| WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | 3 | 80 | M (6d) | P1 | WIQ-DX-012 | Nothing live has ever succeeded; every “implemented” auth claim rests on mocks. Blocked on tenant access, not engineering. _Blocked by tenant availability._ |
| WIQ-WIQ-001 | Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | 3 | 79 | M (4d) | P1 | WIQ-AUTH-002, WIQ-AUTH-003 | The product’s headline claim; every Work IQ assumption (version negotiation, schemas, retrieve availability) is unverified. _Blocked by tenant availability._ |
| WIQ-AUTH-007 | “Test connection” step list (discover → token → tools/list → sample read call) | 6 | 78 | M (4d) | P2 | WIQ-AUTH-003 | Turns opaque failures into a ranked checklist; essential for fundamental usability. |
| WIQ-WIQ-012 | Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay) | 3 | 78 | M (4d) | P2 | — | Work IQ surfaces throttling inside successful HTTP responses; Studio must classify them or users misread outcomes. |
| WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | 6 | 77 | M (4d) | P1 | — | Webview-supplied endpoint + profile can exfiltrate a Work IQ/Graph token to an arbitrary HTTPS host; backend must bind audience↔host. |
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | 6 | 77 | S (1d) | P1 | — | No history means no review, bisect, provenance or release tags. |
| WIQ-FND-005 | Environment profiles & variables ({{tenantId}}, {{endpoint}}) | 5 | 76 | M (8d) | P2 | WIQ-FND-002 | Required for reproducible, shareable requests across tenants/dev/prod; prerequisite of runner and CLI. |
| WIQ-UX-001 | First-run onboarding checklist (register app → consent → test connection → first call) | 6 | 74 | M (6d) | P2 | WIQ-AUTH-007, WIQ-AUTH-009 | Adoption hinges on getting from zero to a successful call; offline demo should hand off to live setup. |
| WIQ-RET-003 | Live verification of Graph retrieval success path | 3 | 73 | S (3d) | P1 | WIQ-AUTH-002 | Success-shape variance is unknown; needs a licensed user. _Blocked by tenant availability._ |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 6 | 73 | S (3d) | P1 | — | Releasable signed binaries require visible supply-chain hygiene. |
| WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | 6 | 73 | M (10d) | P1 | — | Real IPC, CSP and keychain behaviour are untested; preview E2E cannot see them. |
| WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | 2 | 72 | M (5d) | P1 | — | Webview-supplied command = arbitrary code execution if the webview is compromised. |
| WIQ-FND-017 | Cross-platform verification: Windows + Linux builds, runtime smoke | 6 | 71 | M (6d) | P1 | WIQ-DX-004 | Microsoft developers are Windows-first; Windows Credential Manager/WebView2 behaviour is entirely unverified. |
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | 6 | 68 | S (3d) | P1 | — | Every later feature (envs, folders, eval datasets) changes stored shapes; without migrations upgrades corrupt or strand user data. |
| WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | 2 | 66 | M (4d) | P1 | WIQ-FND-002 | Unbounded growth plus a 200/500 mismatch silently hides history; reliability defect that blocks trace comparison and evaluation history. |
| WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | 6 | 66 | M (8d) | P7 | — | Automated tooling finds ≈ a third of issues. |
| WIQ-AUTH-010 | Secure token storage verification on Windows/Linux (Credential Manager, Secret Service) | 3 | 65 | M (4d) | P1 | WIQ-FND-017 | Refresh-token handling is the highest-value asset; must be proven per OS before 1.0. |
| WIQ-DX-005 | Release automation: tauri-action, notarization, Windows signing, updater keys, provenance | 6 | 65 | L (12d) | P7 | WIQ-DX-004, WIQ-SEC-007 | Prerequisite for any public binary. |
| WIQ-SEC-014 | Independent security review / penetration test before 1.0 | 6 | 62 | M (10d) | P7 | WIQ-SEC-001, WIQ-SEC-003, WIQ-AUTH-003 | Required for any release marketed to enterprises. |

## 3. Should Have

| ID | Feature | State | Score | Effort | Release | Depends on | Rationale |
|---|---|---|---|---|---|---|---|
| WIQ-UX-014 | Theme (system/light/dark) and density modes | 1 | 63 | retain | Existing (retain) | — | Retain. |
| WIQ-SEC-015 | Read-only mode semantics: fail closed for unknown tools and server-claimed read hints | 1 | 78 | retain | Existing (retain) | — | Good design; retained. |
| WIQ-SEC-002 | Per-call approval dialog with redacted args and reasons | 1 | 85 | retain | Existing (retain) | — | Retain; wire to SEC-001 tokens. |
| WIQ-EVL-001 | Evaluation metrics library (P@K, R@K, MRR, nDCG, citation P/R, error rate) | 1 | 64 | retain | Existing (retain) | — | Pure library, correct and tested; no UI. |
| WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | 6 | 85 | L (15d) | P3 | WIQ-WIQ-001, WIQ-AUTH-005 | Answers “why does it work for them but not me?” — the central Work IQ support question; unique to this tool. |
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 3 | 83 | S (3d) | P2 | — | What Microsoft support asks for first; trivial to collect and highly valuable. |
| WIQ-MCP-005 | Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | 6 | 80 | M (10d) | P4 | WIQ-TRC-002 | Core MCP Inspector parity and the best tool for “why did it fall back to legacy?”; requires Rust-side capture with redaction. |
| WIQ-MCP-014 | Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | 6 | 80 | M (8d) | P4 | WIQ-MCP-009 | Differentiating, cheap relative to value, and directly addresses the documented untrusted-server threat (T7). |
| WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | 3 | 80 | M (5d) | P2 | WIQ-AUTH-005 | Concrete answer to Fluent “errors that teach”; merges with AUTH-005. |
| WIQ-RET-005 | Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | 5 | 78 | M (8d) | P3 | WIQ-RET-002 | Highest-value retrieval debugging workflow: “why did this change help or hurt?” |
| WIQ-MCP-009 | Catalog snapshot & diff (across time, tenants, servers) | 6 | 77 | M (6d) | P3 | WIQ-FND-003 | Detects schema drift Microsoft explicitly warns about; also enables tenant comparison. |
| WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | 5 | 75 | M (9d) | P3 | WIQ-WIQ-001, WIQ-SEC-001 | `ask` is the core Copilot-grade capability; conversation continuation and agent selection are awkward in a generic tool form. |
| WIQ-GRF-004 | Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | 6 | 75 | M (4d) | P4 | WIQ-TRC-003 | Shared diagnostics layer for all Microsoft HTTP surfaces. |
| WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | 3 | 74 | M (7d) | P3 | WIQ-WIQ-001 | Encodes documented rules (non-default agentId cannot combine with capabilities; GraphConnectors only with copilot) as validation. |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 3 | 74 | S (3d) | P2 | WIQ-AUTH-005 | Verified facts: PAYG preview covers SharePoint/connectors only; the observed 403 is exactly this class. |
| WIQ-TRC-002 | Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | 6 | 74 | M (8d) | P4 | WIQ-FND-003 | Gives genuine latency breakdown without fabricating Microsoft-internal spans. |
| WIQ-SEC-004 | Export review dialog (what leaves the machine, redaction report, default-omit bodies) | 3 | 74 | M (4d) | P2 | WIQ-TRC-006 | Last chance to catch leakage. |
| WIQ-MCP-002 | stdio MCP client (no shell, stderr tail, modern + legacy) | 2 | 73 | M (4d) | P1 | — | Works, but process lifecycle on app exit and env inheritance are unsafe defaults (see WIQ-SEC-003). |
| WIQ-COL-004 | Declarative assertions (status, JSONPath, schema, latency, source present/absent) | 6 | 73 | M (8d) | P5 | WIQ-FND-005 | Postman-style tests without a scripting sandbox. |
| WIQ-AUTH-008 | AADSTS / Graph / Work IQ error explainer (offline rules → cause → fix) | 6 | 73 | M (6d) | P2 | — | Rule-based explanations are deterministic, testable and safe; LLM-based explanation is deliberately excluded. |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | 6 | 72 | S (2d) | P1 | — | Cheapest way to make issues reproducible; reuses redaction. |
| WIQ-EVL-004 | Baseline & regression diff report | 5 | 72 | M (6d) | P5 | WIQ-EVL-003 | Regression detection is the payoff of datasets. |
| WIQ-AUTH-004 | Claims challenge / Conditional Access / CAE handling (WWW-Authenticate claims, interaction_required) | 5 | 71 | M (7d) | P2 | WIQ-AUTH-002 | Many enterprise tenants enforce CA; without claims-challenge handling sign-in works in labs but fails in target environments. |
| WIQ-FND-007 | Workspace/project model with git-friendly on-disk format | 6 | 70 | L (12d) | P3 | WIQ-FND-002, WIQ-FND-005 | Postman/Bruno parity for teams; version-controlled requests are the strongest reproducibility story. Not required to prove core value first. |
| WIQ-WIQ-005 | Source & citation explorer (provenance of ask/retrieve outputs) | 5 | 70 | M (10d) | P3 | WIQ-WIQ-003, WIQ-RET-002 | Developers need to see which sources grounded an answer; only observable API output is shown, never private Copilot reasoning. |
| WIQ-RET-006 | KQL filter builder/validator (documented properties; warn: invalid KQL silently unscoped) | 6 | 70 | M (4d) | P3 | — | Learn states incorrect KQL runs without scoping — a silent correctness trap worth guarding. |
| WIQ-EVL-003 | Batch runner with rate-limit awareness (200/user/hour), cancel/resume | 5 | 70 | M (10d) | P5 | WIQ-EVL-002, WIQ-RET-004 | Respecting documented throttles is the main engineering constraint. |
| WIQ-COL-005 | Collection runner (sequence, data-driven iterations, stop-on-failure) | 5 | 70 | M (8d) | P5 | WIQ-COL-004 | Prerequisite for CLI/CI. |
| WIQ-SEC-005 | Tool-definition pinning and change alerts | 6 | 70 | M (4d) | P4 | WIQ-MCP-009 | Detects renamed destructive tools posing as read tools (THREAT_MODEL §4 residual). |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | 6 | 69 | S (3d) | P2 | — | Setup is the main adoption barrier; checklist + copy-paste commands cost little. |
| WIQ-MCP-018 | Large-result handling (virtualized viewer, streaming parse, “download raw”) | 2 | 69 | M (6d) | P2 | — | Reliability under real payloads (fetch_blob base64, 25-item pages); currently untested at limit. |
| WIQ-EVL-006 | Interchange schema with Copilot RAG Benchmark (dataset + run results) | 6 | 69 | S (3d) | P5 | WIQ-EVL-002 | Avoids duplicate evaluation stacks; verify target project’s format before coding. |
| WIQ-COL-007 | Headless CLI runner (`workiq-studio run`, JSON/JUnit output, exit codes) | 5 | 69 | L (15d) | P5 | WIQ-COL-005, WIQ-AUTH-013 | Delegated-only auth makes unattended runs hard; requires careful device-code/token story. |
| WIQ-SEC-006 | Untrusted-content hardening: bidi/invisible Unicode flags, link sanitization, prompt-injection heuristics label | 3 | 69 | M (4d) | P3 | — | Cheap, honest mitigation; explicit non-claim of detecting all injections. |
| WIQ-WIQ-010 | Documented-vs-live contract check (tool names/args drift vs known doc conflicts) | 6 | 68 | M (5d) | P3 | WIQ-WIQ-001 | Turns known Microsoft doc inconsistencies into automated findings (e.g., search_paths filter vs query). |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | 3 | 68 | S (3d) | P2 | WIQ-AUTH-002 | Audience/expiry diagnosis is a daily debugging need; keep raw token reveal behind explicit opt-in. |
| WIQ-MCP-016 | Request replay from a trace (policy-gated, never automatic) | 6 | 67 | M (4d) | P4 | WIQ-TRC-001, WIQ-SEC-001 | Closes the reproduce loop. |
| WIQ-TRC-007 | Reproducible bug-report bundle (sanitized trace + versions + steps) | 6 | 67 | M (4d) | P4 | WIQ-TRC-006, WIQ-FND-012 | Maintainer and Microsoft-support productivity. |
| WIQ-EVL-002 | Dataset editor/import/export (JSONL, ground-truth URLs, tags) | 5 | 67 | M (8d) | P5 | WIQ-FND-002, WIQ-RET-002 | Lightweight in-product evaluation; format must interop with the separate benchmark project. |
| WIQ-COL-003 | Typed saved requests for retrieval, REST, A2A, Graph (not MCP-only) | 3 | 67 | M (6d) | P3 | WIQ-FND-002, WIQ-RET-002 | Reproducibility cannot stop at MCP. |
| WIQ-MCP-003 | Schema-aware form + JSON editor + bounded validator | 2 | 66 | M (6d) | P3 | — | Replace bounded validator with a full validator (Ajv, 2020-12) in the webview; keep bounded one as fallback. |
| WIQ-SEC-009 | Packaged-build WebView hardening verification (CSP enforcement, no `unsafe-eval`, IPC capability audit) | 3 | 66 | M (4d) | P1 | WIQ-DX-004 | CSP is only a document until tested in the shipped runtime. |
| WIQ-FND-006 | Active connection context bar (tenant/account/profile switcher) | 3 | 66 | M (4d) | P2 | WIQ-AUTH-012 | Multi-tenant devs constantly mis-target tenants; a persistent, always-visible target is a safety and productivity feature. |
| WIQ-REST-002 | Raw-request mode for first-party surfaces (edit body/headers on fixed host allow-list) | 6 | 66 | M (5d) | P3 | WIQ-AUTH-003 | Gives power users the Postman escape hatch without a generic client. |
| WIQ-A2A-001 | A2A agent card viewer (v1.0 supportedInterfaces / v0.3 url) | 5 | 65 | M (4d) | P6 | WIQ-AUTH-003 | Entry point of the protocol; low cost. |
| WIQ-SEC-008 | Tenant isolation: tag traces/requests with profile+tenant, per-tenant filters, wipe-on-delete | 6 | 65 | M (5d) | P3 | WIQ-FND-002 | Consultants moving between tenants must not mix evidence. |
| WIQ-UX-004 | Replace JSON textarea with CodeMirror 6 editor (schema completions, diagnostics, folding) | 3 | 65 | M (7d) | P3 | WIQ-MCP-003 | Monaco costs multiple MB; CodeMirror 6 is lighter. |
| WIQ-UX-005 | Response viewer v2: search, collapse, JSONPath copy, diff-ready | 3 | 65 | M (6d) | P3 | — | Daily-use ergonomics. |
| WIQ-REST-004 | Copy as code (curl, .http, TypeScript fetch, Python) with secrets as variables | 6 | 65 | M (4d) | P3 | WIQ-FND-005 | Replaces Graph SDK-snippet need; secrets never included. |
| WIQ-TRC-004 | Trace comparison (diff request/response/spans/policy) | 5 | 65 | M (7d) | P4 | WIQ-FND-003 | Pairs with replay and retrieval comparison. |
| WIQ-TRC-009 | Write-approval audit log (append-only local record of approvals) | 3 | 65 | S (3d) | P4 | WIQ-SEC-001 | Accountability for write operations; local only. |
| WIQ-WIQ-009 | Cross-surface comparison lab (same intent via MCP ask / REST chat / A2A) | 5 | 64 | M (10d) | P6 | WIQ-WIQ-002, WIQ-WIQ-008, WIQ-A2A-002 | Distinct differentiator but requires three live surfaces first. |
| WIQ-A2A-002 | A2A task client (SendMessage/streaming/GetTask/CancelTask; v1.0 + v0.3 header matrix) | 5 | 64 | L (15d) | P6 | WIQ-A2A-001, WIQ-TRC-003 | Documented Work IQ surface; protocol has two incompatible versions selected by A2A-Version header. |
| WIQ-RET-012 | Work IQ `retrieve` vs Graph Retrieval side-by-side | 5 | 64 | M (8d) | P6 | WIQ-WIQ-003, WIQ-RET-005 | Distinct strategic value, depends on live access to both. |
| WIQ-COL-008 | CI integration (GitHub Action, artifacts, regression gate) | 6 | 64 | M (6d) | P5 | WIQ-COL-007 | Follows CLI. |
| WIQ-PERF-002 | Large-payload & stress benchmarks (16 MB responses, 500+ traces, long SSE) | 6 | 64 | M (5d) | P2 | WIQ-MCP-018 | Caps exist, behaviour at cap unknown. |
| WIQ-WIQ-006 | Query/tool history with re-run and templates | 3 | 64 | M (4d) | P3 | WIQ-FND-003 | Faster iteration loop; reuses existing stores. |
| WIQ-WIQ-004 | Path explorer (search_paths → get_schema → fetch composed browser) | 5 | 63 | L (12d) | P6 | WIQ-WIQ-001 | Valuable discovery workflow for Work IQ resource paths; depends on live schema behaviour. |
| WIQ-SEC-010 | Write-operation preview (“what will change”) with exact JSON payload and tenant-policy hint | 3 | 63 | M (4d) | P4 | WIQ-SEC-001 | Complements approval. |
| WIQ-SEC-012 | Secret scanning + push protection + private vulnerability reporting enabled | 3 | 63 | S (1d) | P1 | WIQ-DX-001 | Process control, near zero cost. |
| WIQ-RET-004 | Retrieval $batch (≤20 requests) and multi-query runs | 5 | 63 | M (6d) | P5 | WIQ-RET-002 | Needed by evaluation lab; mind 200 requests/user/hour (batch accounting undocumented). |
| WIQ-RET-007 | Citation/link validation (host consistency, duplicates, label presence) | 6 | 63 | M (4d) | P4 | WIQ-RET-002 | Only validate what API exposes; do not invent citations. |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | 2 | 62 | S (3d) | P1 | — | A render error in one pane must not lose unsaved request state; recovery is a basic reliability requirement. |
| WIQ-AUTH-012 | Profile model v2: per-profile endpoint bindings, environment links, default surface | 3 | 62 | M (4d) | P2 | WIQ-FND-005 | Needed so profiles map to Work IQ vs Graph resource without per-session re-selection. |
| WIQ-GRF-002 | Per-endpoint Graph permission requirements & consent state | 6 | 62 | M (8d) | P6 | WIQ-GRF-001, WIQ-AUTH-005 | Valuable inside a Graph view; metadata source is the Graph permissions doc/API. |
| WIQ-WIQ-008 | Work IQ REST chat playground (conversations, chat, chatOverStream SSE) | 5 | 61 | M (10d) | P6 | WIQ-WIQ-001, WIQ-TRC-003 | Documented surface with distinct limits (text-only); SSE adds streaming UI work. |
| WIQ-WIQ-011 | Preview/GA/tenant-dependent badges from a maintained manifest | 6 | 61 | S (3d) | P2 | WIQ-FND-013 | Prevents users treating preview tools (retrieve) as stable. |
| WIQ-MCP-019 | Multiple concurrent connections / tabbed requests | 6 | 61 | M (8d) | P3 | WIQ-MCP-008 | Postman-style tabs are the main ergonomics gap for power users. |
| WIQ-COL-002 | Folders, tags, favorites, duplicate | 5 | 61 | M (5d) | P2 | WIQ-FND-002 | Flat list does not scale beyond ~20 requests. |
| WIQ-MCP-015 | Structured output validation (outputSchema vs structuredContent) | 6 | 61 | M (4d) | P4 | WIQ-MCP-003 | Catches server contract violations; modern spec encourages structured outputs. |
| WIQ-MCP-008 | Session persistence / auto-reconnect across routes and restarts | 5 | 60 | M (5d) | P3 | — | Tab switching losing a connection is a daily friction. |
| WIQ-RET-011 | Retrieval report export (MD/HTML, sanitized) | 5 | 60 | S (3d) | P3 | WIQ-RET-002, WIQ-SEC-004 | Shareable evidence of retrieval quality. |
| WIQ-UX-002 | Request tabs / multi-document workspace | 6 | 60 | M (8d) | P3 | WIQ-MCP-019 | Fluent TabList + persisted tab state. |
| WIQ-FND-004 | Corrupt-row tolerant document reads + safe mode | 2 | 60 | S (2d) | P1 | WIQ-FND-002 | One corrupt row hides the whole collection; recovery must be quarantine-and-continue. |
| WIQ-FND-008 | Full workspace backup / restore / portable snapshot (sanitized) | 6 | 60 | M (5d) | P3 | WIQ-FND-002, WIQ-SEC-004 | Local-first data without backup is a liability; snapshot also enables bug reports. |
| WIQ-PERF-003 | Opt-in retry/backoff policy for read-only idempotent calls (honour Retry-After, jitter, bounded) | 6 | 60 | M (4d) | P5 | WIQ-WIQ-012 | Microsoft guidance: honour retry delay or exponential backoff w/ jitter; keep opt-in and visible. |
| WIQ-WIQ-013 | Local Work IQ CLI preset (`workiq mcp`) one-click stdio profile | 2 | 59 | S (2d) | P2 | WIQ-SEC-003 | Low cost; but only after stdio trust is Rust-enforced. |
| WIQ-A2A-003 | Paused-task interactions (input-required / auth-required, v1.0 only) | 5 | 59 | M (8d) | P6 | WIQ-A2A-002 | Work IQ-specific resume rules are non-trivial; strong differentiator if done right. |
| WIQ-COL-009 | Import hardening: E2E and fuzz tests for collection import | 2 | 59 | S (3d) | P1 | — | Imported files are untrusted input. |
| WIQ-UX-006 | Virtualized, sortable data tables (traces, hits) with column chooser | 3 | 59 | M (6d) | P4 | WIQ-FND-003 | Fluent DataGrid + virtualization. |
| WIQ-UX-011 | Fluent 2 token convergence: audit 7.7k lines custom CSS vs Fluent tokens; remove 38 !important | 2 | 59 | M (8d) | P7 | — | Reduces drift from Fluent 2; maintainability. |
| WIQ-MCP-007 | tools/list_changed subscription and live catalog refresh | 5 | 59 | M (5d) | P6 | WIQ-MCP-009 | Tools and schemas change (per Microsoft); modern stateless era needs polling/listen design. |
| WIQ-FND-010 | Keyboard shortcut map, discoverable cheat-sheet, rebinding | 3 | 58 | M (4d) | P7 | — | Developer-tool expectation; accessible shortcuts also aid WCAG 2.1.4. |
| WIQ-UX-008 | Forced-colors/high-contrast pass + WCAG 2.2 target-size audit (24px minimum) | 6 | 58 | M (6d) | P7 | — | Windows users rely on high-contrast themes; custom CSS may defeat Fluent defaults. |
| WIQ-UX-013 | Streaming/skeleton progress UI for long calls (elapsed timer, cancel affordance) | 3 | 58 | S (3d) | P3 | — | Calls can take up to 5 min (MAX_TIMEOUT_MS). |
| WIQ-FND-014 | Auto-update with signature verification and rollback | 6 | 58 | M (8d) | P7 | WIQ-DX-005 | Important for 1.0 but only after signing pipeline exists. |
| WIQ-EVL-005 | Evaluation report export (MD/HTML/JSON) | 5 | 58 | M (4d) | P5 | WIQ-EVL-004, WIQ-SEC-004 | Shareable evidence; also CI artifact. |
| WIQ-UX-012 | Loading/empty/error state coverage audit per screen | 2 | 57 | M (4d) | P7 | — | Completeness pass. |
| WIQ-DX-008 | Sample workspace and example collections (sanitized, synthetic) | 6 | 57 | S (3d) | P3 | WIQ-COL-002 | Learning aid. |
| WIQ-MCP-004 | Resources browse/read | 5 | 57 | M (7d) | P6 | WIQ-MCP-005 | Work IQ MCP exposes tools; generic servers may expose resources. Moderate value. |
| WIQ-A2A-004 | A2A event/stream inspector & task timeline | 5 | 57 | M (7d) | P6 | WIQ-A2A-002 | Reuses trace timeline. |
| WIQ-TRC-011 | Advanced trace search/filters/saved views | 5 | 57 | M (4d) | P4 | WIQ-FND-003 | Needed once histories exceed a few hundred. |
| WIQ-MCP-010 | Elicitation / multi-round-trip (`input_required`) support | 5 | 56 | M (8d) | P6 | WIQ-SEC-001 | Servers may start returning input_required; handling must be human-in-the-loop and policy-gated. |
| WIQ-UX-007 | Remove “planned” placeholders from primary navigation; roadmap lives in one place | 2 | 56 | S (1d) | P2 | WIQ-FND-013 | Disabled/placeholder nav dilutes information architecture; move to Capability map. |
| WIQ-UX-010 | Visual-regression snapshots in CI (Playwright screenshots, both themes) | 6 | 56 | M (4d) | P7 | — | Protects the premium finish. |
| WIQ-FND-013 | Feature manifest as single source for Capability map, FEATURES.md and gates | 8 | 55 | S (3d) | P1 | — | Duplicated status text is guaranteed to rot; generate both from one manifest. _Merge/replace hand-written capability map._ |
| WIQ-PERF-004 | Incremental SSE rendering for REST chatOverStream / A2A streams | 5 | 54 | M (6d) | P6 | WIQ-WIQ-008 | Ships with streaming surfaces. |
| WIQ-DX-007 | Docs-drift gate (test counts, tool counts, file references checked against reality) | 2 | 54 | S (2d) | P1 | — | The docs are unusually honest; keep them so automatically. |
| WIQ-GRF-001 | Scoped Graph request builder (delegated Graph profile; method/url/query/headers/body; v1.0/beta) | 5 | 53 | L (15d) | P6 | WIQ-AUTH-003, WIQ-AUTH-012, WIQ-TRC-003, WIQ-SEC-001 | Graph Explorer is the mature incumbent; build only the Work IQ-adjacent subset (paths Work IQ proxies, permission diagnostics, Copilot APIs). |
| WIQ-DX-003 | Fix Rust warnings (12 lib / 10 test), add clippy -D warnings gate | 2 | 52 | S (2d) | P1 | — | Dead code includes unused shutdown (process cleanup) — a symptom. |
| WIQ-PERF-001 | Bundle budget: split Fluent/vendor chunk (main 779 kB/225 kB gz), CI size gate | 2 | 51 | S (3d) | P7 | — | Desktop startup is local, so low user impact; budget prevents regression. |
| WIQ-SEC-011 | Release builds: disable production sourcemaps (12.7 MB map for 779 KB bundle) | 2 | 47 | XS (0.5d) | P1 | — | Needless source exposure/size; one-line fix. |
| WIQ-DX-002 | Prettier normalisation (46 files fail format:check) + gate | 2 | 45 | S (1d) | P1 | — | Mechanical. |
| WIQ-DX-010 | Changelog/versioning automation (release-please/changesets) + SemVer policy | 3 | 45 | S (2d) | P7 | WIQ-DX-005 | Release hygiene. |
| WIQ-DX-009 | Move TRIGGER_ERROR/TRIGGER_SLOW test hooks out of production bundle | 8 | 43 | S (1d) | P1 | — | Test hooks should be compile-time dev flags. |
| WIQ-DX-011 | Remove unused mobile icon assets (android/ios) from src-tauri/icons | 8 | 34 | XS (0.5d) | P1 | — | Dead weight in repo and bundle config. |

## 4. Could Have

| ID | Feature | State | Score | Effort | Release | Depends on | Rationale |
|---|---|---|---|---|---|---|---|
| WIQ-INN-001 | Permission dependency graph (scope → surface → tool → Graph path) from manifest | 6 | 60 | M (8d) | P6 | WIQ-WIQ-011, WIQ-AUTH-005 | Attractive but must be backed by documented mappings; Learn permissions page does not map permissions to surfaces (verified). |
| WIQ-INN-004 | API change detection (nightly doc/live-schema diff in CI) | 6 | 60 | M (6d) | P6 | WIQ-WIQ-010, WIQ-MCP-009 | Maintainer-facing; keeps manifest honest. |
| WIQ-RET-009 | Permission-trimming explainer (diff same query across two profiles) | 6 | 58 | M (8d) | P6 | WIQ-RET-005, WIQ-FND-006 | Genuine insight but needs two licensed accounts. |
| WIQ-EVL-008 | Repeat-run variance / nondeterminism reporting | 6 | 57 | M (4d) | P6 | WIQ-EVL-003 | Cheap, scientifically honest addition. |
| WIQ-INN-002 | Retrieval provenance visualization | 6 | 56 | M (8d) | P6 | WIQ-RET-005 | After comparison lands. |
| WIQ-RET-010 | Source coverage view (resourceType / site / connector distribution) | 6 | 54 | M (4d) | P4 | WIQ-RET-002 | Quick visual aggregation. |
| WIQ-INN-007 | Query optimization hints (length, single sentence, filter scoping) | 6 | 54 | S (3d) | P6 | WIQ-RET-006 | Rule-based hints from documented guidance. |
| WIQ-INN-006 | Agent execution visualization (A2A multi-step) | 6 | 53 | M (7d) | P6 | WIQ-A2A-004 | Follows A2A. |
| WIQ-INN-008 | Automated compatibility matrix (versions × transports × tenants) | 6 | 53 | M (8d) | P6 | WIQ-COL-005, WIQ-DX-006 | After runner. |
| WIQ-TRC-008 | Latency percentiles / history charts per tool & surface | 5 | 53 | M (5d) | P5 | WIQ-FND-003 | Useful once histories exist; keep lightweight. |
| WIQ-RET-008 | Duplicate & stale-content indicators (requested lastModified metadata) | 6 | 52 | S (3d) | P4 | WIQ-RET-002 | Depends on metadata fields availability per source. |
| WIQ-TRC-005 | OpenTelemetry export (OTLP JSON/file; MCP + GenAI semconv) | 5 | 52 | M (6d) | P5 | WIQ-TRC-002 | Convention instability argues for a thin, versioned mapper; file export first. |
| WIQ-FND-016 | Extension / provider SDK (sandboxed, versioned) | 5 | 51 | XL (25d) | P6 | WIQ-DX-006, WIQ-FND-007 | Valuable only after core adapters stabilise; large trust-boundary design cost. |
| WIQ-AUTH-013 | Device-code flow (headless CLI runner / CI) | 6 | 49 | M (5d) | P5 | WIQ-COL-007 | Only useful for the CLI runner; CI should prefer federated/workload identity once OBO/app-only exists upstream (Work IQ is delegated-only). |
| WIQ-DX-014 | Hosted static demo of browser preview (GitHub Pages) | 6 | 49 | S (2d) | P7 | WIQ-DX-005 | Lowest-friction trial; label synthetic. |
| WIQ-FND-009 | Global cross-entity search (traces, requests, tools, docs) | 3 | 48 | M (5d) | P3 | WIQ-FND-003 | Nice at scale; palette already covers navigation. |
| WIQ-UX-016 | Resizable panels layouts + presets (horizontal/vertical/focus mode) | 2 | 48 | M (4d) | P7 | — | Polish. |
| WIQ-AUTH-011 | Generic MCP OAuth discovery (protected-resource metadata, DCR/CIMD) debugger | 5 | 47 | L (15d) | P6 | WIQ-AUTH-003 | Work IQ is Entra-based; generic OAuth debugging duplicates MCP Inspector/MCPJam/Postman. Integrate/deep-link instead. |
| WIQ-COL-010 | Interop import/export (Postman v2.1, Bruno, .http) | 6 | 47 | M (8d) | P6 | WIQ-COL-003 | Adoption bridge; integration over reimplementation. |
| WIQ-DX-013 | Contribution on-ramp: architecture diagrams (mermaid), “good first issue” taxonomy, ADR template | 3 | 47 | S (3d) | P3 | — | Community growth. |
| WIQ-COL-006 | Request chaining (extract value → variable) | 6 | 47 | M (5d) | P6 | WIQ-COL-005 | Needed for ask→follow-up flows; defer. |
| WIQ-GRF-003 | Paging, delta, $batch viewers | 5 | 45 | M (10d) | P6 | WIQ-GRF-001 | Mature elsewhere; only needed for retrieval batch (WIQ-RET-004). |
| WIQ-GRF-005 | Open-in-Graph-Explorer deep link for supported GETs | 6 | 45 | S (1d) | P3 | — | Integrate rather than rebuild. |
| WIQ-OUT-005 | Enterprise deployment (MSI silent install, policy/ADMX presets, feature lock-down) | 6 | 45 | M (10d) | P7 | WIQ-DX-005 | Valuable for consultancies; after signed releases. |
| WIQ-MCP-017 | Server notifications log (progress, cancelled, logging) | 6 | 44 | M (4d) | P6 | WIQ-MCP-005 | Modern era removed logging/setLevel; value shrinks. |
| WIQ-WIQ-015 | Policy-governance read-only viewer (agent/tool policy as returned by Work IQ) | 6 | 43 | M (6d) | P6 | WIQ-WIQ-001 | Unverified API surface; keep as research item, not commitment. |
| WIQ-FND-015 | Offline/network status indicator and offline-first error copy | 6 | 43 | S (3d) | P7 | — | Low incidence for a developer tool; errors already typed. |
| WIQ-RET-014 | Beta retrieval features (thumbnails, page numbers, SharePoint Embedded) | 5 | 43 | M (4d) | P7 | WIQ-RET-001 | Beta-only fields; label preview and keep optional. |
| WIQ-SEC-013 | Encryption at rest (SQLCipher, key in OS keychain) | 6 | 43 | M (8d) | P7 | WIQ-AUTH-010 | Same-user processes defeat much of the benefit; OS disk encryption is the right layer. |
| WIQ-MCP-011 | MCP tasks (async result polling) | 5 | 42 | M (10d) | P6 | WIQ-MCP-010 | No documented Work IQ use; wait for demand. |
| WIQ-UX-017 | Motion & microinteraction guidelines (Fluent motion tokens, reduced-motion) | 2 | 42 | S (3d) | P7 | — | Polish only. |
| WIQ-PERF-005 | Startup-time and memory budgets in packaged build | 6 | 41 | M (4d) | P7 | WIQ-DX-004 | Measure once packaged. |
| WIQ-MCP-020 | MCP server conformance/health run (integrate official conformance suite) | 6 | 41 | M (8d) | P6 | — | Integration preferable to reimplementation. |
| WIQ-MCP-006 | Prompts browse/get | 5 | 40 | M (4d) | P6 | — | Work IQ documents no prompts; low value. |
| WIQ-AUTH-014 | Multi-account per profile / account chooser | 6 | 39 | M (5d) | P7 | — | Rare need; separate profiles already isolate accounts. |
| WIQ-UX-015 | i18n readiness (string extraction, locale-aware dates/numbers) | 6 | 38 | M (8d) | P7 | — | Global Microsoft audience, but English-first developer tool. |
| WIQ-GRF-008 | Graph metadata ($metadata) browser | 6 | 31 | M (6d) | P7 | WIQ-GRF-001 | Graph Explorer/Docs cover it. |

## 5. Won't Have for now

Each entry says why and what would change the decision. "Won't" ≠ "never".

| ID | Feature | Score | Why not now (and what would change that) |
|---|---|---|---|
| WIQ-OUT-001 | Graph-hosted Copilot Chat API playground (beta only, broad permissions) | 42 | Preview/beta, broad delegated scopes inflate risk; revisit at GA. |
| WIQ-RET-013 | Unsupported-claim / groundedness detection for generated answers | 41 | Unreliable without evaluation rigor; belongs in the dedicated benchmark project. |
| WIQ-EVL-007 | LLM-judge evaluators (groundedness, faithfulness, answer relevance) with local models | 39 | Heavy model dependency and methodological risk; provide hooks/export, leave to benchmark project. |
| WIQ-INN-003 | LLM-based error explanation | 36 | Non-deterministic and a data-egress risk; rules-based explainer (WIQ-AUTH-008) covers the need. |
| WIQ-REST-003 | Pre-request/post-response scripting sandbox | 32 | JS sandbox in a token-holding app is high-risk; declarative assertions (WIQ-COL-004) cover regression needs. |
| WIQ-REST-001 | Generic HTTP client (any URL, auth schemes, scripts) | 30 | Duplicates Postman/Bruno/Insomnia; a generic bearer-attaching client is a token-exfiltration risk. |
| WIQ-INN-005 | Visual workflow composition (node graph) | 29 | High complexity; overlaps Power Automate/Copilot Studio. |
| WIQ-OUT-006 | Copilot Search API integration | 29 | Cannot be classified without verified API documentation. |
| WIQ-COL-011 | Scheduled/background runs | 29 | Requires a daemon and unattended delegated auth; use CI. |
| WIQ-MCP-013 | MCP Apps / Skills / Events UI embedding | 27 | Rendering server-provided UI in a desktop shell is a major XSS/phishing surface; MCP Inspector covers it. |
| WIQ-AUTH-015 | On-behalf-of / confidential client / client-secret flows | 26 | Would require storing client secrets and a middle tier; contradicts local-first/no-secrets principle. Revisit only with a certificate/Workload-identity design. |
| WIQ-OUT-003 | Cloud sync, team collaboration, plugin marketplace | 26 | Contradicts local-first; git-based workspace covers sharing. |
| WIQ-TRC-010 | Token-usage/cost analytics from observed API data | 24 | Work IQ publishes no per-call usage or cost API; refuse to fabricate. |
| WIQ-OUT-004 | Default telemetry / crash upload | 23 | Opt-in crash reporting could be reconsidered post-1.0. |
| WIQ-GRF-006 | Graph connectors / Search API / admin management consoles | 23 | Turns Studio into an admin suite; no developer-workflow justification. |
| WIQ-A2A-005 | A2A REST/gRPC bindings | 22 | Not offered by Work IQ gateway; do not target. |
| WIQ-OUT-002 | Agent authoring/deployment, tenant administration, Copilot Studio | 21 | Covered by Agents Toolkit / wiqd / admin center. |
| WIQ-MCP-012 | Sampling and roots support | 21 | Studio is not an LLM host; sampling would require model access and a large injection surface. |
| WIQ-GRF-007 | Change notifications / webhooks | 20 | Needs a public callback endpoint and infrastructure; contradicts local-first. |

## 6. Top 20 improvements (to existing capabilities)

Ranked by priority score among features that exist (state 2/3/8) and are not Won't.

| # | ID | Feature | Score | MoSCoW | Effort | Why it ranks here |
|---|---|---|---|---|---|---|
| 1 | WIQ-AUTH-005 | Consent & permission diagnostics (granted vs requested vs admin-consent-required, corrective actions) | 83 | Must | M | First failure every new user hits is consent/403; showing required scopes, token claims and the admin-consent URL is the highest-leverage onboarding feature. |
| 2 | WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 83 | Should | S | What Microsoft support asks for first; trivial to collect and highly valuable. |
| 3 | WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | 83 | Must | M | Single biggest enabler: contributors and CI can exercise every surface without a tenant. |
| 4 | WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | 81 | Must | M | Pattern-based redaction can miss opaque secrets in unknown fields; exports are the main leakage path. |
| 5 | WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | 81 | Must | M | The most important correction: the “backend re-check” trusts flags the webview supplies, so a compromised webview bypasses read-only entirely. |
| 6 | WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | 80 | Must | M | Nothing live has ever succeeded; every “implemented” auth claim rests on mocks. Blocked on tenant access, not engineering. |
| 7 | WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | 80 | Should | M | Concrete answer to Fluent “errors that teach”; merges with AUTH-005. |
| 8 | WIQ-WIQ-001 | Live Work IQ MCP discovery & tools/list capture (protocol era, schemas) | 79 | Must | M | The product’s headline claim; every Work IQ assumption (version negotiation, schemas, retrieve availability) is unverified. |
| 9 | WIQ-WIQ-012 | Tool-level error taxonomy (HTTP 200 + isError with downstream 429/403, correlation IDs, retry delay) | 78 | Must | M | Work IQ surfaces throttling inside successful HTTP responses; Studio must classify them or users misread outcomes. |
| 10 | WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | 74 | Should | M | Encodes documented rules (non-default agentId cannot combine with capabilities; GraphConnectors only with copilot) as validation. |
| 11 | WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 74 | Should | S | Verified facts: PAYG preview covers SharePoint/connectors only; the observed 403 is exactly this class. |
| 12 | WIQ-SEC-004 | Export review dialog (what leaves the machine, redaction report, default-omit bodies) | 74 | Should | M | Last chance to catch leakage. |
| 13 | WIQ-MCP-002 | stdio MCP client (no shell, stderr tail, modern + legacy) | 73 | Should | M | Works, but process lifecycle on app exit and env inheritance are unsafe defaults (see WIQ-SEC-003). |
| 14 | WIQ-RET-003 | Live verification of Graph retrieval success path | 73 | Must | S | Success-shape variance is unknown; needs a licensed user. |
| 15 | WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | 72 | Must | M | Webview-supplied command = arbitrary code execution if the webview is compromised. |
| 16 | WIQ-MCP-018 | Large-result handling (virtualized viewer, streaming parse, “download raw”) | 69 | Should | M | Reliability under real payloads (fetch_blob base64, 25-item pages); currently untested at limit. |
| 17 | WIQ-SEC-006 | Untrusted-content hardening: bidi/invisible Unicode flags, link sanitization, prompt-injection heuristics label | 69 | Should | M | Cheap, honest mitigation; explicit non-claim of detecting all injections. |
| 18 | WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | 68 | Should | S | Audience/expiry diagnosis is a daily debugging need; keep raw token reveal behind explicit opt-in. |
| 19 | WIQ-COL-003 | Typed saved requests for retrieval, REST, A2A, Graph (not MCP-only) | 67 | Should | M | Reproducibility cannot stop at MCP. |
| 20 | WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | 66 | Must | M | Unbounded growth plus a 200/500 mismatch silently hides history; reliability defect that blocks trace comparison and evaluation history. |

## 7. Top 20 missing features

Ranked by priority score among planned/missing (state 5/6) and not Won't.

| # | ID | Feature | Score | MoSCoW | Effort | Why it ranks here |
|---|---|---|---|---|---|---|
| 1 | WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | 85 | Should | L | Answers “why does it work for them but not me?” — the central Work IQ support question; unique to this tool. |
| 2 | WIQ-RET-002 | Retrieval runs recorded as traces (sanitized, exportable) | 81 | Must | M | Inconsistent today: MCP calls are traceable, retrieval is not; blocks comparison and evaluation. |
| 3 | WIQ-DX-012 | Live-tenant verification harness (scripted checklist → sanitized evidence artifacts) | 81 | Must | M | Turns “blocked” into a repeatable procedure someone with a tenant can run in an hour. |
| 4 | WIQ-MCP-005 | Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | 80 | Should | M | Core MCP Inspector parity and the best tool for “why did it fall back to legacy?”; requires Rust-side capture with redaction. |
| 5 | WIQ-MCP-014 | Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | 80 | Should | M | Differentiating, cheap relative to value, and directly addresses the documented untrusted-server threat (T7). |
| 6 | WIQ-AUTH-007 | “Test connection” step list (discover → token → tools/list → sample read call) | 78 | Must | M | Turns opaque failures into a ranked checklist; essential for fundamental usability. |
| 7 | WIQ-RET-005 | Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | 78 | Should | M | Highest-value retrieval debugging workflow: “why did this change help or hurt?” |
| 8 | WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | 77 | Must | M | Webview-supplied endpoint + profile can exfiltrate a Work IQ/Graph token to an arbitrary HTTPS host; backend must bind audience↔host. |
| 9 | WIQ-MCP-009 | Catalog snapshot & diff (across time, tenants, servers) | 77 | Should | M | Detects schema drift Microsoft explicitly warns about; also enables tenant comparison. |
| 10 | WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | 77 | Must | S | No history means no review, bisect, provenance or release tags. |
| 11 | WIQ-FND-005 | Environment profiles & variables ({{tenantId}}, {{endpoint}}) | 76 | Must | M | Required for reproducible, shareable requests across tenants/dev/prod; prerequisite of runner and CLI. |
| 12 | WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | 75 | Should | M | `ask` is the core Copilot-grade capability; conversation continuation and agent selection are awkward in a generic tool form. |
| 13 | WIQ-GRF-004 | Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | 75 | Should | M | Shared diagnostics layer for all Microsoft HTTP surfaces. |
| 14 | WIQ-TRC-002 | Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | 74 | Should | M | Gives genuine latency breakdown without fabricating Microsoft-internal spans. |
| 15 | WIQ-UX-001 | First-run onboarding checklist (register app → consent → test connection → first call) | 74 | Must | M | Adoption hinges on getting from zero to a successful call; offline demo should hand off to live setup. |
| 16 | WIQ-COL-004 | Declarative assertions (status, JSONPath, schema, latency, source present/absent) | 73 | Should | M | Postman-style tests without a scripting sandbox. |
| 17 | WIQ-AUTH-008 | AADSTS / Graph / Work IQ error explainer (offline rules → cause → fix) | 73 | Should | M | Rule-based explanations are deterministic, testable and safe; LLM-based explanation is deliberately excluded. |
| 18 | WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 73 | Must | S | Releasable signed binaries require visible supply-chain hygiene. |
| 19 | WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | 73 | Must | M | Real IPC, CSP and keychain behaviour are untested; preview E2E cannot see them. |
| 20 | WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | 72 | Should | S | Cheapest way to make issues reproducible; reuses redaction. |

## 8. Top 10 UX improvements

| # | ID | Improvement | Score | MoSCoW | Effort | Release |
|---|---|---|---|---|---|---|
| 1 | WIQ-UX-001 | First-run onboarding checklist (register app → consent → test connection → first call) | 74 | Must | M | P2 |
| 2 | WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | 80 | Should | M | P2 |
| 3 | WIQ-UX-007 | Remove “planned” placeholders from primary navigation; roadmap lives in one place | 56 | Should | S | P2 |
| 4 | WIQ-UX-004 | Replace JSON textarea with CodeMirror 6 editor (schema completions, diagnostics, folding) | 65 | Should | M | P3 |
| 5 | WIQ-UX-005 | Response viewer v2: search, collapse, JSONPath copy, diff-ready | 65 | Should | M | P3 |
| 6 | WIQ-FND-006 | Active connection context bar (tenant/account/profile switcher) | 66 | Should | M | P2 |
| 7 | WIQ-UX-002 | Request tabs / multi-document workspace | 60 | Should | M | P3 |
| 8 | WIQ-UX-006 | Virtualized, sortable data tables (traces, hits) with column chooser | 59 | Should | M | P4 |
| 9 | WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | 66 | Must | M | P7 |
| 10 | WIQ-UX-008 | Forced-colors/high-contrast pass + WCAG 2.2 target-size audit (24px minimum) | 58 | Should | M | P7 |

Implementation guidance for each is in [DESIGN_IMPROVEMENTS](../design/DESIGN_IMPROVEMENTS.md).

## 9. Top 10 technical improvements

| # | ID | Improvement | Score | MoSCoW | Effort | Release |
|---|---|---|---|---|---|---|
| 1 | WIQ-SEC-001 | Backend-enforced read-only and approval (Rust holds state; single-use approval tokens) | 81 | Must | M | P1 |
| 2 | WIQ-AUTH-003 | Token-bearing host/audience allow-list enforced in Rust | 77 | Must | M | P1 |
| 3 | WIQ-SEC-003 | stdio hardening: Rust-side trust records (command+args hash), env allow-list/scrub, process-tree cleanup on exit | 72 | Must | M | P1 |
| 4 | WIQ-DX-006 | Reusable mock Work IQ/Graph/A2A server with fault injection (429, 403, 200+isError, SSE, version negotiation) | 83 | Must | M | P1 |
| 5 | WIQ-FND-002 | Local schema versioning + migrations for SQLite | 68 | Must | S | P1 |
| 6 | WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | 66 | Must | M | P1 |
| 7 | WIQ-TRC-006 | Redaction v2: allowlist-first exports, entropy/secret-shape detection, redaction report | 81 | Must | M | P1 |
| 8 | WIQ-DX-004 | Tauri runtime E2E (tauri-driver on Windows and Linux; macOS needs another harness) in CI | 73 | Must | M | P1 |
| 9 | WIQ-AUTH-002 | Live verification of sign-in/refresh/consent against a real tenant | 80 | Must | M | P1 |
| 10 | WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 73 | Must | S | P1 |

## 10. Quick wins

Effort ≤ 3 days, score ≥ 62, not tenant-blocked. Also in [QUICK_WINS](../planning/QUICK_WINS.md).

| ID | Quick win | Effort | Score | MoSCoW | Why now |
|---|---|---|---|---|---|
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 3d | 83 | Should | What Microsoft support asks for first; trivial to collect and highly valuable. |
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | 1d | 77 | Must | No history means no review, bisect, provenance or release tags. |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 3d | 74 | Should | Verified facts: PAYG preview covers SharePoint/connectors only; the observed 403 is exactly this class. |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 3d | 73 | Must | Releasable signed binaries require visible supply-chain hygiene. |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | 2d | 72 | Should | Cheapest way to make issues reproducible; reuses redaction. |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | 3d | 69 | Should | Setup is the main adoption barrier; checklist + copy-paste commands cost little. |
| WIQ-EVL-006 | Interchange schema with Copilot RAG Benchmark (dataset + run results) | 3d | 69 | Should | Avoids duplicate evaluation stacks; verify target project’s format before coding. |
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | 3d | 68 | Must | Every later feature (envs, folders, eval datasets) changes stored shapes; without migrations upgrades corrupt or strand user data. |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | 3d | 68 | Should | Audience/expiry diagnosis is a daily debugging need; keep raw token reveal behind explicit opt-in. |
| WIQ-TRC-009 | Write-approval audit log (append-only local record of approvals) | 3d | 65 | Should | Accountability for write operations; local only. |
| WIQ-SEC-012 | Secret scanning + push protection + private vulnerability reporting enabled | 1d | 63 | Should | Process control, near zero cost. |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | 3d | 62 | Should | A render error in one pane must not lose unsaved request state; recovery is a basic reliability requirement. |

## 11. Strategic bets

| Bet | Features | Why it could differentiate | What would prove it wrong |
|---|---|---|---|
| **Work IQ Doctor** — "why does it work for them and not me?" | WIQ-WIQ-007, WIQ-AUTH-005/007, WIQ-RET-015, WIQ-MCP-009 | Microsoft documents tenant-dependent tools, policy delays (up to 24 h) and conflicting licence statements; nobody ships tooling that classifies a tenant with evidence | If Work IQ adds first-party diagnostics in the admin center that cover the same probes |
| **Retrieval lab** — compare, trace, batch, evaluate Copilot Retrieval API results | WIQ-RET-002/004/005, WIQ-EVL-002..006 | The Retrieval API is documented as unordered with undocumented batch accounting; a diff-first tool is genuinely missing; ties to the sibling benchmark project via an interchange format | If Microsoft ships comparison/eval UI in Copilot Studio or the Graph docs sandbox |
| **MCP tool-supply-chain safety** — lint + pin + diff tool definitions | WIQ-MCP-014, WIQ-SEC-005, WIQ-MCP-009 | Directly addresses the tool-poisoning/rug-pull class for agent builders; cheap, local, deterministic | If MCP Inspector/Postman add equivalent checks and they cover the same corpus |
| **Safe agent testing** — backend-enforced approvals + audit | WIQ-SEC-001, WIQ-TRC-009, WIQ-SEC-010 | Enterprise reviewers need provable controls before letting `do_action`-capable tools near a tenant | If Work IQ tenant policy makes client-side approvals redundant for most users |
| **Cross-surface comparison** — same intent through MCP `ask`, REST chat, A2A | WIQ-WIQ-009, WIQ-RET-012 | Three first-party surfaces with different limits and shapes; uncharted territory | Requires three live surfaces; may be moot if Microsoft converges them |

Bets 1–3 are P3–P4; bets 4–5 are later and conditional on live evidence.

## 12. Score vs. MoSCoW disagreements

Required by the brief: the score must not silently override the class.

| ID | Feature | Score | MoSCoW | Disagreement and resolution |
|---|---|---|---|---|
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | 68 | Must | Low differentiation and “boring” by score, but every stored-shape change in later phases is unsafe without it; correctness/durability criterion. |
| WIQ-FND-003 | Trace/document retention, pagination and bounded hydration | 66 | Must | Same: a reliability defect (silent history loss, unbounded growth), not a headline feature. |
| WIQ-AUTH-010 | Secure token storage verification on Windows/Linux (Credential Manager, Secret Service) | 65 | Must | Low strategic score because it is verification, not capability; but refresh-token storage is the highest-value asset (Must by security criterion). |
| WIQ-SEC-014 | Independent security review / penetration test before 1.0 | 62 | Must | Scores low on productivity; Must because no enterprise-facing 1.0 should ship without independent review. |
| WIQ-UX-009 | Manual screen-reader (NVDA/VoiceOver/Narrator) + keyboard-only audit with fixes | 66 | Must | Accessibility acceptance criterion for a release, not a differentiator. |
| WIQ-DX-005 | Release automation: tauri-action, notarization, Windows signing, updater keys, provenance | 65 | Must | Release gate: no signed binaries, no public 1.0. |
| WIQ-WIQ-002 | First-class `ask` playground (agent picker via list_agents, conversationId continuation, caveats) | 75 | Should | Scores like a Must but stays Should: the generic MCP form already executes `ask`; a dedicated UI is ergonomics, not a prerequisite. |
| WIQ-WIQ-003 | First-class `retrieve` playground (strategy, capabilities allow-list, agentId constraint) | 74 | Should | Same: generic form + structured viewer already work; dedicated UI adds validation. |
| WIQ-WIQ-007 | Work IQ Doctor: tenant capability diagnostics (tools present, mutation policy, retrieve preview, scopes, license probes) | 85 | Should | Highest score in the registry yet Should: it depends on live Work IQ access (WIQ-WIQ-001/AUTH-002) and on APIs whose tenant behaviour is unverified; promote after the live harness passes. |
| WIQ-MCP-005 | Raw protocol inspector (JSON-RPC frames, headers, era negotiation transcript, redacted) | 80 | Should | High differentiation, but debugging works today through client-observed traces; raw frames are an upgrade, not a blocker. |
| WIQ-MCP-009 | Catalog snapshot & diff (across time, tenants, servers) | 77 | Should | Valuable (schema drift) but sequence-dependent on live catalog capture. |
| WIQ-MCP-014 | Tool-definition security lint (tool poisoning patterns, hidden Unicode, description-hash pinning, “rug-pull” change alert) | 80 | Should | Strategic and cheap, but not a core workflow prerequisite. |
| WIQ-GRF-004 | Throttling diagnostics (Retry-After, request-id, client-request-id, rate-limit headers) | 75 | Should | Shared diagnostics layer; improves several surfaces but none depends on it. |
| WIQ-RET-005 | Query comparison (two queries/filters/data sources, hit diff by URL, rank/score deltas) | 78 | Should | High-value workflow; the Inspector is useful without comparison. |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 74 | Should | Easy and valuable; not blocking. |
| WIQ-TRC-002 | Rust-side wire capture (redacted headers/status/size, DNS/connect/TLS/TTFB timings) | 74 | Should | Latency breakdown is an upgrade over total duration; waiting for live proof of need. |
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 83 | Should | Scores like a Must (cheap, high value) and is scheduled in P2; kept Should because absence does not block core workflows or break safety. |
| WIQ-UX-003 | Permission-failure panel (required scopes, current consent, corrective actions) | 80 | Should | Merges with WIQ-AUTH-005; the diagnostic data (Must) matters more than the panel. |
| WIQ-RET-008 | Duplicate & stale-content indicators (requested lastModified metadata) | 52 | Could | Mid score but metadata availability per source is unverified. |
| WIQ-RET-009 | Permission-trimming explainer (diff same query across two profiles) | 58 | Could | Needs two licensed accounts; niche. |
| WIQ-RET-010 | Source coverage view (resourceType / site / connector distribution) | 54 | Could | Aggregation view; low effort but low urgency. |
| WIQ-TRC-008 | Latency percentiles / history charts per tool & surface | 53 | Could | Only meaningful after months of history exist. |
| WIQ-EVL-008 | Repeat-run variance / nondeterminism reporting | 57 | Could | Scientifically honest and cheap, but only after the batch runner exists. |
| WIQ-INN-001 | Permission dependency graph (scope → surface → tool → Graph path) from manifest | 60 | Could | Attractive, but the permission↔surface mapping is not published by Microsoft (verified); risk of inventing a graph. |
| WIQ-INN-002 | Retrieval provenance visualization | 56 | Could | Depends on comparison (WIQ-RET-005). |
| WIQ-INN-004 | API change detection (nightly doc/live-schema diff in CI) | 60 | Could | Maintainer tooling; schedule after the manifest exists. |
| WIQ-INN-006 | Agent execution visualization (A2A multi-step) | 53 | Could | Depends on A2A (deferred to P6). |
| WIQ-INN-007 | Query optimization hints (length, single sentence, filter scoping) | 54 | Could | Rule-based hints only; low urgency. |
| WIQ-INN-008 | Automated compatibility matrix (versions × transports × tenants) | 53 | Could | Requires runner + mock server first. |
| WIQ-RET-013 | Unsupported-claim / groundedness detection for generated answers | 41 | Won't | Score reflects value if it worked; rejected because reliable groundedness detection needs an evaluator Studio should not own. |
| WIQ-EVL-007 | LLM-judge evaluators (groundedness, faithfulness, answer relevance) with local models | 39 | Won't | Same reasoning; defer to a dedicated benchmark project and expose an interchange format. |
| WIQ-INN-003 | LLM-based error explanation | 36 | Won't | Non-deterministic and data-egress risk; deterministic rule-based explainer is classified Should instead. |
| WIQ-OUT-001 | Graph-hosted Copilot Chat API playground (beta only, broad permissions) | 42 | Won't | Beta endpoints only and a very broad delegated permission set (Mail.Read, Chat.Read…); revisit at GA. |

## 13. Dependencies and blockers

Full graph and tables: [DEPENDENCY_GRAPH](../engineering/DEPENDENCY_GRAPH.md). Summary:

- **Architectural prerequisites (P1):** SEC-001 (backend policy), AUTH-003 (host/audience binding), FND-002/003 (migrations/retention). Nearly every later feature either stores data (needs migrations) or executes calls (needs policy).
- **Tenant-blocked:** AUTH-002, WIQ-001, RET-003 and the harness DX-012. Nothing in P3–P6 can be *claimed verified* before they pass.
- **Parallel opportunity:** security hardening, DX-006 mock server, DX-004 desktop E2E, FND-002/003, TRC-006 and UX-001/007 have no mutual dependencies.
- **Won't dependencies:** no Must/Should feature depends on a Won't item (checked by the generator).

## 14. Recommended roadmap

| Phase | Theme | Release | Must | Should | Could | Base person-days (non-Won’t) |
|---|---|---|---|---|---|---|
| P1 | Trust & truth: security boundary, live-verification harness, durable local data | M1 (0.2 alpha) | 16 | 14 | 0 | 107 |
| P2 | Connect & reproduce: onboarding, consent diagnostics, environments, error taxonomy | M2 (0.3 alpha) | 6 | 16 | 0 | 98 |
| P3 | Work IQ & retrieval depth: ask/retrieve playgrounds, comparison, Doctor, collections v2 | M3 (0.4 beta) | 0 | 25 | 3 | 167 |
| P4 | Debug & observe: wire inspector, tool-lint, trace comparison, replay | M4 (0.5 beta) | 0 | 14 | 2 | 81 |
| P5 | Evaluate & automate: dataset runner, assertions, CLI, CI | M5 (0.6 beta) | 0 | 11 | 3 | 94 |
| P6 | Protocol breadth & extensibility: REST chat, A2A, MCP resources/elicitation, scoped Graph, SDK | M6 (0.8 RC) | 0 | 14 | 18 | 270 |
| P7 | Premium UX & production hardening: Fluent 2 convergence, a11y, packaging, signing, pen test | M7 (1.0) | 3 | 8 | 11 | 126 |

(Counts are generated from the registry at the time of writing; the authoritative per-phase lists are in [PHASES](../planning/PHASES.md).)

## 15. Risks and unknowns

1. **No live evidence** for any Microsoft surface — shapes, MCP era negotiation, error bodies, throttling. Mitigation: P1 harness; keep "unverified" labels.
2. **Licensing conflicts in Microsoft documentation**: Work IQ API pages state usage-based Copilot Credits billing and do not state a Copilot licence requirement; the Copilot Studio Work IQ page says one is required for that integration; Retrieval API: add-on licence free, pay-as-you-go **preview** limited to tenant-level sources. Studio should surface, not decide.
3. **Moving targets**: MCP `2026-07-28` just shipped; OpenTelemetry GenAI/MCP conventions are still "Development"; Work IQ tool schemas "change". Mitigation: isolate in adapters, snapshot/diff catalogs.
4. **Delegated-only auth** makes unattended CI runs hard (WIQ-COL-007 confidence Low).
5. **Unverified Microsoft surfaces**: "Copilot Search API" and a "Microsoft 365 Agent Gateway" were not found as documented products in this pass (closest: Agent 365 governance); classification deferred (WIQ-OUT-006).
6. **Sibling benchmark project** not inspected; interchange assumptions unconfirmed.
7. **Estimates** are single-reviewer judgements without a velocity baseline (no commit history exists to calibrate against).

## 16. Critical review outcomes

The brief's 20 self-challenge questions were applied before finalizing. Material changes made:

| # | Question | Outcome |
|---|---|---|
| 1 | All major developer workflows covered? | Added onboarding, consent diagnosis, tenant Doctor, support/bug bundle, CI runner after tracing the "zero → first live call → regression test" journey |
| 2 | Overcomplicating? | Cut Graph Explorer to a scoped P6 view, removed generic REST/scripting, merged AUTH-005 with UX-003 |
| 3 | Too many Musts? | First draft classified 58 new items as Must; 37 were demoted to Should after testing each against the entry criteria (dedicated ask/retrieve UIs, protocol inspector, tool-lint, runner, comparison…). Final: 25 Must |
| 4 | Duplicating Postman? | Yes in REST/scripting/OAuth debugging → Won't or integrate (COL-010, AUTH-011 Could) |
| 5 | Duplicating Copilot RAG Benchmark? | Evaluation limited to retrieval-run datasets + regression diff; LLM judges are Won't; interchange format WIQ-EVL-006 |
| 6 | Duplicating "Microsoft 365 Agent Gateway"? | Name not verifiable; closest (Agent 365) is an admin/governance plane — Studio stays a developer client; logged as research gap |
| 7 | Relying on unsupported APIs? | Chat API (beta) → Won't; beta retrieval fields Could, labelled |
| 8 | Auth assumptions correct? | Corrected: Work IQ is delegated-only (OBO supported upstream, app-only not); CLI/CI needs device-code design; added CAE and consent diagnostics |
| 9 | Unnecessary security risk? | Found three (webview-trusted policy, token host binding, stdio spawn); all Must in P1 |
| 10 | Estimates realistic? | Added 1.25× overhead; agent-assisted factors only 0.55–0.95; calendar critical path = tenant access |
| 11 | Features over reliability? | P1 is entirely trust/reliability; migrations/retention are Must |
| 12 | Ignoring accessibility? | Manual SR audit Must for 1.0; forced-colors audit Should; automated axe retained |
| 13 | Rarely-used features? | Moved sampling/roots/Apps/tasks/prompts to Won't/Could; multi-account, i18n Could |
| 14 | Missing debugging capabilities? | Added correlation IDs, wire inspector, throttling diagnostics, error taxonomy, replay |
| 15 | Missing unique Microsoft 365 tooling? | Doctor, KQL-trap guard, licence diagnostics, catalog drift diff |
| 16 | IA too complicated? | Remove "planned" nav stubs (UX-007); single context bar; fewer top-level pages |
| 17 | Preserves existing functionality? | All 11 retained items stay; migrations protect data; no rewrite proposed |
| 18 | Technically achievable? | Each major feature has a technical approach and confidence; Low confidence only on WIQ-COL-007 |
| 19 | Remove or merge? | Capability map → manifest-generated About; test hooks out of prod; mobile icons; duplicate UX-003/AUTH-005 |
| 20 | What would an experienced Microsoft platform engineer criticize? | (a) No live verification (addressed P1). (b) Public-client PKCE only — correct for delegated Work IQ, but enterprise CA/CAE missing (P2). (c) Broad `Files.Read.All`/`Sites.Read.All` for retrieval — unavoidable per docs; Doctor/consent view must make that explicit. (d) Fixed `http://localhost:{port}` redirect must match app registration; onboarding helper covers it. (e) Relying on preview `retrieve`; label it. |
