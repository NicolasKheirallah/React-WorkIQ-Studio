# Microsoft and protocol API capabilities (verification delta)

_Research date: 2026-12-19. This file records **what was verified in this pass and what was not**. It extends — and does not replace — [docs/research/API_CAPABILITIES.md](../research/API_CAPABILITIES.md) and [docs/research/API_LIMITATIONS.md](../research/API_LIMITATIONS.md), which remain the repository's baseline notes._

## 1. Evidence legend

| Tag | Meaning |
|---|---|
| **V** | Verified this pass by reading the current official page or specification (web-fetch of Microsoft Learn pages dated November 2026, protocol sites, vendor docs) |
| **R** | Taken from the repository's own research notes; not re-read this pass |
| **L** | Verified **live** against a real tenant — only one item holds this tag (Graph Retrieval returned 403 "user does not have valid license") |
| **U** | Unverified or conflicting — needs later verification (see §10) |

Nothing in WorkIQ Studio has been exercised successfully against a licensed tenant. Every "works" claim below is therefore documentation-level.

## 2. Work IQ

| Topic | Finding | Tag | Impact on plan |
|---|---|---|---|
| Surfaces | Work IQ exposes an MCP endpoint, REST, and an A2A endpoint | V | Domains WIQ, MCP, A2A, REST |
| MCP tools | 12 tools documented (the synthetic catalog mirrors them) | V | [WIQ-WIQ-014](../product/FEATURE_INVENTORY.md) must be re-diffed against live `tools/list` ([WIQ-WIQ-001](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-010](../product/FEATURE_INVENTORY.md)) |
| Resource / audience | App ID URI `api://workiq.svc.cloud.microsoft` | V | [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md) allow-list |
| Permissions | `WorkIQAgent.Ask`, `WorkIQ.Act`, `WorkIQ.Read`; all admin consent | V | [WIQ-AUTH-005](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-009](../product/FEATURE_INVENTORY.md) |
| Auth models | Delegated and on-behalf-of supported; **app-only not supported** | V | Confirms [WIQ-AUTH-015](../product/FEATURE_INVENTORY.md) (OBO/client secret) as Won't |
| A2A | Endpoint `https://workiq.svc.cloud.microsoft/a2a/`; A2A v1.0 selected by header; multitenant apps follow a home-tenant issuer rule | V | [WIQ-A2A-001](../product/FEATURE_INVENTORY.md), [WIQ-A2A-002](../product/FEATURE_INVENTORY.md) |
| Preview status | On the fetched pages only `retrieve` and untrusted-content sanitization were labelled preview; the product-level GA date was announced as 16 June 2026 | V (pages) / U (live state) | [WIQ-WIQ-011](../product/FEATURE_INVENTORY.md) badges must come from a maintained manifest, not copy |
| Rate limits | No numeric limits published | V | [WIQ-WIQ-012](../product/FEATURE_INVENTORY.md) taxonomy must learn limits from responses; [WIQ-PERF-003](../product/FEATURE_INVENTORY.md) |
| Error shape | Tool failures can arrive as HTTP 200 with `isError`, carrying a downstream 429/403, retry delay and correlation IDs | V | Core of [WIQ-WIQ-012](../product/FEATURE_INVENTORY.md) and [WIQ-TRC-003](../product/FEATURE_INVENTORY.md) |
| MCP protocol era | Fetched pages did not state a protocol version (only a link to 2025-11-25) | V (silence) | Dual-era client stays ([ADR-0002](../adr/0002-dual-era-mcp.md)); live capture needed |
| Licensing | **Conflict:** the Copilot Studio Work IQ page states a Microsoft 365 Copilot licence is required; the Work IQ API pages describe Copilot Credits usage-based consumption without a licence statement | V (conflict) | [WIQ-RET-015](../product/FEATURE_INVENTORY.md) entitlement diagnostics; do not assert either in product copy |
| Tenant enablement, policy governance, throttling headers, citations schema | Not established from fetched pages | U | Research gaps RG-1…3 (§10) |

## 3. Microsoft 365 Copilot Retrieval API (Graph)

