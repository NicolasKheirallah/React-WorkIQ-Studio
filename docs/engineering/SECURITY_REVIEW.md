# Security review

_Audit date: 2026-12-19 · Method: source inspection of auth, MCP, Graph, storage, Tauri configuration and CI; automated audits (`pnpm audit --prod`, `cargo audit`); comparison with [docs/THREAT_MODEL.md](../THREAT_MODEL.md). **No dynamic testing, no packaged-build inspection, no external penetration test was performed.** This is a design/code review by the author of this plan, not an independent assessment._

## 1. Summary

The existing security posture is better than typical for an alpha: sanitized-by-default traces, refresh tokens only in the OS keychain, a fixed-endpoint Graph client with disabled redirects and size caps, HTTPS/loopback endpoint validation, bounded schema validator, default-deny unknown tools in the read-only policy, a CSP, a minimal Tauri capability set, and clean dependency audits.

The central gap is that the **threat model's own trust boundary is not implemented**: THREAT_MODEL treats the webview as less trusted than Rust, yet Rust accepts policy flags, token destinations and process commands from it. Until that is fixed, a single script-execution bug in the webview (XSS via rendered server content, a compromised frontend dependency, or a debug build with devtools) converts into token theft, write calls and local code execution. The fix is a bounded refactor, not a redesign ([ARCHITECTURE_REVIEW AW-01](./ARCHITECTURE_REVIEW.md)).

| Severity | Count | IDs |
|---|---:|---|
| Critical | 2 | SR-01, SR-02 |
| High | 3 | SR-03, SR-05, SR-09 |
| Medium | 5 | SR-04, SR-06, SR-07, SR-08, SR-11 |
| Low | 2 | SR-10, SR-12 |

"Critical" is assessed for the product as designed (a developer tool that holds delegated Microsoft 365 tokens), assuming the webview may be compromised. It is **not** a claim of a known exploit.

## 2. Findings

### SR-01 — Policy flags originate in the webview (Critical)

- **Evidence:** `McpCallToolRequest { read_only_mode, allow_write, … }` (`apps/desktop/src-tauri/src/mcp/mod.rs:46-58`); handler consults the request values (`:269-292`). Policy classifier mirrors `packages/core/src/policy.ts` in `mcp/policy.rs`.
- **Impact:** Read-only mode and write approval are advisory. A script that can `invoke('mcp_call_tool', { read_only_mode: false, allow_write: true, … })` can run mutating Work IQ tools (e.g. `WorkIQ.Act`-class tools where granted).
- **Fix:** [WIQ-SEC-001](../product/FEATURE_INVENTORY.md) — Rust holds read-only state; write calls require a single-use approval token bound to hash(tool, arguments, connection, session) minted by a Rust-rendered approval; unknown tools fail closed ([WIQ-SEC-015](../product/FEATURE_INVENTORY.md)).
- **Status 2026-12-19:** fixed, with native confirmation dialogs instead of approval tokens ([ADR-0007](../adr/0007-rust-authority.md)).
- **Verify:** Rust tests for replay, argument mutation after approval, expiry, and "boolean field rejected"; E2E that attempts the old call shape.

### SR-02 — Bearer token sent to any HTTPS host (Critical)

- **Evidence:** `HttpTransport` adds `Authorization: Bearer …` to the configured endpoint (`mcp/http.rs:67,404,471,552`); `validate_endpoint` accepts any `https://` host or loopback (`:768-797`). The endpoint is webview-supplied.
- **Impact:** A Work IQ-audience token can be sent to an attacker-controlled server by a compromised webview, or by a user who pastes a malicious MCP URL (token passthrough anti-pattern; the MCP security guidance forbids it).
- **Fix:** [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md) — per-resource host allow-list (`workiq.svc.cloud.microsoft`, `graph.microsoft.com`), user-confirmed additions stored in Rust, token audience must match the resource, never attach a token minted for resource A to host B; third-party MCP servers get their own OAuth (WIQ-AUTH-011) or no token.
- **Status 2026-12-19:** fixed with a hard per-resource host allow-list; no user-confirmed additions.
- **Verify:** table tests (look-alike domains, userinfo `@`, punycode, trailing dot, ports, redirects off), audience-mismatch test.

### SR-03 — stdio transport executes webview-supplied commands with inherited environment; weak lifecycle (High)

