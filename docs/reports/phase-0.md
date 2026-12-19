# Phase 0 report — research, feasibility & architecture

**Date:** 2026-12-18 (Europe/Stockholm) · **Status:** deliverables written; architecture decisions accepted for alpha; live-tenant assumption retirement **blocked**.

## 1. Objective and scope

Establish what Microsoft's public documentation actually says about Work IQ and adjacent Copilot APIs before writing product code: protocol surfaces, endpoints, auth, licensing/cost, limitations, existing tooling, and feasible architecture. Every claim needed a primary source or a clear "unverified/conflict" label. No live authenticated calls were permitted/available. Raw notes were kept separate from summarized deliverables so page dates and quotations can be audited.

## 2. Deliverables

| Deliverable | Where |
|---|---|
| API capability map | [docs/research/API_CAPABILITIES.md](../research/API_CAPABILITIES.md) |
| Limitations, unknowns, official conflicts | [docs/research/API_LIMITATIONS.md](../research/API_LIMITATIONS.md) |
| Authentication & token boundary | [docs/research/AUTHENTICATION.md](../research/AUTHENTICATION.md) |
| Licensing, credits, cost unknowns | [docs/research/LICENSING_AND_COST.md](../research/LICENSING_AND_COST.md) |
| Competitive/tooling landscape | [docs/research/COMPETITIVE_ANALYSIS.md](../research/COMPETITIVE_ANALYSIS.md) |
| Technical feasibility | [docs/research/TECHNICAL_FEASIBILITY.md](../research/TECHNICAL_FEASIBILITY.md) |
| Architecture & threat model | [ARCHITECTURE.md](../../ARCHITECTURE.md), [docs/THREAT_MODEL.md](../THREAT_MODEL.md) |
| UX spec, roadmap, inventory, scorecard | [docs/UX_SPEC.md](../UX_SPEC.md), [ROADMAP.md](../../ROADMAP.md), [FEATURES.md](../../FEATURES.md), [docs/QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md) |
| ADRs 0001–0005 | [docs/adr/](../adr/README.md) |
| Raw evidence notes with source tables | [docs/research/notes/](../research/notes/) |

## 3. Key findings

1. **Work IQ API GA 2026-06-16**, no separate SKU; consumption billed via **Copilot Credits**. Work IQ Tools API is **0.1 credit/API call** (static); Chat/Context usage is variable with no published formula. Illustrative task ranges (15–30 / 30–60 / 60–100 credits) are not quotes. No public numeric Work IQ rate limit was found. No standalone Work IQ dollar price published; $0.01/credit applies to the Copilot Studio PAYG meter per guide — do not present as Work IQ-specific. See [LICENSING_AND_COST.md](../research/LICENSING_AND_COST.md).
2. **Work IQ auth is delegated only**: three documented Work IQ OAuth delegated scopes on `api://workiq.svc.cloud.microsoft` with admin consent; no app-only; personal accounts unsupported. `WorkIQAgent.Ask` includes **write access** available to agents — not read-only. Official docs conflict (one says "four permissions" but lists three). See [AUTHENTICATION.md](../research/AUTHENTICATION.md).
3. **Surfaces differ substantially**: remote MCP Streamable HTTP (`/mcp`), local stdio MCP via CLI, A2A JSON-RPC gateway (v1.0/v0.3), Work IQ REST chat (prod vs beta), Copilot Retrieval API on Graph (v1.0; 200 requests/user/hour documented for that API only), Graph-hosted Copilot Chat API (beta preview; broad current permission set), CLI/plugin/Dev Tools ecosystem.
4. **MCP reference catalog has 12 tools** (docs also say "10"). `retrieve` is **public preview** and tenant-dependent; authoritative data is in `structuredContent`, not `content`. `ask` returns a JSON string answer. Known conflicts: `search_paths` argument `filter` vs plugin README `query`; `get_schema` op-type gaps; `call_function` example wrong argument name; `list_agent` singular example; `delete_entity.agentId` copy-paste. See [API_LIMITATIONS.md](../research/API_LIMITATIONS.md#6-known-official-documentation-conflicts-keep-visible).
5. **Tooling gap (analysis):** Microsoft's hosted demo overlaps schema inspection; MCP Inspector is the capable generic MCP tool; Postman and Graph Explorer cover generic/Graph workflows; wiqd/Agents Toolkit cover agent authoring/deployment. A local, sanitized, evidence-oriented Work IQ workbench spanning protocols was not described in the official docs reviewed. This is a plausible wedge, not proof competitors lack features. See [COMPETITIVE_ANALYSIS.md](../research/COMPETITIVE_ANALYSIS.md).
6. **Feasible stack:** Tauri 2 + React 19/Fluent v9 + Rust with PKCE loopback, OS keychain, dual-era MCP transports, SQLite. Browser preview offline-only. See [TECHNICAL_FEASIBILITY.md](../research/TECHNICAL_FEASIBILITY.md).

## 4. Decisions (ADRs)

- 0001: Tauri 2 + React/Fluent + Rust backend.
- 0002: dual-era MCP, modern `2026-07-28` first, legacy `2025-11-25` fallback on selected statuses.
- 0003: Entra OAuth auth code + PKCE S256, system browser + loopback, tokens isolated in Rust; refresh in OS keychain; no client secret.
- 0004: local-first sanitized traces/collections with redaction, optional body persistence, explicit export/copy; synthetic labels.
- 0005: read-only default; conservative tool classification (`ask` unclassified); one-off write approval; no auto retries; backend enforcement.

## 5. Verification and gate status

- Research was documentation-based + code/spec reading; no Microsoft 365 tenant, Entra registration, admin consent, Work IQ enablement or Copilot Credits billing available. **No live API call was made.**
- Phase 0 exit criterion "at least one real API request proves assumptions" could not be met → **G5 abandoned** in [GATES.md](../../GATES.md). Phase 0 deliverable documentation exists; it does not claim live approval.
- Phase 0 documentation gate is satisfied once `node scripts/gate-docs.mjs` passes; see scorecard for measured results later in the alpha.

## 6. Unresolved questions / next probes when a tenant exists

1. Which MCP protocol revision does Work IQ negotiate with this client (2026-07-28, 2025-11-25, 2025-06-18)? Capture sanitized request/response headers.
2. Live `tools/list` names, schemas, annotation values; is `retrieve` present for the test tenant?
3. Live OAuth: admin consent and 401/403 wording, refresh success, CA/claims challenge; token `aud`/`scp` shape; whether keychain works in packaged app.
4. Copilot-licence prerequisite for the exact path; credit classification per tool and variable rate.
5. Work IQ MCP `retrieve` real payload/metadata vs documented shape; error/recovery fields.
6. OS keychain and packaged WebView runtime on macOS/Windows/Linux; signing/installer behaviour.
7. Whether CLI 1.0.1 EULA conflict affects production use.
8. Whether Work IQ REST tooling/endpoints evolve per migration notes.

## 7. Readiness statement

Phase 0's research objective is met with sourced, dated documents and explicit gaps. Its strongest assumption-retirement criterion (live tenant call) is blocked and abandoned. Architecture is accepted for an alpha; the next phase's implementation remains testable without a tenant through synthetic fixtures, mocks and unit tests. No production or live-verification claim is made.
