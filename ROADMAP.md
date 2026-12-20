# Roadmap

Last updated: 2026-12-20. This roadmap states intended phases and exit criteria; it is not a promise of dates. The [capability map](apps/desktop/src/features/roadmap/RoadmapPage.tsx) in the app mirrors the current status; see [FEATURES.md](FEATURES.md) for the feature inventory.

## Current position: 0.1 alpha

Delivered in this working tree: Phase 0 research/architecture documents; Phase 1 shell, theming, local storage, routing, tests; Phase 2 connection profiles + Rust PKCE/auth/keychain implementation (not live-verified); Phase 3 MCP Playground + Trace Inspector + Collections + Settings + capability map; Rust MCP transports (modern+legacy) with mock/fixture tests; Playwright functional + axe E2E; Tauri debug binary build. **Added 2026-12-19:** Copilot Retrieval Inspector (offline synthetic demo + desktop Graph v1.0 client wired, mock-tested, **not live-verified**), plus single-resource profile correction and Graph retrieval scopes; **trust-and-truth pass**: Rust-side read-only/approval and local-command confirmation, token audience pinning, stronger redaction, versioned storage and trace retention, sanitized diagnostics, mock MCP fault server, dependency audits/SBOM in CI; **final design pass:** stock Fluent 2 themes, ledger-style evidence layout, responsive Playwright/axe coverage. **Enhanced 2026-12-20:** Retrieval Inspector A/B comparison via Graph `$batch` (Rust client supports 1–20 items; comparison UI sends two), opt-in beta thumbnails/page numbers, measured latency plus response-reported usage only, sanitized Markdown/JSON report export, and retrieval trace recording; all locally/mock-verified, still not live-verified. **Added 2026-12-20:** Work IQ Explorer (`#/workiq`) for guarded ask conversations, retrieve strategy/capability presets with a source/citation explorer, and search_paths → get_schema discovery; conversation history is local; live path is mocked-IPC only. **Also added 2026-12-20:** Copilot Chat API playground (`#/chat`) for the Graph-hosted beta Chat API: conversation create, multi-turn chat, chatOverStream conversation snapshots, attribution rendering, seven-scope gating and chat traces; demo and mocked-IPC only, not live-verified. **Also added 2026-12-20:** Work IQ REST Chat (`#/workiq-rest`) with production `/rest` and preview `/rest/beta` routes, conversation create, sync chat and SSE chatOverStream snapshots under delegated `WorkIQAgent.Ask`; the Work IQ page also has a local A2A agent-card reader (no A2A messaging). Demo and mocked-IPC only, not live-verified. **Added later 2026-12-20:** Graph Explorer (`#/graph`) delegated v1.0/beta request builder with paging/delta links, `$batch`, throttling headers, permission hints and opt-in retry for throttled GET only; A2A Playground (`#/a2a`) with 1.0/0.3 send, streaming send, get, cancel, task timeline and replies to paused tasks; Compare surfaces (`#/compare`) and Protocol contracts (`#/protocol-contracts`); evaluation panel, saved trace views, CLI runs, Postman/.http interchange, MCP resources/prompts/tasks/protocol log, elicitation and server metadata. Demo and mocked desktop paths only; not live-verified.

**Blocked:** live tenant verification and all live-tenant-dependent assertions. **Not delivered:** release signing/packaging, Windows/Linux verification. Most protocol surfaces are wired only against synthetic fixtures or mocked IPC; no live success path has been verified (the only live Retrieval probe returned HTTP 403 licensing refused).

## Phase 0 — Research & architecture (documented; review pending)

**Goal:** know what Microsoft actually documents, where official sources conflict, what is feasible and what is unknown; make decisions visible.

Deliverables: API capability matrix, limitations/conflicts, authentication, licensing/cost, competitive analysis, feasibility, architecture, UX spec, threat model, ADRs 0001–0007, roadmap, feature inventory.

**Exit criteria (met with caveat):** sourced docs exist; architecture decisions accepted for alpha; one real tenant request would normally be needed to retire assumptions but is blocked.

## Phase 1 — Application foundation (alpha delivered)

**Goal:** a navigable, themed, accessible workbench shell with local persistence and error handling.

Delivered: React 19 + Fluent v9 + Vite; sidebar/topbar/command palette; hash routes; dark/light/system themes; resizable workspace and persisted layout; error boundary; skip link; local library store; Vitest setup; Playwright + axe setup; CI workflow source.

