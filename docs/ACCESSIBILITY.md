# Accessibility audit

**Status:** automated checks pass, but the manual screen-reader audit is **not complete**. This document records what local automation verifies and what still requires manual testing with assistive technology. It is not a WCAG conformance statement.

## Automated coverage

Run the accessibility suites with:

```bash
pnpm exec playwright test tests/e2e/accessibility-audit.spec.ts tests/e2e/a11y.spec.ts tests/e2e/design.spec.ts
```

| Check | Test location |
|---|---|
| All 16 hash routes have exactly one level-1 heading, one `main#main-content` landmark, and zero axe violations in both dark and light system color schemes. | `tests/e2e/accessibility-audit.spec.ts` |
| Core views and dialogs (MCP, Retrieval, Traces, Collections, Connections, Settings, Capability map, connection dialog, approval dialog, and command palette) pass axe scans. | `tests/e2e/a11y.spec.ts` |
| Feature-specific scans cover Permission inspector, Privacy center, crash-report list, Work IQ REST, Copilot Chat, and protocol views. | Feature E2E specs |
| The skip link is the first Tab stop and moves focus to `#main-content` (`tabindex="-1"`). | `tests/e2e/accessibility-audit.spec.ts` |
| Route changes update a visually hidden `role="status"` (`aria-live="polite"`, `aria-atomic="true"`) announcement (for example, `MCP Playground page loaded`). | `tests/e2e/accessibility-audit.spec.ts` |
| The command palette uses combobox semantics (`aria-expanded`, `aria-controls`), arrow navigation, Enter, Escape, focus restoration, and a single column. | `tests/e2e/design.spec.ts` |
| Every route reflows at 375 px with zero horizontal overflow; capability map filters expose `aria-pressed`. | `tests/e2e/design.spec.ts` |
| Reduced motion is enabled in Playwright and honored by UI transitions. | `playwright.config.ts`, UI styles |

The axe harness excludes only Fluent UI's non-interactive `i[data-tabster-dummy]` focus sentinels. Every other detected violation fails the test.

## Remaining manual checks

The following checks have not been run and are not claimed:

- **Screen-reader walkthroughs (VoiceOver, NVDA, JAWS):** verifying that route-change announcements fire reliably and that reading order makes sense in dynamic trace and response panes.
- **Full keyboard-only walkthrough:** testing every dialog, table sort control, resize separator, collection import/export flow, and form error state beyond the command palette and skip link.
- **Zoom and high contrast:** verifying 200% to 400% zoom, text spacing, and Windows High Contrast (`forced-colors`).
- **Screen-reader usability:** confirming that toast announcements are timely, form helper and error text read with their fields, and labels make sense out of visual context.
- **Alternative inputs:** touch target sizes, speech input, and switch control.

## Known design limits

- Route changes update `document.title` and announce `"<label> page loaded"` through a visually hidden polite live region. Focus remains on the activating control unless the user activates **Skip to workspace**. Announcement text is tested in E2E, not yet verified in a live screen reader.
- Dense trace and JSON panes use focusable scroll regions and native tab order, which still need a manual screen-reader reading-order review.
- The MCP execution timeline is a visual diagnostic. Its timing data also appears as text, but the bar layout has no dedicated screen-reader chart summary.
- `aria-live` status regions exist for toasts, loading states, and storage warnings, covered by axe and DOM assertions only.

## Running the next manual pass

Test on macOS with VoiceOver (Safari/WebView or Chromium), Windows 11 with NVDA, and 200% browser zoom. For each route, record:

1. First focus stop and landmark/heading order
2. Full keyboard reachability via Tab and Shift+Tab
3. Dialog focus placement and focus restoration on close
4. Error text announcements when invalid fields receive focus
5. Absence of clipped content or horizontal overflow at 200% zoom

Attach the date, OS, app version, and any findings to the issue tracker before marking this audit complete.

Related docs: [UX_SPEC.md](UX_SPEC.md), [THREAT_MODEL.md](THREAT_MODEL.md), [CLAIMS.md](CLAIMS.md), and [DEVELOPMENT.md](../DEVELOPMENT.md).
