# Screen-by-screen review

_Review date: 2026-12-19 · Sources: screenshots in [docs/images](../images) (MCP Playground, Retrieval Inspector, Trace Inspector, Connections, connection profile form and Graph scopes, Settings, Capability map), route source in `apps/desktop/src/features/*`, and automated axe scans. Items tagged **(confirm)** were inferred from source and need a live check. Method limits are listed in [UX_AUDIT](./UX_AUDIT.md). Design items (D-nn) are specified in [DESIGN_IMPROVEMENTS](./DESIGN_IMPROVEMENTS.md)._

_Historical note: the screenshots in [docs/images](../images) were refreshed after later theme, layout and trust changes. This review describes the earlier audited build; check the current source and [QUALITY_SCORECARD](../QUALITY_SCORECARD.md) for the present state._

Common criteria for every acceptance list below: keyboard-operable; visible focus; light, dark and forced-colors; loading/empty/error states; axe clean; no raw error objects or tokens displayed.

---

## 1. App shell and navigation (`components/Chrome.tsx`, `app/routes.ts`)

- **Purpose / workflow.** Switch between tools, show active connection and read-only state, open the command palette, switch theme.
- **Navigation.** Hash routes: `mcp`, `retrieval`, `traces`, `collections`, `connections`, `settings`, `roadmap`; unknown hashes fall back to `mcp`. Four stub items marked "planned".
- **Hierarchy / usability.** Read-only indicator always visible (good). No active tenant/account context bar; the shell does not show *which* profile requests will use ([WIQ-FND-006](../product/FEATURE_INVENTORY.md)).
- **Visual.** Calm and consistent with the workspace; custom shell CSS.
- **Accessibility.** Landmark structure **(confirm)**; palette is a dialog with listbox semantics **(confirm)**.
- **Performance.** Routes load eagerly in one 779 kB chunk.
- **Missing states.** Offline indicator ([WIQ-FND-015](../product/FEATURE_INVENTORY.md)); update availability (none yet).
- **Redundancy.** Roadmap hand-duplicated from FEATURES.md.
- **Improvements.** D-01 grouped navigation and stub removal; context bar showing profile · tenant · account with quick switch; lazy-load route chunks.
- **Acceptance.** All nav items open working screens; context bar updates within one render of profile change; Esc closes the palette and returns focus; route chunks split with the main chunk below the budget set in [WIQ-PERF-001](../product/FEATURE_INVENTORY.md).

## 2. MCP Playground (`features/mcp/*`; `McpPlayground.tsx` 796 lines)

- **Purpose / workflow.** Connect to an MCP server (HTTP or stdio), browse tools, edit arguments, run, inspect response, save to a collection.
- **Navigation.** Three panes: tool catalog · request · response; connection dialog; approval dialog; save dialog.
- **Hierarchy.** Sticky Run/Save bar is effective. The request pane is narrow at 1440×900, squeezing the schema form; catalog descriptions are truncated and cannot be read without selecting.
- **Usability.** Schema form plus JSON editing, bounded validator, read-only blocks writes with explanation. Gaps: JSON in a textarea (no completions or diagnostics), one request at a time, no history re-run or templates, no protocol-level view, no list-changed refresh.
- **Visual.** Cohesive; some custom controls differ from Fluent defaults.
- **Accessibility.** Dialog focus return implemented; tool list roving tabindex **(confirm)**; response `<pre>` has no landmark or label **(confirm)**.
- **Performance.** Plain `<pre>` for results; a 16 MB response (the cap) can freeze rendering **(confirm)**.
- **Missing states.** Server disconnected mid-session; list-changed; elicitation required; result too large; protocol-era banner (modern vs legacy) beyond a label.
- **Redundancy.** Connection dialog repeats fields held by Connections profiles.
- **Improvements.** D-05 tabs and drafts; D-07 CodeMirror editor; D-08 response viewer; full-description side panel for the selected tool; era/capability chip with "why" popover; protocol inspector ([WIQ-MCP-005](../product/FEATURE_INVENTORY.md)); history/re-run ([WIQ-WIQ-006](../product/FEATURE_INVENTORY.md)).
- **Acceptance.** Request pane ≥ 480 px at 1440 px width by default; selecting a tool shows its full description and schema; a 16 MB result renders progressively; a disconnected state offers Reconnect and keeps the draft; approval dialog shows redacted arguments and a "what will change" summary ([WIQ-SEC-010](../product/FEATURE_INVENTORY.md)).

## 3. Retrieval Inspector (`features/retrieval/RetrievalPage.tsx`, 782 lines)

