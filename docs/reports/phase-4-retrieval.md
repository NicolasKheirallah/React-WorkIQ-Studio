# Phase 4 progress — Copilot Retrieval Inspector (2026-12-19)

**Status:** implementation complete for the v1.0 retrieval-inspection slice; **live Graph verification not done**. This is an addition to the 0.1 alpha, not a claim that Phase 4 is finished (Work IQ Explorer, Copilot Chat, Retrieval comparison/export/batching and live verification remain).

## Scope delivered

- Standalone **Copilot Retrieval Inspector** at `#/retrieval` (sidebar link, command palette, topbar route meta). No longer a planned navigation button.
- **Synthetic demo** default: Graph-shaped `retrievalHits` fixtures for SharePoint (3), OneDrive for Business (2) and Copilot connectors (2), labelled `SYNTHETIC DEMO — NOT MICROSOFT 365`; fixture names/URLs/scores are invented, use `.example` links, and requested metadata is honored. One connector extract deliberately has no `relevanceScore` to exercise missing-score rendering.
- **Desktop live path** (not available in browser preview):
  - Requires a ready Graph-resource profile: GUID client ID, tenant, and capability `Files.Read.All` + `Sites.Read.All` or `ExternalItem.Read.All`. The UI computes per-data-source required scopes and blocks Run if any are missing.
  - Tauri command `copilot_retrieval_run` receives only auth metadata (profileId, clientId, tenant, scopes) and validated request fields; it never accepts an endpoint or an access token.
  - Rust `graph.rs` rebuilds the body, asks `AuthService.access_token_requiring_all` for a token covering **all** required scopes (SharePoint/OneDrive need both Files.Read.All and Sites.Read.All; connectors use ExternalItem.Read.All), and POSTs to the fixed endpoint `https://graph.microsoft.com/v1.0/copilot/retrieval`.
  - Inputs: natural-language query, one data source (sharePoint / oneDriveBusiness / externalItem), max results 1–25, optional resource metadata fields, optional KQL filter, optional connector connection IDs for externalItem (mapped to documented `dataSourceConfiguration.externalItem.connections[].connectionId`). Blank connector IDs omit `dataSourceConfiguration`.
  - Local guardrails: query ≤1,500 chars; metadata ≤25 fields ×256 chars; connector IDs ≤50 ×256 chars and externalItem only; filter ≤2,000 chars with an explicit note that this is a **Studio safety limit, not a documented Graph limit**. Microsoft documents invalid KQL as not erroring the query (it runs without scoping).
  - HTTP client: no redirects, 10 s connect / 30 s request timeout, 16 MB success cap, 64 KB error-body cap, no automatic retry, fixed path; typed 401 `graph_auth_required`, 403 `graph_forbidden`, 429 `rate_limited` (retryable, Retry-After detail), 5xx `graph_server_error`, other `graph_http_error`. Error details show request ID, Graph code, Graph message truncated to 600 chars and Retry-After. Bearer token is never serialized back.
- **Result inspection**: badge clearly distinguishes synthetic vs `MICROSOFT GRAPH v1.0 · LIVE PATH (UNVERIFIED IN THIS BUILD)`; request summary; hit cards with title from metadata, resourceType, sensitivity-label `displayName` (the field is an object, not a string), extract text, cosine similarity score labelled relative 0–1 / not probability, `no relevanceScore returned` when absent, requested metadata dictionary, https-only open-source action; Raw JSON via JsonView; Copy JSON; warnings for a missing `retrievalHits` array or malformed entries; no invented citation object. Results stay in page state and are not persisted to Trace Inspector in this alpha.
- Documentation: ADR-0006; updated AUTHENTICATION/API_CAPABILITIES/API_LIMITATIONS/COMPETITIVE_ANALYSIS/TECHNICAL_FEASIBILITY, ARCHITECTURE, FEATURES, ROADMAP, UX_SPEC, DEVELOPMENT, QUALITY_SCORECARD, GATES, CHANGELOG, README; new screenshot `docs/images/retrieval-inspector.png`.

## Explicit non-goals / not implemented

