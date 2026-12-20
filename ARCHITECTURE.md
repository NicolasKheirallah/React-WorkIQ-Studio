# Architecture

Work IQ Studio 0.1 alpha is a **Tauri 2 desktop application** with a React/Fluent UI front end, a Rust backend, and a small pure TypeScript core package. The browser preview runs only the offline synthetic demo. This document describes the intended system and the parts that exist today; status details live in [FEATURES.md](FEATURES.md), and live-tenant verification remains blocked.

## 1. System shape

```
┌──────────────────────────── Tauri WebView (React 19 + Fluent v9) ───────────────────────────┐
│  Sidebar · Topbar · CommandPalette · ToastStack                                              │
│  MCP Playground: tool catalog · request editor (form/JSON) · response · timeline             │
│  Copilot Retrieval Inspector (demo / Graph v1.0 or beta / compare) · Traces · Collections     │
│  Connections · Settings · Capability map                                                    │
│  Zustand preferences/profiles (webview storage) · library store (traces / saved requests)    │
└───────────────────────────────┬─────────────────────────────────────────────────────────────┘
                                │ Tauri invoke (typed JSON; sanitized models only)
┌───────────────────────────────▼───────────────────────────── Rust backend ──────────────────┐
│  lib.rs commands: app_info · open_external · auth_* · detect_cli · documents_* · mcp_*        │
│    · copilot_retrieval_run · copilot_retrieval_batch_run (fixed Graph endpoints only)        │
│    · copilot_chat_create · copilot_chat_turn · copilot_chat_turn_stream (Graph beta only)   │
│    · workiq_rest_create · workiq_rest_turn · workiq_rest_turn_stream (Work IQ REST)        │
│    · graph_request · a2a_send · fetch_metadata · mcp_read · mcp_wire                        │
│  auth: PKCE + loopback listener + token exchange/refresh · OS keychain via keyring · claims   │
│  mcp: tool headers · protocol (modern+legacy) · policy · http (Streamable HTTP) · stdio      │
│  graph: Retrieval validation · all-required scope check · fixed Graph POST / $batch            │
│  storage: rusqlite (traces, saved_requests) · cli: `workiq version` detection                 │
└───────────────┬──────────────────────────────┬───────────────────────────────┬──────────────┘
                │ HTTPS (reqwest, rustls)       │ child process stdio           │ local disk
      Work IQ remote MCP endpoint      workiq mcp / custom trusted command     SQLite + OS keychain
      Graph /copilot/retrieval (fixed)  (no shell; explicit trust)             + webview storage
      Entra login/token endpoints
```

Also in the repository: `packages/core` (redaction, policy, bounded JSON Schema validation, evaluation metrics, IDs) consumed by both the UI and tests.

## 2. Trust boundaries (summary)

| Boundary | Rule |
|---|---|
| Webview ↔ Rust | Tokens never cross. IPC returns only typed sanitized models (`AuthStatus`, `McpConnectResult`, tool results with credential-shaped fields redacted). Capability grants `core:default` only. |
| Webview network | CSP restricts to self/IPC; outbound HTTP/stdio is done by Rust. Browser preview does not make live connections. |
| Rust ↔ Entra | System browser + PKCE S256 + state/nonce; fixed authority host; loopback `127.0.0.1`; redirect `http://localhost:{port}`; no client secret. |
| Rust ↔ OS | Refresh token stored in OS credential store via `keyring`. Access token only in memory. SQLite under app data dir with 0600 (Unix). |
| Rust ↔ MCP server | A profile's bearer token is attached only for the API it was issued for (`workiq.svc.cloud.microsoft` or `graph.microsoft.com`, HTTPS 443); other servers are reached without one. TLS validation via rustls; redirects disabled; endpoint must be HTTPS or loopback HTTP; response size caps and timeout. Server output is untrusted data. |
| Rust ↔ Microsoft Graph Retrieval | Only the fixed Graph Retrieval endpoints (`/v1.0/copilot/retrieval`, opt-in `/beta/copilot/retrieval`, and their `/…/$batch` counterparts); a Graph-resource token covering every required scope (union across batch items) is attached in Rust. Redirects disabled, 30 s timeout, 16 MB success cap, 64 KB error-body cap, no automatic retry. The bearer token never enters IPC, results or errors. Graph output is untrusted data. |
| Rust ↔ stdio child | Spawn directly without a shell, only after a native dialog shows the exact command and arguments; allow-listed environment; the process group is stopped on disconnect and exit; stdout reserved for JSON-RPC, stderr tail bounded. |
| Webview ↔ Rust authority | Rust holds read-only state (on at every launch). Leaving it, each write-like or unclassified call, and each new local command are confirmed in native dialogs the webview cannot open or answer ([ADR-0007](docs/adr/0007-rust-authority.md)). |
| App ↔ local data | Traces/saved requests/export sanitized; email redaction opt-in; response-body persistence opt-out; no default telemetry. See [THREAT_MODEL.md](docs/THREAT_MODEL.md). |

