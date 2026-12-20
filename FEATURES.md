# Feature inventory (0.1 alpha)

Last verified: 2026-12-20.

**Status legend:** ✅ available locally with automated test coverage · ◐ partial or implemented but live-unverified · ▣ core logic only (no UI) · ○ planned (not built) · ⛔ blocked. "Available" means verified locally against fixtures or mocks, not against a live Microsoft 365 tenant.

## Visual overview

| MCP Playground (Light) | MCP Playground (Dark) |
|---|---|
| ![MCP Playground light](docs/images/mcp-playground.png) | ![MCP Playground dark](docs/images/mcp-playground-dark.png) |

| Copilot Retrieval Inspector | Protocol contracts |
|---|---|
| ![Copilot Retrieval Inspector](docs/images/retrieval-inspector.png) | ![Protocol contracts](docs/images/protocol-contracts.png) |

| Permission inspector | Graph Explorer |
|---|---|
| ![Permission inspector](docs/images/permission-inspector.png) | ![Graph Explorer](docs/images/graph-explorer.png) |

## MCP Playground and transports

| Feature | Status | Evidence and limits |
|---|---|---|
| Offline synthetic catalog (12 Work IQ-shaped MCP tools) | ✅ | `lib/demo.ts`. Labelled synthetic in the banner, response, and trace; makes no network calls. Includes sample arguments and hints per tool. |
| Synthetic demo test hooks | ✅ | `TRIGGER_ERROR` returns a synthetic 429 `isError`; `TRIGGER_SLOW` waits 1.5 s for cancel testing. Local demo only. |
| Tool catalog search, categories, and access badges | ✅ | E2E verifies 12 tools, search, and selection state. Categories are local groupings sorted A–Z. |
| Schema-aware form and raw JSON editor | ✅ | Core `describeFormFields` and `buildDefaultArguments` build typed controls with optional-field toggles and per-field blur validation. Invalid JSON disables execution. |
| Bounded JSON Schema validation | ✅ | 12 core unit tests covering types, `required`, `enum`, bounds, and `additionalProperties: false`. Discloses unsupported keywords; the server remains authoritative. |
| Read-only mode (default on) | ✅ | Owned by Rust and reset to on at every launch. Turning it off requires a native confirmation dialog on desktop. Not an OAuth-level control. |
| Conservative tool policy | ✅ | 22 core tests and 3 Rust tests. Classifies tools as read, write, or unclassified; server annotations may only tighten policy; `ask` stays unclassified. |
| Per-call approval for write-like and unclassified tools | ✅ | In-app review dialog followed by a native confirmation dialog for live desktop connections. Approval is never persisted across calls. |
| No automatic retries and in-flight cancellation | ✅ | Verified in E2E and mock HTTP/stdio tests. Warns when a cancelled or timed-out write has an unknown remote outcome. |
| Client-observed execution timeline (Gantt) | ✅ | Shows client-measured spans only (3 spans in demo); never fabricates Microsoft-internal stages. |
| Structured result viewers (`retrieve`, `ask`, generic JSON) | ✅ | Renders source cards, JSON-string `ask` answers via `SafeMarkdown`, and raw JSON with copy and truncation. |
| Streamable HTTP (SSE and JSON) and dual-era MCP | ◐ | Modern `2026-07-28` probe with `2025-11-25` fallback, plus `x-mcp-header` validation. Covered by Rust in-process HTTP mock tests; no live Work IQ server tested. |
| Stdio MCP transport | ◐ | Direct spawn without a shell, stderr tail capture, and pagination. Tested with Node stdio fixtures; `workiq mcp` not run live. |
| MCP extensions (resources, prompts, tasks, elicitation, wire log, metadata, `fetch_blob`, `resource_link`, sandboxed `ui://` Apps, OAuth discovery) | ◐ | Mocked and demo coverage only. Modern sessions declare form/URL elicitation and Tasks. Sandboxed `ui://` apps require explicit consent and never auto-run bridged calls. |
| Multi-IQ profiles (Work IQ, Fabric IQ, Foundry IQ) | ◐ | `lib/scopes.ts`, Rust token-destination pinning, and Connection Dialog presets. Live tenant unverified. |
| Work IQ Listen (real-time transcripts, preview) | ◐ | Dedicated Listen tab in `#/workiq` with synthetic stream and Rust `workiq_listen_stream` SSE consumer. Live tenant unverified. |
| Copilot Search API (`POST /beta/copilot/search`), `sharePointEmbedded`, and 1–20 `$batch` matrix | ◐ | Rust `copilot_search_run`, Retrieval UI sections, and Compare integration. Synthetic and mocked only; live tenant unverified. |
| Graph Explorer Copilot presets and SDK snippets | ◐ | Structured viewers for Meeting AI Insights and `isQueryable` Connector schemas, plus TypeScript, C#, Python, and PowerShell snippets. Demo and mocked only. |
| A2A `1.0` `SubscribeToTask`, `ListTasks`, `GetExtendedAgentCard`, rich parts, and JWS verification | ◐ | Implemented across `a2a.rs`, `a2a.ts`, `agent-card.ts`, `A2aPage.tsx`, and `AgentCardViewer.tsx`. Demo and mocked only. |
| Connection dialog (Demo, HTTP, stdio) | ✅ | Browser preview disables live modes. Validates endpoints, trust consent, and Work IQ profile scopes. |
| MCP sampling and roots | ○ | Not implemented; deprecated in MCP `2026-07-28`. |
| Generic remote OAuth DCR, tool-list change subscriptions, cross-restart session auto-resume | ○ | Profile-based Entra auth only; reconnect rediscovers tools; sessions live in memory. |

