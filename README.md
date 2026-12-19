# Work IQ Studio

**An open-source, local-first developer workbench for Microsoft Work IQ, MCP, adjacent Microsoft 365 Copilot APIs and Microsoft Graph.**

> **0.1 alpha — read this first.** This working tree contains a tested local MCP workbench, connection profiles, traces, collections and settings. It is **not production-ready**, not live-tenant-verified, and most Work IQ/Copilot/Graph surfaces are still planned. Work IQ Studio is an independent open-source project and is **not affiliated with or endorsed by Microsoft**. Microsoft, Microsoft 365, Copilot and Work IQ are trademarks of the Microsoft group of companies.

## What works today

| Area | 0.1 alpha reality |
|---|---|
| **MCP Playground** | Offline synthetic 12-tool Work IQ-shaped catalog; real desktop MCP clients for Streamable HTTP and stdio (modern `2026-07-28` probe, legacy `2025-11-25` fallback); schema-aware form + raw JSON; bounded validation; client-observed timeline; cancellation; no automatic retries. |
| **Copilot Retrieval Inspector** | Synthetic offline demo by default; desktop path calls Microsoft Graph v1.0 `POST /copilot/retrieval` from Rust with a Graph-resource profile (all required scopes checked). Query, data source (SharePoint / OneDrive / connectors), max results, metadata, KQL filter and connector IDs; hits with extract text, cosine similarity (missing scores shown as absent), sensitivity label display name, metadata, raw JSON/copy. **The live Graph path is wired and mock-tested but not live-tenant verified.** |
| **Safety** | Read-only on at every launch; write-like and unclassified tools, leaving read-only and starting a local server are confirmed in native dialogs; tokens go only to the API they were issued for; `ask` is review-required even if its server hint claims read-only; secrets stay out of the webview; sanitized traces/exports. |
| **Connections** | Profile CRUD and scope selection; **one token resource per profile** (Work IQ or Microsoft Graph — never mixed, since a token request can only target one audience); choose the Work IQ delegated scopes or the Graph Copilot Retrieval scopes (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`); Rust PKCE S256 + system browser + loopback callback; refresh token in OS keychain; access token only in Rust memory; sanitized session status; optional local Work IQ CLI detection. **Live Entra/tenant flow not verified.** |
| **Trace Inspector** | Search/filter local traces, timing, request/response JSON, policy snapshot, copy/export/delete/clear. Only client-observed spans are shown. |
| **Collections** | Save requests with redacted args, load into Playground (prefill only, never auto-run), sanitized export, validated import, search/delete/clear. |
| **Settings / Capability map** | Theme (Follow system / Light / Dark), interface density (Comfortable / Compact), read-only default, persist-response toggle, email redaction, layout reset, clear data; explicit implemented/partial/planned/blocked map. |
| **Browser preview** | Offline demo only; sign-in and live transports are deliberately disabled. |

**Not built yet:** Work IQ Explorer UI, Graph Explorer, Copilot Chat API (Graph beta), A2A/REST playgrounds, evaluation laboratory UI/batch runner, packaged/signed installers. See [FEATURES.md](FEATURES.md) for the exhaustive inventory and [ROADMAP.md](ROADMAP.md) for phases.

**Blocked / unverified:** the initial development environment had no tenant, Entra app registration, admin consent, Work IQ enablement or Copilot Credits billing. On 2026-12-19 a limited live probe from a signed-in browser profile (through Microsoft Graph Explorer, not a Studio PKCE sign-in) reached `POST https://graph.microsoft.com/v1.0/copilot/retrieval` and got **HTTP 403 `Authorization Failed - User does not have valid license`**. The Rust client mapped that to its typed 403 error. A successful retrieval, Studio sign-in/refresh, live `tools/list`/`tools/call`, live era negotiation, packaged keychain use and Windows/Linux builds remain **unverified**. See [the Phase 4 report](docs/reports/phase-4-retrieval.md), [the Phase 0 report](docs/reports/phase-0.md) and [GATES.md](GATES.md) (G5 explicitly abandoned).

## Screenshots

Captured from the current production build on 19 December 2026, in Chromium with the **offline synthetic demo** (light theme — the primary view — reduced motion, 1440×900). Every result, source and organisation shown is generated fixture data — these are not screenshots of Microsoft 365.

![MCP Playground showing the synthetic retrieve response, source cards and client-observed timeline](docs/images/mcp-playground.png)

*MCP Playground — synthetic retrieve response, three source cards, raw/result tabs, and the client-observed timeline.*

![Trace Inspector showing a synthetic demo trace](docs/images/trace-inspector.png)

*Trace Inspector — local sanitized trace with client-observed spans, policy snapshot and request payload.*

![Copilot Retrieval Inspector showing labelled synthetic demo results](docs/images/retrieval-inspector.png)

*Copilot Retrieval Inspector — synthetic demo results for the Copilot Retrieval API (not Microsoft Graph data).*

More: [connection profile form](docs/images/connection-profile-form.png) · [Graph retrieval scopes on a Graph profile (single-resource rule in action)](docs/images/connection-profile-graph-scopes.png) · [Connections after save (browser preview disables sign-in)](docs/images/connections.png) · [capability map](docs/images/capability-map-light.png) · [Settings](docs/images/settings-light.png).

The Fluent 2 foundations and token roles are recorded in [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md); verified commands, coverage and explicit limits are in [docs/QUALITY_SCORECARD.md](docs/QUALITY_SCORECARD.md).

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

## Verification at a glance

Results measured 2026-12-19 on macOS arm64 (initial alpha gate run 2026-12-18); see [QUALITY_SCORECARD.md](docs/QUALITY_SCORECARD.md) for exact commands and caveats.

- ✅ **80 Vitest unit tests** — 52 core tests (redaction, policy, bounded JSON Schema validation, evaluation metrics) + 28 desktop tests: connection-scope helpers, Retrieval Inspector helpers, SafeMarkdown, storage, WebView hardening, diagnostics and ConnectionDialog. Core coverage: lines 90.39%, branches 76.61%, functions 92.64%, statements 85.57% (scoped to `packages/core/src`).
- ✅ **75 Rust tests** (+1 ignored live probe) — PKCE/auth mocked flows (incl. mixed-resource rejection and all-required Graph scope checks), policy, SQLite storage and migrations, stdio modern+legacy fixtures, MCP in-process HTTP mock server modern+legacy, and 5 Graph Retrieval client tests (validation; in-process mock HTTP success, 429 and status mapping; token never in errors/results). The ignored `live_graph_retrieval_probe` reached Graph with a delegated token and observed the 403 licensing response described above.
- ✅ **19 Playwright E2E tests** — functional flows (incl. profile scope switching, Retrieval Inspector synthetic bounds/connector fields, a mocked desktop IPC live-mode path, command-palette layout/keyboard semantics, 375 px reflow across every route, capability filtering and persisted density) + 17 axe scans in both themes and at 375 px; 0 violations.
- ✅ `pnpm typecheck`, `pnpm lint`, `pnpm build`; Tauri debug binary built (`tauri build --debug --no-bundle`).
- ⛔ **G5 live tenant verification — abandoned**: no tenant/consent/billing available. Everything tagged live is **unverified**.

Gates are recorded in [GATES.md](GATES.md) and can be reproduced with `node scripts/gate-fast.mjs`, `gate-rust.mjs`, `gate-e2e.mjs`, `gate-docs.mjs` (or `pnpm gate:all`). Running E2E needs once: `pnpm exec playwright install chromium`.

## Documentation map

| Start here | Why |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | System shape, trust boundaries, modules, data model, verification lanes |
| [FEATURES.md](FEATURES.md) | Exact feature status incl. partial/unverified/planned |
| [ROADMAP.md](ROADMAP.md) | Phases, exit criteria, non-goals |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | Interaction spec, states, accessibility, known UX gaps |
| [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) | Assets, threats, controls, residual risk |
| [docs/QUALITY_SCORECARD.md](docs/QUALITY_SCORECARD.md) | What was actually run, coverage, what could not be verified |
| [docs/research/API_CAPABILITIES.md](docs/research/API_CAPABILITIES.md) | Work IQ MCP/A2A/REST, Copilot APIs, endpoints/tools |
| [docs/research/API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md) | Limits, unknowns, official documentation conflicts |
| [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md) | Entra delegated scopes, PKCE flow, token boundary |
| [docs/research/LICENSING_AND_COST.md](docs/research/LICENSING_AND_COST.md) | Copilot Credits, licensing conflicts, cost unknowns |
| [docs/research/COMPETITIVE_ANALYSIS.md](docs/research/COMPETITIVE_ANALYSIS.md) | First-party/generic tooling landscape and wedge |
| [docs/research/TECHNICAL_FEASIBILITY.md](docs/research/TECHNICAL_FEASIBILITY.md) | Stack facts vs implementation vs unknowns |
| [docs/adr/](docs/adr/README.md) | Architecture decisions 0001–0007 |
| [docs/reports/phase-0.md](docs/reports/phase-0.md) · [phase-1-2-3-alpha.md](docs/reports/phase-1-2-3-alpha.md) · [phase-1-trust-and-truth.md](docs/reports/phase-1-trust-and-truth.md) · [phase-4-retrieval.md](docs/reports/phase-4-retrieval.md) | Phase reports |
| [DEVELOPMENT.md](DEVELOPMENT.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Working in the repo, reporting issues/vulnerabilities, community standards |
| [CHANGELOG.md](CHANGELOG.md) | What changed in 0.1.0 alpha |

Research notes under [`docs/research/notes/`](docs/research/notes/) preserve source quotations, page dates and the evidence table behind the public summaries.

## Design and security posture (short)

- **Local-first:** no default telemetry; traces in local SQLite (desktop) or localStorage (browser preview); no upload or sync. Export/copy is explicit and sanitized.
- **Secrets:** access tokens in Rust memory; refresh token in OS credential store; no client secret; no token in webview, logs, traces, collections or exports. The browser preview is offline-only.
- **Untrusted data:** tool descriptions, annotations, results and links are data, never instructions. Text is rendered as text. Read-only/approval are local UX safeguards, **not** a substitute for least-privilege Entra consent or tenant policy. `WorkIQAgent.Ask` is broad and includes write access available to agents.
- **No silent retries:** microsoft/Work IQ guidance says the MCP server does not auto-retry tools; Studio also does not. A timeout/cancel on a write may leave an unknown remote outcome; the UI says so.
- **Known weak spots:** pattern-based redaction can miss opaque secrets; no DB encryption; no CAE/claims challenge; no packaged cross-platform verification; see [THREAT_MODEL.md](docs/THREAT_MODEL.md) and [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md).

## License and community

Apache-2.0 — see [LICENSE](LICENSE). Contributions are welcome under [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately per [SECURITY.md](SECURITY.md); do not open a public issue with secrets/tenant data. This project does not grant rights to Microsoft trademarks or services; your use of Microsoft APIs is governed by your own agreements.

## Status in one line

**A working, honestly-labelled local alpha of one useful Work IQ workflow (MCP) with tested seams, extensive documented research and a visible path to the rest — not a finished Microsoft 365 product and not a claim that live Work IQ works yet.**