**Exit criteria:** typecheck/lint/build pass; core unit tests pass; E2E covers navigation/theme; axe finds no violations on principal pages in both themes. Met.

## Phase 2 — Authentication & connections (backend + UI implemented; live blocked)

**Goal:** safe Entra ID sign-in and profile management without client secrets or token exposure.

Delivered: profile CRUD/validation; scope picker with warnings; system-browser PKCE (S256), state/nonce/loopback; token exchange/refresh; OS keychain refresh storage; sanitized AuthStatus; sign-out/delete; scope capability heuristics; browser-preview guard; CLI detection hook.

**Exit criteria:** unit/mocked tests + UI; **live sign-in, refresh, consent and keychain round-trip not performed** (no tenant). Therefore Phase 2 is partial, not complete. Next: live verification, CAE/claims challenges, packaged keychain tests, Windows/Linux validation.

## Phase 3 — MCP Playground, traces, collections (0.1 alpha delivered)

**Goal:** inspect MCP tools, safely execute them, inspect structured results, retain sanitized local evidence.

Delivered: synthetic 12-tool demo catalog with labelled fixtures; real desktop Streamable HTTP + stdio transports (modern 2026-07-28 / legacy 2025-11-25 fallback) with mock/fixture tests; JSON Schema subset form + JSON editor; bounded validator; read-only default; write-like/unclassified per-call approval; backend enforcement; cancellation; no auto retries; structured retrieval/answer rendering; sanitized Trace Inspector (search/filter/export/delete); Collections (save/load/copy/import/export); live-tenant warnings; capability map.

**Exit criteria:** all functional Playwright tests and axe scans pass; the current full Rust suite (89 passing tests, one ignored live Graph probe) passes; Tauri debug binary builds. **Live Work IQ MCP** not exercised → alpha, not verified.

## Phase 4 — Work IQ intelligence workflows (partially delivered)

**Delivered 2026-12-19 — Copilot Retrieval Inspector (live-unverified):** dedicated page with offline synthetic fixtures; query/data-source/max-results/resource-metadata/KQL-filter/connector-ID fields; hit cards with extract text, cosine similarity (missing scores shown as absent), sensitivity label display name and requested metadata; raw JSON/copy; Graph-profile scope gating; Rust fixed-endpoint Graph client with all-required scopes, validation, bounded response/error bodies, timeout, no redirects/retries, sanitized error mapping. Tested with Rust unit + in-process mock HTTP tests and Playwright synthetic + mocked-IPC tests. The only live Graph call returned **HTTP 403 licensing refused**; the successful live path remains unverified.

**Enhanced 2026-12-20 — comparison, batch, beta evidence, reports, traces (live-unverified):** A/B queries share one request form; results are matched by normalized `webUrl` (title/extract fallback) with rank movement and score deltas. Desktop comparison sends both subrequests in one Graph JSON `$batch` (`copilot_retrieval_batch_run`); Rust validates 1–20 subrequests, checks the union of required scopes, keeps per-item statuses/request IDs, and sends no bearer token to the webview. Opt-in Graph beta adds `includeThumbnails`, hit-level safe PNG/JPEG/WebP/GIF thumbnails (accepting documented `mediaType` or example `mimeType`) and extract page numbers. Each run shows measured latency (whole-batch latency only for `$batch`; Graph exposes no per-query time), and cost/usage only when the response actually reports it; absent fields are not estimated. Sanitized Markdown/JSON reports export hits, comparison and evidence; every run records a sanitized Graph/retrieval trace. All new paths are synthetic or mock-verified only.

**Delivered 2026-12-20 — Work IQ Explorer (live-unverified):** dedicated `#/workiq` page reuses the MCP connection dialog, session transport and policy. **Ask** parses the documented JSON answer, passes a returned `conversationId` on follow-ups, applies read-only plus one-time approval to the review-required `ask` tool, renders via the constrained safe Markdown subset, records a trace per call and auto-saves transcripts to the local `workiq_conversations` collection with load/delete. **Retrieve** adds grounding/copilot strategies, capability allow-list, presets, agent-ID conflict validation, source/citation cards (scores only when returned), copy-citation and raw result. **Discover** runs `search_paths`, lists operations, and requests `get_schema` only for `fetch`/`create`/`update`. The bundle is labelled synthetic or live; connection modes never share conversation IDs. Existing live path is exercised through a mocked Tauri boundary only.

