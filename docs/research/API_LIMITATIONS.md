# API limitations, unknowns and documentation conflicts

**Research snapshot:** 2026-12-18. **No live tenant verification.** Everything below is a documentation finding or an implementation limit. Where official sources contradict each other, both claims are kept visible; Studio does not silently pick one and present it as fact.

## 1. Status and availability limits

- **Preview features inside a GA product.** Work IQ reached GA on 2026-06-16, but `retrieve` is explicitly **public preview**, may be absent from a tenant's `tools/list`, and its schema or result contract may change. The real-time transcripts guide (which documents one MCP handshake) is also preview. Listen, real-time transcripts, untrusted-content sanitization, and the SharePoint/Office/Pages/Engage path families are preview.
- **`/rest/beta`** is preview and explicitly not supported for production. Use `/rest` production paths only.
- **Graph-hosted Copilot Chat API** is currently documented only on Graph `beta` and is preview. It is not production-ready.
- **CLI status conflict.** CLI docs and the npm changelog call 1.0.x GA, while the EULA shipped in npm 1.0.1 is titled "Pre-Release or Evaluation Use Terms" and says the software is pre-release. Treat as unresolved.
- **Tenant variability.** Work IQ says tools/schemas change; policies, OAuth grants, admin consent and billing coverage decide what actually works for a given user. `retrieve` is tenant-dependent. Do not hard-code catalogue availability from documentation.

## 2. Authentication and authorization limits

- **Delegated only.** No application-only permissions and no client-credentials flow for Work IQ; personal Microsoft accounts are not supported. The service-to-service route is on-behalf-of with a confidential client, not app-only.
- **Admin consent required** for all three delegated Work IQ permissions.
- **No numeric Work IQ rate limit was found in public docs.** Do not invent one. 401 vs 403 troubleshooting includes audience, scope claim, admin consent, user access, tenant policy and billing coverage; a 403 is not always "missing scope".
- **Conditional Access / claims challenges.** CA is mentioned as a tenant requirement, but the reviewed Work IQ docs do not enumerate CA policy behaviour or claims-challenge handling. Studio does not implement `WWW-Authenticate` claims challenges or CAE handling; it validates token shape and expiry, and relies on Entra token responses. Verify before relying on CA-protected tenants.
- **Scope-to-capability is a local heuristic.** Studio's profile capability list comes from selected scopes, not from the server. It does not prove consent, policy coverage, billing or tool availability. E.g. adding `WorkIQAgent.Ask` marks Ask capabilities "configured" even if no admin has consented or no billing exists.
- **Read-only mode is not a security boundary.** It blocks write-like tools in Studio's UI/backend, but the OAuth grant can still include broad write access (`WorkIQAgent.Ask` includes write access available to agents; `WorkIQ.Act` is read+write). A user could use another client with the same token. Tenant policy, least-privilege consent and Entra controls remain authoritative.
- **No raw token exposure by design.** Access tokens remain in Rust memory; status is a claim summary. Access-token cache is lost on restart; refresh token is stored via the OS credential store. The refresh credential is keyed by a configuration hash; changing scopes, client ID or tenant requires sign-in again (the old keychain entry may not be proactively deleted until sign-out/delete).
- **Live sign-in is unverified.** PKCE S256, state, nonce, URL validation, loopback callback parsing, token exchange and refresh are covered by unit tests with mocked HTTP; no live Entra `/authorize`/`/token` round trip was performed. No live token refresh was performed. OS keychain behaviour was not verified on all three platforms.
- **No generic MCP OAuth discovery / dynamic client registration / protected-resource metadata workflow.** Studio uses existing Entra connection profiles; the Work IQ OAuth metadata URL is documented but not consumed automatically. Unauthenticated custom endpoints are supported with explicit no-auth selection.
- **Conditional access, device compliance, tenant restrictions** and other tenant controls may still block real requests; not tested.

## 3. MCP client limitations

