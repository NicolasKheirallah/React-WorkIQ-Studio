# Changelog

All notable changes to this project are documented here. Format based on Keep a Changelog; dates are UTC+1 development dates. No releases have been published; this records the initial working tree.

## [Unreleased]

### API Deep Dive — Work IQ, Microsoft IQ, Copilot Graph APIs, MCP 2026-07-28 & A2A 1.0
- **Work IQ Explorer & Listen:** added Listen (Preview) real-time Teams meeting transcript SSE workflow (synthetic stream + live Rust `workiq_listen_stream` SSE consumer), `list_agents` agent picker for `ask` and `retrieve`, `fileUrls` on `ask`, full `retrieve` source scoping (`items_by_url`, `items_by_sharepoint_ids`, `shared_mailbox`, `connections[]`, `additional_search_terms`), workload path presets (`/sharepoint/`, `/office/`, `/pages/`, `/engage/`), Work IQ limit hints, and citation `sensitivityLabel.displayName` + one-click "Inspect with `fetch`".
- **Copilot Search API & Retrieval:** added `POST /beta/copilot/search` (Rust `copilot_search_run`, Retrieval UI section, and Compare Surfaces integration), `sharePointEmbedded` (`containerTypeId`) data source support, and a 1–20 query Graph `$batch` matrix UI.
- **Graph Explorer Copilot & Connectors:** added presets, permission hints, and synthetic fixtures for Meeting AI Insights (`aiInsights` structured viewer), Copilot Connectors (`external/connections` + `isQueryable` schema table), read-only Copilot Cost Management, Agent 365 Package Catalog, and Copilot Usage Reports, plus Graph SDK snippet generation (TypeScript, C#, Python, PowerShell).
- **Copilot Chat & Work IQ REST Chat:** added `additionalContext` on Graph Chat, `description` and geo `locationHint` (`latitude`, `longitude`, `countryOrRegion`) on Work IQ REST, inline `<Person>`/`<File>`/`<Event>` entity chips, safe Adaptive Cards viewer, image attribution links, transcript export, and auto-persisted local conversation history.
- **MCP `2026-07-28` & Multi-IQ Profiles:** added Fabric IQ and Foundry IQ resource/audience support with Rust token-destination pinning and Connection Dialog endpoint presets; added URL-mode elicitation, `subscriptions/listen` with auto-refresh toggle, `resources/templates/list`, `completion/complete`, `ttlMs`/`cacheScope` display, `fetch_blob` binary preview/save, `resource_link` rendering, opt-in sandboxed MCP Apps (`ui://`) iframe viewer with controlled `postMessage` bridge, and one-click `403 insufficient_scope` step-up scope merge.
- **A2A `1.0` & Permission Inspector:** added `SubscribeToTask`, `ListTasks`, `GetExtendedAgentCard`, `historyLength`/`blocking`, custom `/a2a/{agent-id}/` URL helper, `data`/`url`/`file` part rendering, RFC 7515/8785 JWS Agent Card signature verification, and live JWT claim-to-rule diffing in Permission Inspector.

### Protocol mismatches found against the published docs
- MCP: modern sessions declare form elicitation and the Tasks extension. A call that returns a task is followed to its result, task questions are answered with `tasks/update`, and cancelling a call cancels its task. The Work IQ Explorer can now answer server questions.
- A2A: Work IQ confirmation, input and sign-in requests can be answered, and messages to Work IQ carry the time zone.
- Retrieve: source titles come from `resourceMetadata`; a run that stops with an error is reported as failed.
- The licensing error hint describes Copilot Credits and spending policies.
- Connections shows the one-time command that enables Work IQ in a tenant, and there are error hints for a policy refusal and for a multitenant sign-in failure.

## [0.1.0] — 2026-12-20 (prepared, not published)

No release has been tagged or published. There are no signed installers, and nothing has been verified against a live Microsoft 365 tenant.

### Streaming, profile switching and ordering — 2026-12-20
- Copilot Chat streaming shows each snapshot as it arrives.
- A profile switcher in the top bar sets the profile the live pages start from. A live Chat or Work IQ REST conversation ends when its profile changes.
- Retrieval hits can be ordered by score or address; their numbering stays as returned.
- A browser test covers switching between two open MCP connections.
- Fixed, found by clicking through the desktop app: Compare surfaces showed MCP replies as raw JSON and no text for `retrieve`; the top bar cut off the page name; the Copilot Chat and Work IQ REST message boxes were narrow; the MCP timeline could show a call from another screen; the command palette showed past call times in UTC; Graph Explorer controls were misaligned.

### Remaining roadmap items that do not need a tenant — 2026-12-20
- Sign-in: Conditional Access claims challenges are noted and sent with the next sign-in; a token claims view without personal claims; device-code sign-in in the command-line runner (token sent only to Work IQ).
- Collections: run once per data row, pass a value to later requests with `set name = $.path`, and a git-friendly folder form of a backup.
- Screens: command palette search over saved requests, past calls and tools; saved requests for Graph, A2A and Retrieval; tool tabs and switching between open MCP connections; trace sorting and columns; sources across traces; documented preview/GA labels and a connection indicator.
- Settings: changeable shortcut letters; playground layout presets in the command palette.
- Work IQ REST streaming shows each snapshot as it arrives; a server announcing changed tools raises a notice.
- Checks: tool-tab, target-size, forced-colour, startup and memory tests; optional screenshot tests.
- Fixed: the Graph next-page link was altered by display redaction; the running spinner had no accessible name; a tool could be switched while its call was in flight.

### Architecture truth pass — 2026-12-20
- Updated ARCHITECTURE.md after the feature waves: A2A transport no longer described as unimplemented (it lives on `#/a2a`), REST limitations are scoped to REST, MCP fast-follows replace the stale “MCP tasks/elicitation not implemented” claim, and a new §3g documents trace overview/regression, privacy center, opt-in crash diagnostics and truth gates.
- Refreshed module map, persisted preference fields, CSS module list, verification lanes (claims/privacy gates, full E2E suite) and related-document links.
- Extended `gate-claims` to scan ARCHITECTURE.md for known stale phrases.

### Live-record validator tests — 2026-12-20
- Added `apps/desktop/src/lib/live-record-validator.test.ts`: spawns the validator script against temporary records for incomplete-valid, complete-pass with `--require-complete`, Bearer/token-field leakage, unknown/duplicate ids, invalid results and `secretsIncluded !== false`.
- This makes the new validator’s exit-code contract part of the fast gate rather than only a manual check.

### Live-verification record validator — 2026-12-20
- Added `scripts/verify-live-record.mjs` / `pnpm live:verify-record`: validates a redacted live-verification record against schema kind/version, git SHA, ISO times, OS/runtime/tenant/licence fields, the 16 known LV ids (unique), allowed results and non-empty notes, and requires `secretsIncluded: false`.
- Rejects JWT-shaped values, long Bearer values, and access/refresh-token/secret/Authorization field names. `--require-complete` exits non-zero unless all 16 checks are present and pass; without it an incomplete record is reported but structurally valid.
- The validator never contacts Microsoft or writes a record, and its output states it cannot prove a recorded result. Exercised valid/incomplete/leaked/complete temp records (exit 0/2/1/0); documented in LIVE_VERIFICATION.md, DEVELOPMENT.md, ROADMAP and CLAIMS.

### Version label now follows the manifest — 2026-12-20
- Settings → About no longer hard-codes “0.1.0 alpha”. Vite injects the desktop `package.json` version as `__APP_VERSION__`; `appVersionLabel()` renders `<version> alpha`, with a safe `0.0.0-dev` fallback when the define is absent (unit tests use the pure label helper).
- Release preflight already keeps the four manifests aligned, so the About text now follows the same source of truth. Added an E2E assertion that About shows the version read from `apps/desktop/package.json`.
- Corrected README’s opening stale claim that most Work IQ/Copilot/Graph surfaces are “still planned”; they are implemented locally but most are not live-tenant-verified, with signing/distribution pending.
- Verification: version-label unit test, typecheck, fast gate and E2E.

### No-default-telemetry static guard — 2026-12-20
- Added `pnpm gate:privacy` (`scripts/gate-privacy.mjs`): fails if production webview TS/TSX contains a direct `fetch`/sendBeacon/XMLHttpRequest/WebSocket/EventSource/service-worker registration (copy-only snippet generator excluded), if `apps/desktop/index.html` loads external scripts/styles, if manifests declare known analytics packages, or if updater packages are present.
- Wired into CI, `gate:all`, DEVELOPMENT/CONTRIBUTING docs and a new 30th claims-ledger row. The gate is a tripwire, not a network monitor; Rust transport code is reviewed separately and the claim is scoped as “default software-initiated telemetry” rather than an absolute no-network promise.
- Verification: privacy gate passes (127 source files scanned plus manifests/app shell), docs/claims gates and fast gate.

### Route-change screen-reader announcements — 2026-12-20
- Added a visually-hidden polite live region in App that announces `<route label> page loaded` when the hash route changes (the SPA previously only updated `document.title`).
- Extended `tests/e2e/accessibility-audit.spec.ts` to assert the live-region semantics and updated text after sidebar navigation from MCP Playground → Work IQ Explorer → Privacy & data.
- Updated ACCESSIBILITY.md and UX_SPEC: automated announcement text is verified; actual VoiceOver/NVDA/JAWS behavior is still manual and unverified. Focus remains on the activating control unless the skip link is used.
- Verification: typecheck, fast gate and accessibility-audit E2E.

### Live-verification runbook — 2026-12-20
- Added [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md): a manual 16-check runbook (LV-01…LV-16) covering PKCE sign-in, audience/scopes, refresh/sign-out, MCP tools/list and calls, ask/follow-up, schemas, Retrieval, Copilot Chat, Work IQ REST, A2A, Graph paging/delta/batch, compare, cancellation and post-run evidence — plus a redacted JSON evidence template.
- The runbook explicitly says **not run**, no automated live harness exists, never record tokens or tenant content, and the only prior live probe was a 403 licence refusal. No live claim or capability status changed.
- Linked it from ROADMAP Phase 4, README, RELEASE step 3 and CLAIMS; docs gate now requires 38 documents.
- Verification: docs and claims gates (no runtime change).

### Capability-map truth pass — 2026-12-20
- Corrected stale capability dossiers after later work landed: MCP fast-follows (resources/prompts/tasks, protocol log, metadata, elicitation, read-only OAuth metadata discovery) are now in `shipped`/limits instead of "not implemented"; Trace Inspector lists saved views, comparison, OTLP export, health overview and regression report; Collections lists folders/tags/favorites/duplicate/code snippets; release pipeline lists preflight and manual-update policy. Phase 7 status is now "Hardening started" with partial tone.
- Corrected contradictory FEATURES rows (old MCP resources "not implemented"; Collections "Folders/tags… planned").
- `gate-claims` now blocks six known stale phrases from returning and the claims ledger includes the truth pass (29 claims).
- Verification: docs gate, claims gate, fast gate and full Playwright/E2E gate.

### Trace health overview — 2026-12-20
- Added a `Trace health overview` above the regression report on Trace Inspector. It aggregates the currently filtered traces into success count/rate, error count/rate, cancelled count, median and p95 latency.
- Add two collapsible views: failure breakdown by layer (throttled, forbidden, sign-in, server error, network, protocol, blocked/not sent, tool error, other, cancelled) and latency/error by recorded surface (fallback protocol).
- The overview explicitly says cost and usage are not stored on traces and are never estimated; response-reported usage stays in Retrieval Inspector reports.
- Verified: 3 unit tests for aggregation/empty input; a Playwright test seeds five mixed traces, checks figures, expands both details, checks surface/error rows, filters to errors and runs axe (which caught and led to fixing a definition-list markup issue).
- Updated Trace Inspector docs, FEATURES, README, ROADMAP, UX_SPEC and CLAIMS (28 claims).

### Self-contained HTML trace regression report — 2026-12-20
- Added `buildTraceRegressionHtml` and a `Download report (HTML)` action in the Trace Inspector report. The file is print-friendly and self-contained: inline styles only, `default-src 'none'; style-src 'unsafe-inline'` CSP, no scripts, no external resources and escaped tool names.
- HTML output carries the same counts-only metrics, flag summary and disclaimer as Markdown/JSON; request arguments and response bodies are never included. Guarded against injection in unit tests (`<img onerror>` name is escaped).
- E2E now downloads the HTML, asserts CSP/size of table, and opens it in a new page to confirm it renders; docs/README/ROADMAP/UX_SPEC/FEATURES/CLAIMS updated.
- Verification: 5 trace-report unit tests and full E2E gate.

### Documentation and legal-review checklist — 2026-12-20
- Added [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md): checkable in-repo evidence (Apache-2.0 metadata, contribution terms, trademark disclaimer, third-party asset notes, privacy/telemetry limits, dependency licence inventory command) and six questions still requiring counsel: name/trademark use, quoted research excerpts, NOTICE obligations, privacy notice/DPIA, export/accessibility obligations and Microsoft API terms.
- This is an AI-assisted maintainer checklist, not legal advice or attorney review; the ROADMAP/CLAIMS legal-review item remains partial.
- Added the doc to the docs gate (37 required docs); linked it from CONTRIBUTING, README and the claims ledger.

### Threat-model review refresh — 2026-12-20
- Re-read [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) against current code/tests and added an internal AI-assisted review log (not independent assessment).
- Added T17–T22: crash-diagnostics data, privacy-inventory/clear overclaim, docs-versus-actual drift, update-channel compromise, release-preflight overclaim, accessibility/claim regressions.
- Corrected stale rows: T5 audience guard wording, T9 now cites stress smoke and remaining limits, T14 names scope-derived permission/privacy/update/claims controls, T15 now records SQLite migrations/pre-upgrade backup/browser backup limits, T16 records audits/SBOM and manual-update policy.
- Updated SECURITY.md references (T1–T22), ROADMAP Phase 7, FEATURES, CLAIMS and README. Verification: docs and claims gates.

### Stress smoke and empty-span timeline fix — 2026-12-20
- Added `apps/desktop/src/lib/stress.test.ts`: 6,000-trace regression report (5 s guard; local run ~6 ms) and 3,000-record storage list/prune with sibling preserved (local run ~4 ms). Added `tests/e2e/stress.spec.ts`: seeds 900 traces, renders the 500-trace in-memory cap, opens the 250/250 report and runs axe.
- Fixed a real accessibility bug found at the cap: a trace with zero spans had `.gantt[role=list]` with no list items (only hidden head/foot), triggering axe `aria-required-children`. The list role now wraps only span rows in `.gantt__list`; spacing is preserved by CSS and zero-span traces pass.
- Added [docs/STRESS.md](docs/STRESS.md) with coverage, measured bounds, this finding and what remains: soak/memory profiles, exact 16 MB transport bounds, SQLite write stress and low-end hardware. Docs gate now requires 36 docs.
- Verification: the new stress unit tests and UI stress E2E (with axe) pass; full gates re-run.

### Manual-only update policy — 2026-12-20
- Added [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md): there is no in-app updater, update channel, scheduled check or auto-update signing key; new builds are manual only. Lists the conditions required before any auto-updater (signed artifacts, pinned metadata key, rollback/consent, no telemetry, provenance and threat review).
- Settings → About now actually says **Manual updates only**, states that there is no automatic update check, and points to the policy. E2E asserts the copy is present and no “check for updates” button exists.
- No update feature was implemented or verified; the claims ledger now marks update policy as partial, not planned. Docs gate requires 35 docs.
- Verification: settings help E2E updated and docs/claims gates updated.

### Per-tool trace regression report — 2026-12-20
- **New Trace Inspector panel:** a collapsible `Per-tool regression report` compares the earlier and later halves of the currently filtered local traces, grouped by tool/operation. It shows count, p50/p95, error rate, p95 change and a text verdict.
- **Heuristic, stated rules:** Inspect when p95 rises ≥25% and ≥50 ms, or error rate rises ≥10 percentage points; Improved for the inverse; Insufficient data when either window has fewer than two calls. Report text says it is triage, not statistical proof, and mixes synthetic/live runs.
- **Exports:** `workiq-trace-regression.md` / `.json` include counts and flat metrics only — no request arguments, response bodies or credentials.
- **Verification:** 4 new unit tests, including ordering, error-rate regression, improve/insufficient and Markdown leakage checks; a Playwright test seeds six traces, opens the report, verifies the regression row, downloads both files and runs axe. Updated FEATURES (also correcting the stale trace comparison/OTLP row), UX_SPEC, ROADMAP, README and CLAIMS.

### Accessibility audit sweep — 2026-12-20
- Added `tests/e2e/accessibility-audit.spec.ts`: imports authoritative `ROUTE_IDS`, scans all 16 routes with axe in dark and light schemes, asserts one level-1 heading and one `main#main-content` landmark per route, and verifies the skip link is the first Tab stop and Enter focuses the workspace.
- Added [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md), making the automated/remaining-manual split explicit. VoiceOver/NVDA/JAWS, full keyboard-only dialogs, zoom/forced-colors and announcement checks remain unverified; no WCAG conformance claim.
- Added the document to the docs gate (34 required docs), updated UX_SPEC, FEATURES, ROADMAP and the claims ledger's accessibility evidence list.
- Verification: the new two-test spec passed (21.3 s), including 32 axe route scans and the skip-link keyboard test.

### Docs-versus-actual claims gauntlet — 2026-12-20
- Added [docs/CLAIMS.md](docs/CLAIMS.md): a 26-row claims ledger with status vocabulary (`local`, `partial`, `live-blocked`, `planned`), route and capability-id inventories, and existing file evidence for each claim.
- Added `scripts/gate-claims.mjs` (`pnpm gate:claims`). It compares `ROUTE_IDS` with the UX_SPEC route list, sidebar routes and every `navigate`/`routeHref` target; parses capability-map ids/statuses and FEATURES counts; then requires each claim to have a known status and existing evidence paths.
- Wired the claims gate into `gate:all`, the CI docs job and the docs gate's required-document list (now 33). Corrected ROADMAP Phase 6 so the shipped Permission inspector and claims gauntlet no longer read as untouched plans; DEVELOPMENT's stale fixed Playwright count is now “full Chromium Playwright suite”.
- Verified: `node scripts/gate-claims.mjs` passes (26 claims, 16 routes, 15 capability cards, 56 evidence files); docs gate passes.

### Privacy & local data center — 2026-12-20
- **New route:** `#/privacy` adds Privacy & local data (sidebar Studio + command palette). It inventories nine local data areas — profiles, traces, saved requests, Work IQ conversations, local crash reports, approval log, catalog snapshots, saved trace views and variables — with descriptions, storage locations and live counts.
- **Controls:** confirmed clear actions for traces, saved requests, conversations, crash reports, approval log, catalog snapshots and saved trace views; profile/variable rows link to their editors. The page shows the current trace-retention choice and totals refresh after a clear.
- **Privacy inventory export:** Copy/Download produces a counts-only JSON report (`workiq-studio.privacy-inventory`, schema 1, `telemetry: none`) with no profile names, messages, arguments or tokens.
- **Outbound clarity:** explains that data leaves only through explicit sign-in, API requests or opened links; no analytics, automatic update check, telemetry or remote crash upload. Boundaries: not a formal privacy assessment and clearing local data does not revoke Entra consent.
- **Verification:** 3 new privacy-inventory helper tests, a Playwright test covering counts, report download, clear actions and storage deletion, axe and 375 px route-loop coverage. `clearConversations` added to the conversation store.

### Opt-in local crash diagnostics — 2026-12-20
- **Settings switch:** `Save local crash diagnostics (opt-in)` is off by default. When on, React render errors (ErrorBoundary), uncaught window errors and unhandled promise rejection events are saved to the local `crash_reports` collection; turning it off stops future capture without deleting reports.
- **Privacy:** report message and stack are redacted (same core redactor) and length-capped (600/6,000 chars), newest 10 kept. Nothing is uploaded and the general diagnostics copy excludes these reports. Pattern-based redaction can miss secrets; the UI warns to read reports before sharing.
- **Review:** Settings → Local data lists saved reports newest first with an expandable message/stack, kind, time, per-report Delete report and a confirmed Clear crash reports action. Empty and error states are explicit.
- **Limits:** only webview-level errors are captured; native crash reporting, automatic upload, grouping and telemetry are not implemented.
- **Verification:** new crash-report unit tests, a Playwright test covering off-state non-capture, opt-in capture, redaction, reload persistence, delete, clear and switch persistence, plus axe coverage. Typecheck and existing gates re-run.

### Release preflight — 2026-12-20
- Added `pnpm release:preflight` (`scripts/release-preflight.mjs`) and [docs/RELEASE.md](docs/RELEASE.md). It checks four-manifest version alignment, Apache-2.0 metadata/LICENSE, lockfiles, Tauri bundle configuration and icon files, required governance documents, CI test/docs/supply-chain steps and a clean git tree.
- `--local` limits the exit code to static local checks; `--json` emits the same checks and counts. The strict default intentionally stays non-zero until release evidence is resolved.
- The preflight reports **BLOCKED** for signed/notarized bundles, Windows/Linux runtime evidence, a `0.1.0` release-notes heading, live tenant verification and a published release. No release has been tagged or published and no installer is signed.
- Extended the docs gate to require `docs/RELEASE.md`. Tests: preflight run in strict and local modes on this checkout, plus the full existing fast/E2E gates.

### Permission inspector — 2026-12-20
- **New route:** `#/permissions` adds a local scope checklist (sidebar Studio + command palette). It compares one profile’s stored scopes with eight requirements: Work IQ MCP read, MCP ask/retrieve, MCP writes, REST Chat, A2A, basic Graph, Copilot Retrieval and Copilot Chat preview. Each card has a ready/missing/other-resource/no-resource state, alternatives and the closest missing scopes, with a link to the playground.
- **Honest boundary:** a “scopes present” row is explicitly not proof of consent, licence, tenant enablement, policy or tool availability; the page never calls a tenant or reads token claims. Empty state sends users to Connections.
- **Local audit export:** copy/download a deterministic schema-version-1 JSON report with profile identity, scopes, counts, per-rule state and caveat; no token or secret is included.
- **Access-error explainer:** textarea for an error/status uses existing AADSTS/licence rules plus local 401, 403 and generic permission guidance. A 403 is called out as ambiguous, not diagnosed as a missing scope; unknown text says no rule matched.
- **Verification:** 6 new unit tests, a Playwright test covering empty state, profile creation, scope states, error hints, download and navigation, plus axe and 375 px route-loop coverage.

### Graph Explorer, A2A Playground, protocol comparison and MCP extras — 2026-12-20
- **Graph Explorer:** `#/graph` adds a delegated request builder for Microsoft Graph v1.0/beta with GET/POST/PATCH/PUT/DELETE, JSON body, ConsistencyLevel option, response status/headers/JSON, paging/delta links, `$batch` rows, throttling diagnostics, common path permission hints and an opt-in throttled-GET retry (twice max). Non-GET calls use the approval path; demo fixtures and mocked/mock-HTTP tests only, no live Graph Explorer verification. Graph-profile routing is scoped to `graph.microsoft.com` and refuses arbitrary hosts.
- **A2A Playground:** `#/a2a` supports A2A 1.0 (`A2A-Version: 1.0`) and 0.3 send, streaming send, get-task and cancel-task requests, a task/status/artifact/message timeline, replies to paused `input-required`/`auth-required` tasks, agent-card fetch/read and A2A discovery. Rust `a2a.rs` requires approval for message sending and bounds the exchange; synthetic demo and mocked IPC only. No task subscription or push notifications.
- **Compare surfaces and protocol contracts:** `#/compare` runs one question through selected Work IQ MCP ask/retrieve, Work IQ REST chat, A2A message and Graph Retrieval API responses, showing text and shared/source-only links without claiming semantic equivalence. `#/protocol-contracts` is a dated, seven-surface contract guide (auth resource/scopes, request/response, streaming, state, limits, source links, outcome chooser, five naming traps) and links back to the wired playgrounds. Card-link, task-selector, focus-jump, navigation, narrow-width and axe E2E coverage.
- **MCP fast-follows:** Server dialog resources/prompts/task panels, redacted protocol log, server metadata view, OAuth metadata discovery, and handling for server-initiated `input_required` elicitation questions. MCP requests can carry the elicitation answer and resume; responses stay untrusted server content. Guided server discovery and server-dialog tests.
- **Other parity work:** collection folders/tags/favourites/environments/duplicate; Postman v2.1 and `.http` interchange; saved trace views and sortable latency table; retrieval evaluation panel and CLI runner; per-row `tests/mock-server` additions. Added `docs/adr/0008-no-provider-sdk-yet.md`.
- **Verification:** fast gate passed (220 unit tests, 48 files; typecheck/lint/build/bundle budget), Rust gate passed (89 passed, 1 ignored live probe, clippy), full Playwright + axe gate passed (45 tests). All live tenant calls remain unverified.

### Work IQ REST Chat — 2026-12-20
- **New route:** `#/workiq-rest` adds a Work IQ REST Chat page, sidebar link, command palette entry and honest partial capability status. It is explicitly not the Graph-hosted Copilot Chat API or MCP `ask`. A path toggle selects documented production `/rest` (default) or preview `/rest/beta`; changing mode or version resets the local conversation. No conversation is saved.
- **Permission gating:** live mode requires a complete Work IQ profile with delegated `WorkIQAgent.Ask` (the only documented scope for all three REST operations). `WorkIQ.Read` alone is blocked; the warning explains the grant is broad and needs admin consent. `access_token_requiring_all` enforces the scope in Rust.
- **Calls:** new Rust `workiq_rest.rs` + Tauri commands `workiq_rest_create`, `workiq_rest_turn`, `workiq_rest_turn_stream` target only the fixed workiq host and documented endpoints (conversation create with `{}`, `/chat`, `/chatOverStream`). The body validates message (8,000-char local guard), required IANA `locationHint.timeZone`, optional `additionalContext` text items (local 25 × 4,000 guard), https file URIs (dedupe, 20 max, no credentials) and per-turn web grounding. 90 s local timeout, 16 MB/64 KB caps, no redirects, typed 401/403/429/5xx errors, no automatic retries; tokens stay in Rust.
- **Streaming:** `/chatOverStream` is read to completion and parsed as SSE conversation snapshots (shared parser; multi-line data, comments/id/event ignored, `[DONE]`). The page shows snapshot count/list and final response and says they are not token deltas; no incremental paint.
- **Evidence and safety:** response rendering reuses message/attribution/sensitivity parsing with echo-safe response selection; errors show code/retryable/status/details; raw JSON and request preview are collapsible. Every create/turn records a sanitized `protocol: rest`, `surface: rest` trace with measured duration and one client-observed span. Demo and mocked-IPC only; no live tenant call was made.
- **A2A local reader:** Work IQ Explorer now also accepts a pasted A2A agent card (1.0/0.3 shapes) and shows interfaces, skills, auth and warnings. It fetches nothing and sends no A2A requests; messaging/task operations remain planned.

### Interchange and agent cards — 2026-12-20
- **A2A:** read a pasted agent card (1.0 and 0.3 shapes) on the Work IQ page, with warnings for non-https, several hosts and a missing signature. No A2A messages are sent.
- **Collections:** export to and import from Postman v2.1 and `.http`; only `tools/call` bodies are read, never headers.
- **Command line:** save the server's tool definitions and fail a run when they change.
- **Evaluation:** repeat each case to measure how stable the sources are, and see which sources differ from the baseline, for example between two profiles.

### Evaluation and command-line runs — 2026-12-20
- **Evaluation:** run a JSONL dataset of retrieval queries, score expected sources (hit rate, recall, MRR), stop or resume, compare with a baseline and export the run. Paced to 200 requests an hour within the panel; stops at a throttled answer.
- **Command line:** `pnpm workiq` runs an exported collection against the demo or an HTTP MCP server, with data rows, stop-on-failure, JSON and JUnit output and exit codes. Write tools are never called. A GitHub Actions example is in `docs/ci-example.yml`.
- **Traces:** saved search views and a sortable latency table.
- **Not verified:** the runner has only been run against the demo and the mock server.

### Copilot Chat API playground — Graph beta preview — 2026-12-20
- **New route:** `#/chat` replaces the planned Copilot Chat placeholder in the sidebar and command palette. A persistent warning says preview/beta only, not production, not live-verified, and distinguishes the Graph-hosted Chat API from Work IQ REST chat and MCP `ask`.
- **Synthetic demo + live path:** labelled demo creates a conversation on first send and returns multi-turn response messages with attribution/sensitivity fixtures. Live mode requires the desktop app, a complete Graph-resource profile and all seven currently documented permissions (`Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`; never `CopilotChat.Read`). Missing scopes are listed and block sending. Connections now offers those permission checkboxes and a Chat API capability row.
- **Rust client:** new `chat.rs` + Tauri commands `copilot_chat_create`, `copilot_chat_turn`, `copilot_chat_turn_stream` target only fixed `https://graph.microsoft.com/beta/copilot/conversations` paths. `access_token_requiring_all` requires all seven scopes; the 90 s, 16 MB/64 KB bounded client disables redirects, maps 401/403/429/5xx, and never retries or exposes the bearer token. Body validation covers message bounds, IANA-shaped time zone, https file URIs (dedupe, 20 max, no credentials) and per-turn web grounding.
- **Streaming semantics:** `chatOverStream` is read to completion and parsed as SSE `data:` conversation snapshots (multi-line joining, comments/id/event ignored, `[DONE]` accepted). The UI shows snapshot count/list and the final conversation and says explicitly these are snapshots, not token deltas. It does not paint incrementally or render adaptive cards.
- **Evidence and safety:** responses parse `state` or `status`, turn count, messages, `@odata.type` response messages, structured attributions (provider/type/https see-more link), sensitivity-label display name, adaptive-card count; echoed prompts are not presented as answers. Validation/runtime errors show code/status/retryable/details. Every create/sync/stream call records a sanitized local trace with `protocol: chat`, `surface: chat`. Raw response, request-body preview, copy response text and preview warnings are included.
- **Not verified:** no live Graph Chat API call or Studio sign-in was made. Demo and mocked Tauri IPC are the automated coverage; the preview contract may change. Not implemented: saved chats, incremental stream rendering, adaptive-card/image rendering, tools/actions. Graph v1.0 Chat is not documented.

### Debugging, collections and safety follow-ups — 2026-12-20
- **Sign-in help:** explanations for common AADSTS and licence errors, app-registration steps and a permissions link on refused calls.
- **Traces:** replay into the Playground, compare two traces, latency by tool, OpenTelemetry timing export, tenant filter and per-tenant delete, and an export review that leaves response bodies out by default.
- **Collections:** folders, tags, favorites, duplicate, examples, copy as curl/.http/TypeScript/Python, plain-text checks and a runner that never calls write tools.
- **Playground:** the session and drafts survive switching pages; elapsed time, field search, save a value as a variable, output-schema check, tool-definition warnings, change alerts and a comparison with the documented tools.
- **Safety and data:** a plain-language write preview, a local log of approved calls, backup and restore, and per-profile endpoints.
- **Also:** retrieval source coverage and query hints, an offline notice, a bundle budget, an ADR template.
- **Not verified:** none of this has run in the desktop app or against a tenant.

### Work IQ Explorer: guarded ask, retrieval presets, discovery and local conversations — 2026-12-20
- **New route:** `#/workiq` replaces the planned Work IQ Explorer placeholder in the sidebar and command palette. The page reuses the MCP connection dialog/session and core policy; demo is automatically labelled, live MCP is wired through the existing Rust boundary. Capability map now marks the Explorer partial with explicit gaps.
- **Ask:** documented JSON-string answer parsing with plain-text fallback; optional IANA time zone; server `conversationId` follow-ups only when returned; `New conversation`; unreadable answers and server/tool errors shown without fabricated replies. `ask` stays unclassified: read-only blocks it, read-only off opens one-call approval (live adds the system-confirmation note), and every execution records a sanitized trace.
- **Saved conversations:** each ask appends a turn (including execution errors) and auto-saves to the local `workiq_conversations` collection (SQLite desktop / localStorage preview). History lists title, turn count, mode and relative time; open reloads the transcript after refresh; delete asks for confirmation and clears the active transcript. Different connection modes never share a conversation ID.
- **Retrieve:** grounding/copilot strategies, six capability names, five presets plus custom combinations, optional agentId, 4,000-character local query guard, and the documented agentId-plus-capabilities rejection. Results are numbered source cards with safe Markdown extracts, metadata, only-returned relevance scores (relative, not probability), safe external open, Copy citation, malformed-shape/empty states and collapsible raw result.
- **Discovery:** `search_paths` filter → path catalog; operation select limited to the `get_schema` enum fetch/create/update that the path reports; JSON Schema/TypeScript format request; pretty-printed JSON or verbatim text; copy schema; no guessed schema for action/function-only paths.
- **Not verified:** no live tenant Work IQ MCP ask/retrieve/discovery call was made. Browser demo + mocked Tauri IPC (remote MCP connect, approved ask, conversationId follow-up, live retrieve) are the only automated evidence. A2A/REST, live verification harness and Copilot Chat remain future work.

### Phase 3, first slice: retrieval and Work IQ checks — 2026-12-20
- **KQL filter:** warns before sending about unclosed quotes and brackets, missing values, lowercase operators and undocumented properties, and can add a term for you. A warning, not a full parser.
- **Untrusted content:** tool results and retrieval hits are flagged for hidden or reordering characters, look-alike links and instruction-like wording. Content is shown unchanged.
- **Tool catalog:** save snapshots and compare added, removed and changed tools across time or servers.
- **Work IQ Doctor:** each check on a Work IQ profile shows its evidence or "Not checked". Not verified in the desktop app or against a tenant.

### Phase 2, connect and reproduce — 2026-12-20
- **Tool errors:** failed and `isError` results are classified (throttled, forbidden, sign-in, protocol, no response, not sent) with advice, correlation IDs when the response labels them, and **Copy for support**.
- **Connections:** a permissions table compares requested with granted scopes and offers an admin consent link. **Test connection** (desktop) reports profile, sign-in and server steps; the sample read call runs only when asked.
- **Environments:** `{{name}}` variables in Settings fill tool arguments and MCP endpoints just before sending. Saved requests keep the placeholder; secret-shaped values are refused.
- **First run:** a checklist on the MCP Playground, ticked from observed traces and saved profiles.
- **Not verified:** the connection test and variable endpoints have not been run in the desktop app or against a tenant.

### Copilot Retrieval Inspector depth — 2026-12-20
- **Comparison and Graph `$batch`:** add a second query with its own data source, KQL filter and connector IDs; run both in one desktop Graph `$batch` through `copilot_retrieval_batch_run`. Rust validates 1–20 subrequests, requires the union of their scopes, preserves per-item HTTP status/request ID and exposes no bearer token. The UI compares hits by normalized `webUrl` (title/extract fallback) with rank, best cosine similarity, rank movement and score deltas; shared / only-A / only-B counts; mocked-IPC and offline Playwright coverage.
- **Graph beta preview:** opt-in `Graph beta (preview)` sends beta retrieval requests. `includeThumbnails` adds safe PNG/JPEG/WebP/GIF thumbnails and extract page numbers; the parser accepts documented `mediaType` or example `mimeType`, caps thumbnail count/size and omits unsafe payloads with a warning. The synthetic beta demo returns labelled synthetic PNG thumbnails and page numbers. Beta remains preview and live-unverified.
- **Evidence, reports and traces:** per-run measured latency with whole-batch scope clearly labelled; usage/cost shown only from fields the response reports (never estimated); sanitized Markdown/JSON retrieval reports with redaction and comparison; every run records a sanitized local trace (`protocol: graph`, `surface: retrieval`) visible in Trace Inspector.
- **Boundaries:** the successful live Graph Retrieval path, live beta and live `$batch` remain unverified; the 2026-12-19 live probe still returned HTTP 403 licensing. No automatic retries, background refresh or beta `sharePointEmbedded` support.
- **Checks:** 93 Vitest tests (13 files), 78 Rust tests (+1 ignored live probe), 21 Playwright tests; focused axe contexts for beta evidence, comparison and mocked live batch.

### Repository cleanup — 2026-12-19
- Removed internal scorecards, gate ledgers, audit reviews, planning/product-strategy records and phase reports from the public repository.
- Removed temporary tool state, design sketches, generated test/build output and user-specific tenant details from docs. Kept product documentation, research, ADRs, screenshots and automated checks.

### Phase 1, trust and truth — 2026-12-19
- **Security:** read-only mode and write approval are decided in Rust with native confirmation dialogs; local commands are confirmed, get an allow-listed environment and are stopped with their children; a profile's token is sent only to the API it was issued for. Redaction recognises more secret formats and exports report how many values were masked.
- **Changed:** read-only is on at every launch. Third-party and loopback MCP servers no longer receive a profile token. Local servers no longer inherit the whole environment.
- **Added:** database migrations with backup, quarantine of unreadable records, optional trace retention, copy diagnostics, a mock MCP server with fault injection, dependency audits and an SBOM in CI.
- **Removed:** release sourcemaps, demo test hooks from release builds, mobile icons.

### Added — 2026-12-19
- **Copilot Retrieval Inspector** (`#/retrieval`, sidebar, command palette): offline synthetic demo by default; desktop path to Microsoft Graph v1.0 `POST /copilot/retrieval` via Tauri command `copilot_retrieval_run`; query/data source (SharePoint, OneDrive for Business, externalItem)/max results/resource metadata/KQL filter/connector ID fields; defensive hit rendering (extracts, cosine similarity or absent score, object-shaped sensitivity label displayName, requested metadata, webUrl open); shape warnings; Raw JSON and Copy JSON. Results stay in page state and are not written to Trace Inspector.
- **Rust Graph client** (`src/graph.rs`): fixed endpoint, all-required Graph scope check (`access_token_requiring_all`), local validation bounds, connector configuration shape, 30 s timeout, 16 MB success/64 KB error caps, no redirects/retries, typed 401/403/429/5xx mapping, token never returned. Mock-tested; a later live probe returned a 403 licensing response (see below).
- **ADR-0006**, Retrieval Inspector section in UX spec/FEATURES/ARCHITECTURE. New screenshot `docs/images/retrieval-inspector.png`.
- **MCP Playground layout (2026-12-19, latest):** three columns (tool index, one scrolling column with request then response, timeline margin) replace the three-pane-plus-bottom-timeline split. Optional arguments fold behind a disclosure that shows how many are set; the tool index shows names and only non-read badges; the result scrolls into view on run. Saved sizes of the old split are ignored.
- **First-party Fluent look (2026-12-19, latest):** reverted the petrol palette to the stock Fluent 2 web themes so the app reads as Microsoft first-party software (only the Segoe/Cascadia type stack is custom). New `ledger.css` layer: numbered evidence, marked passages in Fluent's brand tint, hairline page rules. MCP Playground is a single flat surface; the connection strip and advisory are unboxed, pane icons, protocol captions and repeated policy/duration chips are hidden. Score gauges and the collapsed Planned nav group stay.
- **Fluent 2 visual reset.** Theme now uses stock Fluent UI v9 `webLightTheme`/`webDarkTheme` (default is Follow system; light is first-class); every studio token is a Fluent neutral/brand/status value, with only the Segoe UI Variable / Cascadia Code font stack overridden. 14 px UI base, 11.5 px minimum metadata, no tracked-capital micro-labels. Topbar theme cycling was replaced by a Fluent radio menu; the sidebar Workspace/no-telemetry card was folded into the footer; the command palette is single-column with combobox semantics and Appearance → “Use theme: …” commands. Retained/added: forced-colors rules, reduced-motion, persisted Comfortable/Compact density, 375 px stacked MCP panes with no horizontal overflow, capability-map status filtering, route-level lazy loading + split `styles/studio/*.css` (tokens/base/shell/workspace/pages/retrieval/responsive), and the three-node SignalSpine timeline grammar. Covered by the Playwright and axe checks.
- **Live Graph probe (blocked by licensing response):** using a signed-in test browser profile via Microsoft Graph Explorer (no Studio app registration created), both Graph Explorer and the new ignored Rust `live_graph_retrieval_probe` reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` with a valid body and got **HTTP 403 `Forbidden — Authorization Failed - User does not have valid license`**. Rust mapped it to `graph_forbidden` (retryable false). The delegated token was never printed or committed, and its mode-0600 temp file was deleted. This validates reachability + 403 mapping only; no successful retrieval and no Studio PKCE sign-in.

### Fixed / changed — 2026-12-19
- **One token resource per connection profile.** Review found that a draft profile could combine `User.Read` with `WorkIQ.Read` and send both in one token request; Microsoft identity platform access tokens have a single audience and mixed-resource scope requests are invalid (AADSTS28000). Profiles now default to `WorkIQ.Read` + OIDC only; the Connections form groups scopes by resource, disables the other resource group while one is selected, explains how to switch, and validates before save. Rust `normalize_request` independently rejects mixed/empty/foreign-resource scope sets. This is a design correction, not a live-observed error.
- **Microsoft Graph Copilot Retrieval scope presets** on a Graph profile: `Files.Read.All`, `Sites.Read.All`, `ExternalItem.Read.All` (broad-read/admin-consent warnings; capability heuristic requires Files+Sites or ExternalItem). The direct Graph client was added later on 2026-12-19 (see above).
- Added 7 Vitest tests for scope/resource helpers and one Rust auth regression test; added a Playwright test that switches a profile from Work IQ to Graph and checks capabilities. `gate-fast` now runs all Vitest unit tests rather than only core. Docs/ADRs/UX spec updated.

## [0.1.0-alpha] — 2026-12-18 (updated 2026-12-19)

First working alpha. **Not production-ready; no live Microsoft 365 tenant verification.**

### Added — research and architecture
- Research and architecture: API capabilities/limitations, authentication, licensing/cost, competitive analysis, technical feasibility, architecture, UX spec, threat model, roadmap, feature inventory, ADRs 0001–0006 and research notes with sources/dates/conflicts.
- Community files (README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, DEVELOPMENT, Apache-2.0 LICENSE), CI workflow and GitHub issue/PR templates.

### Added — application
- React 19 + Fluent UI v9 + Vite desktop UI shell: sidebar, topbar, hash routes, command palette (`Ctrl/⌘ K`), contextual toast stack, per-route error boundary, storage warning banner, theme cycle, skip link, responsive collapse, dark/light/system themes.
- **MCP Playground**: offline synthetic 12-tool Work IQ-shaped demo catalog; tool search/category/access indicators; schema-aware form and raw JSON argument editor; bounded validation and unvalidated-keyword disclosure; read-only default; per-call write approval with redacted arguments; cancellation; no automatic retries; structured retrieve source cards, ask answer view, generic JSON/text view, Raw JSON tab; client-observed execution timeline; connection dialog (demo / HTTP / stdio) with browser guard and trust checkbox; save request dialog.
- **Trace Inspector**: search/status/source filters, details, timeline, policy snapshot, request/response JSON, copy/export/delete/clear with confirmation.
- **Collections**: save/load in Playground (prefill only), search, copy, sanitized JSON export, validated import, delete/clear.
- **Connections**: profile CRUD/validation, scope picker with broad `WorkIQAgent.Ask` warning, capability summary, session-health UI, sign-in/cancel/check/sign-out actions (desktop), browser-preview guard, setup guide links, local Work IQ CLI detection button.
- **Settings**: theme, read-only default, persist response bodies, optional email redaction, layout reset, local counts, clear traces/requests, shortcuts, about.
- **Capability map**: status for implemented/partial/core-only/planned/unverified/blocked capabilities and phases; deep-link focus from planned nav items.

### Added — core library
- Shared TypeScript core: deep/text credential redaction, policy classification and invocation gating, bounded JSON Schema validation/form descriptors/defaults, evaluation metrics (P@K, R@K, MRR@K, nDCG@K, citation precision/recall, error rate, aggregates, supplied-usage cost only), ids.

### Added — Rust/Tauri backend
- Tauri commands for app info, external HTTPS opening, auth, CLI detection, local document storage, MCP HTTP/stdio connect/call/cancel/disconnect.
- Entra public-client auth: PKCE S256/state/nonce, system browser + loopback, tenant validation, token exchange/refresh (mocked-tested), sanitized AuthStatus, OS keychain refresh-token store, per-profile/config token cache, sign-out/delete.
- MCP: dual-era protocol (`2026-07-28` modern probe, `2025-11-25` legacy fallback), Streamable HTTP with JSON/SSE, header validation/base64 sentinel encoding, stdio direct-spawn, pagination caps, timeouts, cancellation, size caps, Rust policy mirror and backend read-only/approval enforcement.
- SQLite local document store (bundled rusqlite, WAL, validation, 4 MB cap, 0600 file).
- Rust tests include in-process HTTP mock tests for modern and legacy MCP flows, Node stdio fixtures, single-resource scope validation, all-required Graph scope coverage and Graph Retrieval client tests.

### Local checks
- TypeScript checks, lint, formatting, Vitest, Rust clippy/tests, Playwright functional and axe checks, the docs check and the production build pass locally.
- The Tauri debug binary builds on macOS arm64 (no bundle or signing); live tenant flows remain unverified.

### Known limitations / not included
- No successful live tenant sign-in, refresh, Work IQ MCP discovery/call or Copilot API verification. (The one live Graph Retrieval probe returned HTTP 403 licensing refusal; see above.)
- Not implemented at the 0.1.0-alpha snapshot: Work IQ Explorer UI, Graph Explorer, Graph-hosted Copilot Chat API, A2A/REST playgrounds, evaluation lab UI/batch runner, trace comparison, protocol comparison, tenant policy admin, billing/cost display. Copilot Retrieval Inspector is implemented for synthetic demo + wired Graph v1.0 path but not live-verified; comparison, beta thumbnails, batching, export and retrieval traces were added on 2026-12-20 (see Unreleased).
- No packaged/signed/notarized installers; no Windows/Linux runtime verification; no independent security review; no screen-reader audit; bundle >500 kB warning; two React Compiler advisory lint rules disabled; no releases or publishing performed (local commits only).
- Copilot licence prerequisite conflict, CLI EULA conflict, API schema/tool-count conflicts are documented, not resolved.