- **Evidence:** `StdioTransport::connect` (`stdio.rs:54-68`) spawns command/args/env from the request; trust confirmation is a UI checkbox only; no `shutdown` caller (`mcp/mod.rs:447`, compiler warning) — cleanup relies on `kill_on_drop`.
- **Impact:** A compromised webview gains local code execution under the user's account; inherited environment may expose unrelated secrets (cloud CLI tokens) to a third-party MCP server; orphaned processes after crashes.
- **Fix:** [WIQ-SEC-003](../product/FEATURE_INVENTORY.md) — Rust-stored trust record keyed by hash(command, args, cwd); environment allow-list with scrubbed default; process-group/tree termination on exit and window close; explicit "run `workiq`" preset path.
- **Status 2026-12-19:** fixed; consent is per command and arguments for one app run, not a stored record. Windows process-tree cleanup unverified.
- **Verify:** process-leak test, environment-scrub test, untrusted-command rejection test (Rust side).

### SR-04 — `id_token` signature not verified (Medium)

- **Evidence:** JWT decode without signature verification in `auth/` (documented). Claims are used for display (tenant, account) and for scope diagnostics.
- **Impact:** Low for the delegated public-client flow because the token comes from the token endpoint over TLS, but display/diagnostic decisions rely on unvalidated data; no `nonce`/`aud`/`iss` rejection beyond what is implemented.
- **Fix:** Verify with the tenant's JWKS (cached) for the id_token; keep access tokens opaque to the app (never trust claims from them for decisions). Part of [WIQ-AUTH-002](../product/FEATURE_INVENTORY.md)/[WIQ-AUTH-006](../product/FEATURE_INVENTORY.md) scope.

### SR-05 — Exports and trace sanitization rely on key-name and known-pattern redaction (High)

- **Evidence:** `packages/core/src/redaction.ts` (key-name and pattern based). Server responses can contain arbitrary sensitive text (mail, file content) that no key-name rule catches.
- **Impact:** A shared bundle, bug report or collection can leak tenant content even though tokens are masked.
- **Fix:** [WIQ-TRC-006](../product/FEATURE_INVENTORY.md) allowlist-first export, entropy/secret-shape detection and redaction report; [WIQ-SEC-004](../product/FEATURE_INVENTORY.md) export review dialog; default-omit response bodies in exports.
- **Verify:** golden redaction corpus; property tests that exports contain only allow-listed fields.

### SR-06 — Tool descriptions and responses are untrusted input to the user and to any future AI feature (Medium)

- **Evidence:** the catalog renders server-provided names and descriptions; no hidden-Unicode, bidi, or injection-pattern flags; no description hash pinning.
- **Impact:** Tool-poisoning style content can mislead the user's approval decision; becomes more severe if any AI explanation feature is ever added (explicitly Won't Have for now: [WIQ-INN-003](../product/FEATURE_INVENTORY.md)).
- **Fix:** [WIQ-MCP-014](../product/FEATURE_INVENTORY.md), [WIQ-SEC-005](../product/FEATURE_INVENTORY.md), [WIQ-SEC-006](../product/FEATURE_INVENTORY.md). Render all server text as plain text (already true; add a test).

### SR-07 — No Conditional Access / claims-challenge handling (Medium)

- **Impact:** Tenants with CAE or step-up policies return `claims` challenges that the app cannot satisfy; users get opaque errors and may weaken tenant policy to "make it work".
- **Fix:** [WIQ-AUTH-004](../product/FEATURE_INVENTORY.md) — parse `WWW-Authenticate` claims and `interaction_required`; re-run interactive auth with `claims`.

### SR-08 — Tenant/data isolation inside the local store (Medium)

- **Evidence:** traces/collections are not tagged by tenant/profile; "clear data" is global.
- **Impact:** Consultants working with several tenants can mix evidence; exports can contain another tenant's content.
- **Fix:** [WIQ-SEC-008](../product/FEATURE_INVENTORY.md) tag and filter; per-tenant wipe.

### SR-09 — Supply chain and CI hygiene (High for a distributed binary)

- **Evidence:** `.github/workflows/ci.yml` — actions referenced by tag (not pinned), no Dependabot/Renovate, no SBOM, no `cargo audit`/`pnpm audit` in CI, no signed releases, CI never executed. `cargo audit` shows four unmaintained crates (transitive).
- **Impact:** A malicious dependency or action update lands unreviewed in a binary that holds Microsoft 365 tokens.
- **Fix:** [WIQ-SEC-007](../product/FEATURE_INVENTORY.md), [WIQ-SEC-012](../product/FEATURE_INVENTORY.md), [WIQ-DX-005](../product/FEATURE_INVENTORY.md) (signing/provenance).

