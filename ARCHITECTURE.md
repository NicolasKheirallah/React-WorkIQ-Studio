# Architecture

Work IQ Studio 0.1 alpha is a Tauri 2 desktop application with a React and Fluent UI front end, a Rust backend, and a pure TypeScript core package (`@workiq-studio/core`). The browser preview runs only the offline synthetic demo.

This document describes the system layout, trust boundaries, runtime data flows, and module map. For exact feature readiness, see [FEATURES.md](FEATURES.md).

## 1. System overview

```text
┌──────────────────────────── Tauri WebView (React 19 + Fluent v9) ───────────────────────────┐
│  Sidebar · Topbar · CommandPalette · ToastStack                                              │
│  MCP Playground · Work IQ Explorer · Retrieval Inspector · Copilot Chat · Work IQ REST       │
│  Graph Explorer · A2A Playground · Compare · Protocol Contracts · Permission Inspector       │
│  Traces · Collections · Connections · Privacy · Settings · Capability Map                    │
│  Zustand stores (profiles, settings, layouts) · Library store (traces, saved requests)       │
└───────────────────────────────┬─────────────────────────────────────────────────────────────┘
                                │ Tauri invoke (typed JSON; sanitized models only)
┌───────────────────────────────▼───────────────────────────── Rust backend ──────────────────┐
│  lib.rs commands: app_info · open_external · auth_* · detect_cli · documents_* · mcp_*        │
│    · copilot_retrieval_run · copilot_retrieval_batch_run · copilot_search_run                │
│    · copilot_chat_create · copilot_chat_turn · copilot_chat_turn_stream                      │
│    · workiq_rest_create · workiq_rest_turn · workiq_rest_turn_stream · workiq_listen_stream  │
│    · graph_request · a2a_send · fetch_metadata · mcp_read · mcp_wire                         │
│  auth: PKCE + loopback listener + token exchange/refresh · OS keychain via keyring · claims   │
│  mcp: tool headers · protocol (modern + legacy) · policy · http (Streamable HTTP) · stdio    │
│  graph: Retrieval validation · all-required scope check · fixed Graph POST / $batch          │
│  storage: rusqlite (traces, saved_requests, conversations, crash_reports) · cli detection    │
└───────────────┬──────────────────────────────┬───────────────────────────────┬──────────────┘
                │ HTTPS (reqwest, rustls)       │ child process stdio           │ local disk
      Work IQ remote MCP / REST / A2A   workiq mcp / custom trusted command    SQLite + OS keychain
      Microsoft Graph (fixed paths)     (no shell; explicit trust)             + webview storage
      Entra login/token endpoints
```

The shared `packages/core` package provides credential redaction, tool policy classification, bounded JSON Schema validation, evaluation metrics, and ID helpers used by both the UI and tests.

## 2. Trust boundaries

| Boundary | Rule |
|---|---|
| Webview to Rust | Access and refresh tokens never cross IPC. Rust returns typed, sanitized models (`AuthStatus`, `McpConnectResult`, and redacted tool results). Tauri capability grants `core:default` only. |
| Webview network | CSP restricts the webview to self and IPC. Rust performs all outbound HTTP and stdio traffic. The browser preview makes no live network calls. |
| Rust to Entra ID | System browser with PKCE S256, state, and nonce against a fixed authority host. Uses loopback `127.0.0.1` (`http://localhost:{port}`) and no client secret. |
| Rust to OS | Refresh tokens live in the OS credential store via `keyring`. Access tokens stay in Rust memory only. Local SQLite sits in the app data directory with `0600` permissions on Unix. |
| Rust to MCP servers | A bearer token is attached only for the API host it was issued for (`workiq.svc.cloud.microsoft`, `graph.microsoft.com`, or configured Fabric/Foundry IQ hosts over HTTPS 443). Other endpoints run without a token. TLS uses rustls, redirects are disabled, response sizes and timeouts are capped, and all server output is untrusted data. |
| Rust to Microsoft Graph Retrieval | Calls only fixed Graph Retrieval endpoints (`/v1.0/copilot/retrieval`, opt-in `/beta/copilot/retrieval`, and their `/$batch` endpoints) with a Graph token covering all required scopes. Redirects are disabled, timeout is 30 s, success responses cap at 16 MB, error bodies cap at 64 KB, and calls never auto-retry. |
| Rust to stdio child processes | Spawns directly without a shell after a native dialog displays the exact command and arguments. Uses an allow-listed environment, terminates the process group on disconnect or exit, reserves stdout for JSON-RPC, and caps stderr tails. |
| Webview to Rust authority | Rust owns the read-only flag (on at every launch). Disabling read-only mode, running write-like or unclassified tools, and launching a local stdio command require native confirmation dialogs that the webview cannot bypass ([ADR-0007](docs/adr/0007-rust-authority.md)). |
| App to local storage | Traces, saved requests, and exports are redacted before writing. Email redaction is opt-in, response-body persistence is opt-out, and there is no default telemetry. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md). |