## Work IQ Explorer (`#/workiq`)

Dedicated route sharing the MCP connection dialog, sessions, and policy with MCP Playground. Separate from the direct Microsoft Graph Copilot Retrieval Inspector.

| Feature | Status | Evidence and limits |
|---|---|---|
| Route, sidebar link, command palette, and capability map | ✅ | `#/workiq` active in navigation and marked partial in the capability map. |
| Synthetic demo and live MCP connection | ◐ | Defaults to the labelled synthetic catalog (`ask`, `retrieve`, `search_paths`, `get_schema`). Live path reuses `mcp_http_connect` and `mcp_call_tool` (mocked-IPC Playwright tests only). |
| `ask` workflow, JSON answer parsing, and approval gate | ✅ | Parses documented JSON text blocks (plain-text fallback never invents a `conversationId`), renders via `SafeMarkdown`, and enforces read-only blocking plus per-call approval. |
| Local conversation history | ✅ | Passes server-returned `conversationId` on follow-ups (never shared across modes) and saves transcripts to `workiq_conversations` locally. No server sync. |
| `retrieve` presets, strategy, and validation | ✅ | Grounding/Copilot strategies, six capabilities, five presets, optional `agentId`, 4,000-char query guard, and `agentId` + capabilities conflict check. |
| Source and citation explorer | ✅ | Renders `application/vnd.ms-workiq.retrieval` results as numbered source cards with title, safe URL open, `SafeMarkdown` extract, metadata, sensitivity label, and copy citation. Shows relevance scores only when returned. |
| Path and schema discovery (`search_paths` and `get_schema`) | ✅ | Lists server-reported operations and fetches `jsonschema` or `typescript` schemas for declared `fetch`, `create`, and `update` operations. Demo and mock coverage only. |
| Trace recording and safety | ✅ | Records sanitized `TraceRecord` entries for every call, applies read-only policy, renders untrusted Markdown safely, and never retries automatically. |
| Live tenant verification | ⛔ | No authenticated tenant or live MCP server tested. |

## Copilot Chat API playground (`#/chat`)

Targets the Graph-hosted Copilot Chat API preview (`/beta/copilot/conversations`), separate from Work IQ REST chat and MCP `ask`. See [docs/research/API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md).

| Feature | Status | Evidence and limits |
|---|---|---|
| Route, preview warning, and synthetic demo | ✅ | `#/chat` shows beta-only and licensing notices, plus synthetic multi-turn sync and SSE snapshot fixtures with labelled fictional attributions. |
| Graph profile and seven-scope gating | ✅ | Requires a complete Graph profile with all seven documented delegated permissions (`CopilotChat.Read` is not requested; `WorkIQAgent.Ask` is a separate resource). |
| Conversation create, sync turns, and SSE snapshots | ◐ | Rust `copilot_chat_create`, `copilot_chat_turn`, and `copilot_chat_turn_stream` verified via mocked IPC. SSE delivers conversation snapshots (not token deltas) as they arrive. |
| Request validation and response parsing | ✅ | Validates message length (8,000-char local guard), IANA `locationHint.timeZone`, up to 20 HTTPS file URIs, and web grounding. Echo-safe parser extracts response messages, attributions, sensitivity labels, and adaptive-card counts. |
| Traces and safety | ✅ | Records `protocol: chat`, `surface: chat` traces without tokens, enforces a 90 s timeout, and never retries automatically. |
| Live tenant verification | ⛔ | Mocked IPC only; not tested against Microsoft Graph beta. |

