# Work IQ Studio design system

Work IQ Studio uses a Microsoft Fluent 2 developer-workbench layout built on Fluent UI React v9. It is an independent open-source project, not affiliated with Microsoft; this document describes the UI tokens and layout rules implemented in `apps/desktop/src/styles/studio/` and `apps/desktop/src/theme.ts`.

## Design principles

1. **Fluent first:** use Fluent UI React v9 components and theme tokens for color, typography, focus rings, dialogs, and motion.
2. **Content first:** requests, responses, evidence, and traces carry visual weight while app chrome stays neutral.
3. **One surface, clear rhythm:** prefer a single bordered work surface divided by hairlines over nested cards.
4. **Purposeful color:** brand blue marks primary actions, selection, and measured metrics; status tokens mark outcomes; synthetic state is always labelled in text.
5. **Progressive density:** keep common actions visible and place raw JSON, diagnostics, and limits one click away.
6. **Explicit state:** never invent metrics, latency, or decorative statuses. Synthetic, live, unverified, and planned states stay visible.
7. **Restrained motion:** animate only route transitions, overlays, and state changes, and disable motion under `prefers-reduced-motion: reduce`.

## Theme foundation

- **Theme source:** stock Fluent UI React v9 `webLightTheme` and `webDarkTheme` in `apps/desktop/src/theme.ts`, paired with a Segoe UI Variable and Cascadia Code type stack. Default preference is **Follow system**. `tokens.css` mirrors the Fluent values used by studio CSS; keep it in sync whenever `theme.ts` changes.
- **Light theme:** neutral surfaces (`#f5f5f5` canvas, `#fafafa` chrome, `#ffffff` surface, `#242424` primary text) with `#0f6cbd` brand fill, `#115ea3` brand hover, and `#ebf3fc` soft brand tint.
- **Dark theme:** dark neutrals (`#141414` canvas, `#1f1f1f` chrome, `#292929` surface, `#ffffff` primary text) with `#479ef5` brand foreground, `#115ea3` solid brand fill, and `#0c3b5e` selection fill.
- **Semantic color:** Fluent red, orange, and green status tokens indicate errors, warnings, and success only, never decoration.
- **Borders and elevation:** Fluent neutral strokes define structure. Selected rows use a subtle fill plus a 2 px inset accent trace. Shadows appear only on floating overlays (dialogs, command palette, toasts).
- **Plain surfaces:** no background dot grids, gradients, or glass effects.

Route all colors through `tokens.css` rather than introducing ad-hoc color literals in components (the only literals outside `tokens.css` are theme preview swatches).

## Typography

| Role | Font stack | Size and weight | Usage |
|---|---|---|---|
| Page title | Segoe UI Variable Display, system display fallback | 26–28 px / 600 | One H1 per page |
| Section title | Segoe UI Variable Display | 18–22 px / 600 | Detail and major section headings |
| Body UI | Segoe UI Variable Text, system UI fallback | 14 px / 400–600 | Default interface text |
| Dense metadata | Segoe UI Variable Text | 11.5–12.5 px / 500–600 | Timestamps, hints, tags |
| Stamp or chip | Segoe UI Variable Text | 11.5 px / 600 | Literal status labels only |
| Code or identifier | Cascadia Code, ui-monospace fallback | 12–12.5 px / 500–600 | JSON, IDs, tool names |

Numbers use tabular figures. Headings and labels use sentence case; uppercase is reserved for literal status tokens required by existing tests. Essential text stays at or above 11.5 px.

## Spacing, shape, and layout

- **Spacing scale:** 4, 8, 12, 16, 20, 24, 32, 40 px. Group related items tighter than unrelated sections.
- **Border radius:** 4 px stamps, 6 px controls, 8 px rows, 12 px panes, 16 px overlays.
- **Navigation shell:** 248 px sidebar at 1440 px and wider, 64 px icon rail from 761 px to 1439 px, and two-row horizontal navigation at 760 px and narrower. The top bar is 48 px tall and tightens on narrow screens.
- **Page width:** 1280 px maximum content width (1120 px for Settings).
- **MCP Playground:** three resizable columns at desktop width (tool catalog, request/response column, and timeline margin) that reflow to a single scrolling column on narrow screens. Every resize handle is visible and keyboard-focusable.
- **Master-detail pages:** Traces and Connections use a single bordered master-detail container that stacks into a top rail on narrow screens.
- **Density:** Settings offers **Comfortable** and **Compact** modes. Compact tightens padding and row height without hiding labels or actions.

## Components

Fluent UI React v9 supplies `Button`, `Input`, `Textarea`, `Checkbox`, `Switch`, `Dialog`, `MessageBar`, and theme plumbing. Custom CSS handles layout, typography, and data presentation.

- **Command palette:** single vertical column with `role="combobox"`, `aria-activedescendant`, `listbox`/`group` semantics, and Escape to close.
- **Status stamps:** sentence case where possible, always paired with text or an icon so color is never the sole cue.
- **Tool access badges:** icon plus text (`read`, `write`, `review`) with an accessible name.
- **Retrieval hits:** numbered evidence ledger with metadata, extract text, and relative scores rather than identical card stacks.
- **JSON viewer:** monospace, syntax-highlighted for the first 80,000 characters, selectable, keyboard-scrollable, and explicit about truncation.
- **Execution timeline:** client-observed spans only, with text labels and durations on every row.
- **Empty states:** concise explanation with one primary next action.
- **Overlays:** Fluent `Dialog` with focus trapping, Escape dismissal, and focus restoration.

## Motion

| Token | Value | Usage |
|---|---|---|
| Fast | 120 ms | Hover, color, and focus feedback |
| Base | 180 ms | Route entry, toast entry, disclosures |
| Entrance easing | `cubic-bezier(0.1, 0.9, 0.2, 1)` | Overlays and reveals |
| Standard easing | `cubic-bezier(0.33, 0, 0.67, 1)` | State transitions |

`prefers-reduced-motion: reduce` removes animation and transition durations. There are no looping decorative animations, parallax effects, or scroll hijacking.

## Localization readiness

The interface is currently English only. Before adding translations, extract visible strings from components, keep protocol names, scopes, and error codes untranslated, and switch directional styles to logical CSS properties for RTL layouts. Dates and times already format through `Intl` using the reader's locale.

## Accessibility contract

- Target **WCAG 2.2 AA**.
- Use native HTML or Fluent controls in logical DOM order with explicit accessible names.
- Draw a 2 px `:focus-visible` ring on custom controls and preserve native Fluent focus indicators.
- Land the skip link on focusable `#main-content`.
- Associate dialog titles and descriptions through Fluent, dismiss with Escape, and restore focus to the opener.
- Meet a 24 px minimum hit target for icon buttons and interactive rows (32 px at 375 px width); the 9 px resize handle is a drag affordance.
- Announce toasts and validation through live regions, stating cause and next action in error messages.
- Support `forced-colors: active` with visible borders and system `Highlight` selection colors.
- Verify contrast in both light and dark themes across idle, hover, selected, and disabled states.
- Keep layouts usable at 200% zoom and 375 px width without clipping or horizontal scroll.

## References

- [Fluent 2 Design System](https://fluent2.microsoft.design/)
- [Fluent UI React v9 theming](https://react.fluentui.dev/?path=/docs/theme-theme-designer--docs)
- [Fluent UI React v9 accessibility](https://react.fluentui.dev/?path=/docs/concepts-developer-accessibility--docs)
- [Microsoft Windows design guidelines](https://learn.microsoft.com/en-us/windows/apps/design/)
