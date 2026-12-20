# Technical feasibility

**Research snapshot:** 2026-12-18. This file separates (a) facts verified from official docs, (b) what this repo actually implements and compiles, and (c) what still needs runtime or tenant validation. See [ARCHITECTURE.md](../../ARCHITECTURE.md) for the design and ADRs for decisions.

## 1. Chosen stack

| Layer | Choice | Why feasible |
|---|---|---|
| Desktop shell | **Tauri 2** (2.13.1 pinned for this repo) | Small Rust-facing desktop runtime, system WebView, official capability/permission model, stable release line. Avoids shipping Chromium and avoids an embedded browser login. |
| UI | **React 19 + Fluent UI React v9 + Vite** | Component library is Microsoft's current React system; Fluent provider themes work in WebView. TypeScript strict typecheck and Vite build verified here. |
| Backend | **Rust** with Tokio, reqwest 0.12 (`rustls-tls`), rusqlite (bundled), keyring 4, serde | Chosen to keep tokens, network calls and SQLite out of the webview. Rust is not optional for real transports in this design. |
| State | Zustand (persisted preferences/profiles), local SQLite via IPC in desktop / `localStorage` in browser preview | Simple, testable stores; library documents stored separately from secrets. |
| Layout | `react-resizable-panels` v4 | Resizable playground + timeline, persisted layout via callback with user-interaction metadata. |
| Tests | Vitest (core logic), Rust unit/fixture/in-process HTTP mock tests, Playwright + axe (browser E2E against production preview) | All run locally. No live tenant required. |

The browser preview is deliberately **offline-only**: real MCP auth/transports require Tauri IPC. This is not a fallback architecture for production; it makes review and UI tests possible without compiling a desktop app.

## 2. Verified in this repository (not just theory)

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.
- Vitest unit tests: 65 passing (50 core across redaction, policy classification, bounded JSON Schema validation, and evaluation metrics; 7 connection-scope helper tests for the single-resource profile rule and Graph retrieval capability criteria; and 8 Retrieval Inspector helper tests for validation, defensive response parsing, and synthetic fixtures).
- Rust tests: 61 passing, including:
  - A fixed-endpoint Microsoft Graph Copilot Retrieval client: v1.0 plus opt-in beta and a validated 1–20-item JSON `$batch` envelope; validation bounds; request body shape; all-required Graph scope check and batch scope union; in-process mock HTTP success (POST path, bearer, content-type, body), per-item status/request ID parsing, 429/Retry-After and error mappings; token never in result/errors. No successful live Graph call was made.
  - PKCE/state/nonce, URL construction/tenant validation, claim/scope checks, single-resource scope validation (mixed/empty/foreign selections rejected), mocked token exchange/refresh, secret-store abstraction, storage CRUD/limits.
  - Dual-era stdio connect/call/cancel/disconnect with Node fixture servers (modern and legacy), crash/stderr diagnostics.
  - **New in-process Streamable HTTP integration tests** (mock HTTP/1.1 server, no new dependency): modern discovery + paginated `tools/list` + SSE `tools/call` with header/body assertions; legacy fallback (404 on modern probe) with session id on subsequent requests, `notifications/initialized`, `tools/call`, cancellation notification and DELETE on disconnect; modern does not send legacy cancellation/DELETE. No live Work IQ endpoint was called.
- The Tauri debug binary builds with `pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle` (macOS arm64 host). Bundling/signing/notarization and packaged installers were not produced.
- Playwright suite (21 tests) passes against the production web build: synthetic retrieve, write block + approval per-call, unclassified `ask` approval, tool error/no retry, cancellation, schema validation gating, connection dialog, save/redact/export/load, theme/navigation, connection-profile CRUD and switching a profile from Work IQ to Graph scopes, Retrieval Inspector synthetic flow and bounds/connector fields, a mocked desktop-IPC live-mode path through a saved Graph profile, beta thumbnails/page numbers, offline A/B comparison, sanitized Markdown/JSON report export, retrieval trace recording, a mocked desktop Graph `$batch` comparison, trace export/delete, command-palette single-column layout and keyboard semantics, 375px reflow across all routes, capability filtering and persisted density, plus axe scans of principal pages/dialogs in both themes and at 375px.
- Bundle-size warning: after the Fluent 2 reset and with route-level lazy loading / split studio CSS, the main JS chunk is ~775 kB minified / ~224 kB gzip (route chunks 1–45 kB, CSS ~105 kB / 18 kB gzip); Vite still warns about the >500 kB main chunk. It loads and works; further component-level splitting is a future improvement.

Not verified: live Entra authorization/token/refresh, live Work IQ MCP handshake/schema, OS keychain in packaged app, Tauri WebView runtime UI (only browser preview E2E was run), Windows/Linux builds, installer signing, accessibility with a screen reader (axe is static checks only), high-volume/large-result performance.

## 3. Platform/security facts that drive the design