## Work IQ REST Chat (`#/workiq-rest`)

Targets `workiq.svc.cloud.microsoft/rest` and `/rest/beta`, separate from Graph Copilot Chat and MCP `ask`.

| Feature | Status | Evidence and limits |
|---|---|---|
| Route and version toggle (`/rest` and `/rest/beta`) | ✅ | Explicit toggle defaulting to `/rest`; switching resets the active conversation. Fixed documented endpoints only. |
| Auth gating (`WorkIQAgent.Ask`) | ✅ | Requires a Work IQ profile containing `WorkIQAgent.Ask` (`WorkIQ.Read` alone is blocked). Warns that the scope includes agent read/write access and requires admin consent. |
| Conversation create, sync, and SSE turns | ◐ | Demo and mocked IPC for `POST .../conversations`, `/chat`, and `/chatOverStream` snapshots. Live tenant unverified. |
| Request validation and response rendering | ✅ | Validates message (8,000 chars), IANA `locationHint.timeZone`, `additionalContext` (25 × 4,000 chars), up to 20 HTTPS file URIs, and web grounding. Reuses the echo-safe conversation parser and records `protocol: rest` traces. |
| Local A2A agent-card reader (in Work IQ Explorer) | ◐ | Parses pasted A2A 1.0 (`supportedInterfaces`) and 0.3 (`url`) cards locally and flags warnings (non-HTTPS, multiple hosts, unsigned). Makes no network calls. |
| Live tenant verification | ⛔ | Mocked IPC only; no live Work IQ REST calls made. |

## Graph Explorer, A2A Playground, and protocol comparison

| Feature | Status | Evidence and limits |
|---|---|---|
| Graph Explorer (`#/graph`) | ◐ | Delegated request builder for `graph.microsoft.com` v1.0 and beta. Supports GET/POST/PATCH/PUT/DELETE, JSON bodies, `ConsistencyLevel: eventual`, paging/delta links, `$batch` rows, throttling diagnostics, path permission hints, and opt-in retries for throttled GET only (max 2). Non-GET calls require approval. Live tenant unverified. |
| A2A Playground (`#/a2a`) | ◐ | Supports A2A 1.0 and 0.3 JSON-RPC send, stream, get, cancel, task/artifact timelines, replies to paused tasks (including Work IQ interaction data parts), agent-card fetch, and discovery. Demo and mocked desktop only; no push notifications or live agent verification. |
| Compare surfaces (`#/compare`) | ◐ | Runs one prompt across selected MCP ask/retrieve, Work IQ REST chat, A2A, and Graph Retrieval surfaces and compares extracted text and links side by side without judging equivalence. |
| Protocol contracts (`#/protocol-contracts`) | ✅ | Static reference (snapshot 2026-12-20) comparing auth, payloads, streaming, state, limits, and naming traps across seven surfaces with a task chooser and Microsoft Learn links. |
| Live verification for Graph, A2A, and compare | ⛔ | Demo and mocked-IPC paths only. |

## Permission inspector (`#/permissions`)

| Feature | Status | Evidence and limits |
|---|---|---|
| Profile scope checklist | ✅ | `lib/access-inspector.ts` (6 unit tests) evaluates eight scope requirements across Work IQ MCP, REST, A2A, basic Graph, Copilot Retrieval, and Copilot Chat, marking each as ready, missing, other-resource, or no-resource and naming the closest missing alternative. |
| Sanitized audit report export | ✅ | Copy or download a schema-version-1 JSON report with profile metadata, scope checks, and caveat (no tokens or secrets). Covered by E2E. |
| Local error explainer | ✅ | Explains AADSTS, licence, 401, and 403 error strings locally without network calls. Treats 403 as ambiguous across scope, consent, licence, enablement, and policy. |
| Limits | ⚠️ | Scope-derived only. Cannot inspect live consent grants, licences, billing, tenant enablement, or server policy. |

## Connection profiles, authentication, and CLI

