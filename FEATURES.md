# Feature inventory — 0.1 alpha

Last verified: 2026-12-20. **Legend:** ✅ available in this working tree and covered by at least one local check · ◐ partial / implemented but live-unverified · ▣ core logic only (no UI) · ○ planned (not built) · ⛔ blocked. "Available" does **not** mean a live Microsoft 365 tenant verified it.

## MCP Playground & transports

| Feature | Status | Evidence / limits |
|---|---|---|
| Offline synthetic Work IQ-shaped catalog (12 MCP tools) | ✅ | `lib/demo.ts`; labelled synthetic in strip, response, trace; no network. Samples/hints per tool. |
| Synthetic fixture special hooks | ✅ | `TRIGGER_ERROR` → synthetic 429 `isError`; `TRIGGER_SLOW` → 1.5 s for cancel testing. Local test hooks; documented here and in code. |
| Tool catalog search + local categories + access indicators | ✅ | E2E counts 12, search, selected state; categories are local convenience, A–Z per group. |
| Schema-aware top-level form + JSON editor | ✅ | Core `describeFormFields`/`buildDefaultArguments`; select/text/boolean/number/JSON textarea; optional include toggles; per-field JSON blur validation. |
| Bounded JSON Schema validation (types, required, enum, min/max, additionalProperties:false, etc.) | ✅ | 12 core tests; unsupported keywords disclosed, server authoritative. Not full JSON Schema. |
| Raw JSON argument editor with live syntax errors | ✅ | E2E invalid JSON/missing required disable run and form tab. |
| Read-only mode default on (header, Settings) | ✅ | Held in Rust, on at every launch; turning it off asks in a native dialog (desktop). Not OAuth-level. |
| Conservative tool policy from names/descriptions/annotations | ✅ | 22 core + 3 Rust tests. read / write / unclassified; annotations tighten only; `ask` unclassified. |
| Per-call approval dialog for write-like/unclassified | ✅ | In-app review, then a native confirmation for live connections; not persisted; native dialog not yet exercised by an automated runtime test. |
| No automatic retry of tool calls | ✅ | UI/backend; E2E tool error leaves one trace; warnings after cancel/timeout. |
| Cancel in-flight call | ✅ | Demo AbortController + E2E; real HTTP/stdio cancel paths coded; legacy notifications tested in mock. Ambiguous write outcomes warned. |
| Client-observed execution timeline (Gantt) | ✅ | Latest trace; 3 spans demo; no fabricated Microsoft-internal stages; detailed in Trace Inspector. |
| Structured retrieve results viewer | ✅ | Source cards from structuredContent; title/meta/score/markdown-as-text/external link; empty state; E2E. |
| Ask answer viewer | ✅ | Parses JSON-string answer; plain text; agent answer caveat. Demo + mock; `ask` gated. |
| Generic result / text / structured JSON viewer | ✅ | JSONView with copy/truncation; non-text block notice; raw JSON tab. |
| SSE Streamable HTTP response parsing | ◐ | Rust implementation + in-process mock HTTP tests; no live server. |
| Modern MCP 2026-07-28 protocol (probe, per-request metadata, headers) | ◐ | Mock tested; no live Work IQ negotiation. |
| Legacy MCP 2025-11-25 fallback (initialize, session id, notification, DELETE) | ◐ | Mock + Node stdio fixtures; no live Work IQ. |
| Stdio MCP (direct spawn, no shell, stderr tail, pagination) | ◐ | Rust fixture tests; real UI launch requires desktop; trust checkbox. `workiq mcp` not launched live. |
| x-mcp-header tool bindings validation | ◐ | Rust tests; live server untested. |
| MCP resources/prompts/tasks, elicitation, wire log, server metadata and read-only OAuth metadata discovery | ◐ | See the MCP fast-follows row below; mocked/demo coverage only, no list-changed subscription. Studio declares form elicitation and the Tasks extension on modern sessions. Elicitation answers are untrusted server prompts. |
| MCP sampling, roots, MCP Apps, Skills and Events | ○ | Explicitly not implemented; non-complete resultType is rejected. |
| Generic remote OAuth discovery/DCR | ○ | Profiles-based Entra auth only. |
| Tool list change notifications | ○ | Reconnect rediscovers; no subscription. |
| Session auto-resume across routes/restarts | ○ | In-memory sessions; idle state asks to reconnect. |
| Modal "Connection…" dialog with three modes | ✅ | Demo, HTTP, stdio; browser disables real modes; endpoint/trust validation; E2E. |
| Work IQ endpoint default + required Work IQ profile scopes | ✅ | UI validation; profile selection; no auto token displayed. |

## Work IQ Explorer (Work IQ MCP ask / retrieve / discovery)

The Explorer is a first-class route at `#/workiq` (sidebar + command palette). It uses the same MCP connection dialog, sessions and core policy as the Playground. It is **not** the direct Microsoft Graph Copilot Retrieval Inspector (see next section).

