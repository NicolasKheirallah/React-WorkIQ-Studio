# ADR-0007: Rust decides writes, token destinations and process launches

**Status:** Accepted (alpha) · 2026-12-19

## Context

The webview supplied `readOnlyMode` and `allowWrite` with each tool call, any HTTPS endpoint could receive the profile's bearer token, and any command it named was spawned. Server output is rendered in that webview, so it must be treated as able to misbehave.

## Decision

- Rust holds read-only state. It is on at every launch and is not persisted.
- Leaving read-only, every write-like or unclassified call, and every new local command are confirmed in a native dialog. The webview has no dialog capability.
- A profile's token is sent only to the host of the resource it was issued for. There is no user override.

The roadmap had proposed single-use approval tokens. A webview that can ask for a token can also spend it, so a token proves nothing about a person. A native dialog does.

## Consequences

- A live write is confirmed twice: the in-app review, then the system dialog.
- Read-only has to be turned off again after a restart.
- A local command is confirmed once per app run.
- Third-party HTTP MCP servers can be used only without a token until per-server OAuth exists (WIQ-AUTH-011).