| Feature | Status | Evidence and limits |
|---|---|---|
| Profile CRUD and least-privilege defaults | ✅ | Default scopes are `WorkIQ.Read` plus OIDC. `WorkIQAgent.Ask` and `WorkIQ.Act` are opt-in with warnings. |
| One token resource per profile | ✅ | UI disables scopes from the other resource while one is active; both TypeScript (`scopeSelectionProblem`) and Rust (`validate_scope_resources`) reject mixed selections. |
| Graph Copilot Retrieval scopes | ✅ | Supports `Files.Read.All`, `Sites.Read.All`, and `ExternalItem.Read.All` on Graph profiles with admin-consent warnings. |
| OAuth PKCE S256, state/nonce/issuer validation, and token cache | ◐ | Rust unit tests (including RFC vector) and mocked flows; no live Entra round trip. |
| OS keychain refresh storage and memory-only access tokens | ◐ | Implemented with `keyring` and tested via `MemoryStore`; live OS keychain round trips are unverified across platforms. |
| Sanitized `AuthStatus` over IPC and profile deletion cleanup | ✅ | Tokens never enter IPC payloads; sign-out and profile deletion clear cached and stored credentials. |
| Conditional Access claims challenges (CAE) | ◐ | Drops cached token on challenge and forwards claims on the next interactive sign-in. Unit-tested; no live challenge observed. |
| Local `workiq` CLI detection (`workiq version`, 8 s timeout) | ◐ | Desktop-only Rust check; never auto-installs or accepts EULAs. |
| MSAL, OBO, or confidential clients | ○ | Public-client PKCE only. |

## Copilot Retrieval Inspector (`#/retrieval`)

Direct Microsoft Graph client (`POST /v1.0/copilot/retrieval` and opt-in `/beta/copilot/retrieval`), separate from Work IQ MCP `retrieve`. See [ADR-0006](docs/adr/0006-copilot-retrieval-inspector.md).