| Feature | Status | Evidence / limits |
|---|---|---|
| Dedicated route, sidebar link, command palette entry and capability-map entry | ✅ | `#/workiq`; no longer a planned destination. Capability map now marks Work IQ Explorer partial; status-filter E2E counts were updated. |
| Offline synthetic demo and live MCP connection | ◐ | Demo is the default labelled `SYNTHETIC DEMO — NOT MICROSOFT 365` catalog (ask, retrieve, search_paths, get_schema). Live path reuses `ConnectionDialog` → `mcp_http_connect` → session `mcp_call_tool`; no new Tauri command. Mocked-IPC Playwright covers remote MCP connect, ask, follow-up, retrieve. No live tenant call. |
| Ask workflow, JSON answer parsing, plain-text fallback | ✅ | `ask` arguments question, optional IANA time zone, conversationId. `extractAskAnswer` handles the documented JSON text block; plain text does not invent a conversationId. SafeMarkdown renders the untrusted answer (`lib/mcp-result.ts`, `lib/workiq.ts`). |
| Read-only / per-call approval gate for ask | ✅ | `ask` is unclassified (review-required) under core policy even if a server hint claims read-only. Read-only on → inline error + no call/trace. Read-only off → `ApprovalDialog`; only `Approve once and run` sends via `mcp_call_tool`. Live dialog mentions the backend's system confirmation. Trace policy snapshots record approved=true. |
| Conversation handling and saved history | ✅ | Follow-ups include the server-returned `conversationId`; different connection modes never share an ID. Starting new or failing conversations is explicit. Each try (success or failure) appends a turn and is saved immediately to `workiq_conversations` (localStorage preview / SQLite desktop), surviving reload; history lists turn count/mode/time, supports open and confirm-delete. Unreadable records rejected by shape check. No server sync. |
| Strategy / capability presets and argument validation | ✅ | Grounding/Copilot strategies; all six capability names; five presets (All sources, Documents, Meetings, Mail & Teams, Connectors · Copilot) and custom combinations; optional agentId; local 4,000-char query guard; agentId + non-empty capabilities rejected per tool docs; missing `retrieve` tool disables run. Query/strategy/capabilities in trace. |
| Source / citation explorer | ✅ | Structured `application/vnd.ms-workiq.retrieval` results become numbered source cards with title, URL open button, safe Markdown extract, metadata, sensitivity label, source and modified date; relevance score is shown only if returned (relative score, not probability). Copy citation writes `title — URL`; empty/malformed shape states explained; Raw retrieve result is collapsible. No fabricated citations. |
| Paths and schemas | ✅ | `search_paths` filter → path catalog with server-reported operations; `get_schema` with path + operationType + format (jsonschema/typescript). The selector only offers `fetch`/`create`/`update` (the declared enum); function/action-only paths disable schema and explain. JSON is pretty-printed, text shown verbatim, copy schema. Demo/mock coverage only. |
| Trace recording and safety | ✅ | Every Explorer invocation records a sanitized `TraceRecord` (toolName, policy snapshot, provider, synthetic flag, arguments, result/error, client-observed transport span). Read-only policy still applies to retrieve/search/get_schema. Untrusted Markdown is rendered through `SafeMarkdown`; no HTML injection. No automatic retries. |
| Live tenant verification | ⛔ | No authenticated tenant/MCP server was exercised. Only mocked IPC and synthetic fixtures are automated. |

## Copilot Chat API playground (Graph beta preview)

The Chat page at `#/chat` is for the **Graph-hosted** Copilot Chat API (beta only), not Work IQ REST chat and not the Work IQ MCP `ask` tool. See [API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md) for the preview contract.

| Feature | Status | Evidence / limits |
|---|---|---|
| Route, sidebar link, command palette and capability map | ✅ | `#/chat` replaces the planned placeholder; capability map marks Copilot Chat partial. Sidebar nav is available, not planned. |
| Preview warning and contract copy | ✅ | Persistent beta-only warning, Graph-hosted/Work IQ distinction, text-only limits, broad-permission warning, Microsoft 365 Copilot add-on licence note, 90 s timeout/no retries. |
| Synthetic demo (default) | ✅ | Labelled fixture: create returns a synthetic conversation id; sync turns append echoed prompt + response message; SSE mode returns an empty intermediate snapshot then final conversation. Structured attributions/sensitivity labels are fictional and labelled. Synthetic chat traces recorded. |
| Graph profile gating and current permission set | ✅ | Select only complete Graph-resource profiles. `lib/scopes.ts` adds the five missing permission options and derives all-seven readiness. Missing scope list/blocker shown with link to Connections. Requires exactly the seven documented delegated permissions; `CopilotChat.Read` is not requested; `WorkIQAgent.Ask` is a different resource. |
| Conversation creation and multi-turn | ◐ | Desktop first send calls `copilot_chat_create` (POST `/beta/copilot/conversations` with `{}`), retains returned id and sends follow-ups with it; create/turn verified through mocked Tauri IPC. No conversation is saved after the page closes; no server-side chat list. |
| Synchronous and streamed turns | ◐ | `copilot_chat_turn` calls `/chat`; `copilot_chat_turn_stream` calls `/chatOverStream` and parses SSE `data:` conversation snapshots (comments/id/event ignored, multi-line data joined, `[DONE]` accepted). Each snapshot is shown as it arrives and all are returned at the end — these are not token deltas. Beta only, mock-tested, no live tenant call. |
| Request fields and validation | ✅ | message (trimmed, local 8,000-char guard), required IANA locationHint.timeZone validated with Intl, optional https OneDrive/SharePoint file URIs (one per line, dedupe, max 20 × 2,048 local guard, no credentials), per-turn web grounding boolean sent as contextualResources.webContext, request body preview. Rust validates the same bounds and fixed URL segments. |
| Response, attribution and error rendering | ✅ | Defensive parser: id/displayName/state-or-status/turnCount/messages; message text and @odata.type; adaptive-card count (not rendered); sensitivityLabel object or string; attributions with provider, type, safe seeMoreWebUrl open button; host label. Echo-safe response selection avoids showing an echoed prompt as an answer. Errors show code/retryable/status/details; no fabricated answer. |
| Traces, limits and safety | ✅ | Each create/turn (sync or stream) records a sanitized TraceRecord with `protocol: chat`, `surface: chat`, operation, request body without auth, result/error, duration and client-observed span. No automatic retries; tokens stay in Rust and never enter IPC/trace. On the tested desktop boundary auth metadata is sent only to Rust. |
| Live tenant verification | ⛔ | No live Graph Chat call or Studio sign-in. Mocked IPC only. Not production-ready and not verified against Microsoft’s preview behaviour. |