## 3. Runtime data flows

### 3.1 MCP tool call

1. **Connect:** the user connects to the demo fixture or a desktop HTTP/stdio server. `McpConnectResult` returns protocol version, server info, capabilities, tools, warnings, and a session handle. No session secrets reach the UI.
2. **Classify and edit:** the UI classifies each tool with `packages/core` policy (mirrored in Rust), pre-selects a tool, and populates arguments from demo samples or schema defaults. As the user edits the form or raw JSON, the bounded validator checks types and constraints. Unsupported JSON Schema keywords are disclosed, and invalid arguments disable execution.
3. **Gate and approve:** `runReadOrApprove` re-validates arguments and evaluates policy against read-only mode. Read tools run directly; write-like and unclassified tools are blocked in read-only mode and require per-call approval when read-only mode is off.
4. **Execute:** `performCall` records client-observed validate/policy spans and calls either `invokeDemoTool` (local demo: 180 ms, `TRIGGER_SLOW` 1.5 s, `TRIGGER_ERROR` synthetic 429) or `desktop.mcpCallTool`.
5. **Enforce in Rust:** the backend checks its own read-only state, opens a native confirmation dialog for write-like or unclassified calls, executes the MCP request, and returns a structured result or typed error.
6. **Redact and trace:** the UI redacts the result, measures elapsed time, writes a `TraceRecord` (policy snapshot, status, optional result, error, and client-observed spans) to local storage, and updates the response and timeline panes.
7. **Cancel:** cancelling aborts the demo timer or invokes `mcp_cancel_call`. Write-like calls that time out or cancel display a warning because remote completion is unknown, and Studio never retries them automatically.

### 3.2 Copilot Retrieval Inspector

1. `#/retrieval` defaults to **Synthetic demo** mode (the only mode in browser preview). `runSyntheticRetrieval` returns labelled synthetic `retrievalHits` after 240 ms with no network activity. Users can add a second query (request B) for side-by-side comparison and optionally toggle `Graph beta (preview)` for synthetic page numbers and thumbnails.
2. On desktop, **Live Graph** requires a complete Graph-resource profile with `Files.Read.All` + `Sites.Read.All` (SharePoint/OneDrive) or `ExternalItem.Read.All` (connectors). Missing scopes disable the Run button.
3. Single runs invoke `copilot_retrieval_run`; comparisons invoke `copilot_retrieval_batch_run` with both queries in one Graph JSON `$batch` (Rust supports 1–20 subrequests and checks the union of required scopes). No bearer token or arbitrary URL crosses IPC.
4. Rust enforces timeouts, size caps, and disabled redirects, maps HTTP 401/403/429/5xx to typed errors, and never retries automatically. Per-item non-2xx statuses stay attached to their query.
5. `readRetrievalHits` renders hit cards, extracts, cosine similarity (or `no relevanceScore returned`), sensitivity label display name, requested metadata, and raw JSON. Beta thumbnails accept only valid PNG, JPEG, WebP, or GIF base64 payloads (max 25 per hit, 2,000,000 base64 chars each). Comparison matches hits by normalized URL (falling back to title/extract) and shows rank and score deltas.
6. Each run records a `protocol: graph`, `surface: retrieval` trace and supports sanitized Markdown/JSON report export. Usage and cost appear only when returned by the API.

### 3.3 Work IQ Explorer