- `$batch` (Graph documents up to 20 requests per batch for this API), beta-only fields (thumbnails, page numbers, SharePoint Embedded configuration), query comparisons, trace recording, saved retrieval queries, latency/cost displays, report export, incremental streaming or automatic retry.
- No live Microsoft Graph call, consent, throttling, licensing, billing or tenant-policy validation was performed.
- The existing MCP Playground `retrieve` tool is a separate Work IQ MCP surface and was not changed. No Graph token is sent to Work IQ and no Work IQ token is sent to Graph.

## Evidence actually run (final suite after docs)

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | pass (Vite still emits the >500 KB chunk-size warning) |
| Vitest | **65 passed / 6 files** — 50 core, 7 scope helpers, 8 retrieval helpers |
| Rust (`cargo check --all-targets` + `cargo test`) | **61 passed** — includes 5 Graph client tests and all-required scope regression test; compiler warnings only |
| Playwright Chromium | **19 passed** after design-spec tests were added (16 at the Retrieval addition) — includes 3 Retrieval tests; axe 17 contexts, 0 violations |
| Docs gate | 34 required docs present, non-empty, no placeholders; 164 relative Markdown links resolve |
| Gate ledger checker | G1–G4 met; **G5 abandoned** |
| Core coverage (`pnpm test:coverage`) | unchanged numbers (scoped to `packages/core/src` only); UI is not instrumented |
| Tauri debug binary | rebuilt from this tree via `tauri build --debug --no-bundle` (macOS arm64, no bundle/signing) |

Detailed final command output is recorded in [GATES.md](../../GATES.md) and [QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md).

## What was tested for the new client

- **Rust unit**: query empty/1,500/1,501; max 0/25/26/default 25; metadata trimming/dedup/case; filter whitespace/trim and length guard; connector IDs externalItem-only, trim/drop empties, body mapping; required scopes per data source; pure status mapping for 401/403/404/503.
- **Rust in-process mock HTTP**: one-shot `TcpListener` records `POST /v1.0/copilot/retrieval`, `Authorization: Bearer …`, `Content-Type: application/json` and body; returns a Graph-shaped 200 and checks parsed extraction; a 429 test checks `rate_limited`, `retryable: true`, request ID, Graph code and token absent from serialized error. **The mock server is loopback; no test contacts Microsoft.**
- **All-required scopes**: cached token carrying only Files.Read.All fails `access_token_requiring_all` for Files+Sites with `scope_missing`; a single required scope succeeds.
- **TS helper tests**: draft validation including exact boundaries, payload omission/connector rules, required scopes, defensive reads of object sensitivity labels, malformed entries, absent scores, missing `retrievalHits`, and synthetic metadata/data-source behavior.
- **Playwright**: (1) synthetic default → three hit cards, synthetic label, cosine score tooltip, citation note, Raw JSON/Results switch; (2) 1,501-char query and max 26 disable Run, connector fields appear only for externalItem, connector IDs shown in summary, missing score label; (3) saved Graph profile + injected fake `__TAURI_INTERNALS__` → live mode enabled, externalItem blocked for missing ExternalItem.Read.All, one `copilot_retrieval_run` call with Graph scopes and no token fields, mocked hit shown under unverified live badge; the fake IPC does not contact Tauri or Graph.
- **a11y**: axe scans for Retrieval empty and synthetic results contexts were added (15 in a11y.spec; 17 total after 2 design.spec scans for 375px MCP and filtered capability map), zero violations. Manual screen-reader / zoom / target-size audits remain undone.

## Live probe — 2026-12-19 (blocked by a Graph licensing response)

After the user granted Chrome Accessibility access and asked to try the signed-in **Avarante** Chrome profile, a limited, authorised live probe was run. It did **not** create or change any tenant configuration and did not produce a successful retrieval.

