# Security policy

## Supported versions

Work IQ Studio is a **0.1 alpha** with no production-supported releases. Maintainers apply security fixes to the main development branch on a best-effort basis, with no patch cadence, backport policy, or response-time SLA. Do not use this alpha with production tenant credentials or real enterprise data without conducting your own security review.

## Reporting a vulnerability

**Do not open a public GitHub issue, discussion, or pull request for a suspected vulnerability or any file containing tokens, tenant data, or personal information.**

Use GitHub's private vulnerability reporting (Security Advisories) for this repository when available. Otherwise, contact the maintainers through an existing private channel. Do not guess a security email address or publish exploit details.

Include the following in your report:

- Short description of the issue and its impact
- Affected file, version or commit, and runtime (Tauri desktop or browser preview)
- Minimal reproduction using synthetic data
- Required preconditions (for example, a malicious MCP server, local process, crafted collection import, or live tenant)
- Suggested fix, if you have one

Never attach real access tokens, refresh tokens, client secrets, tenant content, or personal data. Use clearly synthetic placeholders when demonstrating credential leaks.

This project does not run a bug bounty or paid disclosure program. We credit reporters with their consent.

## In scope

Examples of issues we treat as security vulnerabilities:

- Tokens leaking into the webview, `localStorage`, traces, exports, logs, error messages, or filenames
- Bypassing read-only mode or per-call approval in the UI or Rust backend, treating `ask` as read-only, or allowing untrusted annotations to loosen tool policy
- OAuth redirect, state, nonce, PKCE, tenant, audience, or issuer validation flaws; token-store key collisions; or persisting refresh tokens outside the OS credential store
- Self-XSS or HTML injection via tool results, descriptions, Markdown, or link URLs, as well as CSP or Tauri capability weaknesses
- SSRF, redirect, or credential-in-URL bypasses in endpoint validation, or shell invocation when spawning stdio child processes
- Collection or trace import validation bypasses, path traversal in storage IDs or collection names, or unbounded responses and pagination loops
- Bypassing the no-automatic-retry safeguard or suppressing ambiguous write-outcome warnings
- Reproducible dependency or supply-chain vulnerabilities in pinned components

## Out of scope and known tradeoffs

- A user who disables read-only mode and explicitly confirms a destructive call in the native dialog. Studio's local guard is a UX safeguard, not an authorization service; Entra OAuth scopes and tenant policies remain authoritative.
- Pattern-based redaction missing an opaque secret in an unusually named custom field. This is a known limitation, though concrete bypass shapes are welcome so we can add rules and tests.
- Same-user local processes reading the SQLite database or same-origin scripts reading browser-preview `localStorage` (alpha does not encrypt local data at rest).
- Actions taken by a trusted stdio child process within the user's OS permissions; only launch local commands you trust.
- Missing production hardening already tracked in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) and [docs/research/API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md), including code signing, independent audits, and live tenant testing.
- Vulnerabilities in Microsoft cloud services, Entra ID, Work IQ, or tenant configuration. Report those directly to Microsoft.

## Safe research

Test only against your own systems, local mock servers, or synthetic fixtures. Do not access other tenants' data, run load or stress tests against Microsoft endpoints, or use credentials you do not own. Follow your organization's security disclosure rules.

## Security design references

- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md): assets, trust boundaries, threats T1–T22 (internal refresh 2026-12-20), and residual risks
- [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md): manual-only update policy (no in-app updater exists)
- [docs/STRESS.md](docs/STRESS.md): local stress-smoke bounds and untested scale areas
- [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md): Entra PKCE flow, scopes, and token boundaries
- [DEVELOPMENT.md](DEVELOPMENT.md): build, test, and validation commands
