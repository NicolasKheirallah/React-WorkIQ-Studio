# UX audit

_Audit date: 2026-12-19 · Method: review of the eight screenshots in [docs/images](../images), the React source for each route, `docs/UX_SPEC.md`, `docs/DESIGN_SYSTEM.md`, and the 17 automated axe scans. **Limits:** no moderated user testing, no assistive-technology session, no packaged-build visual check on Windows/Linux, and screenshots at a single viewport (≈1440×900). Findings about interaction are from source reading and may differ in live use; items marked **(confirm)** need a hands-on check._

_Historical note: the screenshots in [docs/images](../images) were refreshed after later theme, layout and trust changes. The findings below describe the earlier audited build and are retained as a dated audit, not as a description of the current UI._

Companions: [FLUENT_2_REVIEW](./FLUENT_2_REVIEW.md) (system-level compliance), [SCREEN_BY_SCREEN_REVIEW](./SCREEN_BY_SCREEN_REVIEW.md) (per-screen criteria), [DESIGN_IMPROVEMENTS](./DESIGN_IMPROVEMENTS.md) (what to build).

## 1. Overall assessment

The interface is already **coherent and restrained**: a three-pane workspace, a persistent read-only indicator, a sticky Run/Save bar, anchor navigation in Settings, honest "Synthetic" labelling of demo data, and a design that avoids the common template look. Its problems are not visual polish; they are **information architecture and truthfulness of state**:

1. **Status that means less than it says.** "Configured" on Connections means scopes were selected, not that consent exists or a call succeeded ([WIQ-AUTH-005](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-007](../product/FEATURE_INVENTORY.md)).
2. **Navigation lists work that does not exist.** Four "planned" stubs sit in the primary navigation beside working tools ([WIQ-UX-007](../product/FEATURE_INVENTORY.md)).
3. **Single-document workflow.** One request at a time; navigation unmounts pages and discards in-progress work ([WIQ-UX-002](../product/FEATURE_INVENTORY.md)).
4. **First run is a form, not a path.** A new user must know to register an Entra app, add scopes, grant admin consent and then test; nothing guides this ([WIQ-UX-001](../product/FEATURE_INVENTORY.md)).
5. **Errors are shown but not explained.** Permission and licence failures need required scope, current state and next step ([WIQ-UX-003](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-008](../product/FEATURE_INVENTORY.md)).
6. **Data-heavy views use basic primitives.** JSON in a textarea, results in `<pre>`, tables without virtualization or column control ([WIQ-UX-004](../product/FEATURE_INVENTORY.md)–[WIQ-UX-006](../product/FEATURE_INVENTORY.md)).

## 2. Heuristic evaluation

Severity: 4 = blocks a core task, 3 = major, 2 = minor, 1 = cosmetic.

| # | Heuristic | Finding | Sev | Fix |
|---|---|---|:-:|---|
| H1 | Visibility of system status | "Configured" badge ≠ consented/working | 3 | [WIQ-AUTH-005](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-007](../product/FEATURE_INVENTORY.md): replace with a stepped state (Registered → Scopes → Consent → Token → Call) |
| H1 | Visibility of system status | Long calls show no elapsed/cancel affordance beyond the button state **(confirm)** | 2 | [WIQ-UX-013](../product/FEATURE_INVENTORY.md) |
| H2 | Match with the real world | Mixed vocabulary: "tool", "request", "run", "trace" used loosely across pages | 2 | Glossary pass; one noun per object |
| H3 | User control and freedom | Page change discards unsaved request edits **(confirm)** | 3 | [WIQ-UX-002](../product/FEATURE_INVENTORY.md) workspace store |
| H4 | Consistency | Mixed Fluent components and bespoke CSS controls (38 `!important` in `responsive.css`) | 2 | [WIQ-UX-011](../product/FEATURE_INVENTORY.md) |
| H5 | Error prevention | Write tools gated by approval dialog (good); KQL typos in Retrieval run **unscoped** silently | 4 | [WIQ-RET-006](../product/FEATURE_INVENTORY.md) validator + warning |
| H6 | Recognition over recall | No command/shortcut cheat-sheet; palette exists | 2 | [WIQ-FND-010](../product/FEATURE_INVENTORY.md) |
| H7 | Flexibility and efficiency | No tabs, no history re-run, no templates | 3 | [WIQ-UX-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-006](../product/FEATURE_INVENTORY.md) |
| H8 | Aesthetic and minimal design | Request pane is narrow at 1440×900 beside two other panes | 2 | [WIQ-UX-016](../product/FEATURE_INVENTORY.md) resizable layouts |
| H9 | Help users recover from errors | 403 "valid license" shown raw; no entitlement guidance | 3 | [WIQ-RET-015](../product/FEATURE_INVENTORY.md), [WIQ-UX-003](../product/FEATURE_INVENTORY.md) |
| H10 | Help and documentation | Capability map hand-written; roadmap duplicated in app | 2 | [WIQ-FND-013](../product/FEATURE_INVENTORY.md) |

