# Phase 1 report: trust and truth (2026-12-19)

Branch `phase-1/trust-and-truth`. Nothing was pushed. No live tenant, Windows or Linux run happened, and CI has not run.

## Done

| ID | What changed |
|---|---|
| WIQ-DX-001 | History and a Phase 1 branch. Branch protection needs a remote and is not set up. |
| WIQ-SEC-001 | Rust decides read-only and write approval ([ADR-0007](../adr/0007-rust-authority.md)). |
| WIQ-AUTH-003 | Tokens go only to the API they were issued for. |
| WIQ-SEC-003 | Native consent, allow-listed environment, process-group cleanup. |
| WIQ-FND-002, 003, 004 | Versioned migrations with backup, paging and optional retention, quarantine of unreadable rows. |
| WIQ-TRC-006 | Secret formats, opaque-value masking in exports, masked count. Exports are not built from a field allow-list. |
| WIQ-SEC-007 | Pinned actions, `pnpm audit`, `cargo audit`, CycloneDX SBOM, Dependabot. Not yet run in CI. |
| WIQ-DX-006 | `tests/mock-server/mcp-http.mjs`. MCP only; no Graph or A2A mock. |
| WIQ-DX-003, 009, 011, SEC-011 | Clippy clean with warnings denied, test hooks and release sourcemaps removed, mobile icons deleted. |
| WIQ-FND-012 | Copy diagnostics in Settings. |

## Partial

| ID | Gap |
|---|---|
| WIQ-SEC-009 | Capability list and CSP are tested as configuration, not in a packaged WebView. |
| WIQ-FND-011 | A per-route error boundary already existed; no failure-injection test or safe mode was added. |

## Not done

| ID | Why |
|---|---|
| WIQ-DX-004 | No runtime E2E. `tauri-driver` does not support macOS, so it needs Windows or Linux CI. |
| WIQ-FND-017, WIQ-AUTH-010 | Needs Windows and Linux machines or CI. |
| WIQ-DX-012, WIQ-AUTH-002, WIQ-WIQ-001, WIQ-RET-003 | Needs a licensed tenant. |
| WIQ-DX-002 | Prettier would reformat files that had uncommitted design work. |
| WIQ-DX-007 | No documentation drift gate. |
| WIQ-SEC-012 | GitHub settings; there is no remote. |

## Behaviour changes

- Read-only is on at every launch.
- Desktop writes, leaving read-only and new local commands each open a system dialog.
- A connection profile's token is no longer sent to third-party or loopback servers.
- Local servers no longer inherit the full environment; a server that reads an API key from it must get it another way.

## Evidence

Run on macOS: fast gate (80 Vitest at final verification; 77 at the time of the manual test), Rust gate (75 tests, 1 live probe ignored), end-to-end gate (19 Playwright), `pnpm audit` clean, `cargo audit` no vulnerabilities (four unmaintained-crate warnings). The automated tests reach the native dialogs only through a fake.

Manual test on macOS, 19 December 2026, debug bundle against the local mock server and stdio fixture:

- Read-only, write-call and local-command dialogs: declining and approving each behaved as intended. Declining the local command started no process. Quitting the app stopped the program and its child.
- Return on the read-only dialog declines. The write and local-command dialogs use the same button setup; Return was not pressed on those two.
- Fixed during the test: the dialogs had no parent window, so macOS showed them as detached alerts; and in the build with a "Cancel" button, a Return key press ended with read-only off.
- Fixed afterwards, covered by component tests and checked in the app: the "not started" message sat below the visible part of the connection dialog, and the trust checkbox stayed ticked after the command was edited.
- Seen, not changed: a local server script under `~/Documents` waits on the macOS folder-access prompt and the connection stays on "Connecting..." until it times out.

Windows and Linux dialogs have not been run.
