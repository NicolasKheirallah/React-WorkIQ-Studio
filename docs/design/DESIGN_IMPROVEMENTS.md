# Design improvements

_Specific, implementable design recommendations with feature IDs, implementation guidance and acceptance criteria. Findings behind them are in [UX_AUDIT](./UX_AUDIT.md) and [FLUENT_2_REVIEW](./FLUENT_2_REVIEW.md); screen-level criteria are in [SCREEN_BY_SCREEN_REVIEW](./SCREEN_BY_SCREEN_REVIEW.md). Priorities follow [MOSCOW_PRIORITIZATION](../product/MOSCOW_PRIORITIZATION.md)._

Design constraints for every item: Fluent UI React v9 components first; light, dark and forced-colors; keyboard path for every action; loading, empty and error states; no new layout shift; copy states what is known, never what is hoped.

## D-01 Task-oriented navigation (Should, P2–P3)

**Change.** Group the left rail as Connect / Explore / Inspect / Automate; move "Capability map" under Help; remove the four "planned" stubs ([WIQ-UX-007](../product/FEATURE_INVENTORY.md), P2, 1 day). Add groups only when their first item ships.
**Implementation.** `app/routes.ts` gains `group`; the sidebar renders Fluent `NavDrawer`/`NavSectionHeader`-style headings; persisted collapse state in preferences.
**Acceptance.** Every nav item opens a working screen; the roadmap lives in one place; Tab/arrow navigation follows the rail order; a11y name for each group.

## D-02 Guided first run (Must, P2 — [WIQ-UX-001](../product/FEATURE_INVENTORY.md))

**Change.** A four-step checklist on first launch and reachable from Help: 1 Register an app (copyable redirect URI, scopes, admin-consent link; [WIQ-AUTH-009](../product/FEATURE_INVENTORY.md)); 2 Sign in; 3 Test connection ([WIQ-AUTH-007](../product/FEATURE_INVENTORY.md)); 4 Run a sample read-only call. Each step has states: not started / in progress / done / failed with a reason and corrective action. A "Use synthetic data" path stays available.
**Implementation.** `OnboardingChecklist` driven by a Rust `connection_test` command that returns an ordered result list (discover → token → tools/list → sample call); persists progress per profile.
**Acceptance.** A new user reaches step 4 with the mock server without reading docs; on a mock 403 the failing step shows required scopes and consent state; screen reader announces step status changes.

## D-03 Truthful connection status (Must, P2 — [WIQ-AUTH-005](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-007](../product/FEATURE_INVENTORY.md))

**Change.** Replace the "configured" badge with a five-segment status: Registered · Scopes · Consent · Token · Verified call, each green/amber/grey with a tooltip citing the evidence (e.g. "Token acquired 12:03; audience api://workiq.svc.cloud.microsoft; scope WorkIQ.Read"). Never show green for a stage not actually observed.
**Implementation.** Status model in Rust; claims decoded locally (redacted); consent state from token `scp` claim versus requested scopes.
**Acceptance.** Mock scenarios (no consent, partial scopes, expired token, CA claims challenge) each produce the expected segment states; no "configured" wording remains.

## D-04 Permission-failure panel (Should, P2 — [WIQ-UX-003](../product/FEATURE_INVENTORY.md))

**Change.** A reusable `MessageBar` panel: what failed, which permission/licence is probably missing, current state, and buttons ("Copy admin-consent link", "Re-sign in with updated scopes", "Open Learn page"). Used by MCP, Retrieval, REST chat and Graph.
**Implementation.** Error classifier in Rust ([WIQ-AUTH-008](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-012](../product/FEATURE_INVENTORY.md)) returning `{kind, evidence, actions[]}`; panel renders actions.
**Acceptance.** The known 403 "valid license" case maps to an entitlement message with the documented alternatives, labelled "likely cause", not "cause".

## D-05 Workspace tabs and persistent drafts (Should, P3 — [WIQ-UX-002](../product/FEATURE_INVENTORY.md), [WIQ-MCP-019](../product/FEATURE_INVENTORY.md))

**Change.** Open requests as tabs (MCP call, retrieval query, later REST/A2A); drafts survive route changes and restart; unsaved marker; reopen closed tab.
**Implementation.** `workspaceStore` (Zustand) holding documents `{id, kind, state, dirty}`; persisted through the document store with schema version ([WIQ-FND-002](../product/FEATURE_INVENTORY.md)); pages become editors for a document.
**Acceptance.** Navigating away and back restores text, cursor and response; app restart restores open tabs; Ctrl/Cmd+W closes; ≥10 tabs without layout break.

## D-06 Resizable, persisted panes with presets (Could, P7 — [WIQ-UX-016](../product/FEATURE_INVENTORY.md))

**Change.** Draggable dividers between catalog / request / response; presets (balanced, request-focus, response-focus, vertical stack); double-click divider resets; sizes persisted per route.
**Implementation.** CSS grid with CSS variables updated by pointer events; keyboard resize with arrow keys on the divider (`role="separator"`, `aria-valuenow`).
**Acceptance.** Pane widths persist; keyboard-only resizing works; minimum widths prevent clipped controls at 1100 px.