## Work IQ REST Chat (Work IQ REST API)

The Work IQ REST page at `#/workiq-rest` is for `workiq.svc.cloud.microsoft/rest` chat. It is **not** the Graph-hosted Copilot Chat API and not the Work IQ MCP `ask` tool. Work IQ Explorer's Work IQ page also embeds a small local A2A agent-card reader.

| Feature | Status | Evidence / limits |
|---|---|---|
| Route, sidebar link, command palette, capability map | ✅ | `#/workiq-rest`; A2A and REST capability is partial (REST chat, A2A Playground and local card reader present; live unverified). |
| Production `/rest` and preview `/rest/beta` paths | ✅ | Explicit path toggle (default production); changing version resets the local conversation. Fixed host + documented endpoints only: `POST …/conversations` (`{}`), `…/conversations/{id}/chat`, `…/chatOverStream`. No API-version header documented. Production designation is reported as documented; Studio has not independently verified GA status. |
| Auth gating: delegated `WorkIQAgent.Ask` | ✅ | Select complete Work IQ profiles; missing `WorkIQAgent.Ask` shows a blocker and link to Connections. `WorkIQ.Read` alone is blocked. Warning explains the scope is broad (agent read/write) and requires admin consent. Rust `access_token_requiring_all` enforces the scope. |
| Conversation create, sync and streamed turns | ◐ | Demo and mocked Tauri IPC: first send creates with `{}` and then sends the turn; `/chat` and `/chatOverStream` implemented. SSE data payloads are parsed to conversation snapshots (`[DONE]`, comments/id/event tolerated); no token-delta or incremental paint. Live tenant not verified. |
| Request validation and optional context | ✅ | message (8,000-char local guard), required IANA locationHint.timeZone, additionalContext one item per line (local 25 × 4,000 guard), https file URIs (dedupe, 20 max, no credentials), per-turn webContext.isWebEnabled. Request preview; no tokens in body. |
| Response, trace and error handling | ✅ | Shared conversation parser: state/status, turnCount, response messages, structured attributions, sensitivity labels, adaptive-card counts; echo-safe response selection. Errors show code/retryable/status/details. Every create/turn records a sanitized trace with protocol/surface `rest`, measured duration and one client-observed span; no automatic retries. |
| A2A agent-card reader (local only) | ◐ | In Work IQ Explorer: paste a card; parses 1.0 `supportedInterfaces` and 0.3 `url`, interfaces/bindings, skills, auth, capabilities and warnings (non-https, multiple hosts, unsigned). No fetch, no token use, no signature verification. The separate `#/a2a` page adds fetch, send, stream, get, cancel and paused-task replies. |
| Live tenant verification | ⛔ | No live Work IQ REST or A2A call was made; mocked-IPC only. |

## Graph Explorer, A2A Playground and protocol comparison (added 2026-12-20)

