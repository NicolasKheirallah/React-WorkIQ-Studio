# Competitive analysis and differentiation matrix

_Audit date: 2026-12-19. Extends [docs/research/COMPETITIVE_ANALYSIS.md](../research/COMPETITIVE_ANALYSIS.md) (2026-12-18), which should be read first._

## 0. Evidence quality — read this before relying on the matrix

| Tag | Meaning |
|---|---|
| **V** | Verified in this audit session from an official/primary page or search result dated within the session |
| **P** | Carried from the repository's prior research notes (2026-12-18), which cite official pages; not re-fetched today |
| **B** | Background knowledge from before 2026 or secondary sources; **not verified**; confirm before external use |

No competitor product was installed or benchmarked. Statements that a competitor "lacks" something are limited to what its documentation did not mention (**absence of evidence**) unless tagged V with a specific source. Where I could not verify, I say so.

## 1. Landscape

| Tool | Core capability | Strengths | Weaknesses / gaps (with tag) | Microsoft ecosystem | MCP | AI-eval | Debugging | Extensible | Open source |
|---|---|---|---|---|---|---|---|---|---|
| **Postman** | API client, collections, tests, runner | Scripting, environments, runner/CI, collaboration; MCP requests over STDIO/HTTP with tools/resources/prompts loading (V, secondary reviews); MCP OAuth 2.1 debugger (V) | No Work IQ-specific auth defaults, A2A UI, retrieval comparison or local-first redaction found in docs (P); modern 2026-07-28 support not found (V: no statement located) | Generic OAuth | Yes (V) | Not its focus (B) | Strong HTTP; MCP request view | Scripts, plugins | No |
| **Bruno** | File-based, git-friendly API client | Collections as plain files (B); offline-first (B) | Native MCP support absent per 2026 comparisons (V, secondary) | Generic | No (V, secondary) | No | HTTP only | Scripts | Yes (B) |
| **Insomnia** | API client | Design-first, plugins (B) | MCP client reported in a 2026 comparison (V, secondary; version unconfirmed) | Generic | Yes (V, secondary) | No | HTTP + MCP | Plugins | Core OSS (B) |
| **Microsoft Graph Explorer** | Browser Graph client | Sample queries, permission consent/modify, history, snippets, token tab (P) | Graph only; not Work IQ MCP/A2A/REST (P) | Native | No | No | Request/response, HAR export (P) | No | Hosted app |
| **MCP Inspector** | Official reference MCP client | Both protocol eras, stdio+HTTP, OAuth flow incl. mid-session re-auth and loopback callbacks, OS-keychain secret storage (V); Apps/Skills/Tasks/Events (P) | Protocol-generic; no Work IQ policy defaults, no collections/regression, no retrieval specifics (analysis) | None | Reference | No | Wire-level | Config files | Yes |
| **MCPJam Inspector** | MCP inspector + OAuth conformance | Guided OAuth conformance (DCR/CIMD) (V; spec-version coverage claims conflict between sources) | Generic | None | Yes | Some (B) | Good | — | Yes |
| **AAIF MCP Debugger** | Conformance-suite driven checks | Runs official conformance checks (V, April 2026 post) | Server-side focus | None | Yes | No | Conformance | — | Yes |
| **VS Code REST Client / `.http`** | Text-based requests | Files in repo, ubiquitous (B) | No UI for protocols, no policy/redaction | Generic | No | No | Minimal | Extensions | Yes |
| **Dev Proxy** | Local proxy to simulate/inspect Graph & Microsoft APIs | Throttling/error injection for Microsoft APIs (P) | Not a client or workbench | Native | No | No | Proxy logs | Plugins | Yes |
| **Work IQ hosted demo** (`aka.ms/copilot.dev`) | First-party schema inspection/demo | Official; schemas and example responses (P) | No local traces, collections, redaction (P) | Native | Work IQ MCP | No | Limited | No | No |
| **Work IQ CLI (`@microsoft/workiq`)** | Query + local MCP bridge | Official; `workiq mcp` stdio (P) | Not a wire inspector; EULA wording conflict (P) | Native | Local MCP | No | No | No | npm package |
| **Work IQ Dev Tools (`wiqd`)** | Declarative-agent lifecycle, YAML evals for deployed components | Official; authoring/validate/publish/monitor (P) | Not a protocol workbench (P) | Native | Uses MCP SDK | Agent component evals | Monitoring | Plugins | Private source (P) |
| **Microsoft 365 Agents Toolkit** | Build/debug agents | Official IDE integration (P) | Authoring, not exploration | Native | Some | No | IDE debug | Yes | Yes |
| **Arize Phoenix / LangSmith / Ragas / DeepEval** | LLM observability and evaluation | Traces, datasets, evaluators (B) | Not Microsoft-365-aware; need an LLM app instrumented; LLM-judge methodology (B) | None | Partial | **Strong** | Strong | Yes | Mixed (B) |
| **OpenTelemetry / OpenInference** | Telemetry standards | Vendor-neutral spans; GenAI & MCP semantic conventions are *Development* status (V) | Conventions unstable | — | Conventions exist | — | — | — | Yes |