1. `#/workiq` opens with a synthetic `ask`/`retrieve`/`search_paths`/`get_schema` catalog and reuses `ConnectionDialog` and `mcp_call_tool` for desktop HTTP/stdio sessions.
2. `lib/workiq.ts` validates retrieve presets, strategies, capability allow-lists, the `agentId`-versus-capabilities guard, and the local 4,000-character query limit. `lib/workiq-conversations.ts` persists `workiq_conversations` locally (SQLite on desktop, `localStorage` in preview).
3. `retrieve`, `search_paths`, and `get_schema` are read tools. `ask` stays unclassified and requires read-only mode off plus per-call approval. Demo and live modes never share a `conversationId`.
4. `extractAskAnswer` parses documented JSON text blocks (falling back to plain text without inventing a conversation ID) and renders text through `SafeMarkdown`. `extractRetrievalResults` builds numbered source cards from `application/vnd.ms-workiq.retrieval` payloads. Discovery lists `search_paths` results and requests `get_schema` only for declared `fetch`, `create`, or `update` operations.
5. Every call records a sanitized `TraceRecord` under provider `Work IQ Explorer`.

### 3.4 Copilot Chat API preview

1. `#/chat` targets the Graph-hosted beta Copilot Chat API (`https://graph.microsoft.com/beta/copilot/conversations`), separate from Work IQ REST and MCP `ask`. Live desktop mode requires a Graph profile with all seven permissions in `CHAT_API_SCOPES` (`Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`).
2. The first live message calls `copilot_chat_create` (`POST /beta/copilot/conversations` with `{}`) and retains the returned conversation ID for follow-ups.
3. `copilot_chat_turn` (`/chat`) and `copilot_chat_turn_stream` (`/chatOverStream`) validate message text (8,000-char local guard), required IANA `locationHint.timeZone`, optional HTTPS file URIs (max 20, no credentials), and per-turn web grounding. Rust enforces a 90 s timeout, disabled redirects, size caps, typed error mapping, and no retries.
4. `parse_chat_sse` parses multi-line `data:` SSE payloads into conversation snapshots (not token deltas) and streams each snapshot to the webview as it arrives.
5. `lib/chat.ts` infers response messages by preferring `@odata.type` containing `ResponseMessage`, or by selecting messages after the echoed prompt. Attributions come only from structured `messages[].attributions`. Each create/turn records a `protocol: chat`, `surface: chat` trace.

### 3.5 Work IQ REST Chat

1. `#/workiq-rest` calls `https://workiq.svc.cloud.microsoft` using either the production `/rest` prefix (default) or preview `/rest/beta`. Live mode requires a Work IQ profile with delegated `WorkIQAgent.Ask` (`WorkIQ.Read` alone is blocked).
2. `workiq_rest_create` calls `POST .../conversations` with `{}`. Follow-up turns call `workiq_rest_turn` or `workiq_rest_turn_stream` against fixed encoded `/chat` and `/chatOverStream` paths, adding optional `additionalContext` lines (max 25 × 4,000 chars).
3. `workiq_rest.rs` applies the same 90 s timeout, 16 MB/64 KB caps, disabled redirects, typed error mapping, and no-retry rules as Graph Chat. SSE snapshots stream to the webview as they arrive, and each operation writes a `protocol: rest`, `surface: rest` trace.
4. Work IQ Explorer also embeds a local read-only A2A agent-card reader (`AgentCardViewer.tsx`) that parses pasted 1.0 or 0.3 JSON without making network requests. Full A2A transport lives on `#/a2a`.

### 3.6 Graph Explorer, A2A, compare, and MCP server tools