| Feature | Status | Evidence / limits |
|---|---|---|
| Graph Explorer route `#/graph`; demo/live and Graph-profile gating | ◐ | Delegated builder for `graph.microsoft.com` v1.0 and beta. Synthetic demo or complete Graph profile; non-GET uses the approval path. Mocked/mock-HTTP only; live tenant unverified. |
| Request methods, bodies, headers and response | ✅ | GET/POST/PATCH/PUT/DELETE, URL path, JSON body; optional `ConsistencyLevel: eventual`; shows status, duration, response headers, JSON body, copy/download. No SDK snippets; permission hints cover common paths only. |
| Paging/delta, `$batch`, throttling diagnostics and retry | ✅ | Paging/delta links parsed from `@odata.nextLink`/`@odata.deltaLink` and reusable; `$batch` responses shown per row; throttling headers/status surfaced; opt-in throttled-GET retry up to twice (waits from Retry-After or bounded backoff). No automatic retry for mutations. |
| A2A Playground `#/a2a`, versions 1.0 and 0.3 | ◐ | `A2A-Version: 1.0` selects `SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`; missing header/0.3 selects `message/send`, `message/stream`, `tasks/get`, `tasks/cancel`. Grouped task/status/artifact/message timeline with client timings and redacted raw events. Demo + mocked desktop; not live-agent verified. |
| Paused tasks, card fetch and discovery | ◐ | Answers Work IQ confirmation, input and sign-in requests with `application/vnd.ms-workiq.interaction+json` data parts, and ordinary questions with text (1.0 only). Messages to Work IQ carry `metadata.Location`. Fetch/read agent card; A2A discovery steps. No subscribe/resubscribe or push notifications. The local pasted-card reader remains in Work IQ Explorer. |
| Compare surfaces `#/compare` | ◐ | One question through selected Work IQ MCP ask/retrieve, Work IQ REST chat, A2A message (demo A2A path) and Graph Retrieval API. Side-by-side extracted text and shared/source-only links; no quality judgement or equivalence claim; no saved comparison history. Live requires connected sessions/profiles; synthetic demo default. |
| Protocol contracts `#/protocol-contracts` | ✅ (docs-derived) | Seven surfaces compare auth resource/scopes, request/response shape, streaming, state, limits, use/not-for, sources and five naming traps. Task-based chooser with focus-jumps. Static snapshot 2026-12-20, not live schema introspection; source links open Microsoft Learn. |
| MCP fast-follows (resources/prompts/tasks, wire log, elicitation, metadata) | ◐ | Server dialog lists resources/prompts, checks and cancels tasks (modern) or reads status and result (legacy), shows a redacted protocol log and server metadata. A modern call that returns a task is polled for up to five minutes. `input_required` form questions are answered in the Playground and Work IQ Explorer; a task question that arrives after the wait cannot be answered. OAuth metadata discovery is read-only. No list-changed subscriptions; elicitation answers are untrusted server prompts. |
| Live verification for Graph/A2A/compare | ⛔ | No tenant or live A2A exchange was exercised; demo and mocked-IPC paths only. |

## Permission inspector (added 2026-12-20)

| Feature | Status | Evidence / limits |
|---|---|---|
| Route `#/permissions`, profile selector and scope summary | ✅ | Local profile only; shows resource, tenant, stored scope count and chips; empty state links to Connections. |
| Eight scope requirements and missing-alternative results | ✅ | `lib/access-inspector.ts` + 6 unit tests. Work IQ MCP read (WorkIQ.Read or WorkIQ.Act), MCP ask/retrieve, MCP write, REST Chat, A2A (WorkIQAgent.Ask), basic Graph (User.Read), Copilot Retrieval (Files.Read.All + Sites.Read.All or ExternalItem.Read.All), Copilot Chat (all seven). Ready/missing/other-resource/no-resource states; closest alternative named. |
| Sanitized local audit export | ✅ | Copy and download a schema-version-1 JSON report with profile metadata, scope deductions, caveat and no token/secret fields. E2E downloads and parses the report. |
| Error explanation | ✅ | AADSTS/licence rules from `explainError` plus local 401, 403 and generic permission hints. 403 is explicitly ambiguous (scope, consent, licence, enablement, policy); unknown text says no rule matched. No network request. |
| Limits | ⚠️ | Scope-derived only: not token claims, live consent grants, licence/billing, tenant enablement, server policy or tool availability. “Scopes present” is not proof a call will succeed. No tenant/admin policy import or entitlement API. |
| Axe + narrow width | ✅ | E2E covers the inspector (desktop), download and interactive error hints; route is in the 375 px overflow loop. |

## Release readiness (started 2026-12-20)

| Feature | Status | Evidence / limits |
|---|---|---|
| Local release preflight | ◐ | `pnpm release:preflight` / `scripts/release-preflight.mjs`: checks version alignment, license metadata, lockfiles, bundle config/icons, required governance docs, CI test/docs/supply-chain steps and clean git tree. `--local` and `--json` modes. `docs/RELEASE.md` lists the manual checklist. |
| Blocked release evidence | ⛔ | Preflight reports signed/notarized bundles, Windows/Linux runtime evidence, a `0.1.0` release-notes heading, live tenant verification and a published release as BLOCKED. No release tag, installer, signing or publishing pipeline exists. |
| Update policy | ◐ | [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md): no in-app updater/update channel/check; Settings → About shows `Manual updates only`. Policy lists conditions before auto-update (signed artifacts, pinned metadata key, rollback, consent, no telemetry, provenance/threat review). No update was implemented or verified. |
| Threat-model refresh | ◐ | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) re-reviewed 2026-12-20; threats T1–T22 with new T17–T22 for crash diagnostics, privacy center, claims drift, update policy, release preflight overclaim and accessibility regressions; corrected stale T5/T9/T14/T15/T16. Internal AI-assisted self-review only; independent security/privacy review still required. |
| Documentation/legal checklist | ◐ | [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md): records Apache-2.0, contribution terms, trademark disclaimer, asset notes and six open counsel questions (name use, excerpts, dependency notices, privacy/DPIA, export/accessibility, API terms). Not attorney review; no legal approval claimed. |
| Opt-in local crash diagnostics | ✅ | Off-by-default Settings switch. When enabled, React render errors, uncaught window errors and unhandled promise rejections save a redacted, length-capped report to the local `crash_reports` collection (newest 10). Settings lists reports with message/stack details, per-report delete and confirmed clear; E2E exercises off-state non-capture, redaction, review, delete and clear. Nothing is uploaded. Native pre-webview crashes are not covered; redaction is pattern-based. |

