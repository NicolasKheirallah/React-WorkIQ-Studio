# Claims ledger — docs-versus-actual gauntlet

This ledger names the evidence behind the project's load-bearing claims. It is deliberate
overlap with the narrative docs: the prose explains intent, while this table points at the
code, tests and scripts that would fail if the claim drifted.

`node scripts/gate-claims.mjs` checks that every route and capability-map id appears here, that
each claim has a recognised status and that every backticked evidence path exists. It cannot
prove a UI promise or a live Microsoft 365 flow by itself. A `local` claim means "covered by
local automation and therefore not live-tenant verified". See
[ROADMAP.md](../ROADMAP.md), [THREAT_MODEL.md](THREAT_MODEL.md) and
[RELEASE.md](RELEASE.md) for the limits that remain.

**Route inventory:** `#/mcp`, `#/workiq`, `#/chat`, `#/workiq-rest`, `#/retrieval`, `#/graph`,
`#/a2a`, `#/compare`, `#/protocol-contracts`, `#/permissions`, `#/privacy`, `#/traces`,
`#/collections`, `#/connections`, `#/settings`, `#/roadmap`.

**Capability-map ids:** `mcp-playground`, `connections`, `traces`, `collections`,
`workiq-explorer`, `graph-explorer`, `retrieval-inspector`, `copilot-chat`, `a2a-rest`,
`evaluations`, `protocol-comparison`, `security-inspector`, `security-redaction`,
`live-verification`, `release-pipeline`.

Status vocabulary: `local` = implemented and covered by local automation; `partial` = some
honest local coverage, with a named gap; `live-blocked` = needs a consenting tenant;
`planned` = not built.

