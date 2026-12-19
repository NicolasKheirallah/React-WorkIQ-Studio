# ADR-0006: Copilot Retrieval Inspector uses a fixed Graph v1.0 client and clearly labelled synthetic default

- **Status:** Accepted for 0.1 alpha (live path unverified)
- **Date:** 2026-12-19

## Context

The Microsoft 365 Copilot Retrieval API (`POST https://graph.microsoft.com/v1.0/copilot/retrieval`) is a different API from the Work IQ MCP `retrieve` tool. It uses a Microsoft Graph token audience, delegated `Files.Read.All` + `Sites.Read.All` (or `ExternalItem.Read.All` for connector content), one data source per request, a natural-language query up to 1,500 characters, 1–25 results, a KQL filter, requested resource metadata and optional connector connection IDs. Its response contains `retrievalHits[]` with text extracts, optional `relevanceScore` (cosine similarity 0–1, may be absent), `webUrl`, `resourceType`, an object-shaped `sensitivityLabel` and a `resourceMetadata` dictionary. The reviewed schema has no `citations` or `attributions` object.

The environment has no tenant, consented Entra app registration or billing, so a direct live call could not be validated. We wanted a useful, inspectable surface that could later be verified without misrepresenting offline data as Microsoft 365 data or exposing tokens to the webview.

## Decision

- Add a dedicated **Retrieval Inspector** page (`#/retrieval`) and sidebar/command-palette entry. It is separate from the MCP Playground's synthetic `retrieve` tool. The page's default is an offline **Synthetic demo** clearly labelled `SYNTHETIC DEMO — NOT MICROSOFT 365`.
- **Graph-resource profiles only.** The existing profile rule requires one token resource per profile. The Inspector selects only ready Graph profiles (valid client GUID, non-empty tenant, capability heuristic `Files.Read.All` + `Sites.Read.All` or `ExternalItem.Read.All`). Per data source it computes required scopes, displays missing scopes and disables Run.
- **Backend is the enforcement point.** Tauri command `copilot_retrieval_run` accepts the profile auth metadata plus validated retrieval fields, not an endpoint or bearer token. Rust `graph.rs` rebuilds and validates the exact Graph body, calls `AuthService.access_token_requiring_all` to require **all** required scopes (not just one), and sends the request only to the fixed v1.0 endpoint. Connector IDs are accepted only for `externalItem` and converted to the documented `dataSourceConfiguration.externalItem.connections[].connectionId` structure; arbitrary frontend JSON configuration is not forwarded.
- **Bounded client.** 30 s request timeout, 10 s connect timeout, redirects disabled, 16 MB success response cap, 64 KB error body cap. No automatic retries or background calls. HTTP 401/403/429/5xx map to typed errors; non-success Graph details are limited to request ID, Graph code, truncated message and Retry-After. The bearer token is never returned to the webview or included in error/result debug output.
- **Honest rendering.** Hits are rendered defensively from unknown JSON. Relevance scores are labelled cosine similarity / relative, not probability; a missing score is shown as absent. Sensitivity label is treated as the documented JSON object and only its `displayName` is displayed. No citation object is invented. Raw JSON and Copy JSON are provided. A response lacking `retrievalHits` shows a shape warning rather than an empty-result claim.
- **Local validation bounds** in TS and Rust: query 1–1,500 chars; max results 1–25; metadata at most 25 fields × 256 chars; connector IDs at most 50 × 256 chars and only with `externalItem`; KQL filter at most 2,000 chars. The filter limit is explicitly a local safety guard because Microsoft Graph publishes no filter-length limit. Invalid KQL is documented by Microsoft as not erroring the query (it runs without scoping); Studio does not claim to validate KQL.
- **Alpha exclusions:** `$batch`, beta thumbnails/page numbers, comparison runs, trace recording, report export and automatic retry are not implemented. Results stay in page state for the session. Only v1.0 is sent.

## Consequences

- Positive: Graph and Work IQ audiences remain separate, and the UI never handles a Graph token. A user cannot direct the Rust client to an arbitrary host. The browser preview makes no network request.
- Positive: synthetic demo, response parsing and request validation can be exercised without a tenant; the live wire path can be tested against an in-process mock HTTP server and a mocked desktop IPC boundary without claiming a live verification.
- Negative: with no tenant, live Graph behaviour (consent, billing/licensing, actual response shape quirks, throttling) remains unobserved. The UI calls the live badge "LIVE PATH (UNVERIFIED IN THIS BUILD)" and the capability map marks it partial.
- Negative: no persistent evaluation record; users must copy JSON to compare or export. No batching despite Graph documenting up to 20 requests/batch for the Retrieval API. The 2,000-character filter limit is an extra Studio guard that Microsoft may not require.
- Negative: profile capability heuristic is local and cannot prove consent; the backend all-required scope check uses the token's granted scopes, but the live tenant remains the authority.

## Verification

- Rust `graph.rs`: 5 tests — query/result bounds; optional filter/metadata/connector body shape; required-scope mapping; in-process mock HTTP success capturing method/path/bearer/content-type/body and parsing extraction hits; mock 429 plus pure status mappings (401/403/404/503) and no bearer in errors. Auth `access_token_requiring_all` has a regression test for partial Graph scope coverage (all-required rejects missing `Sites.Read.All`).
- TypeScript `lib/retrieval.ts` tests: 8 — form validation bounds, list parsing, payload omission/connector rules, required scopes, defensive parsing (object sensitivity label, missing score, invalid entries), synthetic fixture behavior.
- Playwright: 3 Retrieval Inspector tests — synthetic hit display/raw JSON; query/max/metadata/connector validation and missing score; mocked desktop IPC live-mode request with Graph profile, missing `ExternalItem.Read.All` gating, result display and no token in the IPC payload. The a11y spec adds empty + synthetic results contexts (15 total axe contexts, 0 violations).
- **Not verified:** any live Graph call, admin consent response, real throttling, real sensitivity label shape variation or actual billing. See [GATES.md](../../GATES.md) G5 (abandoned).

## Live probe update — 2026-12-19

After the initial decision, a live probe using a delegated Graph-audience token from Microsoft Graph Explorer (signed-in Avarante tenant; no Studio app registration was created) reached the exact endpoint with a valid body and returned HTTP 403 `Forbidden` — `Authorization Failed - User does not have valid license` (request ID `5e9072c1-5741-44b7-9a11-610cd2796077` via the Rust client; a separate Graph Explorer request returned the same message). The Rust mapping produced `graph_forbidden`, `retryable=false`. This validates the live transport and 403 mapping but not a successful retrieval; the account/tenant lacks the licence/entitlement required by the API. See [Phase 4 report](../reports/phase-4-retrieval.md). No token is stored in the repository.

## Sources

- [Copilot Retrieval API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/overview)
- [Retrieve grounding data reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/copilotroot-retrieval)
- [dataSourceConfiguration resource type](https://learn.microsoft.com/en-us/graph/api/resources/datasourceconfiguration?view=graph-rest-1.0) and the externalItem connection schema
- Research notes: `docs/research/notes/copilot-apis.md` §2; [API_CAPABILITIES.md](../research/API_CAPABILITIES.md)#6.1