## Privacy & local data center (added 2026-12-20)

| Feature | Status | Evidence / limits |
|---|---|---|
| Route `#/privacy`, sidebar/command palette and nine-area inventory | ✅ | Reads counts for profiles, traces, saved requests, Work IQ conversations, local crash reports, approval log, catalog snapshots, saved trace views and variables; shows local storage location and totals. Existing clear actions available for seven areas; profiles/variables link to their editors. |
| Counts-only privacy inventory export | ✅ | Copy/download JSON (`workiq-studio.privacy-inventory`, schema 1) with counts, trace retention, telemetry: none and caveat; excludes names, messages, arguments, tokens. E2E downloads and parses it. |
| Retention and outbound clarity | ✅ | Shows current trace-retention choice, explains that it applies to traces only, lists user-initiated outbound actions and states no background telemetry/upload/update check. Links to Permission inspector and Settings. |
| Confirmed local clear actions + axe | ✅ | Confirm dialog for traces, requests, conversations, crash reports, approval log, catalog snapshots and saved trace views. E2E clears saved views/crash reports, verifies storage null/empty and count updates; axe covers the page; new route is in the 375 px loop. |
| Static no-default-telemetry guard | ✅ | `pnpm gate:privacy` / `scripts/gate-privacy.mjs` (also in CI and gate:all) scans production webview TS/TSX (excluding generated code samples) for `fetch`, `sendBeacon`, `XMLHttpRequest`, `WebSocket`, `EventSource` and service-worker registration; checks app-shell external scripts/styles, analytics dependencies, and an updater plugin. It is a tripwire, not a network monitor; Rust transport code is reviewed separately. |
| Boundary | ⚠️ | Local convenience, not a formal privacy assessment or tenant audit. Clearing local data does not revoke Entra consent or delete server-side data. |

## Accessibility audit (started 2026-12-20)

| Feature | Status | Evidence / limits |
|---|---|---|
| Route-wide automated axe sweep | ✅ | `tests/e2e/accessibility-audit.spec.ts` imports `ROUTE_IDS`: all 16 routes scanned in dark and light system schemes; asserts exactly one level-1 heading and one `main#main-content` landmark per route. |
| Keyboard skip link | ✅ | Same spec asserts the first Tab stop is `Skip to workspace`, Enter focuses `#main-content` (`tabindex="-1"`). |
| Audit record | ◐ | `docs/ACCESSIBILITY.md` lists automated evidence and outstanding manual work: VoiceOver/NVDA/JAWS, zoom/forced-colors, full keyboard-only dialogs and screen-reader announcement checks are not done. Not a WCAG conformance claim. |

## Connection profiles, auth, CLI

| Feature | Status | Evidence / limits |
|---|---|---|
| Connection profile CRUD (name/tenant/client id/scopes) | ✅ | E2E validates messages, broad-scope warning, rename/delete; local metadata. |
| Default scopes least-privilege (`WorkIQ.Read` + OIDC; one resource per profile) | ✅ | `lib/scopes.ts`; `WorkIQAgent.Ask`/`WorkIQ.Act` opt-in warnings. Default no longer includes Graph `User.Read` because mixing Work IQ + Graph scopes in one token request is invalid. |
| One token resource per profile (Work IQ **or** Microsoft Graph) | ✅ | UI groups scopes by resource, disables the other resource's checkboxes while one is selected, and explains how to switch; `scopeSelectionProblem` in TS + `validate_scope_resources` in Rust reject mixed/empty/foreign selections; 7 Vitest scope-helper tests + Rust test; E2E switches a profile from Work IQ to Graph and verifies capabilities. |
| Microsoft Graph Copilot Retrieval scope options | ✅ | `Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All` selectable on a Graph profile with admin-consent/broad-read warnings; capability heuristic requires Files+Sites or ExternalItem. The direct Graph client is in the Retrieval Inspector section below. |
| Capability heuristic per profile | ✅ | Local scope-derived; disclaimer it isn't consent/billing/tool proof. |
| OAuth authorization code + PKCE S256, system browser, loopback | ◐ | Rust tests incl. RFC vector; no live Entra round trip. |
| State/nonce/tenant/aud issuer validation; tenant input validation | ◐ | Rust unit tests; live untested. |
| Token exchange + refresh; per-profile/audience cache; config change requires sign-in | ◐ | Unit tests with mocked flows; no live token/refresh. |
| Refresh token in OS keychain via keyring; access token memory-only | ◐ | Design + unit tests with MemoryStore; no live Keychain round trip/cross-platform. |
| Sanitized AuthStatus over IPC (account, audience, scopes, expiry, hasRefreshToken) | ✅ | Types + UI; tokens never in payload. |
| Sign-in/check session/cancel/sign-out UI; browser preview guard | ◐ | UI & E2E browser guard; desktop runtime not UI-verified. No live sign-in. |
| Delete profile clears tokens; sign-out | ◐ | Backend + UI; E2E browser CRUD; live keyring untested. |
| Conditional Access / claims challenges (CAE) | ◐ | A claims challenge drops the cached token and is sent with the next interactive sign-in. Unit-tested; no live challenge. |
| Local Work IQ CLI detection (`workiq version`, 8 s timeout) | ◐ | Rust implementation; UI button desktop only; not executed against a real CLI here. |
| CLI install/EULA automation | ○ | Deliberately never auto-installs or accepts EULA. |
| MSAL/OBO/confidential client | ○ | Public client PKCE only; no OBO. |