## 3. Runtime data flow: an MCP tool call

1. User connects: demo fixture or real HTTP/stdio. `McpConnectResult` includes era/protocol version, server info, capabilities, tools, warnings and session handle. UI receives **tools only**, not session secrets.
2. UI classifies each tool with the shared core policy (mirrored in Rust), selects the first tool (demo: `retrieve`) and builds initial arguments from demo sample or schema defaults.
3. As the user edits the form or raw JSON, the UI parses JSON and runs the bounded schema validator. Unvalidated schema keywords are disclosed; the server remains the final authority. Invalid arguments disable execution.
4. Execution:
   - `runReadOrApprove`: re-parse/validate, evaluate policy with read-only setting; read tools may run; write-like/unclassified opens the approval dialog with redacted arguments when read-only is off; blocked in read-only.
   - On approval, `performCall(approved)` validates again, records client-observed validate/policy spans, then calls demo `invokeDemoTool` (local, 180 ms; `TRIGGER_SLOW` 1.5 s; `TRIGGER_ERROR` synthetic 429) or `desktop.mcpCallTool` (requestId, name, arguments, timeout; no approval flags).
5. Backend applies its own read-only state, asks for native confirmation of a write-like call, performs the MCP call and returns the result object; errors are structured with typed `code`, message, optional details/retryable.
6. UI redacts result for display and trace, measures duration, builds a `TraceRecord` with requested/effective policy snapshot, response status (`success`, `tool_error`, `error`, `cancelled`), result (unless response persistence off), error and spans, adds it to the library store (persisted locally), then updates the response pane and timeline.
7. Cancellation: UI sets cancelling, aborts demo timeout, calls `mcp_cancel_call` for a real session, or the backend cancels its token. It records a cancelled outcome; a write-like call may have an ambiguous remote outcome and is never auto-retried.

## 3a. Runtime data flow: Copilot Retrieval Inspector