1. **Graph Explorer (`#/graph`):** sends typed requests through `graph_request` (`graph_explorer.rs`) to Microsoft Graph `v1.0` or `beta`. Non-`GET` methods require approval. Client helpers parse `@odata.nextLink`, `@odata.deltaLink`, and `$batch` rows, display throttling headers, and support an opt-in retry for throttled `GET` calls (up to twice).
2. **A2A Playground (`#/a2a`):** builds JSON-RPC 2.0 requests for `A2A-Version: 1.0` (`SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`) or 0.3 (`message/send`, `message/stream`, `tasks/get`, `tasks/cancel`). `a2a_send` enforces read-only/approval rules and streams task/artifact events; `fetch_metadata` retrieves agent cards after URL validation.
3. **Compare (`#/compare`) and Protocol Contracts (`#/protocol-contracts`):** Compare sends one prompt across selected surfaces (MCP ask/retrieve, Work IQ REST, A2A, Graph Retrieval) and displays replies and links side by side without judging equivalence. Protocol Contracts provides a static, cited reference across seven surfaces.
4. **MCP server dialog and extensions:** lists resources and prompts, inspects and cancels tasks, displays a redacted wire log and server metadata, handles `input_required` elicitation forms, and reads OAuth discovery metadata.
5. **Sign-in and saved calls:** Rust records `401` Conditional Access claims challenges for the next interactive sign-in, `auth_claims` exposes an allow-list of non-personal token claims, and saved Graph/A2A/Retrieval forms live in the `saved_calls` collection.

### 3.7 Permission inspector

1. `#/permissions` reads local `ConnectionProfile` records only. `lib/access-inspector.ts` checks eight documented scope rules across Work IQ MCP, Work IQ REST, A2A, basic Graph, Copilot Retrieval, and Copilot Chat, marking each as `ready`, `missing`, `other-resource`, or `no-resource`.
2. A `ready` state means only that the profile lists the required scopes; the page cannot verify issued token claims, admin consent, licences, or tenant enablement.
3. Users can copy or download a sanitized JSON report (`workiq-studio.permission-inspector`, schema version 1) with no tokens or secrets.
4. The local error explainer parses AADSTS, licence, 401, and 403 messages without network calls, explicitly flagging 403 as ambiguous across scope, consent, licence, enablement, and policy.

### 3.8 Trace analysis, privacy center, and crash diagnostics

1. **Trace analysis:** `buildTraceOverview` aggregates filtered traces into success/error rates, p50/p95 latency, failure layers, and a by-surface table. `buildTraceRegressionReport` compares earlier and later halves per tool/operation and exports counts-only Markdown, JSON, or self-contained script-free HTML (restrictive CSP, escaped names, no arguments or response bodies).
2. **Privacy center (`#/privacy`):** reads live counts across nine local data areas, documents storage paths and user-initiated outbound actions, exports a counts-only privacy inventory JSON, and provides confirmed clear actions. Clearing local data never revokes Entra consent.
3. **Local crash diagnostics:** off by default in Settings. When enabled, `ErrorBoundary` and `useCrashCapture` save up to 10 redacted, length-capped reports to `crash_reports` locally. Reports are never uploaded, and native pre-webview crashes are outside scope.
4. **Automated truth gates:** `gate-claims`, `gate-privacy`, `gate-docs`, and `release-preflight` act as static tripwires for route/capability consistency, webview egress, documentation integrity, and release blockers.

## 4. Module map

