# Work IQ & Microsoft 365 Copilot API capabilities

**Research snapshot:** 2026-12-18 (Europe/Stockholm). **Status:** documentation research only. No live Microsoft 365 tenant, Entra app registration, admin consent, Work IQ enablement or billing was available; nothing in this file is a claim that a live call was observed. Raw notes with page dates and full quotations live in [`docs/research/notes/`](./notes/).

This document records what the current public documentation says, separates **documented / preview / unknown**, and records where official sources disagree. Always re-check the live `tools/list`, agent card and API schema before building against a detail.

## 1. What Work IQ is

Work IQ is Microsoft's delegated, user-context API surface over Microsoft 365 work data. It exposes the same underlying capabilities through several protocols. They are **not interchangeable**: each has different response shapes, limits, governance and error behaviour.

- **Status:** Work IQ API reached **general availability on 2026-06-16** per Microsoft's licensing notice. No preview banner was present on the A2A, remote MCP, local MCP or REST production overview pages when checked.
- **Feature-level exceptions:** MCP `retrieve` is **public preview**. `retrieve` may be absent from a tenant's tool list. Untrusted-content sanitization is preview. Listen and real-time transcripts are preview. SharePoint/Office/Pages/Engage "tools" exposed as MCP resource paths are preview. `/rest/beta` is preview and not supported for production.
- **Positioning:** not a replacement for Microsoft Graph. Graph remains the direct resource API; Work IQ provides a Copilot/agent-mediated, policy-governed layer, including `ask` and grounding retrieval.