| Feature | Status | Evidence and limits |
|---|---|---|
| Synthetic demo (default) | ✅ | Fixtures for SharePoint (3 hits), OneDrive (2), and connectors (2), always labelled synthetic. Includes an omitted `relevanceScore` case and synthetic beta page numbers/PNG thumbnails. |
| Desktop live Graph path and scope gating | ◐ | Rust `graph.rs` calls fixed Graph endpoints with `access_token_requiring_all` (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`). Verified with in-process mock HTTP and mocked-IPC Playwright tests. |
| Request bounds and data-source config | ✅ | Validates query (1–1,500 chars), max results (1–25), metadata (25 × 256 chars), KQL filter (2,000 chars), and connector IDs (50 × 256 chars) in both TypeScript and Rust. |
| Hit cards, raw JSON, and beta evidence | ✅ | Renders extracts, cosine similarity (or `no relevanceScore returned`), sensitivity label display name, metadata, safe HTTPS links, and validated beta thumbnails (PNG/JPEG/WebP/GIF base64, max 25/hit). |
| A/B comparison and Graph `$batch` | ✅ | Matches hits by normalized URL (title/extract fallback) with rank and score deltas. Desktop sends both queries in one Graph `$batch` (`copilot_retrieval_batch_run`, 1–20 items in Rust). |
| Error mapping, caps, latency, and reports | ✅ | Maps 401/403/429/5xx to typed errors, caps responses at 16 MB (64 KB errors), 30 s timeout, no redirects or auto-retries. Shows measured latency and API-reported usage only; exports sanitized Markdown/JSON reports and records `protocol: graph` traces. |
| Live Graph verification | ⛔ | A 2026-12-19 browser-profile probe reached `/v1.0/copilot/retrieval` and got HTTP 403 (`Authorization Failed - User does not have valid license`). No successful live call has been made. |

## Trace Inspector (`#/traces`)

| Feature | Status | Evidence and limits |
|---|---|---|
| Sanitized local traces, search, filter, and detail view | ✅ | Redacted before storage (`lib/trace.ts`). Shows facts, client-observed timeline, policy snapshot, and request/response JSON with copy, export, delete, and clear actions. |
| Persist response bodies and opt-in email redaction | ✅ | Controlled in Settings; omitted responses display an explicit notice. |
| Trace comparison, saved filter views, latency table, and OTLP export | ✅ | Covered by `trace-tools.test.ts` and E2E tests. |
| Trace health overview | ✅ | Aggregates filtered traces into success/error rates, cancelled counts, p50/p95 latency, failure layers, and a by-surface table. Does not invent cost or usage. |
| Per-tool regression report | ✅ | Compares earlier vs. later halves of filtered traces using heuristic thresholds (p95 +25% and +50 ms, or error rate +10 pp). Exports counts-only Markdown, JSON, and static script-free HTML (restrictive CSP, escaped names, no arguments/bodies). |
| Local stress smoke | ◐ | See [docs/STRESS.md](docs/STRESS.md): 6,000-trace report unit smoke, 3,000-doc storage prune, and 500-trace UI cap with axe. No sustained soak test or heap profile. |

## Collections (`#/collections`)

| Feature | Status | Evidence and limits |
|---|---|---|
| Save redacted requests and prefill into Playground | ✅ | Saves redacted arguments and loads via `#/mcp?focus=request:<id>` without auto-executing. |
| Export and import sanitized JSON (`schemaVersion: 1`) | ✅ | Export verified in E2E; import validates schema, size, and redaction with new IDs (lightly tested via code review). |
| Folders, tags, favorites, duplicate, Postman/`.http` interchange | ◐ | Implemented in `SavedRequestTools.tsx` with unit tests for folder round-tripping; limited E2E coverage. Environments are global in Settings. |

## Privacy, release readiness, accessibility, and shell

| Feature | Status | Evidence and limits |
|---|---|---|
| Privacy and local data center (`#/privacy`) | ✅ | Inventories nine local data stores with live counts, confirmed clear actions, retention display, and counts-only JSON export (`workiq-studio.privacy-inventory`, schema 1). Clearing local data does not revoke Entra consent. |
| Static no-default-telemetry guard (`pnpm gate:privacy`) | ✅ | Scans production webview TS/TSX for direct egress primitives, external app-shell assets, analytics packages, and updater plugins. Static tripwire only; Rust transport code is reviewed separately. |
| Opt-in local crash diagnostics | ✅ | Off by default in Settings. Saves up to 10 redacted render/window error reports locally with review, delete, and clear actions. Never uploaded; excludes native pre-webview crashes. |
| Release preflight (`pnpm release:preflight`) | ◐ | Checks manifest versions, licences, lockfiles, icons, docs, CI gates, and clean tree (`--local`, `--json`). Reports signing, notarization, Windows/Linux evidence, release notes, live verification, and publication as BLOCKED. See [docs/RELEASE.md](docs/RELEASE.md). |
| Manual-only update policy | ◐ | [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md). No in-app updater exists; Settings → About displays `Manual updates only`. |
| Threat model and legal checklist | ◐ | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) (T1–T22, internal review 2026-12-20) and [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md). Neither replaces independent security or legal counsel review. |
| Route-wide axe audit and skip link | ✅ | `tests/e2e/accessibility-audit.spec.ts` scans all 16 routes in dark and light themes, checks H1 and `main#main-content`, and verifies keyboard skip-link focus. |
| Manual screen-reader, 200% zoom, and target-size audit | ○ | Not performed; see [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md). Not a WCAG conformance claim. |
| Themes, density, resizable panels, command palette, and capability map | ✅ | Follow system/Light/Dark themes, Comfortable/Compact density, `Ctrl/Cmd+K` palette, 375 px responsive reflow, and capability map filter counts (`All 15`, `Planned 1`). |

## Core library (`@workiq-studio/core`)

| Feature | Status | Evidence and limits |
|---|---|---|
| Deep credential redaction | ✅ | 7 unit tests covering keys, text, JWTs, bearer tokens, URLs, headers, and opt-in emails. Pattern-based only. |
| Policy classification and gating | ✅ | 22 core tests plus Rust parity tests. |
| Bounded JSON Schema validator and form descriptors | ✅ | 12 unit tests. |
| Evaluation metrics (P@K, R@K, MRR@K, nDCG@K, citation P/R, error rate) | ✅ | 9 unit tests, plus retrieval evaluation panel and CLI runner (`pnpm workiq`). |
| ID and UUID helpers | ✅ | `ids.ts` (no dedicated unit tests). |

## Planned work not yet built

- **Protocol coverage:** Graph metadata browser, A2A push notifications and full live subscription testing, and a general REST builder.
- **Diagnostics:** broader time-series latency/error/cost dashboards and claim-by-claim access-denied diagnostics.
- **Production hardening:** code signing, notarization, packaged installers, cross-platform Windows/Linux verification, further bundle splitting, and manual screen-reader audits.
- **Live tenant verification:** all live Microsoft 365 flows remain blocked until tenant consent and licensing are available.

## Explicit non-features

Work IQ Studio includes no default telemetry, no cloud upload or sync, no Microsoft affiliation or endorsement, no tenant administration (consent, billing, or policy changes), and no agent authoring or deployment. The browser preview is strictly offline.