### SR-10 — CSP uses `style-src 'unsafe-inline'`; enforcement not verified in packaged WebViews (Low)

- **Evidence:** `tauri.conf.json` CSP; capability file grants only `core:default`; `open_external` allows https only.
- **Impact:** Inline-style injection is low-risk; the real risk is that WKWebView/WebView2/WebKitGTK may treat CSP differently and nobody has tested the packaged build.
- **Fix:** [WIQ-SEC-009](../product/FEATURE_INVENTORY.md) packaged-build verification.

### SR-11 — No encryption of the local database; sanitized but potentially sensitive (Medium)

- **Evidence:** plain SQLite file in the app data directory.
- **Impact:** Trace and request content remain readable by anyone with disk access; mitigated by sanitization and OS disk encryption.
- **Fix:** document today; [WIQ-SEC-013](../product/FEATURE_INVENTORY.md) (SQLCipher with keychain-held key) as Could.

### SR-12 — Production sourcemaps and test hooks (Low)

- **Evidence:** `vite.config.ts:37` enables production sourcemaps (12.7 MB); `lib/demo.ts` contains `TRIGGER_ERROR`/`TRIGGER_SLOW`.
- **Fix:** [WIQ-SEC-011](../product/FEATURE_INVENTORY.md), [WIQ-DX-009](../product/FEATURE_INVENTORY.md).

## 3. Controls verified present

| Control | Evidence |
|---|---|
| PKCE S256 + state + nonce, loopback redirect, system browser | `auth/` |
| Refresh token only in OS keychain via `keyring` | `auth/secret_store` (reported + inspected) |
| Graph client: fixed URL, no redirects, 30 s timeout, 16 MB response / 64 KB request caps | `graph.rs` |
| HTTP MCP: endpoint validation, redirects off, response size caps | `mcp/http.rs` |
| Read-only policy fails closed for unclassified tools (TS and Rust copies) | `core/policy.ts`, `mcp/policy.rs` |
| Tauri capability minimal (`core:default`), `open_external` https only | `capabilities/default.json`, `lib.rs` |
| No `unwrap/expect` on request paths (3 total outside tests); `panic = "abort"` | grep, `Cargo.toml` |
| Known-vulnerability audits clean | `pnpm audit --prod`, `cargo audit` |

## 4. Authentication assumptions checked

| Assumption | Status |
|---|---|
| Delegated, public-client PKCE is the right model for a local tool | Consistent with Microsoft guidance for desktop apps; Work IQ supports delegated and OBO, not app-only (verified 2026-12-19 on Learn pages); the Retrieval API supports delegated only |
| Work IQ scopes are `WorkIQAgent.Ask`, `WorkIQ.Act`, `WorkIQ.Read` with admin consent, resource `api://workiq.svc.cloud.microsoft` | Verified on Learn this pass; **not verified live** in any tenant |
| Retrieval permissions `Files.Read.All` + `Sites.Read.All` (or `ExternalItem.Read.All`) | Verified in docs; live call returned 403 for licensing (account lacked entitlement), so the happy path is unobserved |
| One token per resource; do not reuse across audiences | Implemented for Graph; enforced for Work IQ only by convention → SR-02 |
| Multitenant app registrations and home-tenant issuer for A2A | Documented; not exercised |

## 5. Safe-default requirements (acceptance for first usable release)

1. No webview-supplied boolean can authorize a write.
2. No bearer token leaves for a host outside the audience's allow-list.
3. No stdio command runs without a Rust-stored trust record; environment scrubbed.
4. Exports are allow-list generated and shown to the user before saving.
5. CI runs dependency audits, lint, tests on three operating systems, and release artifacts carry provenance.
6. A packaged-build smoke test shows CSP and IPC capability behave as designed.
7. An independent review ([WIQ-SEC-014](../product/FEATURE_INVENTORY.md)) is completed before 1.0.

## 6. What this review did not cover

Dynamic analysis, fuzzing, memory-safety review of dependencies, Windows/Linux keychain behaviour ([WIQ-AUTH-010](../product/FEATURE_INVENTORY.md)), WebView-specific XSS testing, installer/updater security (no updater exists yet), and any live-tenant behaviour.