1. `#/retrieval` opens in **Synthetic demo** mode (the only mode available in browser preview). `runSyntheticRetrieval` validates the draft and returns Graph-shaped synthetic `retrievalHits` after 240 ms, clearly labelled "SYNTHETIC DEMO — NOT MICROSOFT 365". No network request is made. Graph `v1.0` is the default; `beta` is opt-in and may add synthetic page numbers/thumbnails. The user can add a second query (request B) with its own data source/filter/connector IDs; shared settings are max results, resource metadata and API version.
2. In the desktop app the user can choose **Live Graph (desktop)** and a saved Graph-resource profile. `readyGraphProfile` requires UUID client ID, non-empty tenant and a capability heuristic (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`). For both drafts the UI computes required scopes, shows missing scopes/blockers and disables Run.
3. A single run sends `copilot_retrieval_run` with the profile's auth metadata, validated request fields and `apiVersion`/`includeThumbnails`. A comparison sends one `copilot_retrieval_batch_run` with both payloads in a Graph JSON `$batch`; Rust validates 1–20 items, builds the fixed `/copilot/retrieval` subrequests, requires the union of their scopes and keeps per-item status/request ID. No access token or arbitrary endpoint is accepted from the webview. The Rust command re-validates in `graph.rs`, asks `AuthService.access_token_requiring_all` for a token covering every required scope, then POSTs the fixed Graph endpoint.
4. Rust caps response and error bodies, applies timeouts and disables redirects. Top-level HTTP 401/403/429/5xx map to typed errors with sanitized details (request ID, Graph code/message truncated, Retry-After); per-item non-2xx statuses stay attached to their query. No automatic retry is performed. Success JSON returns to the webview with status and elapsed ms; for `$batch`, Graph exposes only whole-batch latency. The bearer token is never returned.
5. The webview's `readRetrievalHits` defensively reads the JSON and renders hit cards, extract text, cosine similarity (or "no relevanceScore returned"), sensitivity-label display name, requested metadata and a Raw JSON tab. Beta page numbers are validated; thumbnail bytes are accepted only for PNG/JPEG/WebP/GIF valid base64 (documented `mediaType` or example `mimeType`, 25 per hit, 2 MB chars each) and otherwise omitted with a warning. A shape warning is shown if `retrievalHits` is missing; no citation object is invented. Comparison matches hits by normalized URL (title/extract fallback), and shows shared/only-A/only-B counts, ranks and score deltas. The page shows measured latency and only response-reported usage/cost (never estimates); it exports sanitized Markdown/JSON reports and records each run as a `protocol: graph`, `surface: retrieval` trace in Trace Inspector.
6. **Not implemented:** background refresh, automatic retries, live-tenant validation, beta `sharePointEmbedded` or other unlisted beta fields, and a UI for more than two comparison requests (the Rust batch path accepts up to 20). The MCP Playground's synthetic `retrieve` tool is unrelated to this Graph client and remains separate.

## 3b. Runtime data flow: Work IQ Explorer

1. `#/workiq` starts with the labelled synthetic `ask`/`retrieve`/`search_paths`/`get_schema` catalog. The same `ConnectionDialog` can replace it with an HTTP or stdio session; session cleanup uses `mcp_disconnect`. No Explorer-specific Tauri command exists.
2. `lib/workiq.ts` holds draft validation and argument builders: retrieve strategy/capability presets, the local agentId-versus-capabilities guard and the optional 4,000-character local query guard; ask question/time zone plus optional conversationId. `lib/workiq-conversations.ts` lists/saves/deletes the local `workiq_conversations` documents using the shared storage layer (SQLite desktop, localStorage preview).
3. The page evaluates the shared `classifyTool`/`evaluateInvocation` policy. `retrieve`, `search_paths` and `get_schema` are recognised read tools. `ask` is unclassified and requires the per-call `ApprovalDialog` after read-only is turned off; read-only blocks it without a request or trace. The connection mode cannot mix with a saved transcript from another mode.
4. Every call uses the same boundary as the Playground: demo `invokeDemoTool`, or `desktop.mcpCallTool({sessionId, requestId, name, arguments, timeoutMs})`. No auto-retries and no arbitrary endpoint. A `TraceRecord` is written for each call (provider `Work IQ Explorer`, arguments, policy snapshot, synthetic flag, result/error, one client-observed transport span).
5. Ask reads the documented JSON-string content block via `extractAskAnswer` (plain text fallback keeps `structured: false`), shows the answer through the constrained `SafeMarkdown` renderer, appends a turn and saves the record. Follow-ups pass only the returned `conversationId`. Retrieve extracts `application/vnd.ms-workiq.retrieval` results via `extractRetrievalResults` for source cards; a missing shape is a warning, never an invented hit. Discovery parses `search_paths` paths defensively, then requests `get_schema` only for declared fetch/create/update operations and pretty-prints JSON or shows text verbatim.
6. **Not implemented:** live-tenant verification, A2A messaging inside the Explorer (the separate `#/a2a` page covers A2A transport — see 3e), resource-fetch UI, server-side conversation listing and history sync. The only live evidence is mocked Tauri IPC in Playwright.

## 3c. Runtime data flow: Copilot Chat API preview

1. `#/chat` is explicitly preview-only. It targets the **Graph-hosted** Copilot Chat API — `https://graph.microsoft.com/beta/copilot/conversations` — never Work IQ REST or MCP `ask`. Browser preview uses labelled synthetic conversations; live mode is disabled outside Tauri. A live profile must be a complete Graph-resource profile with all seven permissions in `CHAT_API_SCOPES` (`Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`; not `CopilotChat.Read`). Missing scopes and blockers are shown; the page never calls Graph itself.
2. On first live send, Rust `copilot_chat_create` receives the profile auth metadata (no tokens), requires all seven scopes via `access_token_requiring_all`, POSTs `{}` to the fixed create endpoint and returns a `CopilotChatResult` (parsed conversation JSON, status, duration, request id). The returned id is retained for follow-up turns; `New conversation` clears page state only.
3. `copilot_chat_turn` / `copilot_chat_turn_stream` validate a typed turn in `chat.rs` — message (local 8,000-char guard), locationHint.timeZone, optional https file URIs (20 max, no credentials), per-turn web grounding. The client builds the body (`message.text`, `locationHint`, `contextualResources.files[]` and `webContext.isWebEnabled`) and uses fixed encoded paths (`/chat` or `/chatOverStream`); the conversation id cannot alter the host. HTTP is limited to 90 s overall, disables redirects, caps success/error bodies, maps 401/403/429/5xx to typed errors and never retries. No bearer token enters IPC, traces or results.
4. The synchronous response is parsed into `ChatConversation` (`lib/chat.ts`). `chatOverStream` is read in full (and forwarded snapshot by snapshot, see below); `parse_chat_sse` joins multi-line `data:` fields, ignores comments/event/id/`[DONE]`, and returns JSON conversation snapshots. The webview picks the last parseable snapshot, shows per-snapshot counts and says explicitly that these are snapshots, not token deltas. While the response is read, each snapshot is also sent to the webview and the newest text is shown until it completes. No adaptive-card rendering or image hotlinking.
5. Message role inference: the reviewed preview docs do not show a dedicated role field. The parser prefers `@odata.type` containing `ResponseMessage`; absent that it scopes to messages after the exact echoed prompt. If no response remains it warns rather than promoting an echoed prompt. Attributions are rendered from structured `messages[].attributions`; inline reference markers are not parsed into invented citations.
6. Each create/turn records a sanitized `TraceRecord` with `protocol: 'chat'`, `surface: 'chat'`, operation, request body (no auth), result/error, measured duration and one client-observed transport span. **Not implemented:** live verification, saving conversations, tools/actions, adaptive cards, Graph v1.0 Chat.

## 3d. Runtime data flow: Work IQ REST Chat

1. `#/workiq-rest` calls the Work IQ REST chat API at `https://workiq.svc.cloud.microsoft` with the explicit production `/rest` path (default) or preview `/rest/beta` path. It is separate from the Graph-hosted Copilot Chat API (`graph.microsoft.com/beta`) and MCP `ask`. The only documented delegated scope is `WorkIQAgent.Ask`; a live profile must be a complete Work IQ resource profile and must contain it (`WorkIQ.Read` alone is blocked). Browser preview offers only the labelled synthetic demo. No conversation is saved.
2. First live send calls `workiq_rest_create` → `POST …/conversations` with `{}`. Rust requires `WorkIQAgent.Ask` via `access_token_requiring_all` and returns the parsed conversation (id, state/status, turnCount, messages, raw JSON, duration, status, request id). Follow-ups use the returned id. Changing the version path or `New conversation` clears local state.
3. `workiq_rest_turn` / `workiq_rest_turn_stream` target only the fixed `…/conversations/{id}/chat` and `…/chatOverStream` URLs (id validated as one path segment, URL segments encoded). Body validation reuses chat's message (8,000-char local guard), required IANA `locationHint.timeZone`, optional https file URIs (dedupe, 20 max, no credentials), per-turn `contextualResources.webContext.isWebEnabled`, and adds optional `additionalContext: [{text}]` (one per line, local 25 × 4,000-char guard). The request preview never contains auth.
4. `workiq_rest.rs` mirrors the Graph chat safety envelope: 90 s local timeout, no redirects, 16 MB success cap / 64 KB error cap, typed 401/403/429/5xx mapping (no numeric REST rate limit is documented), no automatic retry, no token in results or traces. `chatOverStream` is read to completion; the shared `parse_chat_sse` returns conversation snapshots, not token deltas. While it is read, each snapshot is also sent to the webview over a channel and the newest text is shown until the reply is complete; the UI then shows the snapshot count/list and the final conversation.
5. Response display reuses the defensive conversation parser (`state` or `status`, `turnCount`, `@odata.type` response messages, structured attributions, sensitivity-label display name, adaptive-card count). Echo-safe selection prefers response-typed messages; otherwise it scopes to messages after the echoed prompt. Each create/turn records a sanitized trace with `protocol: 'rest'`, `surface: 'rest'`, operation, request body (no auth), result/error, duration and one client-observed span.
6. Work IQ Explorer also embeds a local A2A **agent-card reader**: pasted JSON is parsed for 1.0 `supportedInterfaces` or 0.3 `url` shapes, interfaces/bindings, skills, auth and warnings. It is read-only, fetches nothing and sends no A2A requests. The A2A message transport lives on the separate `#/a2a` page described in 3e. **Not implemented for REST:** conversation listing/deletion, uploads, tools, incremental token deltas, numeric REST rate limits and live verification; **not implemented for A2A:** subscription/resubscribe, push notifications and live-agent verification.

## 3e. Runtime data flow: Graph Explorer, A2A and compare

1. `#/graph` sends a typed request through `graph_request` (Rust `graph_explorer.rs`) to Microsoft Graph v1.0 or beta only. It uses a complete Graph profile, approval for non-GET, a bounded response and the existing auth audience. It parses paging/delta links and `$batch` rows client-side, surfaces status/headers/throttling hints and offers an opt-in throttled-GET retry (up to twice). Browser demo is labelled synthetic. No SDK snippets, metadata browser beyond raw `$metadata`, or live verification.
2. `#/a2a` builds JSON-RPC 2.0 requests selecting `A2A-Version` 1.0 (`SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`) or 0.3 methods. `a2a_send` in Rust applies read-only/approval (sending messages is a write-like action), bounds the work, streams events through a channel and returns the parsed events; `fetch_metadata` retrieves agent cards or discovery documents after URL validation. The UI shows a task/status/artifact timeline and replies to paused tasks. No subscription, push notifications, live agent verification, or general REST builder.
3. `#/compare` runs one question through the selected surfaces — Work IQ MCP ask/retrieve (via a connected MCP session), Work IQ REST chat, A2A message and Graph Retrieval API — and puts only the extracted text and source links side by side (`lib/compare.ts`). It does not judge answer quality or claim semantic equivalence. `#/protocol-contracts` is a static, cited contract comparison for seven surfaces (`lib/protocol-compare.ts`), with auth resources/scopes, request/response shapes, streaming/state, limits, a task-based chooser and naming traps.
4. MCP fast-follows: the Server dialog lists resources/prompts and checks and cancels tasks; a protocol log shows redacted wire frames; modern sessions declare form elicitation and the Tasks extension, a returned task is polled to its result, and `input_required` questions are answered by resuming the call or with `tasks/update`; `fetch_metadata`/OAuth discovery reads metadata documents. These additions do not make the client a full MCP inspector (list-changed, subscriptions and arbitrary extensions are not implemented).
5. Sign-in and library additions: a `401` claims challenge is recorded in Rust and added to the next authorization request; `auth_claims` returns an allow-list of token claims; saved Graph, A2A and Retrieval forms use the `saved_calls` collection, cleared with saved requests.

## 3f. Runtime data flow: Permission inspector

1. `#/permissions` reads only local `ConnectionProfile` records. `lib/access-inspector.ts` evaluates eight documented scope requirements: Work IQ MCP read (WorkIQ.Read or WorkIQ.Act), MCP ask/retrieve grounding and Work IQ REST chat and A2A (WorkIQAgent.Ask), MCP writes (WorkIQ.Act), basic Graph (User.Read), Copilot Retrieval API (Files.Read.All + Sites.Read.All, or ExternalItem.Read.All) and Copilot Chat API preview (all seven listed Graph scopes). It labels rules `ready`, `missing`, `other-resource` or `no-resource`, and reports the closest missing alternative.
2. A ready row means only that the saved profile contains an expected scope combination. The page states explicitly that it cannot inspect issued token claims, consent grants, licence/billing, tenant enablement, service policy or runtime tool availability. Scope checks do not replace read-only mode, approval or a live Connection test.
3. The page can copy or download a deterministic local report (schema `workiq-studio.permission-inspector`, version 1) containing profile identity, stored scopes, deductions and a caveat. It contains no token, refresh token or secret.
4. The error field runs `explainError` (known AADSTS and licence hints) plus local rules for 401 and 403 access messages. A 403 is explicitly treated as ambiguous (scope, consent, licence, enablement or policy), not proof of a missing permission. No network call is made.

## 3g. Runtime data flow: trace analysis, privacy and crash diagnostics

1. Trace Inspector runs pure client-side aggregation over the currently filtered traces: `buildTraceOverview` (success/error rate, cancelled, p50/p95, failure layer through the existing tool-error classifier and a small request-error pattern set, by-surface table) and `buildTraceRegressionReport` (earlier/later halves, per tool/operation p50/p95, error rate, verdict). Neither invents cost/usage. The regression report exports Markdown, JSON and a self-contained script-free HTML file (escaped names, restrictive CSP); reports never include arguments or response bodies.
2. `#/privacy` reads live counts from the in-memory stores plus `listConversations` and `listCrashReports`, explains local storage/outbound actions, shows trace retention, and offers confirmed clear actions for traces, saved requests, conversations, crash reports, approvals, catalog snapshots and saved trace views. Its counts-only inventory JSON excludes names, messages, arguments and tokens. Clearing local data does not revoke consent.
3. Local crash diagnostics are opt-in (default off). With the setting on, `ErrorBoundary` records React render errors and `useCrashCapture` listens for window errors and unhandled rejections; `captureCrash` applies core redaction, caps message/stack length and keeps the newest 10 in `crash_reports`. Settings lists reports, allows delete/confirmed clear and never uploads them; native pre-webview crashes are out of scope. The setting is in the persisted preferences.
4. Automated truth checks are tripwires, not guarantees: `gate-claims` checks route/capability inventories and claim evidence paths; `gate-privacy` checks for direct webview egress primitives and analytics/updater dependencies; `gate-docs` checks required docs and links; `release-preflight` reports evidence blockers honestly. The route-wide axe/skip-link/announcement suite and stress smoke live in E2E/unit tests.

## 4. Modules and key files

| Area | Files |
|---|---|
| Shell / routing | `apps/desktop/src/App.tsx`, `app/routes.ts`, `components/Chrome.tsx`, `components/ErrorBoundary.tsx`, `styles/studio/index.css`, `theme.ts` |
| UI state | `app/store.ts` (Zustand persist: profiles, settings, layouts, toasts), `app/library-store.ts` (traces/saved requests, storage errors) |
| IPC types/wrappers | `lib/ipc-types.ts`, `lib/ipc.ts` (`desktop.*` wrappers), `lib/storage.ts` (SQLite or browser localStorage) |
| Policy/redaction/schema/eval | `packages/core/src/{policy,redaction,json-schema,evaluation}.ts` + tests |
| MCP Playground | `features/mcp/{McpPlayground,ConnectionDialog,ToolCatalogPane,RequestPane,ResponsePane,ApprovalDialog,SaveRequestDialog,mcp-types}.tsx` |
| Work IQ Explorer | `features/workiq/WorkIQExplorer.tsx`, `lib/workiq.ts`, `lib/workiq-conversations.ts` + tests, `styles/studio/workiq.css`, `tests/e2e/workiq.spec.ts` |
| Copilot Chat API | `features/chat/CopilotChatPage.tsx`, `lib/chat.ts`, `lib/chat-demo.ts` + tests, `styles/studio/chat.css`, `tests/e2e/chat.spec.ts`; Rust `src/chat.rs` + commands in `src/lib.rs` |
| Work IQ REST Chat | `features/workiq-rest/WorkIqRestPage.tsx`, `lib/workiq-rest.ts` + tests, `tests/e2e/workiq-rest.spec.ts` (reuses `lib/chat.ts` parsers and `styles/studio/chat.css`); Rust `src/workiq_rest.rs` + commands in `src/lib.rs` |
| A2A agent card reader | `features/workiq/AgentCardViewer.tsx`, `lib/agent-card.ts` + tests (local paste/parse only; no transport) |
| Graph Explorer | `features/graph/GraphPage.tsx`, `lib/graph-explorer.ts` + tests; Rust `src/graph_explorer.rs`; command `graph_request` |
| A2A Playground | `features/a2a/A2aPage.tsx`, `lib/a2a.ts` + tests, `lib/oauth-discovery.ts`; Rust `src/a2a.rs`; commands `a2a_send`, `fetch_metadata` |
| Compare surfaces and protocol contracts | `features/compare/ComparePage.tsx`, `features/compare/ProtocolComparePage.tsx`, `lib/compare.ts`, `lib/protocol-compare.ts` + tests, `styles/studio/compare.css`; `tests/e2e/protocol-contracts.spec.ts` |
| Permission inspector | `features/access/AccessInspectorPage.tsx`, `lib/access-inspector.ts` + tests, `styles/studio/access.css`; `tests/e2e/permissions.spec.ts` |
| Trace analysis, privacy, crash diagnostics | `features/traces/{TraceOverview,TraceRegressionReport}.tsx`, `lib/{trace-overview,trace-report}.ts` + tests, `features/privacy/PrivacyCenterPage.tsx`, `lib/privacy-inventory.ts`, `features/settings/CrashReportsSection.tsx`, `lib/crash-reports.ts`, `components/useCrashCapture.ts`; styles `trace-overview.css`, `trace-report.css`, `privacy.css`, `crash.css`; E2E `trace-overview.spec.ts`, `trace-regression.spec.ts`, `privacy.spec.ts`, `crash-reports.spec.ts` |
| MCP fast-follows | `features/mcp/ServerDialog.tsx`, `features/mcp/ElicitationDialog.tsx`, `lib/mcp-server.ts` + tests; Rust `src/mcp/wire.rs`; commands `mcp_read`, `mcp_wire` |
| Retrieval Inspector | `features/retrieval/RetrievalPage.tsx`, `lib/retrieval.ts`, `lib/retrieval-report.ts` + tests; Rust `src/graph.rs`; commands in `src/lib.rs`; E2E `tests/e2e/retrieval.spec.ts` |
| Traces / collections / connections / settings / roadmap | `features/traces/TracesPage.tsx`, `features/collections/CollectionsPage.tsx`, `features/connections/ConnectionsPage.tsx`, `features/settings/SettingsPage.tsx`, `features/roadmap/RoadmapPage.tsx` |
| Other libs | `lib/demo.ts` (synthetic 12-tool catalog + fixtures), `lib/mcp-result.ts` (retrieval/ask extraction), `lib/trace.ts`, `lib/scopes.ts`, `lib/format.ts` |
| Rust commands | `apps/desktop/src-tauri/src/lib.rs`, `error.rs`, `cli.rs`, `storage.rs`, `graph.rs`, `chat.rs` |
| Rust auth | `auth/{mod,pkce,jwt,secret_store}.rs` |
| Rust MCP | `mcp/{mod,protocol,tool_headers,policy,http,stdio}.rs`; fixtures under `src-tauri/tests/fixtures/` |
| Tests | `packages/core/src/*.test.ts`, Rust unit tests inline, `tests/e2e/*.spec.ts`, `playwright.config.ts` |
| Validation scripts | `scripts/gate-*.mjs`, `scripts/release-preflight.mjs`, `scripts/verify-live-record.mjs` |

## 5. Protocol and transport design

- **Protocol versions:** modern MCP `2026-07-28` first (stateless per-request metadata, `server/discover`), legacy `2025-11-25` fallback (initialize-based) on selected non-JSON-RPC 4xx only. See [ADR-0002](docs/adr/0002-dual-era-mcp.md).
- **Graph-hosted Copilot Chat API (preview):** beta endpoints only, all seven documented delegated Graph permissions, separate from Work IQ REST chat and MCP `ask`; current preview returns conversation snapshots on SSE, not a documented token-delta protocol.
- **Work IQ REST chat:** fixed `workiq.svc.cloud.microsoft` host, explicit `/rest` production or `/rest/beta` preview path, only `WorkIQAgent.Ask` documented, `POST /conversations` + `/chat` + `/chatOverStream`; SSE conversation snapshots, text-only.
- **Streamable HTTP:** reqwest 0.12 with rustls; JSON or one-shot SSE response parsing; per-request bearer token; header validation for `x-mcp-header`; modern routing headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) incl. base64 sentinel encoding for unsafe values; legacy `Mcp-Session-Id`; paginated `tools/list` capped at 40 pages / 2000 tools; response cap 16 MB; error previews capped; redirects disabled; timeouts 15 s connect + per-call.
- **stdio:** direct command spawn, newline-delimited JSON-RPC, stderr tail, modern probe then legacy initialize fallback, pagination, cancellation notification, crash reporting.
- **MCP fast-follows** (see 3e): resources/prompts, tasks (`tasks/get`/`update`/`cancel`, or `get`/`result` on legacy sessions), redacted wire log, server metadata, server `input_required` elicitation and read-only OAuth metadata discovery. **Not implemented:** sampling, roots, MCP Apps, Skills, Events, subscriptions, `tools/list_changed` auto-refresh, generic OAuth discovery/DCR. `task` and `input_required` results are handled as above; any other non-`complete` resultType is rejected rather than emulated.