Unverified-in-session competitors (Bruno, REST Client, Phoenix, LangSmith, Ragas, DeepEval details) are **B**: positioning decisions below rely on the verified rows and on conservative reasoning only.

## 2. Verified recent facts that shape strategy

- The MCP **2026-07-28** revision has shipped: stateless request/response, protocol sessions and the initialize handshake removed, per-request `_meta` with protocol version/capabilities, Extensions Track (MCP Apps), hardened authorization (V). Tools that only speak the old initialize flow need a dual-era client — Studio has one; **verify against live Work IQ**, whose pages cite `2025-11-25` only as a link.
- **A2A 1.0** exists with `supportedInterfaces` cards, `A2A-Version` header (absent ⇒ 0.3), standard bindings JSON-RPC/gRPC/HTTP+JSON and a task lifecycle with four terminal states (V, secondary). Work IQ's gateway accepts both versions (V).
- OpenTelemetry GenAI/MCP semantic conventions are **not stable** (V). Do not couple the trace schema to them.
- Work IQ Learn pages (updated Nov 2026) label only `retrieve` and untrusted-content sanitization as **preview**; no numeric rate limits are published; tool errors can arrive as HTTP 200 with `isError` (V, subagent fetch).
- Copilot Retrieval API v1.0 and beta both documented; 200 requests/user/hour, 20 per batch, unordered results (V).

## 3. What Studio must match, exceed, introduce, skip, integrate

**Must match (table stakes):** request/response inspection with copy-as-code (REST-004); environments and variables (FND-005); saved collections with folders (COL-002); request history and replay (WIQ-006, MCP-016); keyboard-first UX; schema-aware editors (MCP-003, UX-004); OAuth visibility (AUTH-005/006 — *not* a full generic OAuth debugger); wire-level view (MCP-005).

