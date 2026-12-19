# Technical feasibility notes — Tauri 2 + React workbench

Verification date: **2026-12-18**. Facts labelled **[Verified]** come from the official pages linked in each item (opened on that date, plus npm registry metadata queried on that date). **[Analysis]** is our engineering judgement, not a vendor claim. **[Not found]** means we did not find a primary-source statement (not proof of absence).

## 1. Tauri 2 — verified platform facts

### 1.1 Current stable major and platforms

- **Tauri 2 is the current stable major line.** The official docs site is `https://v2.tauri.app` and the homepage is headed "Tauri 2.0" (https://tauri.app). On 2026-12-18 the npm `latest` tags were `@tauri-apps/api` **2.13.0** and `@tauri-apps/cli` **2.13.1**; GitHub releases show `tauri-v2.13.1` (published 2026-12-12) and `tauri-v3.0.0-alpha.7` (2026-12-13) — v3 exists only as an alpha tag, so start on 2.x. [Verified] https://registry.npmjs.org/@tauri-apps%2Fapi/latest ; https://registry.npmjs.org/@tauri-apps%2Fcli/latest ; https://github.com/tauri-apps/tauri/releases
- **Supported platforms:** Linux, macOS, Windows, Android, iOS from a single codebase; frontend in any web framework, application logic in Rust. [Verified] https://tauri.app/
- **Rendering engines differ per OS:** WebView2 (Chromium/Edge) on Windows, WKWebView on macOS/iOS and WebKitGTK on Linux. [Verified] https://v2.tauri.app/reference/webview-versions/ → [Analysis] test the UI in all three desktop engines; WebKit (macOS/Linux) is the usual source of CSS/API surprises.

### 1.2 Rust ↔ frontend IPC: commands, async, channels, events

- **Commands:** `#[tauri::command]` functions registered with `tauri::generate_handler![]` in `invoke_handler` and called from JS with `invoke('name', args)` from `@tauri-apps/api/core`; arguments and return values are typed/serialized; errors returned via `Result<T, E>`; commands can be `async`. Command names are global (unique across modules). [Verified] https://v2.tauri.app/develop/calling-rust/
- **Async commands** are preferred for heavy work so the UI does not freeze; they execute on a separate async task via `async_runtime::spawn`. **Channels** (`tauri::ipc::Channel<T>`) are "the recommended mechanism for streaming data such as streamed HTTP responses to the frontend"; the docs also recommend channels over the event system when data delivery matters. [Verified, same page]
- **Events:** `emit`/`listen` for global and webview-specific events; unlike commands they are "not type safe, are always async, cannot return values and only supports JSON payloads". Rust can emit and listen too. [Verified] https://v2.tauri.app/develop/calling-rust/
- [Analysis] For Work IQ Studio: run the transport runtimes (stdio child processes, HTTP/SSE streams) as Rust-owned tasks and send stream deltas over **Channels**; use commands for request/response actions (connect, list tools, call tool, cancel); use events sparingly for cross-window broadcast. Do not pass OAuth tokens through the webview at all.

### 1.3 Capabilities, permissions and scopes (the security model)

- **Capabilities** are JSON/TOML files in `src-tauri/capabilities/` (or inline in `tauri.conf.json`) that grant/deny permissions to specific **windows/webviews**, optionally per platform (`linux`, `macOS`, `windows`, `iOS`, `android`). All files in that directory are enabled by default; if capabilities are listed in `tauri.conf.json` only those are used. Overlapping capabilities merge their permissions. [Verified] https://v2.tauri.app/security/capabilities/
- **Your own app commands** are, by default, allowed to all windows/webviews of the app; restrict them with `AppManifest::commands` in `build.rs`. **Plugin** commands are denied unless their permissions are granted. [Verified, same page]
- **Remote API access** is off by default ("the API is only accessible to bundled code shipped with the Tauri App"); remote origins can be granted specific commands only through a capability with `remote.urls`. [Verified, same page]
- **Shell plugin** (`@tauri-apps/plugin-shell` 2.6.0): "By default all potentially dangerous plugin commands and scopes are blocked"; enabling execution requires e.g. `shell:allow-execute` plus an explicit scope entry naming the command and permitted args (`"args": [...]`, optional validators, `"sidecar": false`). The default shell permission only pre-configures `open` for `http(s)`/etc. [Verified] https://v2.tauri.app/plugin/shell/
- [Analysis] A **generic** "spawn arbitrary MCP server command" feature should **not** route through the shell plugin's frontend permission at all. Implement it as a Rust-owned command that itself validates the server config (command, args, env) and spawns a child with `std::process`/`tokio::process`, ideally after an explicit, full-command consent prompt. Exposing shell execute to the webview would let any XSS in rendered tool output spawn processes. Grant only the narrow Tauri permissions the UI actually needs (window controls, dialog, opener, updater, deep-link).

### 1.4 CSP and HTTP/CORS

- Tauri supports an app CSP via configuration (`app.security.csp`); at compile time Tauri appends nonces/hashes for bundled scripts and assets; docs warn about trusting external hosts. [Verified] https://v2.tauri.app/security/csp/
- The **HTTP plugin** (`@tauri-apps/plugin-http` 2.10.0) is available both from Rust as a `reqwest` re-export and from JavaScript, exposing a `fetch`-like API; its JS `fetch` is governed by permissions/scopes ("default permission set configures what kind of fetch operations are available"). [Verified] https://v2.tauri.app/plugin/http-client/
- **CORS:** no primary statement about CORS behaviour of the HTTP plugin was found on the cited page. [Analysis] Browser `fetch` inside the webview is subject to CORS; issuing Work IQ HTTP calls from **Rust** (direct `reqwest`, or the plugin's Rust re-export) avoids browser CORS and keeps `Authorization` headers out of JavaScript. If the UI uses the JS HTTP plugin instead, it still bypasses normal browser CORS because the request is executed by Rust, but then tokens/permissions are exposed to the webview and must be scoped. Streaming SSE is simplest to own in Rust either way.

### 1.5 Local persistence: SQLite options

- **`tauri-plugin-sql`** (npm `@tauri-apps/plugin-sql` 2.7.0; official plugin): frontend talks to SQL databases through **sqlx**; SQLite, MySQL and PostgreSQL drivers are Cargo features (`--features sqlite`); JS API (e.g. `Database.load('sqlite:test.db')`), sqlx query syntax, and **migrations** support. [Verified] https://v2.tauri.app/plugin/sql/
- **`rusqlite`** (Rust crate, docs.rs shows **0.44.0**): "an ergonomic wrapper for using SQLite from Rust"; used directly from Rust commands, not a Tauri plugin. [Verified] https://docs.rs/rusqlite/latest/rusqlite/
- [Analysis] For a local-first trace store use **rusqlite in Rust** (or another Rust SQLite layer): the frontend never gets raw SQL; writes can be batched/transactional, schema migrations are under our control, and sensitive values can be redacted before they reach the database. `tauri-plugin-sql` is quicker for simple CRUD exposed to JS but widens the SQL surface to the webview and is less suited to strict redaction boundaries. Add FTS5 only if the bundled SQLite build is verified to include it.

### 1.6 Window chrome, deep links, updater

- **Custom titlebar:** set `"decorations": false`, add an element with `data-tauri-drag-region`, and grant `core:window:allow-start-dragging` plus minimize/toggle-maximize permissions as needed; dragging applies only to the element carrying the attribute (not children), which keeps buttons/inputs interactive. [Verified] https://v2.tauri.app/learn/window-customization/
- **Deep links** (`@tauri-apps/plugin-deep-link` 2.6.3): custom URI schemes (e.g. `myapp://…`) can be declared; on Linux and Windows deep links arrive as a command-line argument to a new app process; the docs show runtime argv checks and builder integration. [Verified] https://v2.tauri.app/plugin/deep-linking/
- **Updater** (`@tauri-apps/plugin-updater` 2.14.1): updates from an update server or static JSON; update artifacts **must be signed** — "Tauri's updater needs a signature to verify that the update is from a trusted source. This cannot be disabled." Public key in config, private key in CI env; signatures are checked before install. [Verified] https://v2.tauri.app/plugin/updater/
- **Secret storage:** Tauri's official Stronghold plugin (npm 2.4.0) stores secrets in an IOTA Stronghold vault but must be initialised with a password hash function (e.g. argon2) — it is an encrypted vault, not the OS keychain. [Verified] https://v2.tauri.app/plugin/stronghold/ The Rust `keyring` crate is a cross-platform credential-store interface; its docs discuss platform credential stores and store selection. [Verified] https://docs.rs/keyring/latest/keyring/ Official MCP guidance explicitly lists macOS Keychain, Windows Credential Manager and freedesktop Secret Service as preferred over plaintext config for long-lived secrets. [Verified] https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
- [Analysis] Use `keyring` from Rust (`keyring::Entry::new(service, account)`) for refresh tokens/client secrets; Stronghold only if a portable encrypted vault is required. Never put tokens in localStorage, SQLite plaintext, logs, or the webview's JS memory longer than needed.

## 2. Feasibility analysis for the proposed workbench

Each item states the documented constraint first, then the engineering implication.

### 2.1 stdio MCP servers in Rust

- **Documented constraint:** server is a child process; newline-delimited JSON-RPC on stdin/stdout, one message per line without embedded newlines; stdout carries nothing else; stderr is logging; the client must not send non-MCP data; shutdown is closing stdin then escalating termination; in modern MCP servers never send JSON-RPC requests to the client. [Verified — protocols.md §1.6]
- **Feasible approach [Analysis]:** spawn with `tokio::process::Command` (pipes, `kill_on_drop` policy), detached reader task per stream, a writer mutex so messages are serialized as single lines, strict UTF-8, bounded line length, JSON-RPC id table for pending requests. surface stderr as a per-server log stream. Never use a shell string; split argv; pass env explicitly. On Windows create no console window and kill the process tree on app exit. On macOS/Linux run in the user's session; an optional bubblewrap/seatbelt/container sandbox is extra work, not provided by the protocol. Interactive OAuth is not part of stdio: each server gets its own env/config credentials.
- **Unknown [Not found]:** whether a Rust MCP SDK with a stable 2026-07-28 implementation exists is not verified here. [Analysis] The protocol is simple enough that a thin JSON-RPC client layer written in-house (plus JSON Schema validation via a Rust crate such as `jsonschema`) avoids dependency on SDK release cadence; validate schema dialect support and `$ref` rules ourselves.

### 2.2 Remote MCP over HTTP, OAuth, CORS

- **Documented constraint:** Streamable HTTP POST per request, response JSON or per-request SSE; 2026-07-28 requires `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name` headers; `Origin` validation is a server duty; OAuth discovery via 401 → PRM RFC 9728 → authorization-server metadata (RFC 8414/OIDC) → registration → PKCE + `resource` (RFC 8707) + `iss` validation (RFC 9207) → Bearer header only. [Verified — protocols.md §1.6–1.7]
- **Feasibility [Analysis]:** all network work in Rust: `reqwest` with a cookie-free client, redirect policy (don't blindly follow to internal hosts), explicit timeouts, streaming body for SSE. Use a maintained Rust OAuth 2.0 client or implement discovery + authorization-code/PKCE manually; it must support the current MCP registration preference (CIMD, with DCR fallback) or use a pre-registered Entra app. For Work IQ specifically, the docs already give a delegated scope and PRM URL; the missing token/authority details must be discovered at runtime and cached by issuer.
- **CORS is a non-issue for Rust-side calls**; it becomes an issue only if Work IQ is called from a browser/webview fetch. Dev server origin (e.g. Vite `http://localhost:1420`) and packaged origin differ; do not assume an allowlist for either. [Analysis]

### 2.3 SSE parsing and cancellation

- **Documented constraint:** requests may return `text/event-stream`; events are SSE frames (event/data/id/retry; comment lines start with `:`); final JSON-RPC response should terminate the stream; in 2026-07-28 there is no `Last-Event-ID` resumability; closing the SSE response is the cancellation signal; request-scoped notifications can only appear on that request's stream. [Verified — transport page]
- **Feasibility [Analysis]:** implement an incremental parser over the `reqwest` byte stream: buffer until blank line, join multiple `data:` lines with `\n`, ignore comments/keep-alives, tolerate CRLF/LF, cap single-event size; dispatch each parsed JSON-RPC message to the pending-request table. Cancel by dropping the response stream/aborting that request's task; the server is expected to treat disconnect as cancellation. Surface "cancel requested" until the underlying task ends; there is no acknowledgement message in the protocol. Reconnect semantics must be handled at the application layer (re-issue with a new id on a lost stream; do not replay blindly). For A2A, the streaming binding is SSE per the A2A spec; Work IQ pauses (`input_required`/`auth_required`) are application-level task states, not transport cancellation.
- [Analysis] Starvation/latency risk: ensure proxy buffering headers are respected server-side (`X-Accel-Buffering: no` is a server SHOULD; a workbench cannot force it) and show time-to-first-byte separately from total duration.

### 2.4 Localhost OAuth redirect on desktop — risks

- **Documented facts:** the Work IQ A2A quickstart registers a public-client redirect URI `http://localhost` (browser fallback) for a desktop/CLI app; Work IQ docs also describe `http://localhost` as the desktop/CLI public-client redirect. [Verified, Work IQ a2a quickstart / real-time-transcripts permissions section] MCP's security guidance documents **localhost redirect URI impersonation**: a local process can bind the callback port and claim to be the legitimate client (identity comes only from the client-id metadata, not from which process listens). It also requires `state`, PKCE and `iss` validation and warns that loopback is not an authentication boundary. [Verified — protocols.md §1.8]
- **Risks [Analysis]:** port collision/wildcard loopback redirects; malware racing the callback; deep-link custom schemes can be registered by another app; browser tab left open; users pasting codes; enterprise proxies. Combining PKCE (required), random `state`, a **one-time** loopback listener bound to 127.0.0.1 on an ephemeral port, exact redirect matching, `iss` validation and short timeouts is the practical baseline. Prefer the **system browser** (Tauri opener plugin) over an embedded webview for Entra sign-in; never log the callback URL/query. A desktop app should document the redirect URI precisely (`http://localhost` vs a fixed port) and verify with Microsoft Entra's current loopback rules before release. [Analysis]

### 2.5 Secrets in the OS keychain

- **Feasibility:** use the Rust `keyring` crate; store refresh tokens, client secrets and per-server env secrets under a service name unique to the app/user; access tokens only in memory. [Analysis] Consider key rotation, keychain access prompts on macOS after rebuilds/signing changes, headless Linux without Secret Service (fall back to Stronghold or in-memory and tell the user), and never persisting tokens inside traces. Exports should contain placeholders.
- The Work IQ/`wiqd` ecosystem uses `keytar` (per npm deps) and MCP Inspector documents OS-keychain storage fallback to an unencrypted file — i.e. keychain integration is standard practice, and fallbacks must be explicit. [Verified: npm metadata for @microsoft/wiqd; MCP Inspector docs]

### 2.6 Large JSON rendering

- **Documented facts:** tool results can include large `structuredContent`, base64 images/audio, embedded resources; `content` may be empty while `structuredContent` carries data; A2A `raw` parts are base64; there is no protocol-mandated size limit. [Verified — MCP tools spec; Work IQ retrieve docs; A2A proto]
- **Feasibility [Analysis]:** do not `JSON.stringify`/`JSON.parse` megabyte payloads on every React render. Store the raw message in Rust/SQLite, send the UI a size-bounded preview plus a lazy-fetch handle for full content; use a virtualized JSON tree (collapse by default, cap string previews, lazy-expand arrays, render blobs by media type, detect base64 and show size/type); use Monaco only for raw text; apply explicit byte limits and a "truncated in view, full data stored" indicator. Clipboard and export must redact by default. For streaming, batch SSE deltas into animation frames instead of one React update per frame.

### 2.7 Overall architecture feasibility and unknowns

- **No permanent server is required.** Tauri packages the React frontend and Rust backend into one desktop application using the OS webview; the Rust side can host SQLite, child processes, HTTP/SSE and OAuth callbacks in-process. [Verified: Tauri homepage; plugin/command docs] The only servers involved are remote Work IQ/identity endpoints (and update hosting for the self-updater). [Analysis]
- **Open technical questions (must be verified before committing):**
  1. Does Work IQ's MCP endpoint currently speak the 2026-07-28 modern era, the 2025-11-25 legacy era, or both? [Not found in docs] → run `server/discover` and/or a modern request to observe; a dual-era client is mandatory either way.
  2. Which client-registration mechanism does Work IQ's Entra authorization server accept for a desktop app (pre-registered public client, CIMD, DCR)? The docs only show an admin-created app registration and a scope; the PRM must be read at runtime. [Not found]
  3. Rate limits, payload size limits, gateway timeouts, and Copilot Credit consumption per Work IQ call are not quantified in the docs; evaluation runs must be cost-capped. [Not found]
  4. Real-time/A2A streaming details (SSE framing, keep-alives) are documented at the protocol level, not Work IQ's exact wire output; capture one real exchange per protocol in a test tenant. [Not found]
  5. There is no documented Work IQ "evaluation API"; wiqd evals target deployed declarative-agent components. [Analysis] A workbench evaluation feature would be local assertions/replays over recorded Work IQ traces, not an official Microsoft evaluation surface.
  6. Redaction cannot be guaranteed by regex alone (tenant-specific names, message content, base64 blobs). Design it as an explicit user-reviewed export pipeline with previews and hidden-by-default secrets. [Analysis]

## 3. Tauri + React + Fluent UI v9 + Monaco + React Flow compatibility

| Piece | Current version (npm `latest`, 2026-12-18) | Verified compatibility | Notes |
|---|---|---|---|
| React | `react` **19.3.1** | — | React 19 is current; no peer constraint from Tauri (frontend is "framework independent"). [Verified, npm; https://tauri.app/] |
| Fluent UI React Components v9 | `@fluentui/react-components` **9.75.3** | peerDependencies: `react >=16.14.0 <20.0.0`, `@types/react >=16.14.0 <20.0.0` → **React 18 and 19 supported; React 20 not declared** | Official site: https://react.fluentui.dev ("Fluent UI React v9"), repo https://github.com/microsoft/fluentui. [Verified, npm registry + official site] |
| React Flow | `@xyflow/react` **13.1.0** | peerDependencies: `react >=18`, `react-dom >=18`, `@types/react >=18`, `@types/react-dom >=18` | Package name is **@xyflow/react** (not `reactflow`); React Flow 13 is current; docs https://reactflow.dev/learn/getting-started/installation. [Verified, npm + official site] |
| Monaco Editor | `monaco-editor` **0.58.0** | No Tauri-specific official compatibility statement found [Not found] | Browser-based code editor (https://github.com/microsoft/monaco-editor). [Analysis] It needs bundled Web Workers; strict Tauri CSP must allow the worker source (`worker-src blob:` as required by the bundler), and asset paths/custom protocol must be tested in WKWebView/WebKitGTK. Avoid loading Monaco from a CDN. |
| Tauri | API **2.13.0**, CLI **2.13.1**; core release **2.13.1** | Frontend is framework-independent; OS webview | v3 is alpha only; pin 2.x. [Verified, npm/GitHub releases] |

- **Verdict [Analysis]:** Tauri 2 + React 19 + Fluent UI v9 + @xyflow/react + Monaco is a viable stack: the only hard peer constraint found is Fluent UI's `<20.0.0` React ceiling, which React 19.3.1 satisfies. Use Vite + TypeScript; keep all node/npm UI dependencies out of the Rust trust boundary. Validate early in all three desktop webviews, especially Monaco workers under CSP and Fluent UI's WebKit behaviour.
- **Pinning suggestion [Analysis]:** pin exact versions in `package.json`/lockfile and re-run `npm ls` after upgrades; Fluent UI and React Flow are on active major lines (npm metadata above is a point-in-time snapshot).

## 4. Source log (all opened 2026-12-18 unless stated)

- Tauri: https://tauri.app/ ; https://v2.tauri.app/develop/calling-rust/ ; https://v2.tauri.app/security/capabilities/ ; https://v2.tauri.app/security/csp/ ; https://v2.tauri.app/plugin/shell/ ; https://v2.tauri.app/plugin/sql/ ; https://v2.tauri.app/plugin/http-client/ ; https://v2.tauri.app/plugin/stronghold/ ; https://v2.tauri.app/plugin/deep-linking/ ; https://v2.tauri.app/plugin/updater/ ; https://v2.tauri.app/learn/window-customization/ ; https://v2.tauri.app/reference/webview-versions/
- Tauri releases / npm: https://github.com/tauri-apps/tauri/releases ; https://registry.npmjs.org/@tauri-apps%2Fapi/latest ; …/@tauri-apps%2Fcli/latest ; plugin packages `@tauri-apps/plugin-{sql,deep-link,updater,shell,http,stronghold}`
- SQLite: https://v2.tauri.app/plugin/sql/ ; https://docs.rs/rusqlite/latest/rusqlite/
- Keychain: https://docs.rs/keyring/latest/keyring/ ; MCP local-server security https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/local-server-security
- Protocols: see `protocols.md` source log (MCP 2026-07-28 and 2025-11-25; A2A v1.0; Work IQ A2A quickstart).
- Frontend packages: npm registry `latest` metadata for `react`, `@fluentui/react-components`, `@xyflow/react`, `monaco-editor`, `@tauri-apps/*` (queried 2026-12-18); https://react.fluentui.dev/ ; https://reactflow.dev/learn/getting-started/installation ; https://github.com/microsoft/monaco-editor