## 6. Auth, scopes and profiles

- A profile = id/name/tenant/clientId/scopes (+ timestamps); stored in webview preferences, no secrets. Default scopes: `WorkIQ.Read` plus OIDC (`openid`, `profile`, `offline_access`). **One resource per profile:** Work IQ scopes (`WorkIQAgent.Ask`, `WorkIQ.Read`, `WorkIQ.Act`) and Microsoft Graph scopes (e.g. `Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All` for Copilot Retrieval) cannot be mixed, because an access token has one audience and Microsoft identity platform rejects a token request that contains scopes for more than one resource. Graph-only profiles can be created by clearing the Work IQ scope; the UI disables the other resource's scopes until then and the Rust `normalize_request` rejects mixed sets. `WorkIQAgent.Ask` (warned: includes write access accessible to agents) and `WorkIQ.Act` are opt-in; Graph retrieval scopes require admin consent and broad read access.
- Token cache per profile + config hash; access tokens in Rust memory; refresh credential in OS keychain with config hash binding. Sign-out/delete clears cache and stored credential. See [ADR-0003](docs/adr/0003-pkce-system-browser.md) and [AUTHENTICATION.md](docs/research/AUTHENTICATION.md).
- Profile capability UI is a local heuristic, not proof of consent/billing/policy/tool availability. Live sign-in/refresh is unverified.

