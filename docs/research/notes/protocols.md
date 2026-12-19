# Protocol research notes — MCP and A2A

Verification date: **2026-12-18**. All URLs below were opened on that date unless marked otherwise. Local Work IQ documentation was read from the `/tmp/m365copilot-docs` clone at commit `05bb80f4a1f52aa1344b3db9fbf3c0c8bb6b75a4` (2026-12-17) and `/tmp/workiq-research` clones of `microsoft/work-iq` and `microsoft/work-iq-samples`.

Status key: **[Verified]** = stated by a primary source listed here; **[Analysis]** = our inference/recommendation, not a vendor statement; **[Not found]** = searched the cited sources and did not find it (not proof of absence).

## 1. Model Context Protocol (MCP)

### 1.1 Current specification and version negotiation

- **Current revision: `2026-07-28`** — the specification site's "latest" page resolves to `/specification/2026-07-28` [Verified]. The previous revision is `2025-11-25` [Verified, changelog].
  - https://modelcontextprotocol.io/specification/latest (→ 2026-07-28)
  - https://modelcontextprotocol.io/specification/2026-07-28/changelog
- **No negotiation handshake in the current revision.** Every request declares its protocol version in `_meta` (`io.modelcontextprotocol/protocolVersion`), plus `io.modelcontextprotocol/clientCapabilities`; `clientInfo` is optional but SHOULD be sent. On HTTP the same version is mirrored in the `MCP-Protocol-Version` header, which must match the body. If a server does not support the requested version it MUST return `UnsupportedProtocolVersionError` (`-32022`) with the versions it supports (`data.supported`); the client SHOULD retry with one of them. Servers MUST implement `server/discover`; clients MAY call it first or simply invoke a method and handle the error. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
  - https://modelcontextprotocol.io/specification/2026-07-28/server/discover
  - https://modelcontextprotocol.io/specification/2026-07-28/basic
- **Legacy (2025-11-25 and earlier) handshake.** Client sends `initialize` with `protocolVersion`, `capabilities`, `clientInfo`; server replies with a version (same if supported, otherwise another it supports); client then sends `notifications/initialized`. If the client does not support the returned version it SHOULD disconnect. Later HTTP requests carry `MCP-Protocol-Version`. [Verified]
  - https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
- **Modern vs legacy vs dual-era.** Modern versions (`2026-07-28`+) put version, identity, and capabilities in per-request metadata; legacy versions (`2025-11-25` and earlier) use `initialize`. A dual-era server MAY support both. A dual-era client probes with `server/discover` on stdio and falls back to `initialize` on any error that is not a recognized modern error; on Streamable HTTP it tries a modern request and only falls back on a 400 whose body is not a recognized modern JSON-RPC error. Era detection is cached per server process/origin. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning (Backward Compatibility and compatibility matrix)
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio (Backward Compatibility)
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http (Backward Compatibility)
- **Major `2026-07-28` changes relevant to a client/workbench** [Verified, changelog]: removal of protocol-level sessions and `Mcp-Session-Id`; removal of the `initialize`/`initialized` handshake; `server/discover`; HTTP GET stream removed in favour of `subscriptions/listen` POST-response streams; removal of `Last-Event-ID`/resumability; `ping`, `logging/setLevel`, and `notifications/roots/list_changed` removed; tasks moved out of core into the official `io.modelcontextprotocol/tasks` extension; multi-round-trip requests (MRTR) replace server-initiated requests; every result carries `resultType` (`"complete"`, `"input_required"`, or extension values such as `"task"`); required `Mcp-Method` / `Mcp-Name` HTTP headers and optional `x-mcp-header` tool-parameter mirroring; cache fields `ttlMs`/`cacheScope`; roots, sampling, logging deprecated; OAuth Dynamic Client Registration deprecated.
- **Work IQ MCP protocol revision: [Not found].** The Work IQ MCP docs at `/tmp/m365copilot-docs/docs/work-iq/mcp/*` do not state a protocol revision, and their examples use `structuredContent` (introduced before 2026-07-28) without showing the handshake. [Analysis] The workbench must therefore be **dual-era** and treat Work IQ as a remote Streamable HTTP endpoint whose era is discovered at connect time; do not hard-code a 2026-07-28-only client.