| Area | Key files |
|---|---|
| Shell and routing | `apps/desktop/src/App.tsx`, `app/routes.ts`, `components/Chrome.tsx`, `components/ErrorBoundary.tsx`, `styles/studio/index.css`, `theme.ts` |
| UI state | `app/store.ts` (Zustand persist: profiles, settings, layouts, toasts), `app/library-store.ts` (traces, saved requests, storage errors) |
| IPC and storage | `lib/ipc-types.ts`, `lib/ipc.ts` (`desktop.*` wrappers), `lib/storage.ts` (SQLite or `localStorage`) |
| Shared core | `packages/core/src/{policy,redaction,json-schema,evaluation,ids}.ts` + tests |
| MCP Playground | `features/mcp/{McpPlayground,ConnectionDialog,ToolCatalogPane,RequestPane,ResponsePane,ApprovalDialog,SaveRequestDialog,ServerDialog,ElicitationDialog,mcp-types}.tsx`, `lib/mcp-server.ts` |
| Work IQ Explorer | `features/workiq/{WorkIQExplorer,AgentCardViewer}.tsx`, `lib/{workiq,workiq-conversations,agent-card}.ts` |
| Copilot Chat and Work IQ REST | `features/chat/CopilotChatPage.tsx`, `features/workiq-rest/WorkIqRestPage.tsx`, `lib/{chat,chat-demo,workiq-rest}.ts`; Rust `src/{chat,workiq_rest}.rs` |
| Retrieval Inspector | `features/retrieval/RetrievalPage.tsx`, `lib/{retrieval,retrieval-report}.ts`; Rust `src/graph.rs` |
| Graph Explorer and A2A | `features/graph/GraphPage.tsx`, `lib/graph-explorer.ts`, `features/a2a/A2aPage.tsx`, `lib/{a2a,oauth-discovery}.ts`; Rust `src/{graph_explorer,a2a}.rs` |
| Compare and permissions | `features/compare/{ComparePage,ProtocolComparePage}.tsx`, `lib/{compare,protocol-compare}.ts`, `features/access/AccessInspectorPage.tsx`, `lib/access-inspector.ts` |
| Traces, privacy, and crash reports | `features/traces/{TracesPage,TraceOverview,TraceRegressionReport}.tsx`, `lib/{trace,trace-overview,trace-report}.ts`, `features/privacy/PrivacyCenterPage.tsx`, `lib/privacy-inventory.ts`, `features/settings/CrashReportsSection.tsx`, `lib/crash-reports.ts`, `components/useCrashCapture.ts` |
| Collections, connections, settings, roadmap | `features/{collections,connections,settings,roadmap}/*` |
| Rust backend core | `apps/desktop/src-tauri/src/{lib,error,cli,storage}.rs`, `auth/{mod,pkce,jwt,secret_store}.rs`, `mcp/{mod,protocol,tool_headers,policy,http,stdio,wire}.rs` |
| Tests and gates | `packages/core/src/*.test.ts`, `tests/e2e/*.spec.ts`, `src-tauri/tests/fixtures/`, `scripts/gate-*.mjs`, `scripts/release-preflight.mjs`, `scripts/verify-live-record.mjs` |

## 5. Protocol and transport design

- **MCP era negotiation:** tries modern MCP `2026-07-28` first (stateless per-request metadata, `server/discover`) and falls back to legacy `2025-11-25` (`initialize`) on selected non-JSON-RPC 4xx responses. See [ADR-0002](docs/adr/0002-dual-era-mcp.md).
- **Streamable HTTP:** uses `reqwest` 0.12 with `rustls`, supports JSON or one-shot SSE responses, attaches per-request bearer tokens only to pinned hosts, validates `x-mcp-header` bindings, sends modern routing headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) or legacy `Mcp-Session-Id`, caps `tools/list` pagination at 40 pages or 2,000 tools, caps responses at 16 MB, disables redirects, and applies a 15 s connect timeout.
- **stdio:** spawns commands directly with newline-delimited JSON-RPC, stderr tail capture, modern-then-legacy negotiation, pagination, cancellation notifications, and crash reporting.
- **MCP extensions:** supports resources, prompts, tasks (`tasks/get`, `tasks/update`, `tasks/cancel`, plus legacy task status/result), redacted wire logs, server metadata, `input_required` elicitation, and read-only OAuth metadata discovery. Sampling and roots (deprecated in `2026-07-28`) and generic OAuth DCR are not implemented.

## 6. Authentication, scopes, and profiles

- A `ConnectionProfile` stores `id`, `name`, `tenant`, `clientId`, `scopes`, and timestamps in webview preferences with no secrets.
- Default scopes are `WorkIQ.Read` plus OIDC (`openid`, `profile`, `offline_access`).
- **One resource per profile:** Work IQ scopes (`WorkIQAgent.Ask`, `WorkIQ.Read`, `WorkIQ.Act`) and Microsoft Graph scopes (`Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All`, etc.) cannot be mixed in one profile because Microsoft Entra issues tokens for a single audience per request. Both the UI and Rust `normalize_request` enforce this rule.
- Access tokens are cached in Rust memory per profile and config hash; refresh tokens live in the OS keychain bound to the config hash. Sign-out or profile deletion clears both. See [ADR-0003](docs/adr/0003-pkce-system-browser.md) and [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md).

## 7. Local data model