## D-07 Request editor v2 (Should, P3 — [WIQ-UX-004](../product/FEATURE_INVENTORY.md))

**Change.** CodeMirror 6 for JSON with schema-driven completions, inline diagnostics from the bounded validator, folding, and a form/JSON toggle that preserves values.
**Implementation.** Lazy-loaded chunk (watch [WIQ-PERF-001](../product/FEATURE_INVENTORY.md) budget); validator diagnostics mapped to CM lint markers; theme from Fluent tokens.
**Acceptance.** Completion for required properties and enums; error list navigable by keyboard; accessible name and screen-reader labelled; bundle increase ≤ the agreed budget.

## D-08 Response viewer v2 (Should, P3 — [WIQ-UX-005](../product/FEATURE_INVENTORY.md), [WIQ-MCP-018](../product/FEATURE_INVENTORY.md))

**Change.** Collapsible, searchable tree view with copy-JSONPath, raw/pretty toggle, virtualized rendering for large payloads, "download raw" for >1 MB; structured and text content shown separately.
**Implementation.** Virtualized tree (`@tanstack/react-virtual`); parse off the main thread via a Worker for >1 MB.
**Acceptance.** A 16 MB synthetic response opens without freezing the UI for more than 100 ms per frame in the E2E perf test; search highlights and jumps.

## D-09 Trace timeline with spans (Should, P4–P5 — [WIQ-TRC-002](../product/FEATURE_INVENTORY.md), [WIQ-TRC-008](../product/FEATURE_INVENTORY.md))

**Change.** Waterfall timeline for a multi-step run: discover → token → request (DNS/connect/TLS/TTFB) → tool → response; click a span to open its sanitized request/response; compare two traces side by side ([WIQ-TRC-004](../product/FEATURE_INVENTORY.md)).
**Implementation.** Spans from the Rust recorder ([architecture AW-04](../engineering/ARCHITECTURE_REVIEW.md)); SVG/HTML timeline using Fluent colours; text alternative as a table.
**Acceptance.** Span durations sum to total within tolerance; keyboard focus moves span by span; table alternative contains identical data.

## D-10 Retrieval comparison view (Should, P3 — [WIQ-RET-005](../product/FEATURE_INVENTORY.md))

**Change.** Two result columns with hits aligned by URL: appeared/disappeared/rank moved/score delta; filter by data source; export. Copy states "order is not guaranteed by the API" because results are unordered.
**Implementation.** Pure diff function in `packages/core`; UI over a shared hit row component.
**Acceptance.** Unit tests for diff edge cases (missing `relevanceScore`, duplicates); screen reader reads a delta summary per row.

## D-11 Empty, loading, error states (Should, P2/P7 — [WIQ-UX-012](../product/FEATURE_INVENTORY.md))

**Change.** Every screen gets a defined state table: empty (with the single next action), loading (skeleton for lists, progress for calls, elapsed timer after 2 s), error (classified + retry), offline. Per-route error boundary with "copy diagnostics" ([WIQ-FND-011](../product/FEATURE_INVENTORY.md), [WIQ-FND-012](../product/FEATURE_INVENTORY.md)).
**Acceptance.** A story/E2E per state per screen; no raw stack trace to the user; axe passes in each state.

## D-12 Accessibility completion (P7 — [WIQ-UX-009](../product/FEATURE_INVENTORY.md) Must, [WIQ-UX-008](../product/FEATURE_INVENTORY.md) Should)

**Change.** Forced-colors rules; 24×24 px minimum targets; focus visible on every interactive element; live regions for run status; text alternatives for gauges and timelines; manual NVDA + Narrator + VoiceOver pass with a written report.
**Acceptance.** Report committed with fixes; no known blockers; claims limited to what was tested.

## D-13 Motion guideline (Could, P7 — [WIQ-UX-017](../product/FEATURE_INVENTORY.md))

Use Fluent motion tokens (duration/curve) for panels, dialogs and list changes; no motion beyond 200 ms for functional transitions; disable non-essential motion under `prefers-reduced-motion`. Acceptance: reduced-motion E2E asserts no animation on route change.

## D-14 Density and theming (Could, P7)

Compact/comfortable density; optional restrained brand ramp via `createLightTheme`/`createDarkTheme` with contrast verified against Fluent's accessible ramp. Acceptance: both themes and forced-colors snapshots pass review.

## Order of delivery

D-01 (stub removal) and D-11 (state coverage) are cheap and land early; D-02/D-03 belong with the Connection Manager work in P2; D-04 with P2 (it needs the error classifier); D-05, D-07, D-08 and D-10 with the Work IQ/Retrieval depth in P3; D-09 in P4 (its latency charts, WIQ-TRC-008, in P5); D-12–D-14 in P7. Do **not** start token convergence ([WIQ-UX-011](../product/FEATURE_INVENTORY.md)) in the same branch as any page refactor.
