# Roadmap

Last updated: 2026-12-20. This roadmap outlines project phases and exit criteria without promising release dates. The in-app [capability map](apps/desktop/src/features/roadmap/RoadmapPage.tsx) mirrors these statuses, and [FEATURES.md](FEATURES.md) lists each feature in detail.

## Current position: 0.1 alpha

The working tree includes a locally tested desktop and browser-preview workbench across 16 routes:

- **Foundation and safety:** React 19 + Fluent UI v9 shell, stock Fluent 2 themes, Rust-owned read-only mode and native approval dialogs, token audience pinning, credential redaction, versioned local SQLite storage, and static docs/claims/privacy gates.
- **Protocol workbenches:** MCP Playground (Streamable HTTP and stdio, modern `2026-07-28` and legacy `2025-11-25`, resources/prompts/tasks/elicitation/wire log), Work IQ Explorer (`ask`, `retrieve`, discovery, Listen), Copilot Retrieval Inspector (v1.0/beta, A/B `$batch` comparison, reports), Copilot Chat API preview, Work IQ REST Chat, Graph Explorer, and A2A Playground.
- **Analysis and tooling:** Trace Inspector (health overview, per-tool regression reports, comparison, OTLP export), Collections (folders, Postman/`.http` interchange), CLI runner (`pnpm workiq`), Compare Surfaces, Protocol Contracts, Permission Inspector, Privacy Center, opt-in local crash diagnostics, and release preflight.

**What is blocked or not delivered:** live Microsoft 365 tenant verification is blocked (the only live Retrieval probe returned HTTP 403 due to missing Copilot licensing). Code signing, notarization, packaged installers, and Windows/Linux runtime verification are not done.

## Phase 0: Research and architecture (documented; live review pending)

**Goal:** document what Microsoft officially publishes, surface conflicts between official docs, assess technical feasibility, and record key design decisions.

**Delivered:** API capability matrix, limitations and conflicts, authentication guide, licensing and cost notes, competitive analysis, feasibility review, architecture doc, UX spec, threat model, ADRs 0001–0008, roadmap, and feature inventory.

**Exit criteria:** sourced documentation and accepted alpha ADRs are complete. Retiring remaining protocol assumptions requires live tenant verification, which is currently blocked.

## Phase 1: Application foundation (delivered)

**Goal:** build a navigable, themed, accessible workbench shell with local persistence and error handling.

**Delivered:** React 19, Fluent UI v9, and Vite app shell; sidebar, topbar, and command palette; hash routing; Light, Dark, and Follow system themes; resizable workspace with persisted layouts; error boundary; skip link; local storage layer; Vitest, Playwright, and axe test suites; and CI workflow.

**Exit criteria:** typecheck, lint, build, core unit tests, E2E navigation/theme tests, and route-wide axe checks pass. Complete.

## Phase 2: Authentication and connections (implemented; live blocked)

**Goal:** support Entra ID sign-in and profile management without client secrets or token exposure in the webview.

**Delivered:** profile CRUD and validation, single-resource scope picker with warnings, Rust PKCE S256 with system browser and loopback callback, state/nonce/issuer validation, token exchange and refresh, OS keychain refresh storage, sanitized `AuthStatus` IPC, sign-out and delete cleanup, Conditional Access claims challenge handling, browser-preview guard, and local `workiq` CLI detection.

**Exit criteria:** unit and mocked tests pass, but live sign-in, token refresh, admin consent, and cross-platform keychain round trips are not verified. Phase 2 remains partial until live verification completes.

## Phase 3: MCP Playground, traces, and collections (0.1 alpha delivered)

**Goal:** inspect MCP tools, run them safely under read-only and approval controls, view structured results, and keep sanitized local traces.

**Delivered:** 12-tool synthetic demo catalog, desktop Streamable HTTP and stdio transports (modern `2026-07-28` and legacy `2025-11-25`) with mock and fixture tests, schema-aware form and raw JSON editor, bounded validator, Rust-enforced read-only and per-call approval, cancellation, no auto-retries, structured result viewers, sanitized Trace Inspector, Collections, and capability map.

**Exit criteria:** Playwright functional and axe suites, Rust tests, and Tauri debug binary build pass. Live Work IQ MCP calls remain unverified.

## Phase 4: Work IQ intelligence workflows (partially delivered)

**Goal:** provide purpose-built workflows for Copilot Retrieval, Work IQ Explorer, and Copilot Chat API preview.

**Delivered (synthetic and mocked-IPC verified only):**

- **Copilot Retrieval Inspector (`#/retrieval`):** direct Graph v1.0 and opt-in beta client with A/B comparison via Graph `$batch` (1–20 items in Rust), beta thumbnails and page numbers, measured latency, API-reported usage only, Markdown/JSON report export, and Graph retrieval traces.
- **Work IQ Explorer (`#/workiq`):** `ask` conversations with local transcript history and approval gating, `retrieve` presets and numbered citation cards, `search_paths` to `get_schema` discovery, and Listen transcript streaming.
- **Copilot Chat API preview (`#/chat`):** Graph beta conversation creation, `/chat` and `/chatOverStream` SSE snapshots streamed as they arrive, seven-scope gating, attributions, sensitivity labels, and chat traces.
- **Manual live-verification runbook:** [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md) defines 16 redacted tenant checks (`LV-01` through `LV-16`), and `scripts/verify-live-record.mjs` validates recorded evidence files without contacting Microsoft.