## 7. Local data model

| Collection | Document |
|---|---|
| `traces` | `TraceRecord`: id, timestamp, correlationId, protocol (`mcp`, `graph`, `a2a`, `rest`, `chat`), optional surface (`mcp`, `retrieval`, …), operation, optional toolName, provider, connectionLabel, synthetic, request{arguments,endpoint?,command?}, policy?, response{ok,status,durationMs,result?,error?,toolError?,omitted?}, spans[{id,name,startMs,durationMs,status,kind,detail?}] |
| `saved_requests` | `SavedRequest`: id, name, createdAt, toolName, transportKind (demo/http/stdio), endpoint?, command?, args?, arguments, notes? |
| `workiq_conversations` | `ConversationRecord`: id, title, createdAt, updatedAt, mode (`demo`/`live`), connectionLabel, optional serverConversationId, turns[{id, question, answer?, error?, conversationId?, timestamp, synthetic}]. Saved locally by the Explorer; unreadable records ignored. |
| Preferences | Zustand `workiq-studio.app.v1` persisted: profiles, settings (theme, density, readOnlyMode as a mirror of the Rust state, persistResponseBodies, redactEmails, localCrashReports, traceRetention, layouts, layoutEpoch, sidebarCollapsed, lastMcpTransport, environments, checklistDismissed), toasts (not persisted semantics). |