### 1.2 JSON-RPC 2.0 basics

- All MCP messages MUST follow JSON-RPC 2.0. Requests have `jsonrpc: "2.0"`, a string or integer `id` that MUST NOT be null and MUST NOT be reused while a response is outstanding, `method`, and optional `params`. Responses echo the `id` and carry either `result` or `error`; modern results MUST include `resultType`. Notifications have no `id` and MUST NOT be answered. Server-error range is split: `-32020`–`-32099` reserved for MCP (`-32020` HeaderMismatch, `-32021` MissingRequiredClientCapability, `-32022` UnsupportedProtocolVersion); `-32000`–`-32019` legacy/implementation-defined. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic
- MCP is explicitly **stateless**: servers must not rely on prior requests on the same connection for capabilities/version/identity; cross-call state must use explicit handles in arguments. An open stdio process is not a session. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic (Statelessness)

### 1.3 Core methods: initialize / tools/list / tools/call

- `initialize` is the **legacy** handshake (`2025-11-25` and earlier); it is not in the modern flow. Modern equivalent for discovery is `server/discover`, which returns `supportedVersions`, `capabilities`, server `_meta`/`serverInfo`, optional `instructions`, and cache hints. [Verified]
  - https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
  - https://modelcontextprotocol.io/specification/2026-07-28/server/discover
- Servers offering tools MUST declare the `tools` capability. `tools/list` is paginated (`cursor` → `tools`, `nextCursor`) and (2026-07-28) cacheable (`ttlMs`, `cacheScope`). Tool entries include `name`, `title?`, `description?`, `icons?`, `inputSchema`, `outputSchema?`, `annotations?`. [Verified]
- `tools/call` sends `params.name` and `params.arguments`; a failed call is reported either as a JSON-RPC protocol error (unknown tool, malformed params) or as a tool-execution result with `isError: true` (actionable errors the model can fix). A modern server MAY instead return `resultType: "input_required"` with `inputRequests` and `requestState`; the client retries the original call with `inputResponses`, using a new JSON-RPC id. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/server/tools
- **`inputSchema` is a JSON Schema object**, not `null`; default dialect is JSON Schema 2020-12 when `$schema` is absent, and implementations MUST support 2020-12 and validate against the declared/default dialect. External network `$ref` MUST NOT be dereferenced automatically; optional non-local refs must be off by default, allowlisted, timeout/size bounded. Composition keywords should be resource-bounded. `outputSchema` is also JSON Schema. For no-parameter tools the recommended schema is `{ "type": "object", "additionalProperties": false }`. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic (JSON Schema Usage)
  - https://modelcontextprotocol.io/specification/2026-07-28/server/tools
- **`structuredContent` vs `content`.** `content` is the unstructured array of typed blocks (`text`, `image`, `audio`, `resource_link`, embedded `resource`). `structuredContent` is a JSON value (object, array, string, number, boolean, null) conforming to `outputSchema` if declared; clients SHOULD validate it against `outputSchema`; servers MUST conform when an output schema exists. For backward compatibility a server that returns structured content SHOULD also put the serialized JSON in a `text` content block, but the structured field is authoritative. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/server/tools
  - Work IQ docs make this operational: read retrieved content from `structuredContent["application/vnd.ms-workiq.retrieval"].results`, **not** from `content`, which "can be empty even when results are returned" (see https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve, local `docs/work-iq/mcp/retrieve.md`). [Verified]

### 1.4 Progress and cancellation