## 3. Workflow audit

| Workflow | Today | Gap | Priority |
|---|---|---|---|
| First connection to Work IQ | Create profile → pick scopes → sign in → add MCP connection → hope | No guided path; consent unknown; no sample call | Must ([WIQ-UX-001](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-007](../product/FEATURE_INVENTORY.md)) |
| Run a read-only tool | Select tool → fill form/JSON → Run | Good; schema form exists; large results not virtualized | Should |
| Attempt a write tool | Read-only blocks; approval dialog | Dialog lacks "what will change" preview | Should ([WIQ-SEC-010](../product/FEATURE_INVENTORY.md)) |
| Inspect a failed call | Trace inspector | No wire detail, no correlation-ID copy-for-support | Should ([WIQ-TRC-002](../product/FEATURE_INVENTORY.md), [WIQ-TRC-003](../product/FEATURE_INVENTORY.md)) |
| Run retrieval and judge results | Retrieval Inspector with scores, snippets, KQL | No comparison, no recording as trace, no export | Must/Should ([WIQ-RET-002](../product/FEATURE_INVENTORY.md), [WIQ-RET-005](../product/FEATURE_INVENTORY.md)) |
| Reproduce a bug for someone else | Export request JSON | No sanitized bundle with versions and steps | Should ([WIQ-TRC-007](../product/FEATURE_INVENTORY.md)) |
| Regression-test a tenant | Not possible | Needs assertions, runner, CLI | Should ([WIQ-COL-004](../product/FEATURE_INVENTORY.md)–[WIQ-COL-008](../product/FEATURE_INVENTORY.md)) |

## 4. Information architecture

Current: MCP Playground · Retrieval Inspector · Trace Inspector · Collections · Connections · Settings · Capability map (labelled "Build status").

Problems: (a) the first-run prerequisite (Connections) is near the bottom; (b) "Capability map" is project documentation, not a user tool; (c) there is no place for Work IQ-specific tools (ask, retrieve, doctor) distinct from generic MCP.

Proposed (see [DESIGN_IMPROVEMENTS](./DESIGN_IMPROVEMENTS.md) D-01): a left rail grouped as **Connect** (Connections, Doctor), **Explore** (Work IQ, MCP, Retrieval; later A2A, REST chat), **Inspect** (Traces, Compare), **Automate** (Collections, Evaluate), with Settings and Help pinned at the bottom and the capability map moved under Help. Do not add a group until its first item ships.

## 5. Accessibility observations

- Positive: 17 axe scans pass; read-only toggle always visible and labelled; dialogs have focus return (`useDialogFocusReturn`); Fluent controls provide keyboard behaviour.
- Gaps: native focus indicators on 21 of 195 candidate selectors counted in this audit (method approximate; custom controls may rely on Fluent); WCAG 2.2 target size (24×24 px) unchecked; forced-colors unverified; no manual NVDA/VoiceOver/Narrator pass; tables are not virtualized with proper row semantics yet; charts/gauges ([ScoreGauge](../../apps/desktop/src/components/ScoreGauge.tsx), trace timeline) need text alternatives **(confirm)**.
- Plan: [WIQ-UX-008](../product/FEATURE_INVENTORY.md), [WIQ-UX-009](../product/FEATURE_INVENTORY.md). Automated scans are necessary, not sufficient; do not claim WCAG conformance until the manual pass is done.

## 6. Performance perceptions

Main chunk 779 kB (225 kB gzip) is acceptable for a desktop app but unmeasured at startup in a packaged build ([WIQ-PERF-005](../product/FEATURE_INVENTORY.md)). Large-response rendering is the likely first perceived-performance failure ([WIQ-MCP-018](../product/FEATURE_INVENTORY.md)).

## 7. Prioritized UX recommendations

Top ten by impact appear in [MOSCOW_PRIORITIZATION](../product/MOSCOW_PRIORITIZATION.md) (Top 10 UX improvements). Implementation guidance for each is in [DESIGN_IMPROVEMENTS](./DESIGN_IMPROVEMENTS.md).
