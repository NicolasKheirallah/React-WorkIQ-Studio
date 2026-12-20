# Accessibility audit

**Status:** automated checks pass; the manual screen-reader audit is **not complete**. This
document records what is proven locally and what still needs a person with assistive
technology. It is not a WCAG conformance statement.

## Automated coverage

Run the suite with `pnpm exec playwright test tests/e2e/accessibility-audit.spec.ts
tests/e2e/a11y.spec.ts tests/e2e/design.spec.ts`.

| Check | Where |
|---|---|
| Every one of the 16 hash routes has exactly one level-1 heading and one `main#main-content` landmark, in both dark and light system color schemes. Every route is scanned with axe in both schemes. | `tests/e2e/accessibility-audit.spec.ts` |
| Principal MCP, Retrieval, Traces, Collections, Connections, Settings and Capability-map states and dialogs are scanned, including the connection, approval and command-palette dialogs. | `tests/e2e/a11y.spec.ts` |
| Focused feature scans: permission inspector, privacy inventory, crash-report list, Work IQ REST / Chat / protocol surfaces. | their feature E2E specs |
| The skip link is the first Tab stop and moves focus to the main workspace (`tabindex="-1"`). | `tests/e2e/accessibility-audit.spec.ts` |
| Route changes update a visually-hidden `role="status"` / `aria-live="polite"` / `aria-atomic="true"` message (`MCP Playground page loaded`, etc.). E2E navigates through sidebar links and asserts the new text. | `tests/e2e/accessibility-audit.spec.ts` |
| The command palette is a labelled combobox with `aria-expanded`/`aria-controls`, arrow navigation, Enter, Escape, focus restore and a single readable column. | `tests/e2e/design.spec.ts` |
| Every route reflows at 375 px with zero document/scroller horizontal overflow; the complete capability map filter has `aria-pressed` state. | `tests/e2e/design.spec.ts` |
| Reduced motion is enabled for Playwright and the app uses reduced-motion behavior for scroll/smooth transitions. | `playwright.config.ts`, UI styles |

The axe harness excludes only Fluent UI's non-interactive `i[data-tabster-dummy]` focus
sentinels; all other detected violations fail the test.

## What is still manual

These items have not been evidenced and are not claimed:

- **VoiceOver, NVDA or JAWS walkthroughs** of all workflows, including whether the new
  route-change live-region message is actually announced, and reading order in dynamic
  trace/response panels.
- **Keyboard-only walkthrough** of every dialog, table sorting, resize separator, collection
  import/export and form error path (automation covers the command palette and skip link).
- **Zoom / text spacing** at 200–400% and Windows High Contrast / forced-colors.
- **Usability with a screen reader**: whether status/toast announcements are timely, whether
  form helper/error text is read with the field, and whether labels make sense when taken out
  of visual context.
- **Touch target size, speech input and switch control.**

## Known design limits

- A route change updates `document.title` and announces “<label> page loaded” through a
  visually-hidden polite live region. Focus still remains on the activating control unless the
  user chooses *Skip to workspace*. The announcement text is E2E-tested but its behavior with
  a real screen reader has not been verified.
- Dense trace and JSON panes deliberately use focusable scroll regions and native tab order;
  they are not a substitute for a screen-reader reading-order review.
- The MCP timeline is a visual diagnostic. Its data is also present as text/tables, but the
  graph-like layout has no synthetic screen-reader equivalent.
- `aria-live` status regions exist for toasts, loading and storage warnings; only axe and
  functional assertions cover them, not an actual screen reader.

## Next manual pass

Use a macOS machine with VoiceOver (Safari/WebView or Chromium), a Windows 11 machine with
NVDA, and 200% browser zoom. For each route, record: first focus stop, landmark/heading order,
all controls reachable by Tab, dialog focus placed and restored, error text announced when the
field is focused, and no content clipped at zoom. Attach the date, OS/app version and any
violations to the issue tracker; do not mark the item complete until that evidence exists.

References: [UX_SPEC.md](UX_SPEC.md), [THREAT_MODEL.md](THREAT_MODEL.md),
[CLAIMS.md](CLAIMS.md), and the automated commands in [DEVELOPMENT.md](../DEVELOPMENT.md).
