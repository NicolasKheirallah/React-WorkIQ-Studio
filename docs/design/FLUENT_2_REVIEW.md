# Fluent 2 review

_Review date: 2026-12-19 · Basis: `@fluentui/react-components` 9.75.3 with stock `webLightTheme` / `webDarkTheme`, source inspection of `apps/desktop/src/styles/studio/*` (≈7.9k lines across eight files) and `docs/DESIGN_SYSTEM.md`, and the audit screenshots. Fluent 2 guidance is cited from general knowledge of the system's published principles (tokens, layout, motion, accessibility); **specific token names below should be checked against the installed package before implementation**._

Companions: [UX_AUDIT](./UX_AUDIT.md), [DESIGN_IMPROVEMENTS](./DESIGN_IMPROVEMENTS.md), [SCREEN_BY_SCREEN_REVIEW](./SCREEN_BY_SCREEN_REVIEW.md).

## 1. Compliance snapshot

| Area | Status | Evidence | Gap |
|---|---|---|---|
| Component library | **Aligned** — Fluent UI React v9 used for controls, dialogs, tabs, tooltips, menus; 17 files import `@fluentui/react-components` | grep | Some bespoke controls/layout CSS duplicate Fluent behaviour |
| Theming | **Aligned** — light/dark/system theme switch, stock Fluent themes | [WIQ-UX-014](../product/FEATURE_INVENTORY.md) (retained) | No custom brand ramp via `createLightTheme`/`createDarkTheme`; no density modes |
| Tokens | **Partial** — CSS custom properties exist in `tokens.css`; some values are hard-coded | `styles/studio/tokens.css`; scorecard self-reports 14 unused properties | Convert to Fluent `tokens.*` / CSS variables (`--colorNeutral…`, spacing, radius, typography) and delete unused ([WIQ-UX-011](../product/FEATURE_INVENTORY.md)) |
| Typography | **Partial** — Segoe UI Variable/system stack expected; mono for code | `base.css` **(confirm)** | Use Fluent type ramp (Caption1/Body1/Subtitle/Title) consistently |
| Layout & spacing | **Partial** — 4-px grid assumed; many custom paddings | `pages.css`, `workspace.css` | Spacing from Fluent scale; avoid one-off pixel values |
| Colour & contrast | **Unverified** for custom surfaces and score colours | axe passes in default themes | Contrast audit in both themes and forced-colors |
| Iconography | **Aligned** — Fluent icons | grep | Icon-only buttons need tooltips and `aria-label` (axe passes; manual check) |
| Motion | **Unspecified** | no motion guideline | Use Fluent motion tokens and honour `prefers-reduced-motion` ([WIQ-UX-017](../product/FEATURE_INVENTORY.md)) |
| High contrast / forced colors | **Unverified** | no `forced-colors` rules found by this audit's search **(confirm)** | [WIQ-UX-008](../product/FEATURE_INVENTORY.md) |
| Density / responsive | **Partial** — `responsive.css` has 38 `!important` | grep | Container queries and resizable panels instead of overrides |
| Accessibility | **Partial** — see [UX_AUDIT](./UX_AUDIT.md) §5 | | [WIQ-UX-009](../product/FEATURE_INVENTORY.md) |
| Windows 11 / macOS feel | **Partial** | | Window chrome, title-bar integration and system accent are untested in packaged builds |

## 2. Principles review

Fluent 2's four design principles, applied to this product:

| Principle | How the product does | Next step |
|---|---|---|
| **Natural on every platform** | One web-rendered UI; platform-specific behaviour (title bar, menus, focus rings, shortcuts `Cmd` vs `Ctrl`) not verified on Windows/Linux | Verify shortcut labels per OS; test WebView2 and WebKitGTK rendering ([WIQ-FND-017](../product/FEATURE_INVENTORY.md)) |
| **Built for focus** | Strong: three-pane workspace, calm palette, sticky Run bar | Add resizable/focus-mode layouts ([WIQ-UX-016](../product/FEATURE_INVENTORY.md)); avoid permanent chrome |
| **One for all, all for one** | Needs the manual a11y pass; target sizes unchecked | [WIQ-UX-008](../product/FEATURE_INVENTORY.md), [WIQ-UX-009](../product/FEATURE_INVENTORY.md) |
| **Unmistakably Microsoft** | Stock Fluent themes look Microsoft; limited product identity | A restrained brand ramp and one distinctive motif (the "signal spine"/trace timeline already in `SignalSpine.tsx`) rather than decoration |

## 3. Component mapping

| Product element | Today | Fluent 2 recommendation |
|---|---|---|
| Tool catalog (searchable list) | Custom list | `Tree`/`List` with type-ahead and roving tabindex; group by capability; show full description on selection, not truncated |
| Request editor | `<textarea>` JSON + schema form | CodeMirror 6 with Fluent-styled theme, schema completions and inline diagnostics ([WIQ-UX-004](../product/FEATURE_INVENTORY.md)) |
| Response/Trace tables | Custom | Fluent `DataGrid` with virtualization (or `@tanstack/react-virtual`), sortable, column chooser, row selection ([WIQ-UX-006](../product/FEATURE_INVENTORY.md)) |
| Connection steps | Form | Fluent `Stepper`-like pattern via `ProgressBar` + `Accordion` / numbered cards |
| Permission failures | Raw error text | `MessageBar` (intent=warning/error) with action buttons + `Link` to Learn page |
| Settings | Anchor-nav page | Keep; use `Switch`, `RadioGroup`, `SpinButton`; group with `Card`/`Divider` |
| Dialogs | Fluent `Dialog` + custom focus return | Keep; ensure `DialogTrigger`/`modalType` and consistent button order (primary right) |
| Toasts | **(confirm)** | `Toaster` with `useToastController`; reserve for completed background actions |
| Command palette | Present | Keep; ensure listbox semantics, Esc/Enter, shortcut hints |

## 4. Token convergence plan

1. **Audit** every colour, spacing, radius, shadow, and font value in `styles/studio/*`; classify: Fluent token exists / needs alias / truly custom.
2. **Alias** remaining custom properties to Fluent variables in `tokens.css` so themes (including high contrast) flow through.
3. **Delete** unused properties and the seven dead selectors.
4. **Replace** `!important` overrides with specificity or container-query rules.
5. **Lock in** with a lint rule or script that rejects hard-coded hex colours outside `tokens.css`, and visual-regression snapshots in light, dark and forced-colors ([WIQ-UX-010](../product/FEATURE_INVENTORY.md)).

Acceptance: zero hard-coded colours outside `tokens.css`; zero `!important` in application CSS (except documented utility cases); both themes and forced-colors snapshots reviewed; axe still passes.

## 5. What "award-worthy" should mean here

Not decoration. For this audience it is: **clarity of state, speed, density with legibility, and trust** — every status means what it says; every error has a next action; keyboard-first; no layout shift; sensible defaults. Candidate signature details that remain functional: a retrieval-provenance view ([WIQ-INN-002](../product/FEATURE_INVENTORY.md)), a trace timeline with span-level latency ([WIQ-TRC-008](../product/FEATURE_INVENTORY.md)), and a permission graph ([WIQ-INN-001](../product/FEATURE_INVENTORY.md)). These are Could Have: they must not precede the Must items.