- **Tenant discovery:** public OpenID metadata for `avarante.onmicrosoft.com` resolves the issuer/tenant to `d0a5fd70-f6b3-4951-a56c-c3c545040943`. The signed-in admin account was an admin account (address redacted). There was no existing Work IQ Studio app registration among the tenant's app registrations; `Hermes 365` is an existing confidential/SPA app and was not used. **No app registration was created.**
- **Delegated token source:** Microsoft Graph Explorer (first-party Graph client app id `de8bc8b5-d9f9-48b1-a8ad-b748da725064`) was opened in the same Avarante Chrome profile and signed in through the existing account picker. Its own Access-token tab held a Graph-audience token (`aud 00000003-0000-0000-c000-000000000000`, tenant `d0a5fd70-…`) whose granted scopes included `Files.Read.All` and `Sites.Read.All` (among broad Graph Explorer defaults). The token was never printed, never written to the repo, and was placed only in a mode-0600 temp file for one probe; that file was deleted immediately afterward. No refresh token was accessed. This token is for Graph Explorer, not a Studio PKCE sign-in.
- **Graph Explorer direct request:** `POST https://graph.microsoft.com/v1.0/copilot/retrieval` with JSON `{"queryString":"onboarding","dataSource":"sharePoint","resourceMetadata":["title","author"],"maximumNumberOfResults":10}` returned **HTTP 403**, duration 388 ms, body `{"error":{"code":"Forbidden","message":"Authorization Failed - User does not have valid license","httpCode":403}}`. Response headers included `request-id: 3053387e-3e7c-45fe-9750-f55c379feb1a`, `client-request-id: f88b1566-bd28-00c3-a798-5a80975a15a6`.
- **Our Rust client live probe:** `graph::tests::live_graph_retrieval_probe` (`#[ignore]`; reads `WORKIQ_LIVE_GRAPH_TOKEN` from the environment, never prints it) sent the same fixed endpoint and validated body via `send_retrieval_request`. Result: **`code=graph_forbidden`, `retryable=false`, `status=403`, `graphCode=Forbidden`, `requestId=5e9072c1-5741-44b7-9a11-610cd2796077`, `graphMessage=Authorization Failed - User does not have valid license`**. No response content was returned, and no token appeared in errors/output. This is a successful live check of HTTPS reachability, request shape acceptance, and 403 error mapping — **not** a successful retrieval.
- The Microsoft 365 admin center licence view for the account showed E5 Developer / special-benefit / Copilot Studio trial assignments; Graph's explicit 403 says the account/tenant is not entitled to call Copilot Retrieval. The docs tie the API to a Microsoft 365 Copilot add-on licence or its preview pay-as-you-go route (which still requires a Copilot licence in the tenant). Licence assignment, Copilot enablement or PAYG setup is an administrator action outside this session.

**Consequences:** G5 remains **abandoned/unmet**. Successful retrieval responses, `retrievalHits` shape in this tenant, live score/sensitivity-label variance and rate-limit behaviour remain unverified. Studio's own PKCE sign-in/refresh and Work IQ MCP calls remain unverified too (no Studio app registration/client ID was available and no tenant entitlement was confirmed). Live evidence in the repo is limited to the sanitized fields above; no tenant content is included.

To unblock the successful path: a work/school tenant with a qualifying Microsoft 365 Copilot licence or eligible pay-as-you-go entitlement; an Entra **public client** app registration (no secret) with redirect `http://localhost`, tenant + client ID and admin-consented `Files.Read.All` + `Sites.Read.All` (or `ExternalItem.Read.All`). Then: PKCE sign-in via the desktop → `auth_status` → live retrieval (SharePoint, and externalItem if scopes permit) → record only sanitized status/hit count/timing/request ID → update G5. Work IQ MCP would be verified separately with Work IQ permissions and enablement.

## Files

- UI: `apps/desktop/src/features/retrieval/RetrievalPage.tsx`
- Helpers/fixtures: `apps/desktop/src/lib/retrieval.ts`, `retrieval.test.ts`
- IPC/types: `apps/desktop/src/lib/ipc.ts`, `ipc-types.ts`
- Rust: `apps/desktop/src-tauri/src/graph.rs`; command in `lib.rs`; `access_token_requiring_all` in `auth/mod.rs`; auth/graph tests inline
- Routing/nav: `app/routes.ts`, `components/Chrome.tsx`, `App.tsx`, `features/roadmap/RoadmapPage.tsx`
- E2E: `tests/e2e/retrieval.spec.ts`, `tests/e2e/a11y.spec.ts`
- Styling: `apps/desktop/src/styles/global.css` (retrieval-* rules)
- ADR: `docs/adr/0006-copilot-retrieval-inspector.md`
