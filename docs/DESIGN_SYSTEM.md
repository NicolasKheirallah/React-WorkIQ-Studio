# Work IQ Studio design system

**Direction:** an authentic Microsoft Fluent 2 developer workbench — warm-neutral, crisp and quietly capable. Work IQ Studio is an independent open-source project, not a Microsoft product; this document describes the design system it uses, not affiliation.

The implementation lives in `apps/desktop/src/styles/studio/` and `apps/desktop/src/theme.ts`. The studio stylesheet is split by purpose under `styles/studio/` and loaded through `index.css`.

## Design principles

1. **Fluent first.** Use Fluent UI React v9 components and theme tokens as the source of truth for colour, type, focus, controls, dialogs and motion.
2. **Content first.** The request, response, evidence and trace carry the colour and the pixels. Chrome stays quiet.
3. **One surface, clear rhythm.** Prefer one bordered work surface divided by hairlines over a wall of cards.
4. **Colour has a job.** Brand blue marks action and measured work; status tokens mark outcomes; synthetic state is labelled in text.
5. **Progressive density.** The fast path stays visible, while raw JSON, diagnostics and limits are one action away.
6. **Truth in every state.** No invented metrics, fake latency or decorative statuses. Synthetic, live, unverified and planned states stay explicit.
7. **Motion explains change.** Only route entry, overlays and state changes move. Reduced motion removes them.

## Theme foundation

- **Theme source:** stock Fluent UI React v9 `webLightTheme` / `webDarkTheme` in `apps/desktop/src/theme.ts`, plus a Windows-first Segoe UI Variable / system typography stack and Cascadia Code. Studio identity lives in layout (`styles/studio/ledger.css`) and evidence presentation, not a custom palette; default preference **Follow system**. `tokens.css` copies the Fluent values used by the studio stylesheet — keep it in sync when `theme.ts` changes.
- **Light:** Fluent neutral surfaces — `#f5f5f5` canvas, `#fafafa` chrome, `#ffffff` surface, `#242424` primary text; `#0f6cbd` brand fill with white text, `#115ea3` brand hover/strong, `#ebf3fc` soft brand tint.
- **Dark:** Fluent dark neutrals — `#141414` canvas, `#1f1f1f` chrome, `#292929` surface, `#ffffff` primary text; `#479ef5` brand foreground, `#115ea3` solid brand fill, `#0c3b5e` selection/pressed.
- **Brand colour means** action, selection and measured evidence (score gauges, timeline spans). Status colours remain Fluent red/orange/green.
- **Semantic colour:** Fluent status tokens for success, warning and danger. They are never used as decoration.
- **Borders:** Fluent neutral strokes. Selection uses a restrained brand or neutral fill plus a 2 px inset trace.
- **Elevation:** shadows only on floating layers (dialogs, command palette, toasts).
- **No canvas texture:** no dot grid, radial wash, gradient or glass effect.

Every CSS role funnels through `tokens.css`; components should not introduce new one-off palette values.

## Typography

| Role | Face | Size / weight | Use |
|---|---|---|---|
| Page title | Segoe UI Variable Display, system display fallback | 26–28 px / 600 | One per page |
| Section title | Segoe UI Variable Display | 18–22 px / 600 | Detail and major section heads |
| Body UI | Segoe UI Variable Text, system UI fallback | 14 px / 400–600 | Default interface text |
| Dense metadata | Segoe UI Variable Text | 11.5–12.5 px / 500–600 | Timestamps, hints, tags |
| Stamp / chip | Segoe UI Variable Text | 11.5 px / 600 | Literal status only |
| Code / identifier | Cascadia Code, ui-monospace fallback | 12–12.5 px / 500–600 | JSON, IDs, tool names |

Numbers use tabular figures. Titles and labels are sentence case; tracked uppercase is reserved for literal status values required by existing copy/tests. Essential text does not fall below 11.5 px.

## Space, shape and layout

- **Spacing scale:** 4, 8, 12, 16, 20, 24, 32, 40 px. Related items sit closer than unrelated sections.
- **Radius ladder:** 4 px stamps → 6 px controls → 8 px rows → 12 px panes → 16 px overlays.
- **Shell:** 248 px sidebar at ≥1440 px; 64 px icon rail from 761–1439 px; two-row horizontal navigation at ≤760 px. 48 px top bar; it tightens on narrow screens.
- **Pages:** max 1280 px content (1120 px for Settings); generous gutters at 1920 px.
- **MCP Playground:** one resizable work surface with three columns at desktop width — the tool index, one scrolling reading column holding the request above the response, and the measured timeline margin. Narrower widths reflow to a single scrolling workspace. Every resizable panel has a visible, keyboard-focusable separator.
- **Master-detail pages:** Traces and Connections use one bordered master-detail surface. At narrow widths the list becomes a horizontal rail above detail.
- **Density:** Settings exposes **Comfortable** and **Compact**. Compact tightens row heights and padding; it never hides labels or actions.

## Components

Fluent UI React v9 supplies `Button`, `Input`, `Textarea`, `Checkbox`, `Switch`, `Dialog`, `MessageBar` and theme plumbing. Custom CSS only supplies layout, type and data presentation on top.

