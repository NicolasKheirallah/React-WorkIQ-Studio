# Roadmap

Last updated: 2026-12-20. This roadmap states intended phases and exit criteria; it is not a promise of dates. The [capability map](apps/desktop/src/features/roadmap/RoadmapPage.tsx) in the app mirrors the current status; see [FEATURES.md](FEATURES.md) for the feature inventory.

## Current position: 0.1 alpha

Delivered in this working tree: Phase 0 research/architecture documents; Phase 1 shell, theming, local storage, routing, tests; Phase 2 connection profiles + Rust PKCE/auth/keychain implementation (not live-verified); Phase 3 MCP Playground + Trace Inspector + Collections + Settings + capability map; Rust MCP transports (modern+legacy) with mock/fixture tests; Playwright functional + axe E2E; Tauri debug binary build. **Added 2026-12-19:** Copilot Retrieval Inspector (offline synthetic demo + desktop Graph v1.0 client wired, mock-tested, **not live-verified**), plus single-resource profile correction and Graph retrieval scopes; **trust-and-truth pass**: Rust-side read-only/approval and local-command confirmation, token audience pinning, stronger redaction, versioned storage and trace retention, sanitized diagnostics, mock MCP fault server, dependency audits/SBOM in CI; **final design pass:** stock Fluent 2 themes, ledger-style evidence layout, responsive Playwright/axe coverage. **Enhanced 2026-12-20:** Retrieval Inspector A/B comparison via Graph `$batch` (Rust client supports 1–20 items; comparison UI sends two), opt-in beta thumbnails/page numbers, measured latency plus response-reported usage only, sanitized Markdown/JSON report export, and retrieval trace recording; all locally/mock-verified, still not live-verified. **Added 2026-12-20:** Work IQ Explorer (`#/workiq`) for guarded ask conversations, retrieve strategy/capability presets with a source/citation explorer, and search_paths → get_schema discovery; conversation history is local; live path is mocked-IPC only. **Also added 2026-12-20:** Copilot Chat API playground (`#/chat`) for the Graph-hosted beta Chat API: conversation create, multi-turn chat, chatOverStream conversation snapshots, attribution rendering, seven-scope gating and chat traces; demo and mocked-IPC only, not live-verified. **Also added 2026-12-20:** Work IQ REST Chat (`#/workiq-rest`) with production `/rest` and preview `/rest/beta` routes, conversation create, sync chat and SSE chatOverStream snapshots under delegated `WorkIQAgent.Ask`; the Work IQ page also has a local A2A agent-card reader (no A2A messaging). Demo and mocked-IPC only, not live-verified.

**Blocked:** live tenant verification and all live-tenant-dependent assertions. **Not delivered:** Graph Explorer, A2A messaging/task playground, release signing/packaging, Windows/Linux verification. The Retrieval Inspector, Work IQ Explorer, Copilot Chat API playground and Work IQ REST Chat are implemented and mock-tested locally; no live success path has been verified (the only live Retrieval probe returned HTTP 403 licensing refused).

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

**Exit criteria:** all functional Playwright tests and axe scans pass; the current full Rust suite (84 passing tests, one ignored live Graph probe) passes; Tauri debug binary builds. **Live Work IQ MCP** not exercised → alpha, not verified.

## Phase 4 — Work IQ intelligence workflows (partially delivered)

**Delivered 2026-12-19 — Copilot Retrieval Inspector (live-unverified):** dedicated page with offline synthetic fixtures; query/data-source/max-results/resource-metadata/KQL-filter/connector-ID fields; hit cards with extract text, cosine similarity (missing scores shown as absent), sensitivity label display name and requested metadata; raw JSON/copy; Graph-profile scope gating; Rust fixed-endpoint Graph client with all-required scopes, validation, bounded response/error bodies, timeout, no redirects/retries, sanitized error mapping. Tested with Rust unit + in-process mock HTTP tests and Playwright synthetic + mocked-IPC tests. The only live Graph call returned **HTTP 403 licensing refused**; the successful live path remains unverified.

**Enhanced 2026-12-20 — comparison, batch, beta evidence, reports, traces (live-unverified):** A/B queries share one request form; results are matched by normalized `webUrl` (title/extract fallback) with rank movement and score deltas. Desktop comparison sends both subrequests in one Graph JSON `$batch` (`copilot_retrieval_batch_run`); Rust validates 1–20 subrequests, checks the union of required scopes, keeps per-item statuses/request IDs, and sends no bearer token to the webview. Opt-in Graph beta adds `includeThumbnails`, hit-level safe PNG/JPEG/WebP/GIF thumbnails (accepting documented `mediaType` or example `mimeType`) and extract page numbers. Each run shows measured latency (whole-batch latency only for `$batch`; Graph exposes no per-query time), and cost/usage only when the response actually reports it; absent fields are not estimated. Sanitized Markdown/JSON reports export hits, comparison and evidence; every run records a sanitized Graph/retrieval trace. All new paths are synthetic or mock-verified only.