Other local collections: `saved_requests`, `workiq_conversations`, `crash_reports` (opt-in, newest 10) plus localStorage keys for approvals, catalog snapshots and trace views. `pnpm gate:privacy` is a static tripwire for webview direct-egress primitives and analytics dependencies, not a network monitor.

Desktop documents are stored in SQLite via `documents_put/list/get/delete/clear/prune`; browser preview uses `localStorage` `workiq-studio.documents.<collection>`. Rust validates collection/id names and 4 MB doc cap; Python-like path characters are rejected. Storage failures surface as a banner; writes that fail disk but are in memory say so. The UI loads the newest 500 traces; retention is off by default and can cap stored traces. The schema is versioned (`PRAGMA user_version`) with a backup before each upgrade, and unreadable rows are quarantined.

## 8. Frontend design and accessibility

- Fluent-first workbench: theme is the stock Fluent UI React v9 `webLightTheme` / `webDarkTheme` plus a Segoe/Cascadia type stack (`theme.ts`; light is the primary view; `system` theme preference is the default and resolves through `prefers-color-scheme`). `FluentProvider` receives the resolved theme and `documentElement.dataset.theme` keeps CSS surfaces in sync; typography overrides are limited to a Windows-first Segoe UI Variable stack and Cascadia Code. Studio CSS is split into per-area files under `styles/studio/` (base, shell, workspace, pages, retrieval, workiq, chat, ledger, responsive, access, crash, privacy, trace-report, trace-overview, …) behind `index.css`. Non-MCP routes are lazy-loaded.
- MCP layout: resizable groups via `react-resizable-panels` v4 with persisted layout via `saveLayout` when user interacts; `layoutEpoch` remount resets. Nested horizontal group: catalog | request | response, vertical timeline below. Sidebar collapses to icons ≤1000 px.
- Keyboard: command palette `Ctrl/⌘ K`, arrow/Enter navigation, Escape closes dialogs, visible `:focus-visible`, skip link focuses main, scrollable page regions are tabbable. Reduced-motion media query. Dialogs use Fluent Dialog (focus trapping). A visually-hidden polite status region announces `<route> page loaded`; focus remains on the activating control. Axe scans cover key pages/dialogs and every route in dark/light; manual screen-reader work is still incomplete (see `docs/ACCESSIBILITY.md`).
- No HTML injection of tool output; untrusted Markdown is rendered through the constrained `SafeMarkdown` subset and raw JSON/text stays text. Synthetic content labelled multiple places.

