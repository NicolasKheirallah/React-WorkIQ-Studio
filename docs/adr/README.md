# Architecture Decision Records

ADRs capture decisions that materially constrain the implementation. They are immutable once accepted; supersede with a new ADR rather than rewriting history. Status vocabulary: **Proposed**, **Accepted**, **Superseded**, **Deprecated**.

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](./0001-tauri-react-rust.md) | Tauri 2 + React/Fluent v9 + Rust backend | Accepted (alpha) | 2026-12-18 |
| [0002](./0002-dual-era-mcp.md) | Dual-era MCP transport: modern 2026-07-28 first, legacy 2025-11-25 fallback | Accepted (alpha) | 2026-12-18 |
| [0003](./0003-pkce-system-browser.md) | OAuth authorization code + PKCE in system browser, loopback callback, Rust secret boundary | Accepted (alpha) | 2026-12-18 |
| [0004](./0004-local-first-sanitized-traces.md) | Local-first sanitized traces and collections | Accepted (alpha) | 2026-12-18 |
| [0005](./0005-read-only-policy.md) | Read-only by default; conservative tool classification; per-call write approval | Accepted (alpha) | 2026-12-18 |
| [0006](./0006-copilot-retrieval-inspector.md) | Fixed Graph v1.0 Copilot Retrieval Inspector; labelled synthetic default; Graph-resource profiles and all-required scopes | Accepted (alpha; live path unverified) | 2026-12-19 |
| [0007](./0007-rust-authority.md) | Rust decides writes, token destinations and process launches | Accepted (alpha) | 2026-12-19 |
| [0008](./0008-no-provider-sdk-yet.md) | No provider SDK or plugin loader until two surfaces share an interface | Accepted | 2026-12-20 |

ADRs describe the intended architecture and known limits. They do not assert live-tenant verification.
