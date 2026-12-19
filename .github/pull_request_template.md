## Summary

<!-- What changed and why? Link the issue. -->

## Verification actually run

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test` (65 Vitest tests as of 0.1 alpha: 50 core + 7 scope helpers + 8 Retrieval Inspector helpers)
- [ ] `node scripts/gate-fast.mjs`
- [ ] `node scripts/gate-rust.mjs` (Rust changes; 61 tests + cargo check --all-targets)
- [ ] `node scripts/gate-e2e.mjs` (UI changes; builds + 19 Playwright tests incl. 17 axe scans; requires Playwright Chromium; uses ephemeral port)
- [ ] `node scripts/gate-docs.mjs` (docs changes)
- [ ] Other (describe):

Results / evidence (paste sanitized relevant output; do not include tokens/tenant data):

```
```

## Checklist

- [ ] I kept read-only defaults, per-call approval, conservative `ask` classification, no auto-retry and redaction intact (or explained why not in this PR).
- [ ] No raw tokens/credentials, tenant IDs, personal data, real enterprise content, generated `dist/`/`target/` artifacts or `.env` files are included.
- [ ] Claims and labels are accurate: unverified/live/planned/partial are not promoted without evidence; docs and in-app capability map are consistent.
- [ ] New logic has tests; protocol/transport changes cover both MCP eras with mocks/fixtures; axe exclusions (if any) are justified.
- [ ] ADRs/research updated if an architectural, security, auth or licensing assumption changed.
- [ ] No commit/push/release/publish was performed without maintainer authorization.

## Residual risks / unverified parts

<!-- Explicitly list what was not tested (especially anything requiring a live Microsoft 365 tenant, packaged build or platform not available). -->
