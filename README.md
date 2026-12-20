# Work IQ Studio

Work IQ Studio is an open-source, local-first desktop workbench for exploring Microsoft Work IQ, MCP, Microsoft 365 Copilot APIs, A2A, and Microsoft Graph.

> **0.1 alpha status.** This repository contains a locally tested workbench with connection profiles, traces, collections, settings, Work IQ Explorer, Retrieval Inspector, Copilot Chat, Work IQ REST, Graph Explorer, A2A, comparison, and diagnostics views. It is **not production-ready**. Live Work IQ, Copilot, and Graph flows are implemented and tested against mocks, not verified against a live Microsoft 365 tenant. Code signing and distribution installers are pending.
>
> Work IQ Studio is an independent open-source project. It is not affiliated with or endorsed by Microsoft. Microsoft, Microsoft 365, Copilot, and Work IQ are trademarks of the Microsoft group of companies.

## Quick start

You need Node.js 22 or newer, pnpm 12.29 (pinned in `package.json`), Rust stable with Cargo, and the platform prerequisites for [Tauri 2](https://v2.tauri.app/start/prerequisites/).

### Browser preview (offline demo)

Run the web UI with synthetic fixtures and no external network access:

```bash
pnpm install
pnpm dev          # http://127.0.0.1:1420
```

### Desktop app (real transports and sign-in)

Run the full Tauri desktop app (requires Rust):

```bash
pnpm tauri dev
```

To link a local debug binary without packaging installers:

```bash
pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle
```

To build and preview the static web bundle:

```bash
pnpm build
pnpm preview      # http://127.0.0.1:4173
```

The browser preview always runs in offline demo mode. Real HTTP/stdio MCP transports and Microsoft Entra sign-in require the desktop runtime. Live connection profiles require your own Entra public-client app registration, admin-consented delegated scopes, and tenant billing or enablement. See [AUTHENTICATION.md](docs/research/AUTHENTICATION.md) and the in-app Connections guide for setup details.

## Try the offline demo

1. Open **MCP Playground** (`#/mcp`). The synthetic catalog includes 12 Work IQ-shaped tools, with `retrieve` selected and prefilled.
2. Select **Run tool** to inspect source cards, raw JSON, and the client-observed timeline. Each run saves a local trace in **Trace Inspector**.
3. Select `create_entity`. **Review & run** is disabled while **Read-only** mode is on. Turn **Read-only** off in the top bar, choose **Review & run**, inspect the arguments, and select **Approve once and run**. Approval applies to that single call only.
4. Select `ask`. Studio keeps it unclassified even when the server hint claims read-only, so it still requires approval when read-only mode is off.
5. Enter `TRIGGER_ERROR` in the `query` field to see a tool-level error with no automatic retry. Enter `TRIGGER_SLOW` to simulate a 1.5-second call and test **Cancel call**. Both hooks exist only in the local demo.
6. Select **Save**, then open **Collections** to export sanitized JSON or reload the saved request into the Playground (reloading prefills fields without executing).
7. Open **Retrieval Inspector** (`#/retrieval`), enable **Compare with another query**, switch to **Graph beta (preview)** to inspect synthetic thumbnails, export a sanitized Markdown or JSON report, and inspect the resulting trace in **Trace Inspector**.
8. Open **Capability map** (`#/roadmap`) to see what is implemented, partial, planned, or blocked. Press `Ctrl+K` (or `Cmd+K` on macOS) to open the command palette.

## What works today

| Area | Current 0.1 alpha status |
|---|---|
| MCP Playground | Offline 12-tool synthetic catalog plus desktop Streamable HTTP and stdio clients (modern `2026-07-28` probe with `2025-11-25` fallback). Includes schema-aware forms, raw JSON editing, bounded validation, client-observed timelines, cancellation, and no automatic retries. |
| Work IQ Explorer | `#/workiq` route for guarded `ask` conversations (JSON answer parsing, server `conversationId` follow-ups, one-time approval, local transcripts), `retrieve` presets and citation cards, and `search_paths` to `get_schema` discovery. Demo and mocked-IPC tested; live MCP calls are not tenant-verified. |
| Copilot Chat | `#/chat` route for the Graph-hosted Copilot Chat API preview (`/beta/copilot/conversations`). Supports multi-turn `/chat` and `/chatOverStream` SSE snapshots through Rust with all seven documented delegated permissions, attributions, sensitivity labels, and chat traces. Mock-tested only; not live-tenant-verified. |
| Work IQ REST Chat | `#/workiq-rest` route for production `/rest` and preview `/rest/beta` chat. Creates conversations and sends `/chat` or `/chatOverStream` requests with `locationHint.timeZone`, optional `additionalContext`, file URIs, and web grounding under delegated `WorkIQAgent.Ask`. Demo and mocked IPC only; not live-verified. |
| Copilot Retrieval Inspector | `#/retrieval` route for Microsoft Graph Retrieval (`v1.0` or opt-in `beta`). Supports SharePoint, OneDrive, and connectors, KQL filters, A/B query comparison via Graph `$batch`, beta thumbnails and page numbers, measured latency, response-reported usage only, and Markdown/JSON report export. Wired and mock-tested; not live-tenant-verified. |
| Graph Explorer | `#/graph` route for delegated Microsoft Graph `v1.0` and `beta` requests. Handles HTTP methods, JSON bodies, `ConsistencyLevel`, paging and delta links, `$batch` responses, throttling diagnostics, common path permission hints, and opt-in retries for throttled `GET` requests. Non-`GET` calls require approval. Not live-tenant-verified. |
| A2A Playground | `#/a2a` route for A2A v1.0 and v0.3 JSON-RPC. Supports send, stream, get, cancel, task and artifact timelines, replies to paused tasks, agent-card fetch, and discovery. Demo and mocked IPC only; no task subscriptions, push notifications, or live agent verification. |
| Compare and protocol contracts | `#/compare` sends one question across selected surfaces (MCP ask/retrieve, REST chat, A2A, Graph Retrieval) and compares replies and links without judging equivalence. `#/protocol-contracts` documents auth, shapes, streaming, limits, and naming differences across seven surfaces. |
| Permission inspector | `#/permissions` checks one profile's configured scopes against eight surface requirements, names missing alternatives, exports a sanitized local report, and explains AADSTS, 401, 403, and licence error text locally. Scope-derived only; cannot see consent, licences, or server policy. |
| Connections and auth | Profile CRUD and scope picker enforcing one token resource per profile (Work IQ or Microsoft Graph, never mixed). Desktop uses Rust PKCE S256, system browser, loopback callback, OS keychain for refresh tokens, and in-memory access tokens. Live Entra sign-in is not verified. |
| Trace Inspector | Search and filter local traces, inspect timings and policy snapshots, compare traces, export OTLP, view a trace health overview (success/error rates, p50/p95, failure layers, by-surface table), and generate per-tool regression reports (Markdown, JSON, or static HTML). |
| Collections | Save requests with redacted arguments, prefill back into the Playground without auto-running, export sanitized JSON, import with validation, and search or clear items. |
| Privacy and crash diagnostics | `#/privacy` inventories nine local data stores with confirmed clear actions and counts-only export. Opt-in local crash diagnostics (off by default in Settings) save up to 10 redacted render/window error reports locally and never upload them. |
| Safety controls | Read-only mode is on at every launch. Write-like and unclassified tools (including `ask`), leaving read-only mode, and launching local stdio servers require native confirmation dialogs. Tokens are sent only to their issued audience and never enter the webview. |
| Release preflight | `pnpm release:preflight` checks manifest versions, licence metadata, lockfiles, bundle icons, required docs, CI gates, and a clean git tree. Signing, notarization, Windows/Linux verification, live tenant checks, and publication remain blocked. See [docs/RELEASE.md](docs/RELEASE.md). |

**Not built yet:** packaged and signed installers, live tenant verification, and Windows/Linux runtime verification. See [FEATURES.md](FEATURES.md) for the full inventory and [ROADMAP.md](ROADMAP.md) for phase exit criteria.

**Blocked and unverified:** the development environment has no Entra app registration, admin consent, Work IQ enablement, or Copilot Credits billing. A single browser-profile probe through Microsoft Graph Explorer reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` and received HTTP 403 (`Authorization Failed - User does not have valid license`), which the Rust client maps to its typed 403 error. Successful live retrieval, Studio PKCE sign-in and refresh, live MCP calls, era negotiation, packaged keychain storage, and Windows/Linux builds remain unverified. See [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) and [TECHNICAL_FEASIBILITY.md](docs/research/TECHNICAL_FEASIBILITY.md).

## Screenshots

Captured from a production build on 20 December 2026 in Chromium using the offline synthetic demo (reduced motion, 1440×900 desktop and 375×812 mobile). Every result, source, and organization shown is fixture data, not Microsoft 365 content.

![MCP Playground in light theme showing the synthetic retrieve response, source cards and client-observed timeline](docs/images/mcp-playground.png)

*MCP Playground (light theme): synthetic `retrieve` response, three numbered grounding cards, raw JSON toggle, and client-observed timeline.*

![MCP Playground in dark theme showing the synthetic retrieve response and client-observed timeline](docs/images/mcp-playground-dark.png)

*MCP Playground (dark theme): Fluent 2 dark tokens bridged live through `FluentProvider`.*

![Copilot Retrieval Inspector showing synthetic demo grounding results](docs/images/retrieval-inspector.png)

*Copilot Retrieval Inspector: Microsoft Graph Copilot Retrieval (`v1.0` / `beta`) with Fluent segmented controls and synthetic grounding hits.*

![Trace Inspector showing a synthetic demo trace](docs/images/trace-inspector.png)

*Trace Inspector: local sanitized trace with client-observed spans, policy snapshot, and request payload.*

![Graph Explorer showing Copilot and Microsoft Graph request presets](docs/images/graph-explorer.png)

*Graph Explorer: quick-start Copilot and Microsoft Graph presets, method/endpoint builder, and response tabs.*

![Protocol contracts comparing seven Microsoft 365 and Work IQ surfaces](docs/images/protocol-contracts.png)

*Protocol contracts: outcome-based selector and side-by-side auth, request, streaming, and limit comparisons across seven surfaces.*

![Permission inspector showing surface-by-surface delegated scope requirements](docs/images/permission-inspector.png)

*Permission inspector: delegated scope requirements per surface, profile evaluation, and local access-error diagnostics.*

<img src="docs/images/mobile-nav-drawer.png" alt="Mobile layout at 375px wide with Fluent OverlayDrawer open" width="320" />

*Responsive mobile layout (375×812): compact 48px header with a Fluent 2 `OverlayDrawer` organizing all 16 routes.*

Additional captures: [connection profile form](docs/images/connection-profile-form.png) · [Graph retrieval scopes on a Graph profile](docs/images/connection-profile-graph-scopes.png) · [Connections after save](docs/images/connections.png) · [Capability map](docs/images/capability-map-light.png) · [Settings](docs/images/settings-light.png).

## Development checks

Run these checks before opening a pull request:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm format:check
pnpm build
```

Additional validation gates:

- **End-to-end tests:** install Playwright Chromium once (`pnpm exec playwright install chromium`), then run `pnpm gate:e2e`.
- **Rust checks:** `pnpm gate:rust` (runs clippy and Rust unit/fixture/mock tests).
- **Docs, claims, and privacy:** `pnpm gate:docs`, `pnpm gate:claims`, and `pnpm gate:privacy`.
- **All local gates:** `pnpm gate:all`.

CI runs these checks along with dependency audits. Passing local gates does not verify live Microsoft 365 tenant behavior.

## Security and privacy posture

- **Local-first storage:** no default telemetry, upload, or cloud sync. Traces live in local SQLite (desktop) or `localStorage` (browser preview). Exports are explicit and sanitized.
- **Secret isolation:** access tokens stay in Rust memory and refresh tokens live in the OS credential store. No client secret is used, and tokens never enter the webview, logs, traces, collections, or exports.
- **Untrusted server output:** tool descriptions, annotations, results, and links are treated as data, never instructions. Read-only mode and approval dialogs are local UX safeguards, not replacements for least-privilege Entra consent or tenant policy. `WorkIQAgent.Ask` is broad and includes write access available to agents.
- **No silent retries:** Studio does not automatically retry tool calls. The only exception is an opt-in retry for throttled `GET` requests in Graph Explorer (off by default, capped at two retries, visible while waiting). A timeout or cancellation on a write leaves an unknown remote outcome, and the UI warns accordingly.
- **Known limits:** pattern-based redaction can miss opaque secrets, local SQLite is not encrypted at rest, and packaged cross-platform builds are not yet verified. See [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) and [docs/research/API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md).

## Documentation map

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System layout, trust boundaries, runtime flows, modules, data model, and test lanes |
| [FEATURES.md](FEATURES.md) | Detailed feature inventory with implemented, partial, planned, and blocked status |
| [ROADMAP.md](ROADMAP.md) | Project phases, exit criteria, and explicit non-goals |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Setup, build commands, mock MCP server, testing notes, and code map |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Ground rules, workflow, pull requests, CLI runner, and licensing |
| [SECURITY.md](SECURITY.md) | Supported versions, private vulnerability reporting, and scope |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Community standards and enforcement |
| [CHANGELOG.md](CHANGELOG.md) | Chronological changes in the 0.1.0 alpha working tree |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Route inventory, interaction rules, states, and accessibility notes |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Fluent 2 foundations, token roles, typography, and layout rules |
| [docs/CLAIMS.md](docs/CLAIMS.md) | Claims ledger mapping documentation statements to code and test evidence |
| [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | Assets, threats T1–T22, mitigations, and residual risks |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | Automated axe and keyboard coverage plus pending manual screen-reader checks |
| [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md) | Manual 16-check tenant verification runbook and redacted evidence template |
| [docs/RELEASE.md](docs/RELEASE.md) | Release preflight checks and manual release checklist |
| [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md) | Manual-only update policy and prerequisites for future auto-updates |
| [docs/STRESS.md](docs/STRESS.md) | Local stress-smoke bounds and untested scale limits |
| [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md) | Licence checklist and open questions for legal counsel |
| [docs/adr/README.md](docs/adr/README.md) | Architecture Decision Records (0001–0008) |
| [docs/research/API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md) | Work IQ MCP, A2A, REST, and Copilot API endpoints and tools |
| [docs/research/API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) | Known limits, unknowns, and conflicts in official documentation |
| [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md) | Entra delegated scopes, PKCE flow, and token boundaries |
| [docs/research/LICENSING_AND_COST.md](docs/research/LICENSING_AND_COST.md) | Copilot Credits, licensing conflicts, and cost unknowns |
| [docs/research/COMPETITIVE_ANALYSIS.md](docs/research/COMPETITIVE_ANALYSIS.md) | First-party and generic tools, and where Studio fits |
| [docs/research/TECHNICAL_FEASIBILITY.md](docs/research/TECHNICAL_FEASIBILITY.md) | Stack facts, implementation state, and remaining unknowns |

Source quotations and page dates backing the research summaries live in [`docs/research/notes/`](docs/research/notes/).

## License and community

Licensed under Apache-2.0. See [LICENSE](LICENSE). Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](SECURITY.md), and never post secrets or tenant data in public issues. This project grants no rights to Microsoft trademarks or services; your use of Microsoft APIs is governed by your own agreements.