**Delivered 2026-12-20 — Copilot Chat API playground (Graph beta preview; live-unverified):** dedicated `#/chat` page for the **Graph-hosted** Copilot Chat API — not Work IQ REST chat and not MCP `ask`. The synthetic demo and mocked desktop path implement POST `/beta/copilot/conversations` (create `{}`), `POST /beta/copilot/conversations/{id}/chat`, and `…/chatOverStream` (SSE conversation snapshots read to completion, not token deltas). Request fields: message.text, required locationHint.timeZone, optional contextualResources.files[].uri and per-turn webContext.isWebEnabled. Responses parse conversation state, turn count, messages, structured attributions, sensitivity labels and adaptive-card counts. Live mode selects only complete Graph profiles and gates on all seven current delegated permissions (no `CopilotChat.Read`); chat traces use protocol/surface `chat`; warning, error details, raw response and request preview are visible. Rust client has a 90 s timeout, 16 MB cap, fixed beta endpoints, no retries and token never crosses IPC. No live tenant call was made; no saved chats, incremental streaming, adaptive-card rendering or image-attribution rendering.

Still planned:
- Work IQ live verification harness and fixtures captured with consent (no secrets).

**Exit criteria:** tenant-verified docs/contracts, UI flows with real calls, no false claims. Phase 4 is **not complete**: the Retrieval Inspector (including comparison, beta evidence, reports and traces), Work IQ Explorer and Copilot Chat API preview exist locally but are not live-verified.

## Phase 5 — More protocol coverage (0.2 beta; Graph, A2A, REST and MCP fast-follows added)

**Delivered 2026-12-20 — Work IQ REST Chat (live-unverified):** `#/workiq-rest` implements POST conversations (`{}`), `/chat` and `/chatOverStream` conversation snapshots on the fixed production `/rest` or preview `/rest/beta` prefix, gated by a complete Work IQ profile with delegated `WorkIQAgent.Ask` (WorkIQ.Read alone is blocked). Body validation covers message, required IANA locationHint.timeZone, optional additionalContext lines, https file URIs and per-turn web grounding. Rust adds a 90 s bounded client, 16 MB/64 KB caps, typed error mapping and no retries; demo and mocked desktop paths are tested. SSE is read to completion as snapshots, not token deltas. Work IQ Explorer also includes a local A2A agent-card reader for 1.0 (`supportedInterfaces`) and 0.3 (`url`) shapes; it does not fetch cards or send A2A messages.

**Added 2026-12-20 — Graph Explorer (live-unverified):** `#/graph` is a delegated request builder for `graph.microsoft.com` v1.0 and beta: method/URL/body, optional ConsistencyLevel header, response status/headers/JSON/copy/download, paging and delta links, `$batch` row table, throttling diagnostics, path-based permission hints and a deliberate opt-in retry for throttled GET only (up to twice). Non-GET calls go through the existing approval path. Synthetic demo by default. No Graph SDK snippets or metadata browser beyond the raw document; permission hints cover common paths only; no live tenant verification.

**Added 2026-12-20 — A2A Playground (live-unverified):** `#/a2a` sends JSON-RPC 2.0 with `A2A-Version` 1.0 (`SendMessage`, `SendStreamingMessage`, `GetTask`, `CancelTask`) or the 0.3 method names (default when the header is absent). It shows a task/artifact/status event timeline, sends replies to paused tasks, fetches and reads the agent card, and offers A2A discovery steps. Synthetic demo and mocked desktop IPC only. No task subscription/resubscribe, push notification configuration, live agent verification or general REST request builder.

**Also delivered:** collection folders, tags, favourites, environments and duplicate; sanitized Postman v2.1 and `.http` interchange; saved trace views; a CLI export runner (`pnpm workiq`) with JSON/JUnit output and exit codes; MCP resources/prompts/tasks tools via a server dialog, protocol log, server metadata view, server-initiated `input_required` elicitation questions and OAuth metadata discovery; compare surfaces and the protocol contracts guide (see Phase 6).

**Exit criteria:** protocol-specific tests + mock servers; live verification on a consenting tenant for each surface; gauntlet of docs vs actual.

## Phase 6 — Diagnostics & evaluation (0.3, core metrics seeded)

