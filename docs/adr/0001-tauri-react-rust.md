# ADR-0001: Tauri 2 + React/Fluent UI + Rust backend

- **Status:** Accepted for 0.1 alpha
- **Date:** 2026-12-18

## Context

Work IQ Studio must be an open-source, cross-platform desktop workbench that holds Microsoft Entra refresh credentials and enterprise response data locally. A browser SPA cannot safely keep a refresh token without a confidential server component; a pure CLI would not deliver the visual schema/trace/approval workbench the product needs. The team is heavily TypeScript-capable, but OAuth tokens, stdio processes and SQLite are better isolated outside the page context.

## Decision

1. Shell: **Tauri 2** (pinned 2.13.1) with a narrow IPC command surface and `core:default` capability only.
2. UI: **React 19 + Fluent UI React v9**, built with Vite, TypeScript strict.
3. Security-sensitive work in **Rust**: PKCE/token exchange/refresh, OS keychain storage, MCP Streamable HTTP + stdio transports, loopback listener, SQLite documents, CLI detection.
4. The webview receives only sanitized models; access tokens never cross IPC.
5. Browser build remains a deliberately offline synthetic demo; real transport/auth UI is disabled without Tauri IPC.

## Consequences

- Positive: no client secret needed; refresh token in OS credential store; CSP does not need to allow remote HTTP because Rust performs the calls; clear test seams (pure TS core, Rust unit/fixture/HTTP-mock tests, Playwright browser E2E).
- Positive: a debug Tauri binary built on the development host (macOS arm64); smaller default than an embedded Chromium runtime.
- Negative: two languages and IPC contracts to maintain; Tauri/Rust compile cost; desktop runtime UI is not covered by Playwright browser tests.
- Negative: OS keychain, WebView and packaging behaviour vary by platform and have not been verified on Windows/Linux.
- Negative: browser preview cannot use live MCP/auth; users must run the desktop app for real connections.

## Alternatives considered

- **Electron:** viable, but a larger default runtime and broader Node surface in the app; not benchmarked.
- **Browser-only SaaS:** requires a backend, server-side confidential client, enterprise data upload and a different privacy story; incompatible with local-first constraint.
- **Pure CLI:** lower cost but fails the usable workbench goal and visual inspection/approval.

## Sources

[Tauri 2 architecture](https://v2.tauri.app/concept/architecture/) · [Tauri capabilities](https://v2.tauri.app/security/capabilities/) · [Tauri CSP](https://v2.tauri.app/security/csp/) · [Fluent UI React v9](https://react.fluentui.dev/) · see [TECHNICAL_FEASIBILITY.md](../research/TECHNICAL_FEASIBILITY.md).