## 9. Testing and verification lanes

| Lane | Command | What it proves |
|---|---|---|
| Fast | `pnpm gate:fast` / `node scripts/gate-fast.mjs` | typecheck, ESLint, Vitest unit tests, production Vite build |
| Rust | `pnpm gate:rust` | clippy with warnings as errors + unit, fixture and mock-server tests |
| E2E | `pnpm gate:e2e` | builds and runs the full Chromium Playwright suite incl. route-wide axe scans, accessibility and stress smoke against preview |
| Docs / claims | `node scripts/gate-docs.mjs` · `node scripts/gate-claims.mjs` | mandatory docs and links; route/capability inventories and claim evidence paths |
| Privacy | `pnpm gate:privacy` | static no-default-telemetry tripwire (no direct webview egress primitive, external app-shell asset, analytics dependency or updater plugin) |
| All runnable | `pnpm gate:all` | all runnable gates sequentially (claims, docs, privacy included) |
| Live tenant | manual | **blocked** — no consent/entitlement; nothing live is verified |
| Tauri debug binary | `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` | web + Rust binary link on this host (built successfully) |

See [DEVELOPMENT.md](DEVELOPMENT.md) for setup, commands and limitations.

## 10. Related documents

- [FEATURES.md](FEATURES.md) — exact feature inventory and status, including planned work.
- [ROADMAP.md](ROADMAP.md) — phases and exit criteria.
- [docs/UX_SPEC.md](docs/UX_SPEC.md) — layout, interaction and accessibility requirements.
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — assets, threats and controls.
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — Fluent 2 foundations and layout rules.
- [docs/CLAIMS.md](docs/CLAIMS.md) · [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) · [docs/STRESS.md](docs/STRESS.md) · [docs/RELEASE.md](docs/RELEASE.md) · [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md) — claims ledger, accessibility audit, stress smoke, release preflight and live-verification runbook.
- [docs/research/](docs/research/API_CAPABILITIES.md) — API, auth, licensing, competition and feasibility research.
- [docs/adr/](docs/adr/README.md) — decisions.