**Delivered 2026-12-20 — Work IQ Explorer (live-unverified):** dedicated `#/workiq` page reuses the MCP connection dialog, session transport and policy. **Ask** parses the documented JSON answer, passes a returned `conversationId` on follow-ups, applies read-only plus one-time approval to the review-required `ask` tool, renders via the constrained safe Markdown subset, records a trace per call and auto-saves transcripts to the local `workiq_conversations` collection with load/delete. **Retrieve** adds grounding/copilot strategies, capability allow-list, presets, agent-ID conflict validation, source/citation cards (scores only when returned), copy-citation and raw result. **Discover** runs `search_paths`, lists operations, and requests `get_schema` only for `fetch`/`create`/`update`. The bundle is labelled synthetic or live; connection modes never share conversation IDs. Existing live path is exercised through a mocked Tauri boundary only.

**Delivered 2026-12-20 — Copilot Chat API playground (Graph beta preview; live-unverified):** dedicated `#/chat` page for the **Graph-hosted** Copilot Chat API — not Work IQ REST chat and not MCP `ask`. The synthetic demo and mocked desktop path implement POST `/beta/copilot/conversations` (create `{}`), `POST /beta/copilot/conversations/{id}/chat`, and `…/chatOverStream` (SSE conversation snapshots read to completion, not token deltas). Request fields: message.text, required locationHint.timeZone, optional contextualResources.files[].uri and per-turn webContext.isWebEnabled. Responses parse conversation state, turn count, messages, structured attributions, sensitivity labels and adaptive-card counts. Live mode selects only complete Graph profiles and gates on all seven current delegated permissions (no `CopilotChat.Read`); chat traces use protocol/surface `chat`; warning, error details, raw response and request preview are visible. Rust client has a 90 s timeout, 16 MB cap, fixed beta endpoints, no retries and token never crosses IPC. No live tenant call was made; no saved chats, incremental streaming, adaptive-card rendering or image-attribution rendering.

Still planned:
- Work IQ live verification harness and fixtures captured with consent (no secrets).

**Exit criteria:** tenant-verified docs/contracts, UI flows with real calls, no false claims. Phase 4 is **not complete**: the Retrieval Inspector (including comparison, beta evidence, reports and traces), Work IQ Explorer and Copilot Chat API preview exist locally but are not live-verified.

## Phase 5 — More protocol coverage (0.2 beta; REST chat and local A2A card reader added)

**Delivered 2026-12-20 — Work IQ REST Chat (live-unverified):** `#/workiq-rest` implements POST conversations (`{}`), `/chat` and `/chatOverStream` conversation snapshots on the fixed production `/rest` or preview `/rest/beta` prefix, gated by a complete Work IQ profile with delegated `WorkIQAgent.Ask` (WorkIQ.Read alone is blocked). Body validation covers message, required IANA locationHint.timeZone, optional additionalContext lines, https file URIs and per-turn web grounding. Rust adds a 90 s bounded client, 16 MB/64 KB caps, typed error mapping and no retries; demo and mocked desktop paths are tested. SSE is read to completion as snapshots, not token deltas. Work IQ Explorer also includes a local A2A agent-card reader for 1.0 (`supportedInterfaces`) and 0.3 (`url`) shapes; it does not fetch cards or send A2A messages.

- A2A playground: agent card viewer, v1.0/v0.3 method selector, task monitor, cancel/subscribe, paused task interaction; preview clearly flagged.
- Graph Explorer: delegated requests, paging/delta, batch, throttling diagnostics, permission guidance, code snippets, export.
- Collections evolution: folders, tags, environments, duplicate; local import/export remains sanitized.
- Further MCP capabilities re-evaluated (resources/prompts, tasks, elicitation, list-changed) with safety gates.
**Exit criteria:** protocol-specific tests + mock servers; live verification on a consenting tenant for each surface; gauntlet of docs vs actual.

## Phase 6 — Diagnostics & evaluation (0.3, core metrics seeded)

Delivered: pure TS evaluation metric helpers + tests (P@K, R@K, MRR@K, nDCG@K, citation precision/recall, error rate, aggregates, cost only from supplied usage).

Planned: dataset editor/import; batch runs; baseline and diff reports; latency/error/cost dashboard using supplied usage only; per-tool/per-query regressions; export HTML/Markdown; trace comparison; protocol comparison views with semantics warnings; security/permission diagnostics and explanation engine; trace search improvements. **No UI or batch runner exists yet.**

## Phase 7 — Production hardening (1.0, planned)

Cross-platform release builds, signing/notarization, SBOM/dependency scanning, auto-update policy, crash reporting opt-in, database migrations, privacy/retention controls, performance budgets/code splitting, full keyboard/screen-reader audit, stress testing, threat-model review, documentation/legal review, release governance, live tenant certification. **None of these are complete.**

## Cross-phase definition of done

A feature is "available" only when implementation exists, automated tests pass, limitations are documented, UI labels unverified/live status honestly and no secret or claim is fabricated. Tenant-dependent work additionally requires verified tenant evidence; if it cannot be obtained, the limitation stays explicit.

## Non-goals for 0.1 alpha

Agent authoring/deployment (use Microsoft 365 Agents Toolkit/wiqd), tenant administration (consent, billing, policy changes), being a general HTTP client, replacing MCP Inspector/Postman/Graph Explorer, or claiming production readiness. See [FEATURES.md](FEATURES.md) for the exact inventory.