| Claim | Status | Evidence (must exist) |
| --- | --- | --- |
| App shell: 16 hash routes, sidebar and command palette, themes, local preferences | local | `tests/e2e/design.spec.ts` · `tests/e2e/a11y.spec.ts` · `apps/desktop/src/app/store.test.ts` |
| MCP Playground: schema-aware forms, argument validation, read-only guard, one-off approval and cancellation | local | `tests/e2e/mcp.spec.ts` · `packages/core/src/policy.test.ts` |
| Rust MCP transports: Streamable HTTP and stdio over local mock/fixture servers, not live Microsoft service | local | `apps/desktop/src-tauri/src/mcp/http.rs` · `apps/desktop/src-tauri/src/mcp/stdio.rs` · `tests/mock-server/mcp-http.mjs` |
| Connection Manager: PKCE S256, state/nonce, loopback validation, token audience pinning and OS credential store | partial | `apps/desktop/src-tauri/src/auth/pkce.rs` · `apps/desktop/src-tauri/src/auth/jwt.rs` · `tests/e2e/connect.spec.ts` |
| Work IQ Explorer: guarded ask, retrieve presets, source/citation explorer, local conversation history | partial | `tests/e2e/workiq.spec.ts` · `apps/desktop/src/lib/workiq.test.ts` |
| Copilot Chat API playground: conversation create, multi-turn and conversation-snapshot streaming | partial | `tests/e2e/chat.spec.ts` · `apps/desktop/src/lib/chat.test.ts` · `apps/desktop/src-tauri/src/chat.rs` |
| Work IQ REST Chat: production and preview paths, sync and SSE snapshot handling | partial | `tests/e2e/workiq-rest.spec.ts` · `apps/desktop/src/lib/workiq-rest.test.ts` · `apps/desktop/src-tauri/src/workiq_rest.rs` |
| Graph Explorer: delegated v1.0/beta requests, paging, delta, batch, throttling hints | partial | `apps/desktop/src/lib/graph-explorer.test.ts` · `apps/desktop/src-tauri/src/graph_explorer.rs` · `apps/desktop/src/features/graph/GraphPage.tsx` |
| A2A Playground: 1.0 and 0.3 send, streaming send, get, cancel and task replies | partial | `tests/e2e/items.spec.ts` · `apps/desktop/src/lib/a2a.test.ts` · `apps/desktop/src-tauri/src/a2a.rs` |
| Retrieval Inspector: synthetic prompt demo, comparison batch, source diffs and report exports | partial | `tests/e2e/retrieval.spec.ts` · `apps/desktop/src/lib/retrieval.test.ts` · `apps/desktop/src/lib/retrieval-report.test.ts` |
| Evaluation Laboratory: P@K, R@K, MRR, nDCG, citation metrics, error rate and supplied-usage cost | partial | `tests/e2e/items.spec.ts` · `apps/desktop/src/lib/evaluation.test.ts` · `packages/core/src/evaluation.test.ts` |
| Protocol Comparison: auth/scopes/request/response shapes and naming traps across seven surfaces | partial | `tests/e2e/protocol-contracts.spec.ts` · `apps/desktop/src/lib/protocol-compare.test.ts` |
| Capability-map truth pass: trace/collections/MCP-extras/release preflight dossier text matches shipped work and stale phrases are blocked | local | `scripts/gate-claims.mjs` · `apps/desktop/src/features/roadmap/RoadmapPage.tsx` · `tests/e2e/design.spec.ts` |
| Permission inspector: eight scope-derived requirements, missing-scope alternatives, local error explainer and sanitised report | local | `tests/e2e/permissions.spec.ts` · `apps/desktop/src/lib/access-inspector.test.ts` |
| Privacy & local data: live counts for nine data areas, counts-only JSON inventory, confirmed clear actions | local | `tests/e2e/privacy.spec.ts` · `apps/desktop/src/lib/privacy-inventory.test.ts` |
| No-default-telemetry static guard: no webview egress primitive, external app-shell asset, analytics dependency or updater plugin | local | `scripts/gate-privacy.mjs` · `apps/desktop/index.html` · `package.json` |
| Local crash diagnostics: opt-in capture, redaction, cap of ten, review/delete/clear, never uploaded | local | `tests/e2e/crash-reports.spec.ts` · `apps/desktop/src/lib/crash-reports.test.ts` |
| Trace Inspector: local sanitised records, filters, saved views, latency table, comparison and OpenTelemetry export | local | `tests/e2e/traces.spec.ts` · `apps/desktop/src/lib/trace.test.ts` · `apps/desktop/src/lib/trace-tools.test.ts` |
| Per-tool trace regression report: earlier/later halves, heuristic verdict and counts-only Markdown/JSON/HTML | local | `tests/e2e/trace-regression.spec.ts` · `apps/desktop/src/lib/trace-report.test.ts` |
| Trace health overview: filtered-trace success/error rate, p50/p95, failure layers, surface table; no cost fabrication | local | `tests/e2e/trace-overview.spec.ts` · `apps/desktop/src/lib/trace-overview.test.ts` |
| Collections and interchange: saved requests, import validation, sanitised export and Postman/.http conversion | local | `tests/e2e/library.spec.ts` · `apps/desktop/src/lib/interchange.test.ts` |
| Secret redaction and diagnostics hygiene: bearer/JWT/query/name rules, opt-in email masking, sanitised bug-report copy | local | `packages/core/src/redaction.test.ts` · `apps/desktop/src/lib/diagnostics.test.ts` |
| Local storage, schema migrations, retention and profile/request backup | local | `apps/desktop/src-tauri/src/storage.rs` · `apps/desktop/src/lib/storage.test.ts` · `apps/desktop/src/lib/backup.test.ts` |
| Release preflight: manifests/license/lockfile/bundle/docs/CI invariants; evidence blockers stay BLOCKED and strict exit is non-zero | local | `scripts/release-preflight.mjs` · `docs/RELEASE.md` |
| Signed, notarised cross-platform bundles and publication | planned | `docs/RELEASE.md` · `ROADMAP.md` |
| Manual-only update policy: no in-app updater, no update channel or check; conditions before auto-update written down | partial | `docs/UPDATE_POLICY.md` · `ROADMAP.md` · `docs/RELEASE.md` |
| Live Microsoft 365 tenant verification for auth, Work IQ, Copilot, Graph, REST and A2A (manual 16-check runbook + tested record validator exist; not run) | live-blocked | `docs/LIVE_VERIFICATION.md` · `scripts/verify-live-record.mjs` · `apps/desktop/src/lib/live-record-validator.test.ts` · `docs/RELEASE.md` · `docs/research/TECHNICAL_FEASIBILITY.md` |
| Keyboard and screen-reader audit: automated axe and 375 px overflow coverage only | partial | `tests/e2e/accessibility-audit.spec.ts` · `tests/e2e/a11y.spec.ts` · `tests/e2e/design.spec.ts` · `docs/ACCESSIBILITY.md` |
| Stress smoke and large-payload behaviour (local limits; not a soak test) | partial | `apps/desktop/src/lib/stress.test.ts` · `tests/e2e/stress.spec.ts` · `apps/desktop/src/lib/large-payload.test.ts` · `docs/STRESS.md` |
| Threat-model refresh (T1–T22, 2026-12-20), documentation/legal checklist and licence review; independent review not done | partial | `docs/THREAT_MODEL.md` · `docs/LEGAL_REVIEW.md` · `SECURITY.md` · `LICENSE` |

## Reading the limits

- **Partial** is not a quiet synonym for done: each partial capability is limited by a live
  tenant, a browser/origin constraint or an implementation scope named in
  [FEATURES.md](../FEATURES.md) and the capability map.
- **Planned** items are not demoable. A route that happens to exist must not be read as
  permission to claim the end-to-end capability is live.
- Local automation cannot validate Microsoft consent, tenant policy, licences, throttling,
  billing or the semantics of a live service. The single live retrieval probe returned HTTP
  403 for licensing; see [RELEASE.md](RELEASE.md).