- **Protocol versions implemented:** modern `2026-07-28` (stateless per-request metadata; probe `server/discover`) and legacy `2025-11-25` (initialize-based; probe modern, fallback on selected HTTP 4xx without JSON-RPC). Other revisions are not implemented. Work IQ docs show `2025-06-18` in a preview guide and link the `2025-11-25` spec; runtime negotiation must decide. There is no live evidence which revision Work IQ negotiates with this client.
- **Not implemented:** MCP resources/prompts browsing, sampling, roots, elicitation, multi-round-trip requests, MCP tasks extension, MCP Apps, Skills, Events, or generic OAuth. The client rejects non-`complete` `resultType` values (`input_required`, `task`) rather than pretending to continue.
- **Scope of schema editor:** the local JSON Schema validator is intentionally bounded. It handles the common subset used by the demo and typical tools. Unsupported keywords (`pattern`, `format`, `anyOf`/`oneOf` details, etc.) are reported as unvalidated keywords; it never claims full JSON Schema compliance. The server remains authoritative. `anyOf` fields fall back to a JSON textarea.
- **Large results:** response size caps are enforced (16 MB for HTTP results, 16 MB SSE, smaller error previews). Trace result display can be truncated by the JSON viewer and stored text; full raw JSON may not be shown at very large sizes.
- **Session persistence:** MCP sessions are in-memory and are not restored across route changes or restarts; the UI blocks changing connection while a call is in flight. Auto demo reconnect happens only when the last transport was demo. Live transports need reconnecting.
- **Tools change notifications:** server capability hints may advertise list changes, but Studio does not subscribe to or react to `notifications/tools/list_changed`; rediscover by reconnecting.
- **Cancellation:** HTTP cancellation is executed by cancelling/ignoring the client-side wait and has limited transport semantics (server may not observe it); for legacy it sends `notifications/cancelled`. For stdio it writes the notification. Write-like calls are not retried; an ambiguous outcome after timeout/cancel **may have changed data**. Studio tells the user this but cannot determine the remote outcome.
- **No automatic retry** of tool calls in the UI/backend. A user may manually invoke again after inspecting the result. Rate limits/retry hints (503/429 details) are displayed or returned as structured errors but not auto-acted on.
- **Header annotations:** `x-mcp-header` bindings are validated for static property chains and primitive values; invalid bindings are omitted with a warning; unsafe or sentinel-like values are base64-encoded using the modern MCP convention. This was not tested against a live Work IQ server.
- **Modern vs legacy differences:** only legacy sends session id/initialize and DELETE/cancel notifications per spec; tests cover modern and legacy mock servers. Work IQ's actual expected revision is unverified.

## 4. Work IQ data and policy limitations (not implemented in 0.1)

- Studio does not implement Work IQ tenant policy configuration, policy simulation, admin consent granting, service-principal provisioning, billing/spending-policy setup, or app registration creation. It links to docs and tells you these are tenant-admin tasks.
- Work IQ MCP path allow-lists and mutation governance live server-side. Studio's own tool classification is a client UX safeguard, not a Work IQ policy check.
- Work IQ `retrieve` result metadata/sensitivity labels and citations are displayed only as untrusted data in the demo. The UI does not verify links, call Microsoft Graph, evaluate DLP, or interpret `contentProtection`.
- Untrusted-content sanitization is preview and incomplete by Microsoft's own docs (e.g. `fetch` sanitization applies only with `query` on limited fields). Studio does not assume sanitized output is safe and does not execute instructions found in tool descriptions/results.

## 5. Copilot APIs limitations (Retrieval Inspector and Chat API preview added; others not implemented in 0.1)

- **Copilot Retrieval API:** direct Graph client implemented in the **Copilot Retrieval Inspector** (enhanced 2026-12-20), but **not live-verified**. Supported: natural-language query, one data source per request (SharePoint, OneDrive for Business, externalItem), 1–25 results, optional KQL filter, requested resource metadata and connector connection IDs; response extracts, optional cosine-similarity score, object-shaped sensitivity label and metadata; no separate citation object is invented. A/B comparison uses one Graph JSON `$batch` on desktop (Rust accepts 1–20 subrequests). Opt-in Graph beta adds safe thumbnails (PNG/JPEG/WebP/GIF only) and extract page numbers. Client latency and only response-reported usage/cost are shown; sanitized Markdown/JSON reports and retrieval traces are recorded. Documented constraints: query ≤1,500 chars, 1–25 results, 200 requests/user/hour. Licences/billing, tenant enablement and admin consent are tenant-admin matters and untested here; live beta and `$batch` remain unverified.
- **Graph-hosted Copilot Chat API:** preview only, beta endpoints only. Current permission list is broad (all of `Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`); **`CopilotChat.Read` is not in the current permission table** despite older references. The `#/chat` playground implements a synthetic demo and a mocked desktop beta path (create, chat, chatOverStream snapshots); it is **not live-verified**, not production-ready and not Work IQ REST chat. Streams return conversation snapshots to completion, not token deltas; no adaptive cards, saved chats or image display. See [FEATURES.md](../../FEATURES.md).
- **Work IQ REST Chat:** implemented at `#/workiq-rest` (synthetic demo + mocked desktop path): fixed production `/rest` or preview `/rest/beta`, conversation create, `/chat` and `/chatOverStream` SSE conversation snapshots, message/required IANA `locationHint.timeZone`/optional `additionalContext`/https file URIs/web grounding, `WorkIQAgent.Ask` gating and `protocol: rest` traces. **Not live-verified.** Streams complete before display; no token deltas, uploads, conversation listing/deletion, tools, long-running tasks or documented numeric REST rate limits. The 90 s timeout and context-size limits are Studio guards. It is not the Graph-hosted Copilot Chat API.
- **A2A Playground:** the `#/a2a` page implements a synthetic demo and mocked desktop path for 1.0/0.3 send, streaming send, get task, cancel task, a task/status/artifact timeline, replies to paused tasks, agent-card fetch/read and discovery steps. **Not live-verified.** No task subscription/resubscribe, push notifications, task list endpoint or general REST binding; A2A paused task semantics remain documented for 1.0 only. Work IQ Explorer also has a local pasted-card reader.
- **Graph Explorer:** `#/graph` implements a synthetic demo and mocked desktop path for delegated `graph.microsoft.com` v1.0/beta requests: GET/POST/PATCH/PUT/DELETE, JSON body, ConsistencyLevel option, response headers/JSON, paging/delta links, `$batch` rows, throttling hints, path permission hints and opt-in throttled-GET retries (twice max). Non-GET uses approval. **Not live-verified**; no Graph SDK snippets, no metadata browser beyond raw `$metadata`, permission hints cover common paths only.

