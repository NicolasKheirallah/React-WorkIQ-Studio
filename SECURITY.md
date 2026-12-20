# Security policy

## Supported versions

Work IQ Studio is a **0.1 alpha**. There are no production-supported releases. Security fixes are made on the main development working tree on a best-effort basis; no release, patch cadence, backport or response-time SLA is promised. Do not deploy the alpha with production tenant credentials or real enterprise data without your own review.

## Reporting a vulnerability

**Do not open a public GitHub issue, discussion or PR for a suspected vulnerability or for any file containing tokens, tenant data or personal information.**

Use GitHub's **private vulnerability reporting / Security advisories** for this repository if it is hosted on GitHub and the feature is enabled. If that is unavailable, contact the repository maintainers through a private channel you already have; do not guess a security email address or post exploit details publicly. Include:

- a short description and impact;
- affected file/version and runtime (desktop Tauri or browser preview);
- minimal reproduction using synthetic data;
- whether it requires a malicious MCP server, a local process, a crafted collection import, a real tenant, etc.;
- any suggested fix.

Do not attach real access/refresh tokens, client secrets, tenant content or personal data. Sanitize logs and screenshots. If you must demonstrate a credential leak, use obviously synthetic values.

This project does **not** currently operate a bug bounty or paid disclosure program. We will credit reporters where appropriate and with consent.

## In scope (examples)

- Tokens leaking into the webview, localStorage, traces, exports, logs, error messages or filenames.
- Bypass of read-only mode or per-call write approval in UI or Rust backend; `ask` being treated as read-only; untrusted annotations loosening policy.
- OAuth redirect/state/nonce/PKCE/tenant/audience/issuer validation flaws; token-store key collisions; refresh token persisted outside the OS credential store.
- Self-XSS / HTML injection via tool results, descriptions, markdown, link URLs; CSP or Tauri capability weaknesses.
- SSRF/redirect/credential-URL handling in the MCP endpoint validation; arbitrary command execution through stdio args (the user trusts a command, but argument splitting must not invoke a shell).
- Collection/trace import validation bypass, path traversal in storage ids/collections, unbounded responses/pagination/loops.
- Violations of the "no automatic retry"/"ambiguous write outcome" safety warnings; UI claiming a live verification it didn't perform in a security-relevant way.
- Dependency/supply-chain issues in pinned components (with enough details to reproduce).

## Out of scope / known tradeoffs

- A user who turns read-only off and confirms a harmful call in the native dialog. The local guard is a safeguard, not an authorization service; OAuth scopes and tenant policy remain authoritative.
- Pattern-based redaction missing an opaque secret in an unexpectedly named custom field — known limitation; report a concrete bypass shape and we can add a rule/test.
- Same-user local processes reading the SQLite database or same-origin scripts accessing browser-preview localStorage (no at-rest encryption in alpha).
- The trusted stdio child process doing anything the operating system lets it do; only launch commands you trust.
- Missing production hardening documented in [THREAT_MODEL.md](docs/THREAT_MODEL.md) and [API_LIMITATIONS.md](docs/research/API_LIMITATIONS.md), such as no code signing, no independent audit, no CAE/claims challenges and no live tenant testing.
- Vulnerabilities in Microsoft's cloud services, Entra, Work IQ or tenant configuration; report to Microsoft.

## Safe research

Test only against your own systems or synthetic fixtures. Do not access other tenants' data, run DoS/stress tests against Microsoft endpoints, or test with credentials you do not own. Use the synthetic demo and local mock servers where possible. Follow your organization's security reporting rules as well.

## Security design references

- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — assets, trust boundaries, threats T1–T22 (internal refresh 2026-12-20) and residual risks.
- [docs/UPDATE_POLICY.md](docs/UPDATE_POLICY.md) — manual-only update policy; no in-app updater exists.
- [docs/STRESS.md](docs/STRESS.md) — local stress-smoke bounds and what has not been soak-tested.
- [docs/research/AUTHENTICATION.md](docs/research/AUTHENTICATION.md) — Entra PKCE, scopes, token boundary.
- [DEVELOPMENT.md](DEVELOPMENT.md) — build, test and validation commands and known limits.