| Topic | Finding | Tag |
|---|---|---|
| Endpoint | `POST https://graph.microsoft.com/v1.0/copilot/retrieval` (v1.0 and beta documented) | V |
| Permissions | Delegated `Files.Read.All` + `Sites.Read.All` (or `ExternalItem.Read.All` for connectors); no app-only; no personal accounts | V |
| Limits | 200 requests per user per hour; `$batch` up to 20 sub-requests (how the quota counts batch members is undocumented); `queryString` ≤ 1,500 characters; 1–25 results; one data source per call | V |
| Result semantics | Results are unordered; `relevanceScore` may be absent for connectors; an incorrect KQL filter runs **unscoped** (silent) | V |
| Pay-as-you-go | Retrieval via PAYG is preview, SharePoint and connectors only (not OneDrive), global cloud only | V |
| Beta-only fields | thumbnails, page numbers, SharePoint Embedded | V |
| Licence behaviour | Calling without entitlement returned 403 "user does not have valid license" | **L** |
| Success path | Never observed | — |

Plan consequences: [WIQ-RET-004](../product/FEATURE_INVENTORY.md) (batch) must not assume quota accounting; [WIQ-RET-006](../product/FEATURE_INVENTORY.md) must warn about silent unscoped KQL; [WIQ-EVL-003](../product/FEATURE_INVENTORY.md) must pace to 200/user/hour by default.

## 4. Microsoft Graph (general)

