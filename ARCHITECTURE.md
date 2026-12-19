# Architecture

Work IQ Studio 0.1 alpha is a **Tauri 2 desktop application** with a React/Fluent UI front end, a Rust backend, and a small pure TypeScript core package. The browser preview runs only the offline synthetic demo. This document describes the intended system and the parts that exist today; status details live in [FEATURES.md](FEATURES.md), and live-tenant verification is explicitly blocked in [GATES.md](GATES.md).

## 1. System shape

```
┌──────────────────────────── Tauri WebView (React 19 + Fluent v9) ───────────────────────────┐
│  Sidebar · Topbar · CommandPalette · ToastStack                                              │
│  MCP Playground: tool catalog · request editor (form/JSON) · response · timeline             │
│  Copilot Retrieval Inspector (synthetic demo / Graph v1.0) · Trace Inspector · Collections   │
│  Connections · Settings · Capability map                                                    │
│  Zustand preferences/profiles (webview storage) · library store (traces / saved requests)    │
└───────────────────────────────┬─────────────────────────────────────────────────────────────┘
                                │ Tauri invoke (typed JSON; sanitized models only)
┌───────────────────────────────▼───────────────────────────── Rust backend ──────────────────┐
│  lib.rs commands: app_info · open_external · auth_* · detect_cli · documents_* · mcp_*        │
│    · copilot_retrieval_run (fixed Graph v1.0 endpoint only)                                 │
│  auth: PKCE + loopback listener + token exchange/refresh · OS keychain via keyring · claims   │
│  mcp: tool headers · protocol (modern+legacy) · policy · http (Streamable HTTP) · stdio      │
│  graph: Copilot Retrieval request validation · all-required scope check · fixed Graph POST     │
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
| Rust ↔ Microsoft Graph Retrieval | Only the fixed `https://graph.microsoft.com/v1.0/copilot/retrieval` endpoint; a Graph-resource token that covers every required scope is attached in Rust. Redirects disabled, 30 s timeout, 16 MB success cap, 64 KB error-body cap, no automatic retry. The bearer token never enters IPC, results or errors. Graph output is untrusted data. |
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