- **Purpose / workflow.** Query the Copilot Retrieval API (or run the synthetic demo), review hits, snippets, scores and citations.
- **Hierarchy.** Query and filter controls above, results below, score gauge for hits. Copy distinguishes demo ("Synthetic") from live — good.
- **Usability.** Single query at a time; results are not recorded as traces and cannot be exported or compared; KQL errors silently broaden scope (API behaviour); `relevanceScore` may be absent but UI may assume a gauge **(confirm)**.
- **Visual.** Strong; the signal-style gauge is distinctive.
- **Accessibility.** Gauge needs a text alternative **(confirm)**; results list semantics.
- **Performance.** Max 25 results — low risk.
- **Missing states.** 403 entitlement guidance (the only live evidence is this 403); 429 with `Retry-After`; no results; partial results from connectors; beta-only fields absent.
- **Redundancy.** None significant.
- **Improvements.** [WIQ-RET-002](../product/FEATURE_INVENTORY.md) record runs as traces; [WIQ-RET-006](../product/FEATURE_INVENTORY.md) KQL builder with warning; D-04 permission/licence panel; D-10 comparison; export report ([WIQ-RET-011](../product/FEATURE_INVENTORY.md)); labelling "what the API returned" versus "what Copilot reasoned" (the latter is not observable).
- **Acceptance.** Every live or demo run appears in Traces with surface = retrieval; invalid KQL shows a pre-flight warning; missing score shows "no score returned", never 0; 403 shows the entitlement panel with documented alternatives and "likely cause" wording.

## 4. Trace Inspector (`features/traces/TracesPage.tsx`, `components/TraceTimeline.tsx`)

- **Purpose / workflow.** Review recorded MCP calls, their timing, policy decisions and sanitized payloads.
- **Hierarchy.** List + detail with a timeline; sanitized by default.
- **Usability.** MCP-only; no search/filter/saved views; no comparison; hydration shows 200 rows while memory holds 500 (TD-03); no wire-level data.
- **Visual.** Clear; timeline is coarse (single bar) **(confirm)**.
- **Accessibility.** Timeline needs table alternative **(confirm)**.
- **Performance.** Non-virtualized list; fine for hundreds, not thousands.
- **Missing states.** Corrupt row (TD-10); storage full; retention applied; empty with "run something" action.
- **Improvements.** [WIQ-TRC-011](../product/FEATURE_INVENTORY.md) search/filter; D-09 span timeline; [WIQ-TRC-004](../product/FEATURE_INVENTORY.md) compare; [WIQ-TRC-003](../product/FEATURE_INVENTORY.md) correlation IDs and "copy for support"; export review dialog ([WIQ-SEC-004](../product/FEATURE_INVENTORY.md)).
- **Acceptance.** 5,000 traces scroll at 60 fps (virtualized); filter by surface/status/tool/latency; "Copy for support" yields a sanitized block with IDs only; retention banner explains what was pruned.

## 5. Collections (`features/collections/CollectionsPage.tsx`)

- **Purpose / workflow.** Save, load, import and export MCP requests.
- **Usability.** Flat list; MCP-only; no folders, tags, variables, assertions or runner; import path validated but untested end-to-end ([WIQ-COL-009](../product/FEATURE_INVENTORY.md)).
- **Visual / a11y.** Standard list; **(confirm)** keyboard reorder absent.
- **Missing states.** Import error report; duplicates; version mismatch on import.
- **Improvements.** [WIQ-COL-002](../product/FEATURE_INVENTORY.md) folders/tags; [WIQ-COL-003](../product/FEATURE_INVENTORY.md) typed requests; [WIQ-FND-005](../product/FEATURE_INVENTORY.md) environments; [WIQ-COL-004](../product/FEATURE_INVENTORY.md)–[WIQ-COL-007](../product/FEATURE_INVENTORY.md) assertions, runner, CLI.
- **Acceptance.** A collection with environment variables runs headlessly with identical results to the UI against the mock server; import of a malformed file reports each error without partial import.

## 6. Connections (`features/connections/ConnectionsPage.tsx`, 985 lines)

- **Purpose / workflow.** Manage Entra app profiles (tenant, client ID, scopes per resource), sign in/out.
- **Hierarchy.** Long page mixing profile list, form and Graph scopes; the profile form is dense.
- **Usability.** "Configured" badge reflects scope selection only; no consent diagnostics, token claims inspector, connection test, or app-registration helper; one resource per profile is enforced (good, but unexplained **(confirm)**).
- **Visual.** Clear; the Graph scopes selector is thorough.
- **Accessibility.** Long form needs grouped fieldsets and error summary **(confirm)**.
- **Missing states.** Consent required; admin consent required; CA claims challenge; token expiring; keychain unavailable (Linux without Secret Service).
- **Improvements.** D-02, D-03; [WIQ-AUTH-006](../product/FEATURE_INVENTORY.md) claims inspector (redacted); [WIQ-AUTH-009](../product/FEATURE_INVENTORY.md) registration helper; split into `ProfileList`, `ProfileForm`, `ConnectionTest`.
- **Acceptance.** Five-segment status as in D-03; "Test connection" returns step results; keychain failure shows an actionable message; page split so no component exceeds ~400 lines.

