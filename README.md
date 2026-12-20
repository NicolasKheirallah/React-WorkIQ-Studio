# Work IQ Studio

**An open-source, local-first developer workbench for Microsoft Work IQ, MCP, adjacent Microsoft 365 Copilot APIs and Microsoft Graph.**

> **0.1 alpha — read this first.** This working tree contains a locally tested MCP workbench, connection profiles, traces, collections, settings, Work IQ Explorer, Retrieval Inspector, Copilot Chat, Work IQ REST, Graph Explorer, A2A, comparison and diagnostics surfaces. It is **not production-ready**; most live-facing Work IQ/Copilot/Graph flows are implemented and mocked-IPC tested but **not live-tenant-verified**, and signing/distribution is still pending. Work IQ Studio is an independent open-source project and is **not affiliated with or endorsed by Microsoft**. Microsoft, Microsoft 365, Copilot and Work IQ are trademarks of the Microsoft group of companies.

## What works today

| Area | 0.1 alpha reality |
|---|---|
| **MCP Playground** | Offline synthetic 12-tool Work IQ-shaped catalog; real desktop MCP clients for Streamable HTTP and stdio (modern `2026-07-28` probe, legacy `2025-11-25` fallback); schema-aware form + raw JSON; bounded validation; client-observed timeline; cancellation; no automatic retries. |
| **Work IQ Explorer** | `#/workiq` page for guarded `ask` conversations (documented JSON answer, server `conversationId` follow-ups, one-time approval, locally saved transcripts), `retrieve` presets/strategy/capability allow-list with a numbered source/citation explorer, and `search_paths` → `get_schema` browsing. Reuses the MCP connection dialog and policy; every call records a sanitized trace. Demo and mocked-IPC paths are tested; **live MCP ask/retrieve/discovery is not tenant-verified**. |
| **Copilot Chat** | `#/chat` page for the Graph-hosted **Copilot Chat API preview** (beta only; not Work IQ REST chat or MCP `ask`). Synthetic demo by default; desktop path creates `/beta/copilot/conversations`, sends multi-turn `/chat` or `/chatOverStream` requests through Rust with all seven documented delegated permissions, parses conversation snapshots, attributions and sensitivity labels, and records sanitized chat traces. Preview warning, raw JSON, error details and request preview. **Mock-tested and not live-tenant-verified.** |
| **Work IQ REST Chat** | `#/workiq-rest` page for the Work IQ REST API: fixed production `/rest` or preview `/rest/beta` paths; first send creates a conversation (`POST /conversations`), then `/chat` or `/chatOverStream` (SSE conversation snapshots) with `message`, required `locationHint.timeZone`, optional `additionalContext`, file URIs and web grounding. Requires delegated `WorkIQAgent.Ask` (WorkIQ.Read alone is blocked); records `protocol: rest` traces. Work IQ Explorer also includes a local A2A agent-card reader (no messaging). Demo and mocked desktop IPC only; **not live-verified**. |
| **Graph Explorer** | `#/graph` delegated Microsoft Graph request builder for v1.0/beta: method, URL, body, consistency header, response status/headers/JSON, paging and delta links, `$batch` replies, throttling diagnostics and common path permission hints. Non-GET calls use the approval path; an opt-in retry applies to throttled GET only. Demo is synthetic and live is **not tenant-verified**. |
| **A2A Playground** | `#/a2a` A2A v1.0/v0.3 JSON-RPC workbench: send, stream, get, cancel, task/status/artifact timeline, replies to paused tasks, agent-card fetch and A2A discovery. Synthetic demo and mocked IPC only; **not verified against a live agent**. No task subscription or push notifications. |
| **Compare + protocol contracts** | `#/compare` sends one question through selected surfaces (MCP ask/retrieve, REST chat, A2A, Graph Retrieval) and compares replies and shared/source-only links without judging equivalence. `#/protocol-contracts` compares seven surfaces’ auth, shapes, streaming, state, limits and naming traps, with an outcome chooser. Both are documentation/synthetic work, **not live evidence**. |
| **Permission inspector** | `#/permissions` compares one profile’s configured scopes with eight surface requirements, shows the closest missing alternative and a local, sanitized copy/download report, and explains AADSTS/401/403/licence error text with local rules. The checklist is scope-derived and cannot see consent, licences or server policy; a separate desktop panel shows non-personal claims of a held token. |
| **Release preflight** | `pnpm release:preflight` checks manifest versions, licence metadata, lockfiles, Tauri bundle icons, required docs, CI gates and a clean tree, with `--local`/`--json` modes. It reports signing/notarization, Windows/Linux evidence, a 0.1.0 release-notes heading, live tenant verification and publication as **BLOCKED**. See [docs/RELEASE.md](docs/RELEASE.md). **No release has been published.** |
| **Local crash diagnostics (opt-in)** | Off by default in Settings → Local data. When enabled, render errors, window errors and unhandled rejections are saved as redacted, capped local reports (newest 10) that can be reviewed, deleted or cleared. Nothing is uploaded or sent; this does not cover native crashes before the webview starts. |
| **Privacy & local data** | `#/privacy` inventories nine local data areas from live store counts, explains where records live and what can leave the machine, shows the current trace-retention choice, and offers confirmed clear actions plus a counts-only copy/download privacy inventory. No default telemetry; clearing local data never revokes Entra consent. |
| **Copilot Retrieval Inspector** | Synthetic offline demo by default; desktop path calls Microsoft Graph Retrieval (v1.0 or opt-in beta) from Rust with a Graph-resource profile (all required scopes checked). Query, data source (SharePoint / OneDrive / connectors), max results, metadata, KQL filter and connector IDs; hits with extract text, cosine similarity (missing scores shown as absent), sensitivity label display name, metadata and raw JSON. Compare query A and B with rank/score deltas (one Graph `$batch` on desktop), inspect beta thumbnails/page numbers, see measured latency and only response-reported usage, export sanitized Markdown/JSON reports, and open recorded retrieval traces. **The live Graph path is wired and mock-tested but not live-tenant verified.** |
| **Safety** | Read-only on at every launch; write-like and unclassified tools, leaving read-only and starting a local server are confirmed in native dialogs; tokens go only to the API they were issued for; `ask` is review-required even if its server hint claims read-only; secrets stay out of the webview; sanitized traces/exports. |
| **Connections** | Profile CRUD and scope selection; **one token resource per profile** (Work IQ or Microsoft Graph — never mixed, since a token request can only target one audience); choose the Work IQ delegated scopes or the Graph Copilot Retrieval scopes (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`); Rust PKCE S256 + system browser + loopback callback; refresh token in OS keychain; access token only in Rust memory; sanitized session status; optional local Work IQ CLI detection. **Live Entra/tenant flow not verified.** |
| **Trace Inspector** | Search/filter local traces, timing, request/response JSON, policy snapshot, copy/export/delete/clear, comparison, OTLP export, a trace health overview (success/error rate, p50/p95, failure layers, by-surface table) and a collapsible per-tool regression report (earlier vs later halves; Markdown/JSON/HTML). Only client-observed spans are shown; regressions are triage heuristics, not proof and cost is not invented. |
| **Collections** | Save requests with redacted args, load into Playground (prefill only, never auto-run), sanitized export, validated import, search/delete/clear. |
| **Settings / Capability map** | Theme (Follow system / Light / Dark), interface density (Comfortable / Compact), read-only default, persist-response toggle, email redaction, layout reset, clear data; explicit implemented/partial/planned/blocked map. |
| **Browser preview** | Offline demo only; sign-in and live transports are deliberately disabled. |

**Not built yet:** packaged/signed installers; no live tenant success path or Windows/Linux verification has been performed. See [FEATURES.md](FEATURES.md) for the exhaustive inventory and [ROADMAP.md](ROADMAP.md) for phases.

**Blocked / unverified:** the development environment had no Entra app registration, admin consent, Work IQ enablement or Copilot Credits billing. A limited live probe from a signed-in browser profile (through Microsoft Graph Explorer, not a Studio PKCE sign-in) reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` and got **HTTP 403 `Authorization Failed - User does not have valid license`**; the Rust client mapped that to its typed 403 error. A successful retrieval, Studio sign-in/refresh, live `tools/list`/`tools/call`, live era negotiation, packaged keychain use and Windows/Linux builds remain **unverified**. See [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) and [TECHNICAL_FEASIBILITY.md](docs/research/TECHNICAL_FEASIBILITY.md) for documented constraints.

## Screenshots

Captured from a production build on 19 December 2026, in Chromium with the **offline synthetic demo** (light theme — the primary view — reduced motion, 1440×900). Every result, source and organisation shown is generated fixture data — these are not screenshots of Microsoft 365. The Retrieval Inspector has since gained comparison, beta evidence and report controls; the screenshot shows the single-request baseline.

![MCP Playground showing the synthetic retrieve response, source cards and client-observed timeline](docs/images/mcp-playground.png)

*MCP Playground — synthetic retrieve response, three source cards, raw/result tabs, and the client-observed timeline.*

![Trace Inspector showing a synthetic demo trace](docs/images/trace-inspector.png)

*Trace Inspector — local sanitized trace with client-observed spans, policy snapshot and request payload.*

![Copilot Retrieval Inspector showing labelled synthetic demo results](docs/images/retrieval-inspector.png)

*Copilot Retrieval Inspector — synthetic demo results for the Copilot Retrieval API (not Microsoft Graph data).*

More: [connection profile form](docs/images/connection-profile-form.png) · [Graph retrieval scopes on a Graph profile (single-resource rule in action)](docs/images/connection-profile-graph-scopes.png) · [Connections after save (browser preview disables sign-in)](docs/images/connections.png) · [capability map](docs/images/capability-map-light.png) · [Settings](docs/images/settings-light.png).

The Fluent 2 foundations and token roles are recorded in [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).

## Quick start (development)

Requirements: Node.js ≥22, pnpm 12.29 (pinned), Rust/Cargo stable, and the platform prerequisites for [Tauri 2](https://v2.tauri.app/start/prerequisites/). First install:

```bash
pnpm install
pnpm dev                       # browser preview at http://127.0.0.1:1420 — offline demo only
```

Desktop app (real transports/auth; requires Rust):

```bash
pnpm tauri dev                 # Tauri dev
pnpm --filter @workiq-studio/desktop tauri build --debug --no-bundle   # debug binary, no installers
```

Production build + browser preview:

```bash
pnpm build
pnpm preview                   # http://127.0.0.1:4173
```

The browser preview always starts in the synthetic demo. Real HTTP/stdio and Microsoft sign-in require the desktop runtime. A connection profile needs your own Entra public-client app registration, admin-consented Work IQ delegated scopes and tenant billing/enablement — see [AUTHENTICATION.md](docs/research/AUTHENTICATION.md) and the in-app Connections guide.

## Try the demo

1. Open **MCP Playground** (`#/mcp`). The synthetic catalog has 12 tool definitions; `retrieve` is selected with sample arguments.
2. Press **Run tool** → view grounding source cards, Raw JSON, and the client-observed timeline. A trace is saved locally; open **Trace Inspector**.
3. Select `create_entity` → **Review & run** is disabled under read-only. Turn **Read-only** off in the top bar → **Review & run** → review the arguments → **Approve once and run**. The approval is for that call only. Try again to see it is required each time.
4. Select `ask` → it stays "Unclassified" even though the synthetic server hint says read-only; turning read-only off still requires approval.
5. Fill the `query` field with `TRIGGER_ERROR` and run → tool-level error, no auto-retry. `TRIGGER_SLOW` makes the synthetic call wait 1.5 s so **Cancel call** is observable. These are local demo hooks only.
6. Press **Save**, then open **Collections** → export sanitized JSON / load the saved request back into the Playground (prefills, never executes).
7. Open **Capability map** for the honest implemented/partial/planned/blocked list. Press `Ctrl/⌘ K` for navigation and theme/read-only actions. **Settings** has theme and safety defaults.
8. Open **Retrieval Inspector** → **Compare with another query** to see side-by-side hit differences; switch to **Graph beta (preview)** and request thumbnails; export a sanitized Markdown or JSON report; then open **Trace Inspector** to see the retrieval trace.

## Development checks

Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` and `pnpm build` before opening a pull request. Browser end-to-end tests need Playwright Chromium once (`pnpm exec playwright install chromium`), then `pnpm gate:e2e`; Rust checks are `node scripts/gate-rust.mjs`. Docs and claims consistency are `pnpm gate:docs` and `pnpm gate:claims`; the no-telemetry static tripwire is `pnpm gate:privacy`. CI runs these checks plus dependency audits. Nothing tagged live is verified until a licensed tenant test is recorded.

## Documentation map

| Start here | Why |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System shape, trust boundaries, modules, data model, verification lanes |
| [FEATURES.md](FEATURES.md) | Exact feature status incl. partial/unverified/planned |
| [ROADMAP.md](ROADMAP.md) | Phases, exit criteria, non-goals |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Interaction spec, states, accessibility, known UX gaps |
| [docs/CLAIMS.md](docs/CLAIMS.md) | Docs-versus-actual claims ledger: status, evidence paths, route/capability cross-checks |
| [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | Automated route-wide axe/keyboard evidence and the remaining manual screen-reader checklist |
| [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md) | Manual-only update policy and the conditions before any auto-updater may be enabled |
| [docs/STRESS.md](docs/STRESS.md) | Local stress-smoke bounds, the empty-span timeline fix, and what has not been soak-tested |
| [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md) | Maintainer document/licence checklist and the questions still requiring counsel review |
| [docs/LIVE_VERIFICATION.md](docs/LIVE_VERIFICATION.md) | Manual, redacted 16-check tenant runbook and evidence template (not yet run; no live claim) |
| [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | Assets, threats T1–T22, controls, residual risk and 2026-12-20 internal review log |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Fluent 2 foundations, token roles, typography and layout |
| [docs/research/API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md) | Work IQ MCP/A2A/REST, Copilot APIs, endpoints/tools |
| [docs/research/API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) | Limits, unknowns, official documentation conflicts |
| [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md) | Entra delegated scopes, PKCE flow, token boundary |
| [docs/research/LICENSING_AND_COST.md](docs/research/LICENSING_AND_COST.md) | Copilot Credits, licensing conflicts, cost unknowns |
| [docs/research/COMPETITIVE_ANALYSIS.md](docs/research/COMPETITIVE_ANALYSIS.md) | First-party/generic tooling landscape and wedge |
| [docs/research/TECHNICAL_FEASIBILITY.md](docs/research/TECHNICAL_FEASIBILITY.md) | Stack facts vs implementation vs unknowns |
| [docs/adr/](docs/adr/README.md) | Architecture decisions 0001–0007 |
| [DEVELOPMENT.md](DEVELOPMENT.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Working in the repo, reporting issues/vulnerabilities, community standards |
| [CHANGELOG.md](CHANGELOG.md) | What changed in 0.1.0 alpha |

Research notes under [`docs/research/notes/`](docs/research/notes/) preserve source quotations, page dates and the evidence table behind the public summaries.

## Design and security posture (short)

- **Local-first:** no default telemetry; traces in local SQLite (desktop) or localStorage (browser preview); no upload or sync. Export/copy is explicit and sanitized.
- **Secrets:** access tokens in Rust memory; refresh token in OS credential store; no client secret; no token in webview, logs, traces, collections or exports. The browser preview is offline-only.
- **Untrusted data:** tool descriptions, annotations, results and links are data, never instructions. Text is rendered as text. Read-only/approval are local UX safeguards, **not** a substitute for least-privilege Entra consent or tenant policy. `WorkIQAgent.Ask` is broad and includes write access available to agents.
- **No silent retries:** microsoft/Work IQ guidance says the MCP server does not auto-retry tools; Studio also does not, apart from an opt-in retry of throttled `GET`s in Graph Explorer (off by default, at most twice, shown while it waits). A timeout/cancel on a write may leave an unknown remote outcome; the UI says so.
- **Known weak spots:** pattern-based redaction can miss opaque secrets; no DB encryption; no CAE/claims challenge; no packaged cross-platform verification; see [THREAT_MODEL.md](docs/THREAT_MODEL.md) and [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md).

## License and community

Apache-2.0 — see [LICENSE](LICENSE). Contributions are welcome under [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately per [SECURITY.md](SECURITY.md); do not open a public issue with secrets/tenant data. This project does not grant rights to Microsoft trademarks or services; your use of Microsoft APIs is governed by your own agreements.

## Status in one line

**A working, honestly-labelled local alpha of one useful Work IQ workflow (MCP) with tested seams, extensive documented research and a visible path to the rest — not a finished Microsoft 365 product and not a claim that live Work IQ works yet.**
