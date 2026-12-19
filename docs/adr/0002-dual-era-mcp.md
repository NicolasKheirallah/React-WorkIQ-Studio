# ADR-0002: Dual-era MCP client with modern-first fallback

- **Status:** Accepted for 0.1 alpha
- **Date:** 2026-12-18

## Context

The MCP specification changed after the 2025 initialize-based revisions: the most recent stateless revision (`2026-07-28`) probes `server/discover`, sends per-request `_meta` (protocol version, client info, capabilities) and routing headers (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`). Legacy `2025-11-25` servers expect `initialize`, `notifications/initialized`, a session id and per-session state. Work IQ's own docs/preview guides show older versions in places and defer handshake details to SDKs; no live Work IQ negotiation was available.

## Decision

- Implement both eras in Rust for Streamable HTTP and stdio.
- For HTTP, send a modern `server/discover` probe first. If the server returns a JSON-RPC error or modern success, continue accordingly. Fall back to legacy initialize only for a non-JSON-RPC 400/404/405/406/415 response; do not fall back on 401/403/429/5xx or transport failures.
- For stdio, probe modern then send legacy initialize if the probe fails with "method not found"/compatible response.
- Accept only the `complete` resultType in this alpha. Reject `input_required`/`task` with a clear error instead of pretending multi-round-trip support.
- Cap pagination (40 pages, 2000 tools), de-duplicate names and warn on invalid modern `x-mcp-header` bindings instead of risking malformed calls.

## Consequences

- Positive: works with modern mock servers and legacy 2025 servers; testable without a tenant.
- Positive: errors/fallback rules are explicit; auth failures are not masked.
- Negative: no `2025-06-18` specific path or live Work IQ guarantee; protocol version may need adjustment after tenant verification.
- Negative: no tasks, elicitation, sampling, roots, MCP Apps, subscriptions or automatic `tools/list_changed` handling.
- Negative: modern requests cannot be cancelled with a legacy notification; HTTP cancellation has limited semantics and a write result can be ambiguous.

## Verification

- Rust unit tests for request builders/headers/fallback statuses/version choice.
- Node stdio fixtures for modern and legacy connect/call/disconnect.
- In-process HTTP mock tests for modern discovery + paginated tools + SSE call, legacy fallback + session + cancel + DELETE, and modern no-DELETE/no-cancel. **Not a live Work IQ test.**

## Sources

[Model Context Protocol specification](https://modelcontextprotocol.io) · [Work IQ MCP overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview) · [Work IQ real-time transcripts (preview; handshake example)](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/real-time-transcripts) · [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector).