## 7. Settings (`features/settings/SettingsPage.tsx`)

- **Purpose / workflow.** Preferences (theme, read-only defaults, limits), data management.
- **Hierarchy.** Anchor navigation along the left is effective.
- **Usability.** Missing: shortcut map, retention controls (needs [WIQ-FND-003](../product/FEATURE_INVENTORY.md)), storage usage and wipe per tenant ([WIQ-SEC-008](../product/FEATURE_INVENTORY.md)), diagnostics export ([WIQ-FND-012](../product/FEATURE_INVENTORY.md)), about/version/update.
- **Accessibility.** Anchors are links with heading targets **(confirm)**.
- **Improvements.** Add "Data & privacy" section (location, size, retention, wipe, what is stored); "Diagnostics" section with Copy diagnostics; "Shortcuts" section.
- **Acceptance.** Storage size shown and wipe confirmed with a count; retention change applied and explained; diagnostics block contains no token or tenant content.

## 8. Capability map (`features/roadmap/RoadmapPage.tsx`)

- **Purpose.** Show what is built versus planned.
- **Problem.** Hand-copied from FEATURES.md; it is project documentation, in the product's main navigation.
- **Improvements.** Generate from the manifest ([WIQ-FND-013](../product/FEATURE_INVENTORY.md)); move under Help; show verification state (mock-verified / live-verified / not verified) instead of a binary shipped/planned.
- **Acceptance.** Content is generated from the manifest; a docs gate fails if FEATURES.md and the manifest disagree.

## 9. Command palette (`components/Chrome.tsx`)

- **Purpose.** Navigate, change theme, toggle read-only, switch layouts, open docs.
- **Improvements.** Add actions for tools, saved requests, profiles, recent traces ([WIQ-FND-009](../product/FEATURE_INVENTORY.md)); show shortcuts; fuzzy matching with highlights.
- **Acceptance.** Type-ahead selects within 100 ms for 1,000 entries; screen reader announces result counts.

## 10. Dialogs: connection, approval, save, confirm

- **Connection dialog.** Duplicates profile fields; stdio trust is a checkbox (UI-only trust — see SR-03); replace with a Rust-backed trust prompt that shows the exact command, args and environment keys ([WIQ-SEC-003](../product/FEATURE_INVENTORY.md)). Acceptance: a stdio command cannot start without a trust record created by this prompt.
- **Approval dialog.** Shows tool and arguments; add redacted-argument diff, reason, and "what will change" ([WIQ-SEC-010](../product/FEATURE_INVENTORY.md)); approval returns a single-use token ([WIQ-SEC-001](../product/FEATURE_INVENTORY.md)). Acceptance: approving a different argument set fails.
- **Save dialog / confirm dialog.** Keep; verify consistent button order and focus return.

## 11. Screens that do not exist yet (design briefs)

| Screen | Feature | Purpose | Key design decision |
|---|---|---|---|
| Work IQ Ask/Retrieve playground | [WIQ-WIQ-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-003](../product/FEATURE_INVENTORY.md) | Purpose-built forms over the generic MCP tools | Show the underlying MCP call beside the form so users learn the protocol |
| Work IQ Doctor | [WIQ-WIQ-007](../product/FEATURE_INVENTORY.md) | Tenant capability checklist | Each check cites its evidence and says "not checked" rather than guessing |
| Evaluation lab | [WIQ-EVL-002](../product/FEATURE_INVENTORY.md)–[WIQ-EVL-005](../product/FEATURE_INVENTORY.md) | Datasets, runs, regressions | Lightweight; interchange with Copilot RAG Benchmark ([WIQ-EVL-006](../product/FEATURE_INVENTORY.md)) rather than rebuilding it |
| A2A explorer | [WIQ-A2A-001](../product/FEATURE_INVENTORY.md)–[WIQ-A2A-004](../product/FEATURE_INVENTORY.md) | Agent card, tasks, streams | Task timeline sharing the trace span component |
| Compare | [WIQ-TRC-004](../product/FEATURE_INVENTORY.md), [WIQ-RET-005](../product/FEATURE_INVENTORY.md) | Side-by-side runs | One diff component for traces and retrieval hits |
