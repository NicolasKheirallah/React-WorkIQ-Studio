# ADR-0005: Conservative tool policy with read-only default and per-call approval

- **Status:** Accepted for 0.1 alpha
- **Date:** 2026-12-18

## Context

MCP tools can change or delete Microsoft 365 data. Tool names/descriptions/annotations are controlled by the server (and could be influenced by a prompt-injected model), yet many tools present a `readOnlyHint` boolean. Work IQ's documented `WorkIQAgent.Ask` grant includes write access available to agents, and `retrieve` uses the `copilot` strategy with additional scopes. A user needs a workbench that defaults to safety without pretending a local switch is an authorization system.

## Decision

- **Read-only mode is on by default.** Write-like and unclassified tools are blocked in UI and backend.
- Classification lives in shared TS core and a Rust mirror:
  - read: documented Work IQ read tools (`retrieve`, `fetch`, `fetch_blob`, `list_agents`, `get_schema`, `search_paths`, `call_function`) only when server annotations do not indicate a write/broad operation;
  - write: documented mutators (`create_entity`, `update_entity`, `delete_entity`, `do_action`) or names ending in mutation verbs;
  - unclassified: `ask`, unknown tool names, read-only hint absent/inconsistent, or explicit non-read-only annotations.
- **Server annotations can only tighten** classification, never loosen it. `ask` is treated as write-like/unclassified even when its demo/annotation says `readOnlyHint: true`. The alias `list_agent` is not trusted as read; live schema decides.
- With read-only off, a write-like/unclassified invocation still needs a **one-off approval dialog** showing exact tool, access class, reasons and redacted arguments. Approval applies to that call only; it is not saved. Changing connections is disabled while a call is in flight. The Rust MCP backend independently enforces `read_only_mode` and `allow_write`, so the UI is not the only gate.
- **No automatic retry** for tool calls. Timeouts/cancellations can leave a write outcome ambiguous; the UI explicitly warns to check the target system rather than retrying.
- Cancellation is attempted (abort token; legacy MCP notification; backend token). A cancelled write is not assumed rolled back.
- `ask` results are displayed with "agent answers can be inaccurate; verify claims"; links/following are not auto-fetched. Tool results/descriptions are labelled untrusted server data in traces/UI.

## Consequences

- Positive: accidental mutation requires two deliberate actions (turn off read-only, approve once). Default demo is safe. Prompt-injection in a tool annotation cannot promote `ask` to read-only.
- Positive: same policy semantics on frontend and backend; tests cover read/write/unclassified classification and UI/backend gating.
- Negative: local read-only mode is not a security boundary; the OAuth grant/Entra app permissions still include whatever scopes were consented. Users should configure least-privilege app registrations. `WorkIQ.Read` isn't a guarantee every read tool has no side effects; server policy remains authoritative.
- Negative: conservative classification means some genuinely read-only unknown tools need approval, and `call_function`/`fetch` can return sensitive data even though allowed.
- Negative: approval fatigue remains a social risk; no authenticated multi-user approval workflow, no admin policy engine.

## Verification

Core policy tests (22), Rust policy tests (3), Playwright tests: read-only block + switch off + approval dialog + single-use check, unclassified `ask` requiring approval despite annotation, tool error no auto-retry, cancellation. See [THREAT_MODEL.md](../THREAT_MODEL.md).

## Sources

[Work IQ tool reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) · [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) · [Work IQ MCP policy governance](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/policy-governance-mcp) · [MCP security best practices](https://modelcontextprotocol.io).