## 6. Known official documentation conflicts (keep visible)

| Topic | Conflict | Studio handling |
|---|---|---|
| Work IQ permission count | One doc says "four permissions"; the permissions reference lists **three** delegated scopes and no application permissions | Use the three listed scopes; show research note |
| MCP tool count | Product overview says "10 generic tools"; tool reference lists **12** | Demo catalog has 12; categories are explicitly local labels |
| MCP categories | Overview says "four categories" but table lists three (Entity, Copilot, Schema) | Studio's catalog categories are local UX grouping; not a Microsoft contract |
| `search_paths` argument | Learn reference says `filter`; plugin README says `query` | Demo schema uses `filter`; live UI says live schema is authoritative |
| `get_schema.operationType` | `search_paths` reports `function`/`action` operations, but `get_schema` docs list only fetch/create/update | Flagged in notes; no hard-coded promise |
| `call_function` example | Example names argument `parentUrl`; schema says `functionUrl` | Demo follows live-style schema `functionUrl`; validator uses live tool schema |
| `list_agents` example request | Example shows `list_agent` singular; catalogue heading and plugin use `list_agents` | Demo uses `list_agents` |
| `delete_entity.agentId` description | Copy-pasted ask-agent wording vs "reserved future use" elsewhere | Not relied on in demo |
| Work IQ MCP protocol | Preview transcripts guide shows `2025-06-18`; tool reference links `2025-11-25`; recent MCP spec is `2026-07-28` | Client implements modern + `2025-11-25` legacy; live negotiation unverified |
| Copilot license prerequisite | Official pages conflict on whether a Microsoft 365 Copilot license is required for Work IQ API access | Record as unresolved in [LICENSING_AND_COST.md](./LICENSING_AND_COST.md); do not assert either side |
| CLI EULA | GA release labelled 1.0.1 but EULA says pre-release/evaluation | Do not auto-accept; user must review |
| Work IQ tools on REST | Migration page said MCP tools were "planned to become available over REST in November 2026" | Current state unverified; not implemented |
| Preview SharePoint scope | `/sharepoint` paths hidden with `WorkIQAgent.Ask` alone; require `WorkIQ.Read`/`WorkIQ.Act` | Not implemented; research note only |

## 7. Environment limitations of this deliverable

- No tenant sign-in, refresh, service-principal enablement, admin consent, Work IQ billing or live MCP call was possible; live flows remain unverified.
- The Rust backend's Tauri debug binary compiles, but packaged/platform-specific installers, signing, notarization and runtime checks on Windows/Linux were not performed. The browser preview is offline-only; real MCP/auth features require the desktop runtime.
- OS keychain behaviour differs across macOS, Windows and Linux Secret Service; only compilation/unit-level validation was done here (macOS).
- Cross-platform builds in CI are configured as a workflow but have not yet run.

## 8. What would change these conclusions

1. A non-production Microsoft 365 tenant with a test Entra app registration, admin consent and Work IQ enablement.
2. A billing/spending policy covering Work IQ API use and a test user.
3. Live `tools/list` capture to confirm protocol revision, tool names, schemas, annotation values and whether `retrieve` is present.
4. Live OAuth sign-in/refresh/consent error captures (without tokens) to validate the PKCE flow.
5. Platform credential-store tests on macOS, Windows and Linux.

Until then, treat all live-tagged UI features as **wired but unverified** and the synthetic demo as the verification surface. See [TECHNICAL_FEASIBILITY.md](./TECHNICAL_FEASIBILITY.md).