- **Progress** is opt-in per request: client puts a unique string/integer `progressToken` in `params._meta`; server MAY send `notifications/progress` with `progressToken`, monotonically increasing `progress`, optional `total` and `message`. Notifications MUST stop after completion. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/progress
- **Cancellation** is transport-specific in `2026-07-28`: on stdio the client MUST send `notifications/cancelled` (`requestId`, optional `reason`); on Streamable HTTP closing the SSE response stream is the cancellation signal and `notifications/cancelled` is neither required nor expected. Servers SHOULD stop work and MUST NOT send further messages for the cancelled request; clients SHOULD ignore late responses. Implementations SHOULD set per-request timeouts. (Cancellation is best-effort; races are expected.) [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/cancellation
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- In `2025-11-25`, cancellation was `notifications/cancelled` on either side; the `initialize` request MUST NOT be cancelled, and task-augmented requests MUST use `tasks/cancel` instead of the notification. [Verified] https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation
- [Analysis] A workbench tracing UI should show "cancellation requested" separately from "server acknowledged/stopped", since the protocol makes no such ack. The legacy adapter must switch back to notification-based cancellation; the modern HTTP rule is different.

### 1.5 Tasks (long-running work)

- In `2026-07-28` tasks are an **official extension**, `io.modelcontextprotocol/tasks`, not core. Clients opt in via `extensions` in `io.modelcontextprotocol/clientCapabilities`; servers advertise it in `server/discover` capabilities. A server may answer a supported request with `CreateTaskResult` (`resultType: "task"`, `taskId`, status, TTL, suggested `pollIntervalMs`) or the ordinary result; it MUST NOT return a task to a client that did not declare support. [Verified]
  - https://modelcontextprotocol.io/extensions/tasks/overview
  - https://modelcontextprotocol.io/specification/2026-07-28/changelog (item 6)
- Methods: `tasks/get` (poll), `tasks/update` (supply input for `input_required`), `tasks/cancel` (cooperative). Statuses: `working`, `input_required`, `completed`, `failed`, `cancelled`; terminal ones are `completed`, `failed`, `cancelled`. Optional push via `notifications/tasks` on a `subscriptions/listen` stream. Task IDs should be persisted to resume after restart. [Verified]
- History: `2025-11-25` had experimental **core** tasks (capabilities `tasks`; `tasks/get`, `tasks/result`, `tasks/list`, `tasks/cancel`); `2026-07-28` replaced this with the polling extension, removed `tasks/result` and `tasks/list`, and added `tasks/update`. [Verified, changelog; 2025-11-25 lifecycle]
- **Work IQ MCP tasks: [Not found]** in the Work IQ MCP docs; its long-running pattern is instead exposed through A2A task states and interactive pausing (see below). [Analysis] Do not assume Work IQ MCP uses the MCP Tasks extension.

### 1.6 Transports

**stdio** [Verified, https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio]

- Client launches the MCP server as a subprocess; server reads JSON-RPC from `stdin`, writes to `stdout`. One message per line, newline-delimited, no embedded newlines; nothing but valid MCP messages on `stdout`; `stderr` is free-form logging and MUST NOT be treated as error-only.
- In modern versions all request metadata is inline in the JSON-RPC body (no HTTP header layer). Server MUST NOT send JSON-RPC *requests*; server→client interactions travel in `InputRequiredResult` replies.
- Cancellation: `notifications/cancelled` (see above). Shutdown: close stdin, wait for exit, then escalate SIGTERM→SIGKILL (Windows: TerminateProcess/Job Objects); servers should exit on EOF. Unexpected exit: client SHOULD restart; stateless protocol, in-flight work is lost.
- [Analysis] Windows needs explicit handling: child processes, newline binary framing, UTF-8 decoding, stderr pumping, and no console window flashing are implementation concerns the spec does not solve.

**Streamable HTTP** [Verified, https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http]

- One MCP endpoint accepting POST. Client sends every request/notification as its own POST, `Accept: application/json, text/event-stream`. Response is either a single JSON object or an SSE stream scoped to that request, ending with the response. Notifications accepted → `202 Accepted` with no body.
- Required headers (2026-07-28): `MCP-Protocol-Version`, `Mcp-Method`, and for tool/resource/prompt lookups `Mcp-Name`; `Mcp-Param-*` where a tool's `inputSchema` marks a parameter with `x-mcp-header`. Header/body mismatch → `400` + `-32020`. Non-ASCII/unsafe header values use the `=?base64?…?=` sentinel.
- Servers MUST validate `Origin` on all incoming connections (403 for invalid origin), SHOULD bind localhost only when local, SHOULD authenticate. Before 2026-07-28, Streamable HTTP had `Mcp-Session-Id`, an optional GET SSE stream, server→client requests on SSE, and `Last-Event-ID` resumability — all removed in the current revision. Servers may still see legacy clients; dual-era handling is described on the same page.
- [Analysis] CORS is a browser concern layered on top of the spec's Origin *validation* requirement: a browser-based client needs the server's `mcp-session-id`/custom-header allowances and exact origin; the Tauri webview origin differs from a browser dev-server origin. Rust-side HTTP avoids browser CORS entirely.

**HTTP+SSE (2024-11-05)** is **Deprecated** (since `2025-03-26`); new implementations SHOULD NOT adopt it; existing ones SHOULD migrate; it is eligible for removal and listed in the deprecated-features registry. Legacy fallback detection (POST first, GET and wait for `endpoint` event on 400/404/405 without a modern JSON-RPC body) is still documented for compatibility. [Verified]

### 1.7 Authorization for remote MCP (OAuth)

- Authorization is optional; when supported, HTTP transports SHOULD conform, stdio SHOULD NOT and instead take credentials from the environment. Basis: OAuth 2.1 draft (`draft-ietf-oauth-v2-1-13`), RFC 6750, RFC 8414, RFC 7591, **RFC 8707 resource indicators**, **RFC 9728 protected resource metadata**, RFC 9207 issuer identification, Client ID Metadata Documents, OIDC discovery. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- **Discovery.** Server returns `401` with `WWW-Authenticate: Bearer resource_metadata="…"`; client fetches protected-resource metadata per RFC 9728; MCP servers MUST implement RFC 9728 and clients MUST use it to find authorization servers. Authorization-server metadata via RFC 8414 or OIDC discovery (servers MUST provide at least one; clients MUST support both). [Verified]
- **Client registration.** Clients MUST obtain a client id through one of: Client ID Metadata Documents (SHOULD be supported), pre-registration, or Dynamic Client Registration (MAY; DCR deprecated in 2026-07-28). [Verified]
- **Resource indicators.** Clients MUST implement RFC 8707: `resource` must be in both authorization and token requests and identify the canonical MCP server URI (no fragment; lowercase scheme/host). Servers MUST validate tokens were issued for them as audience; clients MUST NOT send tokens issued by a different authorization server. [Verified]
- **Tokens.** `Authorization: Bearer` on every HTTP request; tokens MUST NOT be in query strings. PKCE, `state`, and RFC 9207 `iss` validation (compare against the recorded issuer; reject on mismatch, including error responses). 401 for missing/invalid token; 403 for insufficient scope; scope challenges may trigger step-up authorization; the client accumulates previously granted scopes. `WWW-Authenticate` scope is authoritative for the current operation. [Verified]
- **Work IQ specifics** [Verified, local Work IQ docs]: MCP endpoint `https://workiq.svc.cloud.microsoft/mcp`; OAuth protected-resource metadata at `https://workiq.svc.cloud.microsoft/.well-known/oauth-protected-resource`; Microsoft Entra delegated auth with broad scope `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask` (application permissions not supported; admin consent required). Docs: https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview and `/permissions`. [Not found] the exact authorization-server metadata URLs, token endpoint, client-registration method (CIMD/DCR/pre-registered) for Work IQ; a workbench must discover these at runtime via PRM rather than hard-code an Entra authority.

### 1.8 Security requirements and best practices

- **DNS rebinding / Origin validation.** Streamable HTTP servers MUST validate `Origin` on all connections (403 on invalid) and SHOULD bind to 127.0.0.1 only and authenticate; otherwise attackers can use DNS rebinding against local servers. Local-server guidance adds: binding to 127.0.0.1 is *not* an authentication boundary; local listeners need real authentication and origin validation. [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
  - https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
- **Token passthrough is forbidden.** Servers MUST NOT accept tokens not explicitly issued for them; MUST NOT accept or transit other tokens; audience validation is mandatory. The security guide calls token passthrough an explicit anti-pattern and describes confused-deputy, audit and trust-boundary risks. [Verified]
  - https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices (Token Passthrough); specification authorization above.
- **Tool descriptions are prompt-injection surface.** "Installing a server is not the last trust decision. At runtime, the server sends your client its tool names and descriptions, and the model reads them as instructions — an injection surface that install-time review does not cover." Guidance: read the tool list without a model in the loop (MCP Inspector does this), prefer clients that pin tool definitions and re-prompt on change, keep the tool roster small. The guide names *tool poisoning*, *tool shadowing*, and *rug pulls* (definitions changing after approval). [Verified]
  - https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security (Treat Tool Definitions as Untrusted Input)
  - The tools spec adds: tool annotations are untrusted unless from trusted servers, tools are model-controlled, and there SHOULD be a human able to deny calls. [Verified, .../server/tools]
- **Local server trust model.** A stdio server is an ordinary child process with the user's full file/network/environment access; the stdio transport is not a sandbox and SDKs assume full trust between peers. One-click local config MUST show the exact untrusted command and get explicit approval; clients SHOULD sandbox/limit filesystem/egress; credentials should be per-server and kept out of plaintext config (OS secret store such as macOS Keychain, Windows Credential Manager, freedesktop Secret Service). [Verified]
  - https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio
  - https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
- **OAuth client SSRF and URL handling.** OAuth metadata URLs can point at internal/metadata addresses; clients SHOULD require HTTPS (loopback exception for dev), block private/link-local ranges, validate redirects, and pin DNS; MUST validate authorization URL schemes (`https`, loopback `http` only) and reject `javascript:`/`data:`/`file:` etc.; MUST NOT use shell commands to open URLs. [Verified, security_best_practices]
- **Localhost redirect URI risks.** Native clients using `localhost` callbacks cannot prove which local process is listening; the spec documents impersonation risk for Client ID Metadata Documents and the need for authorization-server warnings and clear redirect-host display. [Verified, security_best_practices → Localhost Redirect URI Impersonation]
- **Other documented issues:** state handle hijacking (state handles are not authentication), scope minimization, mix-up attacks (RFC 9207 `iss`), OAuth client URL validation leading to XSS→stdio RCE in proxy architectures, SSRF against authorization servers, and consent requirements for local installation. [Verified, security_best_practices]

## 2. Agent2Agent (A2A)

### 2.1 Current version and Work IQ support

- **Current A2A specification: v1.0** (the site's latest spec has `TASK_STATE_*` enums, `SendMessage` methods, `supportedInterfaces`; "What's New in v1.0" documents the break from v0.3.0). [Verified]
  - https://a2a-protocol.org/latest/specification/
  - https://a2a-protocol.org/latest/whats-new-v1/
  - Official proto: https://raw.githubusercontent.com/a2aproject/A2A/main/specification/a2a.proto (package `lf.a2a.v1`)
- **Work IQ supports both v1.0 and v0.3**, selected per request by the `A2A-Version` header. **If the header is omitted, Work IQ defaults to 0.3 for backward compatibility**; v1.0 method names require `A2A-Version: 1.0`. [Verified]
  - Work IQ A2A overview: https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview (local `docs/work-iq/a2a/overview.md`)
- Work IQ's A2A endpoint is JSON-RPC only: `POST https://workiq.svc.cloud.microsoft/a2a/`; the quickstart says Work IQ accepts v1.0 over JSON-RPC and "might expose" the REST binding (`/v1/message:send`) in a future update. [Verified, local `docs/work-iq/a2a/quickstart.md`]
- Version differences: v1.0 renamed operations (`message/send`→`SendMessage`, `message/stream`→`SendStreamingMessage`, `tasks/get`→`GetTask`, `tasks/cancel`→`CancelTask`, `tasks/resubscribe`→`SubscribeToTask`), added `ListTasks`, changed enums from kebab-case to `SCREAMING_SNAKE_CASE`, removed the `kind` discriminator from parts/stream events, restructured the Agent Card (`supportedInterfaces`, `supportedInterfaces[].protocolVersion`), and added `GetExtendedAgentCard`. [Verified, whats-new-v1]
- Work IQ quickstart shows both headers on v1.0 calls (`Authorization: Bearer …`, `A2A-Version: 1.0`); auth is Entra delegated, same `WorkIQAgent.Ask` family as MCP; the sample client registers `http://localhost` as a redirect URI and uses PKCE/browser or device-code fallback. [Verified, local a2a quickstart; https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/quickstart]

### 2.2 Agent Card discovery

- Standard: `GET https://{agent-server-domain}/.well-known/agent-card.json` (RFC 8615 style); clients can also use curated registries or direct configuration. [Verified, https://a2a-protocol.org/latest/topics/agent-discovery]
- Work IQ hosts cards at `https://workiq.svc.cloud.microsoft/a2a/.well-known/agent-card.json`, and at `https://workiq.svc.cloud.microsoft/a2a/{agent-id}/.well-known/agent-card.json` for a specific agent. The Work IQ sample request includes `Authorization: Bearer …` and `A2A-Version: 1.0`. [Verified, local a2a/overview.md]
- Work IQ's sample card (v1.0 shape): `name`, `description`, `version`, `supportedInterfaces[{url, protocolBinding:"JSONRPC", tenant:null, protocolVersion:"1.0"}]`, `capabilities{streaming:true, pushNotifications:false, extensions:[], extendedAgentCard:null}`, `provider`, `skills`, `defaultInputModes:["text"]`, `defaultOutputModes:["text"]`, `securitySchemes:null`, `securityRequirements:null`, `signatures:null`. [Verified]
- v1.0 Agent Card fields from the proto: `supportedInterfaces` (required, first preferred; each has `protocolBinding`, `protocolVersion`, optional `tenant`), `capabilities` (streaming, pushNotifications, extensions, extendedAgentCard), `securitySchemes`/`securityRequirements`, `defaultInputModes`/`defaultOutputModes`, `skills`, `signatures`; optional extended card requires auth via `GetExtendedAgentCard`. A2A v1.0 adds JWS signatures (RFC 8785 canonicalisation, RFC 7515). [Verified, a2a.proto; whats-new-v1]

### 2.3 JSON-RPC methods and task model (v1.0)

| Operation | JSON-RPC method (v1.0) | Work IQ support |
|---|---|---|
| Send message (sync) | `SendMessage` | Yes [Verified] |
| Send streaming message | `SendStreamingMessage` | Yes [Verified] |
| Get task | `GetTask` | Yes [Verified] |
| List tasks | `ListTasks` | [Not found] in Work IQ docs (new in v1.0) |
| Cancel task | `CancelTask` | Yes [Verified] |
| Subscribe to task | `SubscribeToTask` | Yes [Verified] |
| Push notification config (create/get/list/delete) | `CreateTaskPushNotificationConfig`, `GetTaskPushNotificationConfig`, `ListTaskPushNotificationConfigs`, `DeleteTaskPushNotificationConfig` | Work IQ card advertises `pushNotifications:false`; not documented as supported |
| Extended card | `GetExtendedAgentCard` | Not shown in Work IQ docs |

Sources: https://a2a-protocol.org/latest/specification/ (§3.1, §9.4) and https://raw.githubusercontent.com/a2aproject/A2A/main/specification/a2a.proto; Work IQ: https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview.

- `SendMessage` returns either `{ "task": Task }` or `{ "message": Message }`; `SendStreamingMessage` returns a stream of `StreamResponse` payload variants: `task`, `message`, `statusUpdate` (`TaskStatusUpdateEvent`), `artifactUpdate` (`TaskArtifactUpdateEvent`). In Work IQ's v1.0 examples, a sync response is `result.task` with `status.state`; streaming status is at `result.statusUpdate.status.state`; streaming task snapshots use `result.task.status.state`. [Verified, a2a.proto; Work IQ handle-task-interactions.md]
- `Task`: `id`, `contextId`, `status{state, message?, timestamp?}`, `artifacts[]`, `history[]`, `metadata?`. `Message`: `messageId`, `contextId?`, `taskId?`, `role` (`ROLE_USER`/`ROLE_AGENT`), `parts[]`, `metadata?`, `extensions[]`, `referenceTaskIds[]`. `Artifact`: `artifactId`, `name?`, `description?`, `parts[]`, `metadata?`. [Verified, a2a.proto]
- **Task states (v1.0 enum `TaskState`)**: `TASK_STATE_UNSPECIFIED`, `TASK_STATE_SUBMITTED`, `TASK_STATE_WORKING`, `TASK_STATE_COMPLETED` (terminal), `TASK_STATE_FAILED` (terminal), `TASK_STATE_CANCELED` (terminal), `TASK_STATE_INPUT_REQUIRED` (interrupted), `TASK_STATE_REJECTED` (terminal), `TASK_STATE_AUTH_REQUIRED` (interrupted). [Verified, a2a.proto]
- **Text parts (v1.0)**: a `Part` contains exactly one of `text`, `raw` (base64 bytes), `url`, `data` (arbitrary JSON value), plus optional `mediaType`, `filename`, `metadata`. There is no `kind`/`type` discriminator in v1.0. Wire examples use `{"text":"…"}` for text and `{"mediaType":"application/vnd.ms-workiq.interaction+json","data":{…}}` for structured data. [Verified, a2a.proto; whats-new-v1; Work IQ docs]
- **`input-required` / `auth-required` verified in Work IQ v1.0.** Work IQ can pause at `TASK_STATE_AUTH_REQUIRED` (connected-service sign-in) or `TASK_STATE_INPUT_REQUIRED` (confirmation or additional input). The pause message's data part with media type `application/vnd.ms-workiq.interaction+json` carries an `auth-required` or `input-required` object (e.g. `signInUrl`, `sourceRequestId`, `actionId`). The client resumes the same task (`message.taskId`, same `contextId`) with an `auth-response`, `confirmation-response`, or `user-input-response` data part; after sign-in send `auth-response.status: "Complete"`. Do not auto-resend after a timeout — call `GetTask`/`SubscribeToTask` to recover the observation. [Verified]
  - https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/handle-task-interactions (local `docs/work-iq/a2a/handle-task-interactions.md`)
- Multi-turn: pass `contextId` from the previous response; `taskId` continues a specific task; once terminal a task cannot restart — refinements start a new task in the same context with `referenceTaskIds`. v1.0 adds cursor pagination and `ListTasks`. [Verified, A2A docs; Work IQ a2a overview]

## 3. Implications for Work IQ Studio (analysis, not vendor statements)

- Build the MCP layer as a **dual-era client**: probe `server/discover` on stdio, try a modern request on HTTP, fall back to `initialize` only under the documented rules, and keep legacy 2025-11-25 semantics isolated behind one adapter. [Analysis]
- Record protocol-level events (requests, responses, SSE frames, timestamps, header/body mismatch, OAuth redirects) rather than only tool results; Work IQ's authoritative payload often sits in `structuredContent` while `content` can be empty. [Analysis]
- Treat every tool description, resource, prompt, and MCP server `instructions` field as untrusted text; store a hash of tool definitions and flag changes (MCP's "tool poisoning"/rug-pull guidance). [Analysis]
- MCP Tasks are an optional extension; A2A's task lifecycle is mandatory for Work IQ A2A. Model them as separate workflow objects, not one generic "task". [Analysis]

## Source log (all retrieved 2026-12-18)

- MCP specification: https://modelcontextprotocol.io/specification/2026-07-28 ; versioning: https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning ; changelog: https://modelcontextprotocol.io/specification/2026-07-28/changelog ; deprecated registry: https://modelcontextprotocol.io/specification/2026-07-28/deprecated
- MCP base: https://modelcontextprotocol.io/specification/2026-07-28/basic ; discover: https://modelcontextprotocol.io/specification/2026-07-28/server/discover ; tools: https://modelcontextprotocol.io/specification/2026-07-28/server/tools ; progress: https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/progress ; cancellation: https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/cancellation
- MCP transports: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio ; https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- MCP authorization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization ; security: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices ; local servers: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
- MCP tasks extension: https://modelcontextprotocol.io/extensions/tasks/overview ; legacy lifecycle: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
- A2A: https://a2a-protocol.org/latest/specification/ ; https://a2a-protocol.org/latest/whats-new-v1/ ; https://a2a-protocol.org/latest/topics/agent-discovery ; https://a2a-protocol.org/latest/topics/key-concepts ; https://raw.githubusercontent.com/a2aproject/A2A/main/specification/a2a.proto
- Work IQ (retrieved 2026-12-18 from the 2026-12-17 docs clone; online equivalents): https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview ; …/work-iq/a2a/overview ; …/work-iq/a2a/handle-task-interactions ; …/work-iq/a2a/quickstart ; …/work-iq/mcp/retrieve ; …/work-iq/permissions