## Copilot Retrieval Inspector (direct Microsoft Graph v1.0)

The Inspector is a separate API surface from Work IQ MCP `retrieve`: Graph audience `https://graph.microsoft.com`, endpoint `POST /v1.0/copilot/retrieval`. See [ADR-0006](docs/adr/0006-copilot-retrieval-inspector.md).

| Feature | Status | Evidence / limits |
|---|---|---|
| Page route, sidebar link and command palette entry | ✅ | `#/retrieval`; no longer a planned-link placeholder; E2E opens it and checks the default state. |
| Offline synthetic demo (default; browser preview) | ✅ | `lib/retrieval.ts` fixtures for SharePoint (3 hits), OneDrive (2), connectors (2); always labelled `SYNTHETIC DEMO — NOT MICROSOFT 365`; honours requested metadata and data source; omits a relevanceScore on one connector extract to exercise missing-score display. Beta demo adds synthetic page numbers and safe PNG thumbnails. |
| Desktop live Graph path | ◐ | Rust `graph.rs` calls only the fixed Microsoft Graph Retrieval endpoint (v1.0 by default, opt-in beta) with a bearer token from `AuthService.access_token_requiring_all`; `copilot_retrieval_run` and `copilot_retrieval_batch_run` are registered in Tauri. **No successful live tenant call has been made** (the one live probe returned HTTP 403 licensing). Covered by Rust tests incl. in-process mock HTTP success and 429, plus Playwright mocked-IPC tests (no network). |
| Graph profiles: required-scope gating and all-required token semantics | ◐ | Profile must be a ready Graph profile with Files.Read.All + Sites.Read.All (SharePoint/OneDrive) or ExternalItem.Read.All (connectors). Rust `access_token_requiring_all` rejects partial scope coverage (unit test); UI shows missing scopes and disables Run. |
| Request fields and local bounds | ✅ | Query 1–1,500 chars; max results 1–25; metadata up to 25 fields × 256 chars; KQL filter ≤2,000 chars (local safety limit only — Graph publishes no limit); connector IDs only for externalItem, up to 50 × 256 chars. Both TS and Rust validate; Vitest + Rust tests. Comparison request B has its own query, data source, filter and connector IDs; metadata/max results/API version are shared. |
| Data-source configuration | ◐ | SharePoint / OneDrive for Business / externalItem; optional connector IDs become documented `dataSourceConfiguration.externalItem.connections[]`. Blank connector IDs omit the configuration object (all connectors). |
| Hits rendering | ✅ | Extracts; cosine-similarity score labelled as relative 0–1 not probability; omitted score displayed as `no relevanceScore returned`; resourceType; `sensitivityLabel.displayName` when present (object shape, not a string); requested metadata dictionary; `webUrl` open button only for https URLs; beta extract page numbers and thumbnails. Defensive parser in `lib/retrieval.ts`. |
| Raw JSON, copy JSON, shape warnings | ✅ | Raw JSON tab via JsonView; Copy JSON; warning if response lacks `retrievalHits`; invalid hit entries counted; no citation object invented; E2E. |
| Graph error handling and token boundary | ◐ | 401→graph_auth_required, 403→graph_forbidden (message points to admin consent, scopes, data access and Copilot licensing/entitlement), 429→rate_limited with retryable flag + Retry-After detail, 5xx→graph_server_error, other→graph_http_error; Graph error body truncated to 600 chars in details. 429+status mapping unit/mock tested; a live 403 licensing response was observed and mapped to `graph_forbidden` (see below). Tokens never cross IPC; bearer never appears in results or error serialization (tested). No automatic retry. |
| Response/error size caps, timeout, no redirects | ✅ | 16 MB success response cap; 64 KB error body cap; 30 s overall request timeout; connect timeout 10 s; redirects disabled; Rust unit/mock setup. |
| Comparison runs and Graph `$batch` | ✅ (mock-verified live path) | Comparison mode runs query A and B and matches hits by normalized `webUrl` (title/extract fallback), showing per-query ranks, best cosine similarity, rank movement and score deltas, plus shared/only-A/only-B counts. Desktop comparison sends one `copilot_retrieval_batch_run` with both subrequests in a Graph JSON `$batch` envelope. Rust validates 1–20 items, requires the union of their scopes, keeps per-item status/request ID and sends no token to the webview. Playwright covers offline comparison and mocked desktop batch. |
| Graph beta preview: thumbnails and page numbers | ◐ | Opt-in `Graph beta (preview)`; checkbox sends `includeThumbnails: true` only on beta. Synthetic beta demo returns page numbers and 96×64 synthetic PNG thumbnails. The parser accepts documented `mediaType` or example `mimeType`, only PNG/JPEG/WebP/GIF base64, caps 25 thumbnails per hit and 2,000,000 base64 chars each; unsafe payloads are omitted with a warning. Live beta path is wired/mock-tested; beta is preview and not live-verified. |
| Latency, reported usage and cost | ✅ | Client-observed latency is shown for each run; inside `$batch`, Graph exposes only whole-batch latency and the UI says so. Usage/cost fields are shown only when the response actually supplies them (`usage`, `cost`, `billing`, `credits`, `copilotCredits`, `consumption`). When absent the UI says so; Studio does not estimate cost. |
| Report export and retrieval traces | ✅ | Export sanitized Markdown or JSON reports (requests, latency/usage, hits, comparison). Report builders redact credential-shaped content and omit thumbnail bytes from Markdown. Each retrieval run records a sanitized local trace with `protocol: graph`, `surface: retrieval`, endpoint, payload, result/error, latency and client-observed span; visible in Trace Inspector. |
| Live Graph verification | ⛔ | A 2026-12-19 probe with a delegated Graph token from a signed-in test tenant reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` but Graph returned **403 `Authorization Failed - User does not have valid license`**. Our Rust client mapped it to `graph_forbidden`. No successful retrieval, beta/live `$batch` call or Studio PKCE sign-in. |

## Trace Inspector

| Feature | Status | Evidence / limits |
|---|---|---|
| Sanitized local trace records (client spans, policy snapshot, provider, protocol/surface, synthetic flag) | ✅ | `lib/trace.ts`; redaction before storage; E2E inspect localStorage; SQLite Rust tests. MCP traces keep the original default operation; Graph retrieval traces record `protocol: graph`, `surface: retrieval`. |
| Trace list, search, status/source filters, selection | ✅ | E2E search/filter/delete. |
| Detail view: facts, timeline, policy snapshot, request/response JSON, omitted-response notice | ✅ | E2E plus screenshots reviewed; all data local. |
| Copy/export sanitized trace JSON | ✅ | E2E export file shape/contents; filename `workiq-trace-…`. |
| Delete one / clear all with confirmation | ✅ | E2E delete; shared ConfirmDialog; counts stated. |
| Persist response bodies toggle | ✅ | Setting; trace `response.omitted`; default on. |
| Optional email-shaped text redaction | ✅ | Setting + core tests; off by default. |
| Trace comparison, saved filter views, latency table, OpenTelemetry export | ✅ | `trace-tools.test.ts`, TraceInsights; E2E covers trace compare/replay/export. Saved views persist named query/status/tenant filters. |
| Trace health overview | ✅ | Aggregates the currently filtered traces: total, success/error rate, cancelled, p50/p95, failure breakdown by layer (throttled/forbidden/sign-in/server/network/etc.) and latency/error table by surface; reports no cost/usage because traces do not store billing usage. Unit tests cover aggregation and empty input; E2E seeds five mixed traces, expands both details, checks figures and axe. |
| Per-tool regression report | ✅ | Collapsible Trace Inspector report compares earlier/later halves of filtered traces (p50/p95, count, error rate, verdict); Markdown/JSON/HTML download with no arguments/response bodies. HTML is static (script-free, restrictive CSP, escaped names, inline styles). E2E seeds six traces, opens the report, downloads all three formats and renders the HTML in a new page; unit tests cover escaping, regression/error/improved/insufficient cases. Heuristic thresholds (p95 +25% & +50 ms; error rate +10pp) are triage, not statistical proof. |
| Stress smoke (local limits) | ◐ | [docs/STRESS.md](docs/STRESS.md): 6,000-trace report unit smoke, 3,000-document list/prune, and UI at the 500-trace in-memory cap with axe; a zero-span timeline axe violation was fixed. All guards are generous. Still not covered: soak, heap profiles, exact 16 MB transport bounds, SQLite write stress, low-end hardware. |

## Collections

| Feature | Status | Evidence / limits |
|---|---|---|
| Save current tool name/args/transport hint (redacted) | ✅ | E2E save + inspect localStorage; notes optional. |
| Load into Playground prefills (never auto-executes) | ✅ | `#/mcp?focus=request:<id>`; E2E verifies prefills and no response. |
| Copy sanitized request / delete / clear / search | ✅ | Implemented; UI E2E covers load/export/save; copy not directly asserted. |
| Export sanitized collection JSON (schemaVersion 1) | ✅ | E2E download parse/contents; no credentials. |
| Import JSON with validation, size limit, new IDs, redaction | ✅ | Implemented; no dedicated E2E for import (manual code review only) — treat as lightly verified. |
| Folders, tags, favorites, duplicate and HTTP code snippets | ◐ | Implemented in Collections (`SavedRequestTools.tsx`); folder names round-trip through Postman import (unit test); no dedicated E2E for editing, so treat as lightly verified. Environment variables are global Settings, not per-collection. |