Graph is deliberately **scoped, not an Explorer clone**. Documentation-level facts used in planning (all **R**, unchanged from the repo's notes): v1.0 versus beta, `$batch` (20), paging and delta, throttling via `Retry-After`, request-id / client-request-id headers, per-endpoint permission tables. Microsoft Graph Explorer already provides a large interactive catalog; [WIQ-GRF-005](../product/FEATURE_INVENTORY.md) links to it instead of competing. [WIQ-GRF-001](../product/FEATURE_INVENTORY.md)–[WIQ-GRF-004](../product/FEATURE_INVENTORY.md) exist only to support Work IQ/Copilot diagnostics.

## 5. Copilot APIs other than Retrieval

| API | Status in this pass |
|---|---|
| Copilot Chat API (Graph-hosted) | Beta, broad permissions — **Won't** ([WIQ-OUT-001](../product/FEATURE_INVENTORY.md)); Work IQ REST chat is the supported developer route ([WIQ-WIQ-008](../product/FEATURE_INVENTORY.md)) |
| Copilot Search API | **U** — not confirmed to be a distinct documented API; [WIQ-OUT-006](../product/FEATURE_INVENTORY.md) |
| Microsoft 365 Agent Gateway | **U** — not found as a documented product name; nearest documented concept is Agent 365 governance. Treated as unverified; no duplication judgement is made |
| Copilot Studio integrations | Out of scope ([WIQ-OUT-002](../product/FEATURE_INVENTORY.md)) |

## 6. Model Context Protocol

| Topic | Finding (spec release 2026-07-28 unless noted) | Tag | Plan |
|---|---|---|---|
| Release | A new spec version shipped: **stateless** requests, protocol/capability metadata in `_meta` on each request, no `initialize` handshake or sessions, discovery via `server/discover`, Extensions track (including MCP Apps), hardened authorization | V | The client already probes modern and falls back to 2025-11-25 ([WIQ-MCP-001](../product/FEATURE_INVENTORY.md)); live interop unverified |
| Legacy era | 2025-11-25 (session-based) still deployed | V | Keep dual-era |
| Features worth supporting | tools (done), resources ([WIQ-MCP-004](../product/FEATURE_INVENTORY.md)), prompts ([WIQ-MCP-006](../product/FEATURE_INVENTORY.md)), list-changed ([WIQ-MCP-007](../product/FEATURE_INVENTORY.md)), elicitation / multi-round-trip ([WIQ-MCP-010](../product/FEATURE_INVENTORY.md)), structured output ([WIQ-MCP-015](../product/FEATURE_INVENTORY.md)), tasks ([WIQ-MCP-011](../product/FEATURE_INVENTORY.md)) | V | |
| Deferred | sampling/roots, MCP Apps/Skills/Events UI | V | Won't ([WIQ-MCP-012](../product/FEATURE_INVENTORY.md), [WIQ-MCP-013](../product/FEATURE_INVENTORY.md)): a debugger should not host arbitrary UI or perform model sampling |
| Auth | Protected-resource metadata, DCR/CIMD, token passthrough forbidden | V (summary level) | [WIQ-AUTH-011](../product/FEATURE_INVENTORY.md), SR-02 |

## 7. Agent2Agent (A2A)

| Topic | Finding | Tag |
|---|---|---|
| Version | A2A 1.0 released; agent card advertises `supportedInterfaces`; clients send `A2A-Version`; an absent header means 0.3 | V |
| Bindings | JSON-RPC, gRPC and HTTP+JSON | V — plan covers JSON-RPC first; REST/gRPC Won't ([WIQ-A2A-005](../product/FEATURE_INVENTORY.md)) |
| Task states | Defined lifecycle including input-required and auth-required | V ([WIQ-A2A-003](../product/FEATURE_INVENTORY.md)) |
| Work IQ interop | Work IQ's endpoint is v1.0 via header; behaviour with 0.3 clients not verified | U |

## 8. Observability standards

OpenTelemetry GenAI and MCP semantic conventions are at **Development** status and moved to a dedicated `semantic-conventions-genai` repository in June 2026 (**V**). Any export ([WIQ-TRC-005](../product/FEATURE_INVENTORY.md)) must pin the convention version it targets and be marked experimental.

## 9. Public versus private capabilities

| Observable via public API | Not observable (do not infer) |
|---|---|
| Request/response bodies, status codes, headers, timings | Copilot's internal planning, tool-selection reasoning or prompt assembly |
| Citations and sources returned by Retrieval/ask | Why a source was ranked or excluded beyond returned fields; `relevanceScore` semantics |
| Tool-level errors and correlation IDs | Server-side permission trimming internals (only the effect via result differences — [WIQ-RET-009](../product/FEATURE_INVENTORY.md)) |
| Policy flags a tool or server returns | Tenant admin policy not exposed to the caller |

Product copy and the Retrieval Inspector must keep this line explicit (see [SCREEN_BY_SCREEN_REVIEW](../design/SCREEN_BY_SCREEN_REVIEW.md)).

## 10. Research gaps requiring later verification

| ID | Gap | Why it matters | Resolve by |
|---|---|---|---|
| RG-1 | Work IQ tenant enablement steps and admin policy surface | Onboarding ([WIQ-UX-001](../product/FEATURE_INVENTORY.md)) and Doctor ([WIQ-WIQ-007](../product/FEATURE_INVENTORY.md)) | Live tenant ([WIQ-DX-012](../product/FEATURE_INVENTORY.md)) |
| RG-2 | Work IQ throttling headers and numeric limits | Retry policy, evaluation pacing | Live capture of 429 responses |
| RG-3 | Work IQ citation/grounding schema in `ask` responses | [WIQ-WIQ-005](../product/FEATURE_INVENTORY.md) | Live `ask` capture |
| RG-4 | Licensing conflict (Copilot licence vs credits) | Product copy, [WIQ-RET-015](../product/FEATURE_INVENTORY.md) | Microsoft contact or tenant test |
| RG-5 | MCP era Work IQ's server actually speaks | Dual-era behaviour | Live `server/discover` + `initialize` probe |
| RG-6 | Retrieval `$batch` quota accounting | [WIQ-RET-004](../product/FEATURE_INVENTORY.md) | Controlled live test |
| RG-7 | Existence/shape of "Copilot Search API" and "Microsoft 365 Agent Gateway" | Competitive judgement | Official docs or Microsoft confirmation |
| RG-8 | Sovereign cloud support | Scope statements | Docs per cloud |
| RG-9 | Competitor feature details tagged B in [COMPETITIVE_ANALYSIS](../product/COMPETITIVE_ANALYSIS.md) | Differentiation claims | Hands-on tool trials |

## 11. Source list (consulted 2026-12-19)

Microsoft Learn: Work IQ API overview, MCP, REST, A2A, permissions and authentication pages; Microsoft 365 Copilot Retrieval API (v1.0 and beta) reference. Protocol sites: Model Context Protocol specification and 2026-07-28 release notes; A2A 1.0 specification. OpenTelemetry semantic-conventions GenAI/MCP pages. Vendor documentation for Postman, Insomnia, MCP Inspector, MCPJam. URLs are not duplicated here because pages were summarized by a fetch agent; re-fetch before quoting.