1. `#/retrieval` opens in **Synthetic demo** mode (the only mode available in browser preview). `runSyntheticRetrieval` validates the draft and returns Graph-shaped synthetic `retrievalHits` after 240 ms, clearly labelled "SYNTHETIC DEMO — NOT MICROSOFT 365". No network request is made.
2. In the desktop app the user can choose **Live Graph (desktop)** and a saved Graph-resource profile. `readyGraphProfile` requires UUID client ID, non-empty tenant and a capability heuristic (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`). The UI computes the scopes required for the chosen data source, shows any missing scopes and disables Run.
3. Run sends `copilot_retrieval_run` with the profile's auth metadata (profile id, client id, tenant, scopes) and validated request fields: query, data source, max results, optional filter, metadata and connector IDs. No access token is sent from the webview. The Rust command runs `graph::build_retrieval_body` again, then asks `AuthService.access_token_requiring_all` for a token that covers **every** required scope, then POSTs the fixed v1.0 endpoint from `graph.rs`.
4. Rust caps response and error bodies, applies timeouts and disables redirects. HTTP 401/403/429/5xx map to typed errors with sanitized details (request ID, Graph code/message truncated, Retry-After); no automatic retry is performed. The parsed success JSON returns to the webview with status and elapsed ms; the bearer token is never returned.
5. The webview's `readRetrievalHits` defensively reads the JSON and renders hit cards, extract text, cosine similarity (or "no relevanceScore returned"), sensitivity-label display name, requested metadata and a Raw JSON tab. It shows a shape warning if `retrievalHits` is missing and does not invent citations. Results stay in page state only; this alpha does not write Retrieval requests to Trace Inspector.
6. **Not implemented:** `$batch`, beta thumbnails/page numbers, comparison runs, report export, background refresh, automatic retries or live-tenant validation. The MCP Playground's synthetic `retrieve` tool is unrelated to this Graph client and remains separate.

## 4. Modules and key files

| Area | Files |
|---|---|
| Shell / routing | `apps/desktop/src/App.tsx`, `app/routes.ts`, `components/Chrome.tsx`, `components/ErrorBoundary.tsx`, `styles/studio/index.css`, `theme.ts` |
| UI state | `app/store.ts` (Zustand persist: profiles, settings, layouts, toasts), `app/library-store.ts` (traces/saved requests, storage errors) |
| IPC types/wrappers | `lib/ipc-types.ts`, `lib/ipc.ts` (`desktop.*` wrappers), `lib/storage.ts` (SQLite or browser localStorage) |
| Policy/redaction/schema/eval | `packages/core/src/{policy,redaction,json-schema,evaluation}.ts` + tests |
| MCP Playground | `features/mcp/{McpPlayground,ConnectionDialog,ToolCatalogPane,RequestPane,ResponsePane,ApprovalDialog,SaveRequestDialog,mcp-types}.tsx` |
| Retrieval Inspector | `features/retrieval/RetrievalPage.tsx`, `lib/retrieval.ts` + `retrieval.test.ts`; Rust `src/graph.rs`; command in `src/lib.rs`; E2E `tests/e2e/retrieval.spec.ts` |
| Traces / collections / connections / settings / roadmap | `features/traces/TracesPage.tsx`, `features/collections/CollectionsPage.tsx`, `features/connections/ConnectionsPage.tsx`, `features/settings/SettingsPage.tsx`, `features/roadmap/RoadmapPage.tsx` |
| Other libs | `lib/demo.ts` (synthetic 12-tool catalog + fixtures), `lib/mcp-result.ts` (retrieval/ask extraction), `lib/trace.ts`, `lib/scopes.ts`, `lib/format.ts` |
| Rust commands | `apps/desktop/src-tauri/src/lib.rs`, `error.rs`, `cli.rs`, `storage.rs`, `graph.rs` |
| Rust auth | `auth/{mod,pkce,jwt,secret_store}.rs` |
| Rust MCP | `mcp/{mod,protocol,tool_headers,policy,http,stdio}.rs`; fixtures under `src-tauri/tests/fixtures/` |
| Tests | `packages/core/src/*.test.ts`, Rust unit tests inline, `tests/e2e/*.spec.ts`, `playwright.config.ts` |
| Gates | `GATES.md`, `scripts/gate-*.mjs` |

## 5. Protocol and transport design

- **Protocol versions:** modern MCP `2026-07-28` first (stateless per-request metadata, `server/discover`), legacy `2025-11-25` fallback (initialize-based) on selected non-JSON-RPC 4xx only. See [ADR-0002](docs/adr/0002-dual-era-mcp.md).
- **Streamable HTTP:** reqwest 0.12 with rustls; JSON or one-shot SSE response parsing; per-request bearer token; header validation for `x-mcp-header`; modern routing headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) incl. base64 sentinel encoding for unsafe values; legacy `Mcp-Session-Id`; paginated `tools/list` capped at 40 pages / 2000 tools; response cap 16 MB; error previews capped; redirects disabled; timeouts 15 s connect + per-call.
- **stdio:** direct command spawn, newline-delimited JSON-RPC, stderr tail, modern probe then legacy initialize fallback, pagination, cancellation notification, crash reporting.
- **Not implemented:** MCP tasks, elicitation, sampling, roots, MCP Apps, subscriptions, `tools/list_changed` auto-refresh, generic OAuth discovery/DCR. Non-`complete` resultType is rejected rather than emulated.

## 6. Auth, scopes and profiles

- A profile = id/name/tenant/clientId/scopes (+ timestamps); stored in webview preferences, no secrets. Default scopes: `WorkIQ.Read` plus OIDC (`openid`, `profile`, `offline_access`). **One resource per profile:** Work IQ scopes (`WorkIQAgent.Ask`, `WorkIQ.Read`, `WorkIQ.Act`) and Microsoft Graph scopes (e.g. `Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All` for Copilot Retrieval) cannot be mixed, because an access token has one audience and Microsoft identity platform rejects a token request that contains scopes for more than one resource. Graph-only profiles can be created by clearing the Work IQ scope; the UI disables the other resource's scopes until then and the Rust `normalize_request` rejects mixed sets. `WorkIQAgent.Ask` (warned: includes write access accessible to agents) and `WorkIQ.Act` are opt-in; Graph retrieval scopes require admin consent and broad read access.
- Token cache per profile + config hash; access tokens in Rust memory; refresh credential in OS keychain with config hash binding. Sign-out/delete clears cache and stored credential. See [ADR-0003](docs/adr/0003-pkce-system-browser.md) and [AUTHENTICATION.md](docs/research/AUTHENTICATION.md).
- Profile capability UI is a local heuristic, not proof of consent/billing/policy/tool availability. Live sign-in/refresh is unverified.

## 7. Local data model

| Collection | Document |
|---|---|
| `traces` | `TraceRecord`: id, timestamp, correlationId, protocol, operation, toolName, provider, connectionLabel, synthetic, request{arguments,endpoint?,command?}, policy?, response{ok,status,durationMs,result?,error?,toolError?,omitted?}, spans[{id,name,startMs,durationMs,status,kind,detail?}] |
| `saved_requests` | `SavedRequest`: id, name, createdAt, toolName, transportKind (demo/http/stdio), endpoint?, command?, args?, arguments, notes? |
| Preferences | Zustand `workiq-studio.app.v1` persisted: profiles, settings (theme, readOnlyMode as a mirror of the Rust state, persistResponseBodies, redactEmails, traceRetention, layouts, layoutEpoch, lastMcpTransport), toasts (not persisted semantics). |

Desktop documents are stored in SQLite via `documents_put/list/get/delete/clear/prune`; browser preview uses `localStorage` `workiq-studio.documents.<collection>`. Rust validates collection/id names and 4 MB doc cap; Python-like path characters are rejected. Storage failures surface as a banner; writes that fail disk but are in memory say so. The UI loads the newest 500 traces; retention is off by default and can cap stored traces. The schema is versioned (`PRAGMA user_version`) with a backup before each upgrade, and unreadable rows are quarantined.

## 8. Frontend design and accessibility

- Fluent-first workbench: theme is built with Fluent UI React v9 `createLightTheme` / `createDarkTheme` from the studio petrol brand ramp and cool-tinted neutrals (`theme.ts`; light is the primary view; `system` theme preference is the default and resolves through `prefers-color-scheme`). `FluentProvider` receives the resolved theme and `documentElement.dataset.theme` keeps CSS surfaces in sync; typography overrides are limited to a Windows-first Segoe UI Variable stack and Cascadia Code. Studio CSS is split into `styles/studio/{tokens,base,shell,workspace,pages,retrieval,responsive}.css` behind `index.css`; the old `global.css` is legacy. Non-MCP routes are lazy-loaded.
- MCP layout: resizable groups via `react-resizable-panels` v4 with persisted layout via `saveLayout` when user interacts; `layoutEpoch` remount resets. Nested horizontal group: catalog | request | response, vertical timeline below. Sidebar collapses to icons ≤1000 px.
- Keyboard: command palette `Ctrl/⌘ K`, arrow/Enter navigation, Escape closes dialogs, visible `:focus-visible`, skip link focuses main, scrollable page regions are tabbable. Reduced-motion media query. Dialogs use Fluent Dialog (focus trapping). Axe scans are part of E2E for key pages/dialogs in both themes.
- No HTML injection of tool output; markdown shown as plain text. Synthetic content labelled multiple places.

## 9. Testing and verification lanes

| Lane | Command | What it proves |
|---|---|---|
| Fast | `pnpm gate:fast` / `node scripts/gate-fast.mjs` | typecheck, ESLint, Vitest unit tests, production Vite build |
| Rust | `pnpm gate:rust` | clippy with warnings as errors + unit, fixture and mock-server tests |
| E2E | `pnpm gate:e2e` | builds, runs Chromium Playwright suite (19 tests) incl. axe scans against preview |
| Docs | `pnpm exec node scripts/gate-docs.mjs` (or `node scripts/gate-docs.mjs`) | mandatory docs exist and have no placeholders |
| All runnable | `pnpm gate:all` | all of the above sequentially |
| Live tenant (G5) | manual | **abandoned/blocked** — no tenant/consent/billing |
| Tauri debug binary | `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` | web + Rust binary link on this host (built successfully) |

The gate ledger is [GATES.md](GATES.md); evidence text is updated only from actual runs. See [DEVELOPMENT.md](DEVELOPMENT.md) for setup and limitations.

## 10. Related documents

- [FEATURES.md](FEATURES.md) — exact feature inventory and status, including planned work.
- [ROADMAP.md](ROADMAP.md) — phases and exit criteria.
- [docs/UX_SPEC.md](docs/UX_SPEC.md) — layout, interaction and accessibility requirements.
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — assets, threats and controls.
- [docs/QUALITY_SCORECARD.md](docs/QUALITY_SCORECARD.md) — actual measured verification and gaps.
- [docs/research/](docs/research/API_CAPABILITIES.md) — API, auth, licensing, competition and feasibility research.
- [docs/adr/](docs/adr/README.md) — decisions.
- [docs/reports/](docs/reports/phase-0.md) — phase reports.