## Settings, shell, accessibility, roadmap

| Feature | Status | Evidence / limits |
|---|---|---|
| Appearance themes Follow system (default) / Light / Dark; persisted | ✅ | Fluent menu in topbar with radio items; command palette Appearance group has the three "Use theme: …" commands; E2E light persists after reload, theme menu test switches dark and confirms persistence; dark screenshots/axe. |
| Interface density Comfortable/Compact | ✅ | Settings segmented control; root `.app-shell[data-density]`; persisted; E2E toggles Compact, reloads, sees aria-pressed, returns to Comfortable. |
| Read-only default, persist bodies, redact emails settings | ✅ | UI binds to store; E2E toggles read-only; settings persistence via zustand. |
| Reset panel layouts; persisted layouts via user interaction | ✅ | `react-resizable-panels` v4 callback; not E2E-tested drag/reset (manual). |
| Clear traces / saved requests from Settings | ✅ | Confirm dialogs; same store actions. |
| Local data counts + privacy/telemetry note | ✅ | "None" telemetry; counts from stores. |
| Command palette (navigation, new connection, toggle read-only, Use theme: Follow system/Light/Dark, reset layouts, docs links) | ✅ | Keyboard E2E; arrow navigation; focus management via Fluent Dialog. `design.spec` regression guard: single-column layout (search row, results, footer), combobox semantics (`aria-expanded`, `aria-controls`), filtering and Enter navigation. |
| Skip link, error boundary, storage-error banner | ✅ | Implemented; error boundary/storage banner have no failure-injection E2E. |
| Resizable panes, timeline collapse, responsive sidebar/topbar | ✅ | CSS breakpoints; 375 px E2E checks MCP panes stack catalog → request → response → timeline and all routes have no document/scroller horizontal overflow; axe at 375 px. No screenshot-diff visual regression tests. |
| Capability map with status badges, anchors, phase list and status filter | ✅ | E2E planned link focus + PLANNED; filter counts (All 15, Planned 1: only release pipeline) and opening a card; axe with filters. Dossier `shipped/gaps` text for the protocol and Copilot surfaces reflects partial/unverified status. |
| Axe scans of principal pages/dialogs | ✅ | Contexts include Retrieval Inspector empty + synthetic results, MCP at 375px, Capability map with filters, Work IQ Explorer ask answer/retrieve/discovery, Copilot Chat synthetic answer/SSE snapshots/live answer, Work IQ REST synthetic answer/SSE demo/live answer, Protocol contracts and Permission inspector. Zero violations in final E2E; Fluent tabster dummy sentinels excluded. |
| Manual screen-reader, 200% zoom interaction, target size, cross-browser | ○ | Not verified. Automated 375 px reflow and axe pass only; the 720 px zoom-200 screenshot is a visual audit artifact, not an E2E gate. Target sizes may not meet WCAG 2.2 on every icon button. |
| Workspace/CLI/Git integration etc. | ○ | Not planned for 0.1. |