- **IPC is the security boundary.** Tauri 2 commands are the only bridge. Access tokens never cross it; only sanitized `AuthStatus`. Capability file grants `core:default` only; no shell/fs/network plugin is exposed to the frontend. CSP restricts the webview to `self`/IPC; outbound network requests are made from Rust, not from page JavaScript.
- **Tauri CSP and CORS.** Rust-side HTTP requests are not subject to browser CORS, so a remote Work IQ MCP server can be called without relaxing the webview CSP. The browser preview cannot do these calls; that is intentional.
- **Secrets.** Refresh token goes to the OS credential store via `keyring`; access token stays in process memory. There is no plaintext fallback file. If the keyring is unavailable the user gets a typed error. MemoryStore is test-only. Keyring account keys use a SHA-256 of profile id so the profile name isn't stored as an account key.
- **Private/tenant on-behalf-of is not app-only.** The design uses a public client on behalf of a signed-in user, so no client secret is needed. A server-hosted confidential client would use OBO; not part of this desktop alpha.
- **Loopback redirects.** Ephemeral loopback port on `127.0.0.1` with redirect URI `http://localhost:{port}`; registered app redirect URI is `http://localhost`. State/nonce/audience/issuer/tenant checked; `id_token` signature not locally verified (token received directly over TLS from the token endpoint).
- **SQLite**: bundled rusqlite means no system SQLite requirement; DB file with 0600 permissions on Unix and WAL; collection/id validation; 4 MB per document cap; local documents are sanitized by callers. Rate/scan-heavy features are not built.
- **stdout/stderr for stdio MCP**: stdout is reserved for JSON-RPC lines; stderr tail kept bounded for diagnostics. Child commands are spawned directly (no shell); rendering the preview string does not execute it.
- **Network timeouts**: connect timeout, per-call timeout (UI passes 60 s; backend accepts 1–300 s), cancellation tokens, response size caps.

Sources: [Tauri v2 security/capabilities](https://v2.tauri.app/security/capabilities/) · [Tauri v2 CSP](https://v2.tauri.app/security/csp/) · [Tauri architecture](https://v2.tauri.app/concept/architecture/) · [reqwest](https://docs.rs/reqwest/latest/reqwest/) · [keyring](https://docs.rs/keyring/latest/keyring/) · [rusqlite](https://docs.rs/rusqlite/latest/rusqlite/) · [Entra desktop app configuration](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-configuration) · [MCP spec](https://modelcontextprotocol.io) · [A2A spec](https://a2a-protocol.org/latest/specification/).

## 4. Principal engineering risks and mitigations

| Risk | Why it matters | Present mitigation / residual risk |
|---|---|---|
| Protocol version drift | MCP spec moved to stateless `2026-07-28`; Work IQ docs show older versions; A2A v1/v0.3 differ | Modern-then-legacy MCP fallback implemented and mock-tested; A2A not implemented. Work IQ's actual negotiated version unverified. |
| Tool annotations are untrusted | A server or hostile prompt could claim `readOnlyHint: true` for a destructive tool | Documented read tools are allowlisted; `ask` remains review-required despite annotation; unknown/write-like names need approval; Rust backend re-enforces read-only/allowWrite. Local policy is not a substitute for OAuth/tenant policy. |
| Prompt injection in tool output | `retrieve`/`ask` returns model-facing content that could contain hostile instructions | Studio renders text as text (no HTML/markdown execution); never follows instructions in tool output automatically; UI labels results untrusted. Studio does not sanitize semantic injection, so users must review outputs before acting on them. |
| Token leakage through logs/exports | Copying a raw response could leak bearer values/JWTs/URL creds | Central redaction on display/storage/export; opt-in email redaction; tests cover token/userinfo/query cases. Pattern-based; opaque credential fields with non-sensitive names can escape. No DLP claim. |
| Write ambiguity after timeout/cancel | Retrying could duplicate a mutation | No automatic retries; UI explicitly states remote outcome may be unknown and to check target; per-call approval not persisted. Backend/UI still cannot determine actual remote state. |
| Keyring unavailable / platform differences | Sign-in would fail or secrets could be mishandled | No plaintext fallback; typed error. Live keychain and cross-platform packaged runs not tested. |
| Large responses / huge schemas | Webview memory blow-up, UI freeze | Response size caps, pagination page/tool caps, JSON truncation in viewer; not stress-tested at limits. |
| Tauri/WebView version differences | CSS/layout, font stack, keychain, focus behaviour may vary | Standard CSS + Fluent UI; only macOS arm64 browser preview E2E was run; no packaged runtime UI test. |
| Supply chain / versions | Fast-moving packages; TS 7 incompatible with typescript-eslint at time | Pinned versions in package.json/Cargo; pnpm lock and workspace overrides; no upgrade automation. Still need audit/Dependabot etc. (not production process). |
| No tenant live test | Agreement between docs and actual Work IQ responses unknown | Unverified labels; documentation-backed fixtures only. Must verify before claiming live support. |

## 5. Why not Electron / a web SaaS / a pure Tauri-less browser app?

- **Electron** would also work, but ships a full Chromium runtime and broader Node API surface. Tauri's capability allow-list and Rust boundary fit the secret-isolation goal with a smaller default. This is a design choice, not a benchmark finding; Electron was not tested.
- **Browser-only SaaS** cannot safely hold a refresh token without a server-side confidential client and would need server infrastructure, upload of enterprise content and a very different threat model. Studio is local-first; no telemetry is sent by default. Browser build is demo-only.
- **CLI-only** would be simpler but the goal is a visual workbench for schema inspection, traces and approval gates. The official CLI remains a complementary tool.

## 6. What would make this production-ready (not claimed now)

Repeatable cross-platform packaging/signing/notarization; live tenant verification of OAuth, refresh, Work IQ MCP/A2A/REST and Copilot APIs; CAE/claims-challenge handling; audit of threat model; dependency/supply-chain review; high-volume and accessibility testing with real users; performance budgets and code splitting; recovery after crashes/ambiguous writes; migration/versioning of local storage; explicit privacy/retention UI; legal review of Microsoft marks/EULA; formal release/version policy. None of these is complete in 0.1 alpha.

## 7. Feasibility conclusion

The architecture is feasible and the core seams have executable proof in this repo: types compile, Rust transports and auth primitives pass tests against fixtures/mock servers, the browser UI passes functional/axe E2E, and a Tauri debug binary builds. What remains is **live tenant verification and production hardening**, not a fundamental stack blocker. Current state: working local alpha with tested seams, not a production product. See [ROADMAP.md](../../ROADMAP.md).