Sources: [Work IQ overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/) · [API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) · [Work IQ GA licensing notice](https://www.microsoft.com/en-us/licensing/news/work-iq-general-availability) · [MCP overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview) · [REST overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview).

## 2. Surface map

| Surface | Status | Endpoint | Wire notes |
|---|---|---|---|
| **Work IQ remote MCP** | Documented (GA), except `retrieve` preview | `https://workiq.svc.cloud.microsoft/mcp` | Streamable HTTP. Responses may be `application/json` or one-shot `text/event-stream`. OAuth protected-resource metadata: `https://workiq.svc.cloud.microsoft/.well-known/oauth-protected-resource` |
| **Work IQ local MCP** | Documented | Child-process **stdio** started by `workiq mcp` (or `npx -y @microsoft/workiq mcp`) | Different from the hosted plugin; transport version is handled by the CLI/MCP SDK |
| **Work IQ A2A** | Documented (GA) | `https://workiq.svc.cloud.microsoft/a2a/` (JSON-RPC 2.0 over HTTP POST) | `A2A-Version: 1.0` selects v1. Missing or `A2A-Version: 0.3` selects v0.3. Agent card at `https://workiq.svc.cloud.microsoft/a2a/.well-known/agent-card.json` |
| **Work IQ REST Chat** | Production path documented; `/rest/beta` preview | `https://workiq.svc.cloud.microsoft/rest` (+ `/beta`) → `POST /conversations`, `/conversations/{id}/chat`, `/conversations/{id}/chatOverStream` | `Authorization: Bearer …`, `Content-Type: application/json`; no API version header documented |
| **Work IQ CLI** | GA documented; EULA text conflicts | `@microsoft/workiq` npm package; `workiq ask`, `workiq mcp`, `workiq version` etc. | Local MCP stdio; not a wire inspector; Node.js required; EULA acceptance documented |
| **Copilot Retrieval API** | Documented (GA) on Microsoft Graph | `POST https://graph.microsoft.com/v1.0/copilot/retrieval` | **Different API** from Work IQ `retrieve`. Delegated `Files.Read.All` + `Sites.Read.All` (or `ExternalItem.Read.All`), one data source, query ≤1500 chars, 1–25 results, 200 requests/user/hour documented |
| **Graph-hosted Copilot Chat API** | Preview, **beta only** | `https://graph.microsoft.com/beta/copilot/conversations` and related | Not the same as Work IQ REST chat. Current docs require a broad permission set (see §6) |

> **Naming trap:** "Work IQ REST chat", "Copilot Chat API" and "MCP `ask`" are three different products/contracts. Do not route Copilot Chat API presets to `workiq.svc.cloud.microsoft/rest`.

## 3. Work IQ MCP

### 3.1 Discovery and handshake

- The main MCP documentation shows the endpoint and OAuth metadata; a preview real-time-transcripts guide spells out `MCP-Protocol-Version: 2025-06-18`, the `initialize` → `notifications/initialized` sequence, `Mcp-Session-Id` on subsequent requests, and `Accept: application/json, text/event-stream`.
- MCP spec revisions are independent of Work IQ's product status. This project targets the **modern stateless `2026-07-28`** revision first (`server/discover`, per-request `_meta`, `MCP-Protocol-Version` / `Mcp-Method` / `Mcp-Name` headers) and falls back to the **legacy `2025-11-25`** initialize-based sequence when the modern probe receives a non-JSON-RPC 400/404/405/406/415. That fallback is a client capability choice, not a claim that Work IQ requires `2026-07-28`.
- Treat the live `tools/list` and each live `inputSchema` as authoritative. Microsoft explicitly says tools and schemas change and `retrieve` is tenant-dependent.

### 3.2 Tool catalog in the public reference (12 tools)

The tool reference lists **12** tools. The product overview still says "10 generic tools" and the MCP overview says "four categories" while showing three. These documentation conflicts are recorded, not hidden.

| Tool | Class in Studio | Purpose and documented constraints |
|---|---|---|
| `retrieve` | Read tool (live policy can differ); **public preview** | Grounding results for a query using `grounding` (default) or `copilot` strategy. Results are in `structuredContent["application/vnd.ms-workiq.retrieval"]`, **not** the `content` array. |
| `ask` | **Unclassified / review-required** | Ask built-in Copilot or a named agent. Returns a JSON string in text content: `{response, conversationId}`. The documented `WorkIQAgent.Ask` grant includes write access available to agents. **Never auto-run.** |
| `list_agents` | Read | Lists agents usable with `ask`; text content is a JSON array of `{agentId, name, provider}`. |
| `fetch` | Read | Read one or more entities by relative path. `entityUrls` required. Default `$top` 25, max 100; chat messages capped at 10/request. `$skip`/`$skiptoken` blocked. |
| `fetch_blob` | Read | Fetch binary/base64 by path. 4 MB default limit; metadata + base64 in `structuredContent`. |
| `call_function` | Read | Call a Graph function or connector read. `functionUrl` required; `jsonBody` may be object or JSON string. Docs example has a defect (`parentUrl` name); follow live schema. |
| `get_schema` | Read | Get OpenAPI/JSON Schema/TypeScript for one operation. `operationType` required; docs list `fetch`, `create`, `update` (`function`/`action` gaps are unverified). Only Graph v1.0 paths currently. |
| `search_paths` | Read | Discover paths before other calls. Learn says the argument is `filter`; the plugin README says `query`. Live schema is authoritative. |
| `create_entity` | Write-like | Collection create. `parentUrl`, `jsonBody` (JSON-encoded **string**) required. Mutations blocked by default in tenant policy. |
| `update_entity` | Write-like | Update. `entityUrl`, `jsonBody` string required. |
| `delete_entity` | Write-like | Delete by `entityUrl`; 204 in structured content. |
| `do_action` | Write-like | Side-effecting action (`actionUrl`, optional JSON string `jsonBody`), e.g. send mail, move items, copy. Also used by preview Office/Pages actions. Mutations blocked by default. |

**`retrieve` details (preview):**

- Strategies: `grounding` searches M365 indexed content; `copilot` also searches connected enterprise sources. `GraphConnectors` is supported only with `copilot`. Dataverse and Power BI are not currently supported.
- `capabilities` is an allow-list: `People`, `Meetings`, `OneDriveAndSharePoint`, `Email`, `TeamsMessages`, `GraphConnectors`. Omit or use `[]` for all available.
- A non-default `agentId` must not be combined with a non-empty `capabilities` array.
- Read the authoritative payload from `structuredContent`, not `content`. It includes `results[]` with `markdown` and structured metadata (`id`, `resourceId`, `webUrl`, `entityUrl`, `entityType`, `driveId`, `itemId`, `chatId`, `teamId`, `channelId`, `messageId`, `sensitivityLabel`, `relevanceScore`, etc. when available). Old `markdown` / `retrievalHits` top-level shapes were replaced.
- Empty `results` can be a legitimate no-results answer. `isError: true` or `stoppedReason: "error"` signal tool-level failure. Policy denials should not be auto-retried.
- Following a returned link is a new authorization decision. Do not treat presence of an ID/link or an unrecognized `contentProtection` value as permission.

**Resource paths and policy:** relative paths such as `/me/messages`, `/me/events`, `/drives/{drive-id}/items/{id}/content`. Default allowed prefixes `/me/`, `/users/`, `/sites/`; blocked segments `/authentication/`, `/servicePrincipals/` by default. Tenant policy can change the effective set. Policy is a layer on top of Entra auth, OAuth scopes, and user permissions; it cannot grant access beyond the user's permissions. Default mutations are **off**. Policy changes may take up to 24 hours. `WorkIQAgent.Ask` alone hides preview `/sharepoint` paths; `WorkIQ.Read` or `WorkIQ.Act` is required for those preview read paths.

### 3.3 What Studio's conservative tool policy does

- Recognises documented read tools: `retrieve`, `fetch`, `fetch_blob`, `list_agents`, `get_schema`, `search_paths`, `call_function`.
- Recognises write-like tools: `create_entity`, `update_entity`, `delete_entity`, `do_action`, plus names ending in mutation verbs and unknown names (unclassified).
- Treats **`ask` as unclassified**: read-only mode blocks it; with read-only off it still needs one-off approval. Its server annotation may say `readOnlyHint: true`; Studio does not let that downgrade the classification.
- Server annotations can only **tighten** classification, never loosen it. Descriptions and annotations are untrusted server data. This local policy does not change your Entra grant.

## 4. A2A (agent-to-agent) in brief

- **Endpoint:** `https://workiq.svc.cloud.microsoft/a2a/`. JSON-RPC method names go in the POST body, not the URL path.
- **v1.0** via `A2A-Version: 1.0`: canonical methods include `SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`, `SubscribeToTask`; SCREAMING_SNAKE_CASE task states; flat field-presence parts without a `kind` discriminator; task responses under `result.task`.
- **v0.3** (default when the header is absent): older JSON-RPC method names (`message/send`, etc.) and `kind` discriminated parts. The Work IQ gateway makes version handling explicit and can return JSON-RPC `-32601` for mismatched methods.
- **Agent card:** `GET https://workiq.svc.cloud.microsoft/a2a/.well-known/agent-card.json`.
- **Paused interactions:** tasks in input-required/auth-required states are Work IQ-specific; handling is documented for **A2A 1.0 only**. Resume rules are nontrivial; a generic `SendMessage` implementation is not enough.
- A2A REST binding `/v1/message:send` exists in the open A2A spec but Work IQ docs say the gateway "might expose" it in a future update. Do not target it.

Sources: [A2A overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview) · [A2A quickstart](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/quickstart) · [A2A task interactions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/handle-task-interactions) · [A2A spec](https://a2a-protocol.org/latest/specification/).

**Studio status (2026-12-20):** the `#/a2a` A2A Playground implements a labelled synthetic demo and mocked desktop path for `A2A-Version` 1.0 and default 0.3: send, streaming send, get task, cancel task, task/status/artifact/message timeline, replies to paused tasks, agent-card fetch/read and discovery steps. Rust `a2a.rs` requires approval for message sending and bounds the exchange. **Not live-verified.** No task subscription/resubscribe, push notifications, task list or general REST binding. Work IQ Explorer also embeds the local pasted-card reader.

## 5. Work IQ REST Chat

- Production base `https://workiq.svc.cloud.microsoft/rest`; beta `/rest/beta` is preview. OAuth delegated token with `WorkIQAgent.Ask` (delegated only, no app-only) for the documented methods.
- Create a conversation with `POST /conversations`; send a turn with `POST /conversations/{conversationId}/chat`; stream with `chatOverStream` (SSE framing; check the docs for event structure rather than assuming OpenAI or Graph chat format).
- **Limits:** text-only responses, no actions, no long-running tasks; gateway timeouts are possible. Work IQ REST chat is **not** the Graph-hosted Microsoft 365 Copilot Chat API; they have different URLs, permission sets and status.

Sources: [REST overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview) · [Create conversation](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotroot-post-conversations) · [chat](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotconversation-chat) · [chatOverStream](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotconversation-chatoverstream).

**Studio status (2026-12-20):** the `#/workiq-rest` Work IQ REST Chat playground implements a labelled synthetic demo and a mocked desktop path: explicit production `/rest` (default) or preview `/rest/beta` paths; create conversation (`POST …/conversations` with `{}`), synchronous `/chat` and `/chatOverStream` SSE conversation snapshots; message, required IANA `locationHint.timeZone`, optional `additionalContext` (text items), https file URIs and per-turn web grounding; `WorkIQAgent.Ask` profile gating; `protocol: rest` traces. It is **not live-verified**. Streams are read to completion and returned as snapshots, not token deltas; no incremental paint, conversation save/listing or uploads. Text-only limits are shown in the page. See [FEATURES.md](../../FEATURES.md).

## 6. Microsoft Graph Copilot APIs (separate product family)

### 6.1 Copilot Retrieval API (GA documented)

- `POST https://graph.microsoft.com/v1.0/copilot/retrieval` (beta adds fields such as thumbnails; prefer v1.0 for production).
- Delegated permissions: `Files.Read.All` **and** `Sites.Read.All`, or `ExternalItem.Read.All`. This is a Microsoft Graph token, not a Work IQ token.
- Request: query ≤1500 characters, one data source per request, 1–25 results per request, up to 20 requests per batch (verify at build time), rate limit **200 requests/user/hour** documented. Response includes retrieval hits and extracts; no separate citation object.
- Licensing: usage-based Copilot Credits/pay-as-you-go according to current docs; check the Copilot APIs licensing page.
- This is the legacy/direct alternative to Work IQ MCP `retrieve`. Work IQ `retrieve` returns model-facing Markdown + metadata and uses MCP; it is not a drop-in REST equivalent.

Source: [Copilot Retrieval API](https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/api/ai-services/retrieval/copilotroot-retrieval) and the Graph REST reference; see notes for exact URLs.

**Studio status (2026-12-20):** Copilot Retrieval Inspector implements the direct Graph request flow: synthetic offline demo plus a desktop path through Rust to the fixed v1.0 endpoint, with opt-in beta evidence. It adds A/B comparison matched by normalized URL, a Graph JSON `$batch` path (Rust validates 1–20 subrequests and the union of required scopes; the UI sends two), beta `includeThumbnails` with safe thumbnail/page-number parsing, measured latency plus response-reported usage/cost only, sanitized Markdown/JSON report export, and sanitized retrieval traces (`protocol: graph`, `surface: retrieval`). Request/response shape and the 1–25/1,500-char limits are covered by Rust and TS tests and an in-process mock HTTP server. A 2026-12-19 live probe with a delegated Graph token (via Microsoft Graph Explorer, not a Studio sign-in) reached the exact endpoint and returned **HTTP 403 `Authorization Failed - User does not have valid license`**; the Rust client mapped it to `graph_forbidden`. Successful live retrieval, live beta and live `$batch` remain unverified. Still not implemented: automatic retry, background refresh, saved retrieval queries, beta `sharePointEmbedded`, or a UI for more than two comparison requests. See [ADR-0006](../adr/0006-copilot-retrieval-inspector.md).

### 6.2 Graph-hosted Copilot Chat API (preview / beta only)

- **Current docs list `beta` endpoints only.** Not a production surface.
- Current permission set documented for the chat endpoints: `Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`. **Do not substitute `CopilotChat.Read`**, which older material mentions; it is not in the current permission table checked.
- Work IQ REST chat requires `WorkIQAgent.Ask` against the Work IQ resource; do not mix tokens/audiences.

**Studio status (2026-12-20):** the `#/chat` Copilot Chat API playground implements a labelled synthetic demo and a desktop beta path through Rust (`chat.rs`): create conversation, synchronous `/chat`, `/chatOverStream` SSE conversation snapshots, attributions/sensitivity labels, seven-scope gating and sanitized `protocol: chat` traces. It is **not live-verified** and the capability map labels it Partial. Streamed calls are read to completion and return snapshots, not token deltas; no saved chats, adaptive-card rendering, image attribution display or incremental paint. No Graph v1.0 Chat endpoint is documented or called.

## 7. Work IQ CLI and official demo surfaces

- **CLI** `@microsoft/workiq`: npm `latest` 1.0.1 at research time; documented commands include ask and `workiq mcp` (local stdio). Work IQ Studio can detect a locally installed `workiq` by running `workiq version` (only when the user asks) and can launch `npx -y @microsoft/workiq mcp` through its stdio transport only after explicit trust confirmation. Studio does **not** install the CLI or accept its EULA.
- **EULA conflict:** CLI docs call 1.0.x GA while the shipped 1.0.1 EULA text is titled "Pre-Release or Evaluation Use Terms" and calls the software pre-release. Ask a maintainer/legal reviewer before redistributing or relying on that wording. Do not represent this as resolved.
- **Hosted demo** (`aka.ms/copilot.dev` Work IQ page): Microsoft's docs describe inspecting schemas, loading examples and previewing responses in Demo mode. It overlaps the schema-inspection entry point but docs do not describe local traces, collections, redaction or a workbench. Studio must not claim Microsoft has no similar UI.
- **Official MCP Inspector** is the reference generic MCP client and Microsoft docs point users to it; Studio is not positioned as a replacement for all of MCP Inspector's features (MCP Apps, Skills, Tasks, OAuth client registration, etc. are not implemented in 0.1 alpha).

## 8. What 0.1 alpha actually implements from this map

| Capability | 0.1 alpha reality |
|---|---|
| Work IQ-shaped synthetic MCP catalog (12 tools) | Implemented; **synthetic fixtures only**, local, labelled |
| Real MCP Streamable HTTP client (modern + legacy fallback) | Implemented and unit/integration tested against an in-process mock server; **no live Work IQ endpoint call was made** |
| Real MCP stdio client | Implemented and tested with Node fixtures; launching a real `workiq mcp` has not been exercised |
| Schema-aware form + raw JSON argument editor | Implemented for the bounded JSON Schema subset; unsupported keywords are disclosed, and the server remains the authority |
| Read-only mode, per-call approval, no automatic retry | Implemented locally in TypeScript and mirrored/enforced in Rust |
| Cancellation | Implemented for synthetic demo, HTTP, and stdio; ambiguous write outcomes are called out |
| Trace Inspector, Collections, Connections, Settings, Capability map | Implemented locally; see [FEATURES.md](../../FEATURES.md) for exact status |
| Copilot Retrieval Inspector (direct Graph) | **Implemented** synthetic demo (v1.0 + beta) and desktop Graph v1.0/beta/`$batch` paths wired and mock-tested; **live call unverified**; comparison, safe beta thumbnails/page numbers, latency/reported-usage, sanitized reports and retrieval traces are local/mock-verified |
| Copilot Chat API (Graph beta preview) | **Implemented synthetic demo + desktop beta path wired** (create, chat, chatOverStream snapshots; seven-scope gating, attribution rendering, chat traces); mocked-IPC only, **live call unverified**; no incremental stream/deltas |
| Work IQ REST Chat | **Implemented synthetic demo + mocked desktop path** (production and beta prefixes, create/chat/chatOverStream snapshots, WorkIQAgent.Ask gating, REST traces); **live unverified** |
| A2A Playground | **Implemented synthetic demo + mocked desktop path** (1.0/0.3 send, stream, get, cancel, paused replies, card fetch); **live unverified**; no subscription or push notifications |
| Graph Explorer | **Implemented synthetic demo + mocked desktop/mock-HTTP path** (v1.0/beta request builder, paging/delta, `$batch`, throttling hints, opt-in throttled GET retry, permission hints); **live unverified**; no SDK snippets or metadata browser |
| Remaining protocol work | Graph SDK snippets/metadata browser, A2A task subscription/push notifications, general REST builder; research/core only |
| Live tenant sign-in, refresh and MCP verification | **Blocked:** no tenant, consent, or billing available; live flows remain unverified |

## 9. Primary sources

- [Work IQ overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/) · [API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) · [Permissions reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) · [Enable Work IQ tenant](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq) · [MCP overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview) · [MCP tool reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) · [retrieve tool](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve) · [A2A overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview) · [REST overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview) · [CLI](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/cli) · [Copilot API docs](https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/api/ai-services/retrieval/copilotroot-retrieval) · [MCP spec](https://modelcontextprotocol.io) · [A2A spec](https://a2a-protocol.org/latest/specification/).