## Core library (`@workiq-studio/core`)

| Feature | Status | Evidence |
|---|---|---|
| Deep credential redaction (keys, text, JWT, bearer, URLs, headers; email opt-in; sensitive-key allowlist) | ✅ | 7 tests. Pattern-based only. |
| Policy classification/invocation gating (TS + Rust mirror) | ✅ | 22 core + Rust tests. |
| Bounded JSON Schema validator, form descriptors, default args, unvalidated keyword reporting | ✅ | 12 tests. |
| Evaluation metrics P@K, R@K, MRR@K, nDCG@K, citation precision/recall, error rate, aggregates, supplied-usage cost | ✅ | 9 tests; a retrieval evaluation panel and CLI runner now exist (supporting JSONL datasets, baselines, repeats and export). |
| IDs/UUID helpers | ✅ | `ids.ts` has no direct tests. |

## Planned / not delivered (explicit)

- **Remaining protocol work:** Graph SDK snippets and a metadata browser; A2A task subscription/resubscribe and push notifications; task list endpoints where published; a general REST request builder.
- **Evaluation / diagnostics:** security/permission diagnostics and claim-by-claim explanation engine; broader latency/error/cost dashboards; per-tool/query regression reports and HTML/Markdown reports.
- **Production hardening:** signing/notarization, packaged installers, SBOM/audit, migrations, cross-platform verification, performance/code splitting, screen-reader audit.
- **Live tenant verification:** all live flows. ⛔ Blocked; see [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md).

## Explicit non-features/non-claims

No telemetry by default; no data upload; no Microsoft affiliation/endorsement; no tenant administration (consent, billing, policy); no agent authoring/deployment; no claim of production readiness, full MCP feature coverage, or universal compatibility. The browser preview is offline-only. See [README.md](README.md) for the honest summary.