Delivered: pure TS evaluation metric helpers + tests (P@K, R@K, MRR@K, nDCG@K, citation precision/recall, error rate, aggregates, cost only from supplied usage); a retrieval evaluation panel (JSONL dataset, baseline comparison, repeated cases for source stability, source diff and export, paced to 200 requests/hour, stops on throttled answers); CLI runs (`pnpm workiq`) with saved tool definitions, change failure, data rows, JSON/JUnit output and exit codes; saved trace views and a sortable latency table; compare surfaces (`#/compare`) running one question through selected Work IQ MCP ask/retrieve, Work IQ REST chat, A2A message and Graph Retrieval with replies side by side and shared/source-only link comparison; and the protocol contracts guide (`#/protocol-contracts`) with auth resources/scopes, request/response shapes, streaming/state, limits and naming traps for seven surfaces. All synthetic or mocked only, live unverified.

Still planned: security/permission diagnostics and a claim-by-claim access-denied explanation engine; broader latency/error/cost dashboards, per-tool/per-query regression reports and HTML/Markdown reports; an exhaustive docs-versus-actual gauntlet. No live tenant verification yet.

## Phase 7 — Production hardening (1.0, planned)

Cross-platform release builds, signing/notarization, SBOM/dependency scanning, auto-update policy, crash reporting opt-in, database migrations, privacy/retention controls, performance budgets/code splitting, full keyboard/screen-reader audit, stress testing, threat-model review, documentation/legal review, release governance, live tenant certification. **None of these are complete.**

**Started 2026-12-20 — local release preflight:** `pnpm release:preflight` (`scripts/release-preflight.mjs`, [docs/RELEASE.md](docs/RELEASE.md)) checks version alignment across four manifests, license metadata, lockfiles, Tauri bundle icon files, required governance documents, CI test/docs/supply-chain steps and a clean git tree. `--local` shows those static checks without failing on evidence blockers; `--json` is machine-readable. It deliberately reports **BLOCKED** for signed/notarized bundles, Windows/Linux runtime evidence, a `0.1.0` release-notes heading, live tenant verification and a published release. CI audits/SBOM and bundle budget exist, but there is no signed artifact or publishing pipeline and no release has been tagged. Treat this as a preflight checklist, not Phase 7 completion.

**Started 2026-12-20 — opt-in local crash diagnostics:** Settings → Local data has an off-by-default `Save local crash diagnostics` switch. While enabled, React render errors (`ErrorBoundary`), uncaught window errors and unhandled promise rejections are saved into the local `crash_reports` collection, redacted and length-capped (600 message / 6,000 stack chars, newest 10). The Settings section lists saved reports with expandable message/stack, per-report delete and confirmed clear. Nothing is uploaded and no report is sent along with diagnostics copy; capture survives reload but turning it off stops future capture, not existing reports. It cannot catch native/pre-webview crashes, redaction is pattern-based, and it is not remote crash reporting.

**Started 2026-12-20 — Privacy & local data center:** `#/privacy` inventories nine local data areas (profiles, traces, saved requests, Work IQ conversations, local crash diagnostics, approval log, catalog snapshots, saved trace views, variables), reading current counts from the stores. It explains the local-only storage location and the explicit outbound actions (sign-in, user-initiated API calls, opened links) with a no-default-telemetry statement. It can copy/download a counts-only privacy inventory (schema version 1; no names/messages/arguments/tokens) and offers confirmed clear actions for traces, saved requests, conversations, crash reports, approval log, catalog snapshots and saved views; profiles and variables link to their editors. Trace-retention text reflects the Settings setting. This is a local convenience, not a privacy impact assessment or tenant audit; clearing local data does not revoke Entra consent.

## Cross-phase definition of done

A feature is "available" only when implementation exists, automated tests pass, limitations are documented, UI labels unverified/live status honestly and no secret or claim is fabricated. Tenant-dependent work additionally requires verified tenant evidence; if it cannot be obtained, the limitation stays explicit.

## Non-goals for 0.1 alpha

Agent authoring/deployment (use Microsoft 365 Agents Toolkit/wiqd), tenant administration (consent, billing, policy changes), being a general HTTP client, replacing MCP Inspector/Postman/Graph Explorer, or claiming production readiness. See [FEATURES.md](FEATURES.md) for the exact inventory.