**Still planned:** running the live verification runbook against a consenting, licensed tenant and capturing redacted fixtures.

**Exit criteria:** tenant-verified contracts and live UI flows. Phase 4 stays partial until live evidence exists.

## Phase 5: Expanded protocol coverage (0.2 beta; locally implemented)

**Goal:** cover adjacent Work IQ and Microsoft Graph protocol surfaces alongside collection interchange and CLI workflows.

**Delivered (synthetic and mocked-IPC verified only):**

- **Work IQ REST Chat (`#/workiq-rest`):** production `/rest` and preview `/rest/beta` chat with `WorkIQAgent.Ask` gating, `additionalContext`, SSE snapshots, and `protocol: rest` traces.
- **Graph Explorer (`#/graph`):** delegated `graph.microsoft.com` v1.0 and beta builder with approval for non-GET calls, paging/delta links, `$batch` tables, throttling hints, opt-in throttled-GET retries, and Copilot presets/SDK snippets.
- **A2A Playground (`#/a2a`):** A2A 1.0 and 0.3 JSON-RPC send, streaming, get, cancel, task timelines, replies to paused tasks, agent-card fetch, JWS verification, and discovery.
- **MCP extensions and interchange:** resources, prompts, tasks, wire log, server metadata, elicitation, OAuth metadata discovery, collection folders/tags/favorites, Postman/`.http` interchange, and the `pnpm workiq` CLI runner.

**Exit criteria:** protocol-specific mock tests pass; live verification on a consenting tenant is still required for each surface.

## Phase 6: Diagnostics and evaluation (0.3; core implemented)

**Goal:** measure retrieval quality, compare surfaces, inspect permissions, and spot latency or error regressions locally.

**Delivered (synthetic and mocked only):**

- **Retrieval evaluation:** core metrics (`P@K`, `R@K`, `MRR@K`, `nDCG@K`, citation precision/recall), JSONL dataset runner, baseline comparisons, and CLI reporting.
- **Compare and contracts:** `#/compare` side-by-side output comparison and `#/protocol-contracts` static contract matrix across seven surfaces.
- **Permission inspector (`#/permissions`):** eight scope rules, missing-scope alternatives, sanitized JSON export, and local AADSTS/401/403/licence error explainer.
- **Trace health and regression reports:** filtered trace overview (success/error rates, p50/p95, failure layers, by-surface table) and per-tool earlier-vs-later regression reports exported as Markdown, JSON, or script-free HTML.
- **Claims gauntlet:** [docs/CLAIMS.md](docs/CLAIMS.md) and `scripts/gate-claims.mjs` verify route inventories, capability counts, and evidence paths.

**Still planned:** time-series latency/error/cost dashboards, configurable baseline windows, and deeper claim-by-claim access-denied diagnostics.

## Phase 7: Production hardening (1.0; started, not complete)

**Goal:** prepare signed, audited, cross-platform builds suitable for general distribution.

**Started (local groundwork only):**

- **Release preflight:** `pnpm release:preflight` and [docs/RELEASE.md](docs/RELEASE.md) verify manifest versions, licences, lockfiles, icons, docs, CI gates, and clean git status while explicitly blocking on signing, cross-platform evidence, release notes, and live tenant checks.
- **Privacy and local crash diagnostics:** `#/privacy` inventories nine local data stores with confirmed clear actions, `pnpm gate:privacy` guards against webview egress and analytics dependencies, and Settings offers opt-in local crash capture (newest 10 redacted reports, never uploaded).
- **Automated accessibility sweep:** `tests/e2e/accessibility-audit.spec.ts` runs axe across all 16 routes in dark and light themes and verifies H1, landmark, skip-link, and route-announcement behavior. Manual screen-reader, zoom, and forced-colors audits remain open ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- **Update policy:** [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md) establishes a manual-only update model and lists security requirements before any auto-updater may be added.
- **Stress smoke:** [docs/STRESS.md](docs/STRESS.md) covers 6,000-trace reports, 3,000-doc storage pruning, and 500-trace UI rendering. Sustained soak tests, heap profiles, and SQLite write stress remain untested.
- **Security and legal checklists:** [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) (T1–T22, internal review 2026-12-20) and [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md) document open items awaiting independent security and legal counsel review.

**Still not complete:** code signing and notarization, Windows/Linux build and runtime verification, full bundle splitting, independent security and legal audits, and live tenant certification.

## Cross-phase definition of done

A feature is marked available only when the implementation exists, automated tests pass, limitations are documented, UI labels distinguish synthetic from live paths, and no secret or claim is fabricated. Tenant-dependent features also require redacted live evidence.

## Non-goals for 0.1 alpha

Work IQ Studio does not aim to author or deploy agents (use Microsoft 365 Agents Toolkit or `wiqd`), perform tenant administration (consent, billing, or policy changes), replace general HTTP clients like Postman or Graph Explorer, or claim production readiness.