- **Command palette:** single vertical column; arrow-key selection with `aria-activedescendant`, `role=combobox/listbox/group`, Esc to close. Actions and navigation live in the same search index.
- **Status stamps:** small, sentence-case where possible, always paired with text or an icon. Colour is never the only cue.
- **Tool access:** icon + word (`read`, `write`, `review`) plus accessible name, not a colour-only dot.
- **Sources / retrieval hits:** an evidence ledger with numbered entries, metadata, extract text and semantic scores; not a stack of identical cards.
- **JSON:** monospace, syntax-coloured for the first 80 000 characters, selectable and keyboard-scrollable, with truncation flagged.
- **Timeline:** client-observed spans only; one accent ladder, semantic error/cancelled colours, text label + duration for every row. The three-node **signal spine** appears on timeline headings and the active navigation trace.
- **Empty states:** a composed invitation with one primary next step, not a dashed box.
- **Overlays:** Fluent Dialog focus trap and dismissal; association errors stay inline where they can be fixed.

## Motion

| Token | Value | Use |
|---|---|---|
| Fast | 120 ms | Hover, colour and focus feedback |
| Base | 180 ms | Route entry, toast entry, disclosure |
| Easing | `cubic-bezier(0.1, 0.9, 0.2, 1)` | Entrance |
| Standard | `cubic-bezier(0.33, 0, 0.67, 1)` | State changes |

`prefers-reduced-motion: reduce` removes animation and transition duration. There are no infinite decorative animations, parallax or scroll hijacking.

## Accessibility contract

- Target **WCAG 2.2 AA**.
- Every interactive element is a native or Fluent control, in logical DOM order, with an accessible name.
- `:focus-visible` draws a 2 px focus ring on custom controls; Fluent controls keep their native visible focus indicator. The skip link lands on a focusable `main`.
- Dialog title/description association through Fluent; Escape closes; focus is returned to the opener after close (all dialogs verified).
- Icon buttons and interactive rows meet the 24 px minimum target; at 375 px all controls meet a 32 px target bar. The 9 px resize separator is an essential drag affordance.
- Live regions announce toasts and validation. Errors state cause and next step.
- `forced-colors: active` restores borders/outlines and uses system Highlight for selection.
- Colour contrast is checked in light and dark, including hover/selected/disabled states, not just idle pages.
- Layout is usable at 200% zoom and at 375 px: no clipping or horizontal scroll.

## Validation on the 0.1 alpha build

Development-time visual and QA reviews informed the 0.1 alpha design; their raw working screenshots, scripts and reports were temporary working evidence and are not shipped in the repository. Those reviews ran on earlier builds during development and do not certify later UI changes.

The merged tree is verified by the automated gates and accessibility checks recorded in [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md): typecheck, lint, unit tests, Rust tests, Playwright functional tests and axe scans, the docs gate and the production build. Manual screen-reader passes, real browser 200% zoom UI tests, Windows/Linux packaged builds and live Microsoft 365 calls remain unverified.

## 16-metric review rubric

Every release-facing design review scores all 16 metrics from 0–10. A metric below 9.0 is a blocker requiring a fix and re-score. Evidence must name the screen, theme, viewport, interaction and tool used.

| # | Metric | Evidence expected |
|---|---|---|
| 1 | Visual hierarchy | Screen evidence: title → content → secondary intent visible in 3 seconds |
| 2 | Microsoft first-party identity | Token/theme inspection + screenshots showing Fluent type, surfaces, brand and controls |
| 3 | Fluent 2 consistency | Cross-page review of controls, focus, selection, dialogs, navigation |
| 4 | Typography | Rendered-size inventory; no tracked caps or essential text below 11.5 px |
| 5 | Colour and theming | Contrast checks in light/dark alternating surfaces and status colours |
| 6 | Layout, spacing, alignment | 1440/1280/1920 screenshots; spacing rhythm and alignment inspection |
| 7 | Component and data craft | Tool catalog, timeline, JSON, forms, lists, evidence ledger reviewed in states |
| 8 | Interaction and motion | Tab/hover/pressed/focus tests; reduced-motion check |
| 9 | Information architecture | Route map, page headings, empty-state next steps, capability map |
| 10 | Onboarding and discoverability | Demo entry, command palette, shortcuts, contextual guidance |
| 11 | Developer productivity | Run → inspect → trace → save flow; density preference; keyboard path |
| 12 | State coverage | Empty, loading, error, cancelled, blocked, planned, success, disabled |
| 13 | Accessibility | axe scans, keyboard-order/visible-focus script, contrast, screen-reader labels |
| 14 | Responsive and zoom | 375/768/1280/1440/1920 and 720×450 (200% reflow) overflow + clipping scans |
| 15 | Performance | Chromium production-build profile: FCP, long tasks, heap, bundle/CSS sizes, interaction timing |
| 16 | Design-system maintainability | Tokens centralised, styles split, no legacy stylesheet, coverage of semantic roles |

## References

- [Fluent 2 Design System](https://fluent2.microsoft.design/)
- [Fluent UI React v9 theming](https://react.fluentui.dev/?path=/docs/theme-theme-designer--docs)
- [Fluent UI React v9 accessibility](https://react.fluentui.dev/?path=/docs/concepts-developer-accessibility--docs)
- [Microsoft Windows design guidelines](https://learn.microsoft.com/en-us/windows/apps/design/)
