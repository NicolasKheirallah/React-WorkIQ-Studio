# Quick wins

_High-value items needing limited effort (generated from the registry: low effort, high priority score, no unmet dependencies). Each is independent unless a dependency is listed. They are also candidates for the first agent-assisted tasks because acceptance is easy to test._

| ID | Quick win | Effort | Score | MoSCoW | Why now |
|---|---|---|---|---|---|
| WIQ-TRC-003 | Correlation-ID capture (request-id, client-request-id, MCP downstream ids) + “copy for support” | 3d | 83 | Should | What Microsoft support asks for first; trivial to collect and highly valuable. |
| WIQ-DX-001 | Initialize git history, branch protection, PR template enforcement | 1d | 77 | Must | No history means no review, bisect, provenance or release tags. |
| WIQ-RET-015 | Entitlement/licensing diagnostics for 403 (Copilot add-on vs pay-as-you-go preview; OneDrive not on PAYG) | 3d | 74 | Should | Verified facts: PAYG preview covers SharePoint/connectors only; the observed 403 is exactly this class. |
| WIQ-SEC-007 | Supply chain: Dependabot/Renovate, cargo-audit + pnpm audit in CI, SBOM (CycloneDX), pinned action SHAs | 3d | 73 | Must | Releasable signed binaries require visible supply-chain hygiene. |
| WIQ-FND-012 | Sanitized “Copy diagnostics” (versions, platform, scopes-not-tokens, last errors) | 2d | 72 | Should | Cheapest way to make issues reproducible; reuses redaction. |
| WIQ-AUTH-009 | App registration helper (checklist, redirect URI, az CLI/Graph snippet, admin-consent link) | 3d | 69 | Should | Setup is the main adoption barrier; checklist + copy-paste commands cost little. |
| WIQ-EVL-006 | Interchange schema with Copilot RAG Benchmark (dataset + run results) | 3d | 69 | Should | Avoids duplicate evaluation stacks; verify target project’s format before coding. |
| WIQ-FND-002 | Local schema versioning + migrations for SQLite | 3d | 68 | Must | Every later feature (envs, folders, eval datasets) changes stored shapes; without migrations upgrades corrupt or strand user data. |
| WIQ-AUTH-006 | Token claims inspector (decoded, redacted; no raw token by default) | 3d | 68 | Should | Audience/expiry diagnosis is a daily debugging need; keep raw token reveal behind explicit opt-in. |
| WIQ-TRC-009 | Write-approval audit log (append-only local record of approvals) | 3d | 65 | Should | Accountability for write operations; local only. |
| WIQ-SEC-012 | Secret scanning + push protection + private vulnerability reporting enabled | 1d | 63 | Should | Process control, near zero cost. |
| WIQ-FND-011 | Per-route error boundaries, crash recovery and “safe mode” start | 3d | 62 | Should | A render error in one pane must not lose unsaved request state; recovery is a basic reliability requirement. |

## Why these first

- **Credibility and hygiene** (history, format, warnings, sourcemaps, test hooks, mobile icons, docs-drift): remove noise that would obscure real findings in review and make CI meaningful.
- **Truthful UI** (remove "planned" stubs): cheap and removes a mismatch between navigation and capability.
- **Safety** (secret scanning, private vulnerability reporting, sourcemap removal): minutes of configuration for lasting risk reduction.

## Not a quick win despite looking like one

- **Live verification** appears to be "just run it" but depends on tenant access, admin consent and licensing (R-01).
- **Token convergence** looks like find-and-replace but needs visual-regression baselines and design review ([WIQ-UX-011](../product/FEATURE_INVENTORY.md)).
- **Windows/Linux builds** can fail on keychain and WebView differences ([WIQ-FND-017](../product/FEATURE_INVENTORY.md)).