**Should exceed:** permission and consent diagnosis specific to Work IQ/Graph (beats Graph Explorer's generic consent UI for Work IQ); safety defaults (read-only, backend approvals, fail-closed) which generic clients lack; sanitized, allowlisted exports; honest latency breakdown; correlation-ID capture for support.

**Unique to introduce:** Work IQ Doctor (WIQ-007); retrieval diff and licence diagnostics (RET-005/015); catalog drift diff and tool-definition lint (MCP-009/014); cross-surface comparison (WIQ-009).

**Unnecessary duplication (do not build):** generic HTTP client and scripting (REST-001/003), full Graph Explorer parity (GRF-006/008), generic MCP OAuth debugger (AUTH-011 Could), LLM-judge evaluation (EVL-007), agent authoring (OUT-002), visual workflow builder (INN-005).

**Prefer integration over reimplementation:**

| Need | Integrate with | How |
|---|---|---|
| Graph exploration beyond Work IQ | Microsoft Graph Explorer | "Open in Graph Explorer" deep link (GRF-005) |
| Generic API testing/scripting | Postman / Bruno / `.http` | import/export (COL-010), copy-as-code (REST-004) |
| MCP server conformance | AAIF MCP conformance suite / MCP Debugger | link-out or run (MCP-020) |
| MCP OAuth conformance | MCPJam / Postman OAuth debugger | link-out; keep Entra-specific diagnosis (AUTH-005) |
| Observability backends | OpenTelemetry collectors, Phoenix | OTLP file/JSON export (TRC-005) |
| Advanced RAG evaluation | Copilot RAG Benchmark (assumed) | dataset/results interchange (EVL-006) |
| Fault injection against real Microsoft APIs | Dev Proxy | documentation/guide; mock server for offline |
| Agent lifecycle | `wiqd`, Agents Toolkit | none; cross-link |

## 4. Differentiation matrix (target state vs current)

Legend: ● strong · ◐ partial · ○ none · ? unverified. "Studio now" is verified from source; "Studio target" assumes the roadmap ships.

| Capability | Studio now | Studio target | Postman | MCP Inspector | Graph Explorer | Work IQ demo |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Work IQ MCP tool exploration | ◐ (mock-verified) | ● | ◐ (generic MCP) | ◐ (generic MCP) | ○ | ● |
| Safety defaults for write-capable tools | ◐ (webview-enforced) | ● | ○ | ○ | ○ | ? |
| Entra consent/permission diagnosis for Work IQ | ◐ heuristic | ● | ○ | ○ | ◐ (Graph) | ? |
| Retrieval comparison / diff | ○ | ● | ○ | ○ | ○ | ? |
| Wire-level MCP frames | ○ | ● | ◐ | ● | ○ | ○ |
| Tool-definition lint & pinning | ○ | ● | ? | ? | ○ | ○ |
| Collections, environments, assertions | ◐ | ● | ● | ◐ | ◐ | ○ |
| CLI/CI runner | ○ | ◐ (delegated-auth limit) | ● | ◐ | ○ | ○ |
| A2A task client (v1.0 + 0.3) | ○ | ● | ? | ○ | ○ | ? |
| Local-first, sanitized evidence export | ◐ | ● | ◐ (cloud sync) | ◐ | ○ | ○ |
| Offline synthetic demo | ● | ● | ○ | ○ | ○ | ◐ |
| Generic REST scripting | ○ | ○ (by design) | ● | ○ | ◐ | ○ |

"?" means the capability could not be verified from sources reviewed in this session.

## 5. How WorkIQ Studio should respond to each major finding

| Finding | Response |
|---|---|
| MCP Inspector and Postman already provide OAuth debugging and generic MCP exploration | Do not build a generic OAuth debugger; link out. Spend effort on Entra/Work IQ-specific diagnosis (AUTH-005/007/008). |
| Graph Explorer is the mature Graph tool | Scope Graph to Work IQ-adjacent needs (P6) + deep link. |
| Postman leads on scripting/runner/collab | Offer declarative assertions + CLI (COL-004/007), interop import/export; no scripting sandbox. |
| Bruno/`.http` prove demand for git-friendly files | Workspace-as-folder format (FND-007) with variables and no secrets. |
| Competitors lack safety defaults for agent tools | Make backend-enforced policy and audit the headline (SEC-001, TRC-009). |
| Work IQ demo covers schema inspection | Do not claim schema inspection as a differentiator; compete on local traces, comparison, Doctor. |
| OTel conventions unstable | Ship OTLP file export last (TRC-005 Could) behind a versioned mapper. |
| AI-eval tools are LLM-centric | Keep Studio's evaluation retrieval-centric and deterministic (metrics already in core). |
