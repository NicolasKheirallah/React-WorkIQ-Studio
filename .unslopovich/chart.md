# Dr. Unslopovich Chart — Work IQ Studio

- **Product:** Work IQ Studio — local-first developer workbench for Microsoft Work IQ, MCP, Copilot APIs, and Microsoft Graph.
- **Platforms:** Desktop (Tauri 2) and Web preview (React 19, TypeScript, Vite 8).
- **Design system:** Microsoft Fluent 2 via `@fluentui/react-components` v9 (`webLightTheme` / `webDarkTheme`, brand `#0f6cbd`, Segoe UI Variable + Cascadia Code, 4px radius, sentence-case UI copy, `Regular`→`Filled` active icons, 3px left accent indicator).
- **Top tasks:**
  1. Connect to an MCP server (or synthetic demo), invoke tools, inspect response & client-observed execution timeline (`#/mcp`).
  2. Query Copilot Retrieval API and Microsoft Graph Explorer (`#/retrieval`, `#/graph`).
  3. Audit profile scopes, protocol contracts, and local privacy inventory (`#/permissions`, `#/protocol-contracts`, `#/privacy`).
- **Waived intentional conventions:**
  - `SYNTHETIC DEMO` / `SYNTHETIC DEMO — NOT MICROSOFT 365` / `SYNTHETIC DEMO TRACE` uppercase safety banners are intentionally preserved as high-visibility enterprise trust markers and asserted across E2E tests.
  - 8 literal hex values in `apps/desktop/src/styles/studio/pages.css` (lines 1546–1569) render fixed Light/Dark/System theme preview swatches.