| Collection | Contents |
|---|---|
| `traces` | `TraceRecord`: id, timestamp, correlationId, protocol (`mcp`, `graph`, `a2a`, `rest`, `chat`), optional surface, operation, toolName, provider, connectionLabel, synthetic flag, request, policy snapshot, response, and client-observed spans |
| `saved_requests` | `SavedRequest`: id, name, createdAt, toolName, transportKind (`demo`, `http`, `stdio`), endpoint/command/args, redacted arguments, and optional notes |
| `workiq_conversations` | `ConversationRecord`: id, title, timestamps, mode (`demo` or `live`), connectionLabel, optional `serverConversationId`, and turn history |
| `crash_reports` | Opt-in local crash records (newest 10), redacted and length-capped |
| Preferences | Zustand `workiq-studio.app.v1`: profiles, theme, density, `readOnlyMode` (mirror of Rust state), `persistResponseBodies`, `redactEmails`, `localCrashReports`, `traceRetention`, panel layouts, `layoutEpoch`, `sidebarCollapsed`, `lastMcpTransport`, environments, and `checklistDismissed` |

Desktop persistence uses SQLite via `documents_put`, `documents_list`, `documents_get`, `documents_delete`, `documents_clear`, and `documents_prune`, with a 4 MB document cap, `PRAGMA user_version` schema backups, and quarantine for unreadable rows. Browser preview uses `localStorage` under `workiq-studio.documents.<collection>`. The UI loads the newest 500 traces; optional trace retention caps stored counts.

## 8. Frontend design and accessibility

- **Theming:** built on stock Fluent UI React v9 `webLightTheme` and `webDarkTheme` with a Segoe UI Variable and Cascadia Code type stack (`theme.ts`). `system` is the default preference and follows `prefers-color-scheme`. Non-MCP routes are lazy-loaded.
- **Workspace layout:** resizable panels via `react-resizable-panels` v4 with persisted layouts and reset via `layoutEpoch`. The sidebar collapses to icons at 1000 px and below.
- **Keyboard and screen readers:** `Ctrl+K` / `Cmd+K` opens the command palette, `Escape` closes dialogs, `:focus-visible` outlines are preserved, a skip link focuses `#main-content`, and a visually hidden polite live region announces route changes (`<route> page loaded`). Automated axe scans cover all 16 routes in dark and light themes; manual screen-reader verification remains open (see [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- **Safe rendering:** tool outputs are never injected as raw HTML. Untrusted Markdown uses the constrained `SafeMarkdown` renderer, and JSON/text renders as plain text.

## 9. Testing and verification lanes

| Lane | Command | Coverage |
|---|---|---|
| Fast | `pnpm gate:fast` | TypeScript typecheck, ESLint, Vitest unit tests, production Vite build |
| Rust | `pnpm gate:rust` | `cargo clippy --all-targets -D warnings` plus unit, fixture, and in-process mock HTTP tests |
| E2E | `pnpm gate:e2e` | Fresh production build and full Chromium Playwright suite including route-wide axe scans and stress smoke |
| Docs and claims | `pnpm gate:docs` · `pnpm gate:claims` | Required docs, relative links, route/capability agreement, and claims ledger evidence paths |
| Privacy | `pnpm gate:privacy` | Static check against webview network egress, external app-shell assets, analytics packages, and updater plugins |
| All local | `pnpm gate:all` | Runs all local gates sequentially |
| Tauri debug build | `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` | Verifies web bundle and Rust binary link on the local OS |
| Live tenant | Manual ([docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md)) | Blocked until tenant consent and licensing are available |

See [DEVELOPMENT.md](DEVELOPMENT.md) for setup and test details.

## 10. Related documents

- [FEATURES.md](FEATURES.md): feature inventory and current status
- [ROADMAP.md](ROADMAP.md): phases, exit criteria, and non-goals
- [docs/UX_SPEC.md](docs/UX_SPEC.md): routes, layout, interaction states, and accessibility rules
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): Fluent 2 foundations, tokens, and typography
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md): assets, threats T1–T22, controls, and residual risks
- [docs/CLAIMS.md](docs/CLAIMS.md) · [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) · [docs/STRESS.md](docs/STRESS.md) · [docs/RELEASE.md](docs/RELEASE.md) · [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md): verification ledgers and checklists
- [docs/research/API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md): API, auth, licensing, competitive, and feasibility research
- [docs/adr/README.md](docs/adr/README.md): Architecture Decision Records (0001–0008)
