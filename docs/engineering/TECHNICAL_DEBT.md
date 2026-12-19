# Technical debt and defect inventory

_Audit date: 2026-12-19 · All items verified by source inspection or by a command run during this audit unless marked **(reported)**, which means taken from the repository's own documents and not re-verified. Severity scale: **Critical** (invalidates a core promise or ships a vulnerability), **High** (blocks planned work or risks data/credential loss), **Medium** (degrades quality, has a workaround), **Low** (hygiene). Security findings live in [SECURITY_REVIEW](./SECURITY_REVIEW.md) as `SR-nn`; this file cross-references them rather than repeating them._

## 1. Reading this inventory

- "Blocks features?" answers whether planned work in [MOSCOW_PRIORITIZATION](../product/MOSCOW_PRIORITIZATION.md) should not start before the item is fixed.
- No bug in the strict sense (wrong behaviour on a working path) was found by the automated gates: typecheck, ESLint, 70 Vitest tests, 61 Rust tests, 19 Playwright tests and 17 axe scans all pass. The problems below are mostly **unverified claims, missing evolution paths and hygiene**.
- No item is rated Critical in this file. The Critical items are security findings (SR-01, SR-02) that sit in the security review.

## 2. Verification commands run for this audit

| Command | Result |
|---|---|
| `node scripts/gate-fast.mjs` | PASS (typecheck, ESLint, 70 tests in 7 files, Vite build) |
| `node scripts/gate-rust.mjs` | PASS (61 passed, 0 failed, 1 ignored live probe; compiler warnings) |
| `node scripts/gate-e2e.mjs` | PASS (19 Playwright, 17 axe scans — browser preview with mocked IPC) |
| `pnpm test:coverage` | PASS; `packages/core` only: 83.6 % statements, 76.0 % branches, 89.1 % functions, 88.5 % lines |
| `pnpm format:check` | **FAIL** — 46 files |
| `pnpm audit --prod` | no known vulnerabilities |
| `cargo audit` | 0 vulnerabilities, 4 "unmaintained" warnings |
| `cargo check --all-targets` | 12 library + 10 test warnings (dead code) |
| `git log` | **no commits** |

Not run: Tauri packaged build, Windows/Linux builds, any call against a real tenant, manual screen-reader pass.

## 3. Inventory

### 3.1 Bugs and defects

No reproducible functional bug was found. Two correctness defects in behaviour/claims:

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-03 | History hydrates 200 rows after restart while the in-memory cap is 500; the UI never passes a limit | `lib/storage.ts` (no limit); `lib.rs` list `unwrap_or(200)`; `library-store.ts` cap 500 | Medium | Yes — trace comparison and run history need consistent counts ([WIQ-FND-003](../product/FEATURE_INVENTORY.md)) |
| TD-10 | One unparsable row makes `list()` fail for the whole collection; the UI then shows an empty library | `storage.rs` list path returns `Corrupt` | Medium | Yes — before schema changes ([WIQ-FND-004](../product/FEATURE_INVENTORY.md)) |

A UI "defect" of meaning rather than code: the **"configured" badge on Connections** means scopes were selected, not that consent was granted (`ConnectionsPage`); users can read it as "working". Tracked as [WIQ-AUTH-005](../product/FEATURE_INVENTORY.md) and [WIQ-UX-003](../product/FEATURE_INVENTORY.md). Severity Medium; does not block.

### 3.2 Security and trust

See [SECURITY_REVIEW](./SECURITY_REVIEW.md). Debt-level summary: SR-01 (webview-supplied policy flags), SR-02 (bearer to any HTTPS host), SR-03 (stdio command/env/cleanup), SR-04 (id_token signature unverified) are **Critical/High and block the first usable release**; TD-01 (sourcemaps), TD-26 (unmaintained crates) are Low.

### 3.3 Reliability

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-06 | `McpManager::shutdown` is never called; stdio servers survive only via `kill_on_drop` | `mcp/mod.rs:447` (compiler: "never used"); `stdio.rs` | High | Yes — stdio hardening ([WIQ-SEC-003](../product/FEATURE_INVENTORY.md)), multiple connections ([WIQ-MCP-019](../product/FEATURE_INVENTORY.md)) |
| TD-09 | No schema versioning or migrations (`CREATE TABLE IF NOT EXISTS`, no `PRAGMA user_version`) | `storage.rs:60-79` | High | **Yes** — every data-model feature (environments, folders, typed requests, datasets) |
| TD-12 | Profiles and settings live in webview `localStorage` (Zustand persist v1) without migration or backup | `app/store.ts` | Medium | Yes — profile model v2 ([WIQ-AUTH-012](../product/FEATURE_INVENTORY.md)) |
| TD-04 | `documents` table is never pruned; no size/age/count retention | `storage.rs` | Medium | Yes for long-running use ([WIQ-FND-003](../product/FEATURE_INVENTORY.md)) |
| — | No automatic retry/backoff for read-only calls; 429 handling is manual | `graph.rs`, `mcp/http.rs` | Medium | No ([WIQ-PERF-003](../product/FEATURE_INVENTORY.md)) |
| — | No claims-challenge / Conditional Access (CAE) handling in the token path | `auth/` has no `claims` parameter | Medium | Yes for enterprise tenants ([WIQ-AUTH-004](../product/FEATURE_INVENTORY.md)) |

### 3.4 Performance

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-02 | Main JS chunk 778.96 kB (225 kB gzip); no vendor split; Vite warns on size | `pnpm build` output | Low | No ([WIQ-PERF-001](../product/FEATURE_INVENTORY.md)) |
| — | No measured startup time, memory, or large-response behaviour in a packaged build | not measured | Unverified | No ([WIQ-PERF-002](../product/FEATURE_INVENTORY.md), [WIQ-PERF-005](../product/FEATURE_INVENTORY.md)) |
| — | Response viewer is a plain `<pre>`; 16 MB responses will block rendering | `McpPlayground` | Medium | Yes for large results ([WIQ-MCP-018](../product/FEATURE_INVENTORY.md)) |

### 3.5 Incomplete features

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| — | Retrieval results are page state, not traces | `RetrievalPage`; `lib/trace.ts` MCP-only | Medium | No ([WIQ-RET-002](../product/FEATURE_INVENTORY.md)) |
| — | Collections are MCP-only | `library-store.ts` | Medium | No ([WIQ-COL-003](../product/FEATURE_INVENTORY.md)) |
| TD-16 | Test hooks `TRIGGER_ERROR`/`TRIGGER_SLOW` ship in the production bundle | `lib/demo.ts:494,604` | Low | No ([WIQ-DX-009](../product/FEATURE_INVENTORY.md)) |
| — | Four "planned" stub items in the primary navigation | `app/routes.ts`; `RoadmapPage.tsx` | Low | No ([WIQ-UX-007](../product/FEATURE_INVENTORY.md)) |

### 3.6 Duplicate code and weak abstractions

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-17 | In-app capability map and `RoadmapPage.tsx` hand-duplicate FEATURES.md | `RoadmapPage.tsx`, `FEATURES.md` | Low | No ([WIQ-FND-013](../product/FEATURE_INVENTORY.md)) |
| — | Policy classification duplicated (TS + Rust) | `core/policy.ts`, `mcp/policy.rs` | Medium | No ([architecture AW-10](./ARCHITECTURE_REVIEW.md)) |
| — | Tauri-runtime detection (`isTauri`/`__TAURI`) is repeated in 8 UI files instead of one adapter | `grep -rl` over `apps/desktop/src` | Low | No |
| TD-07 | JSON Schema validator is custom and bounded (documented subset); behaviour outside the subset is "not validated" | `core/jsonSchema` | Medium | Partly ([WIQ-MCP-015](../product/FEATURE_INVENTORY.md)) |
| TD-08 | Large components: ConnectionsPage 985, McpPlayground 796, RetrievalPage 782 lines | `wc -l` | Low–Medium | Partly — tabs ([architecture AW-06](./ARCHITECTURE_REVIEW.md)) |
| TD-22 | Single Rust crate prevents CLI and mock-server reuse | `Cargo.toml` | Medium | **Yes** — [WIQ-COL-007](../product/FEATURE_INVENTORY.md) ([AW-03](./ARCHITECTURE_REVIEW.md)) |
| TD-05 | Rust dead code: `shutdown`, `capability_warnings`, `ensure_object_result`, `MemoryStore`, others | `cargo check` | Low | No ([WIQ-DX-003](../product/FEATURE_INVENTORY.md)) |

### 3.7 Dependencies

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-26 | Four unmaintained-crate advisories: `chrono`, `zbus_names`, `zvariant`, `zvariant_derive` (transitive via Tauri/keyring stack) | `cargo audit` | Low | No — track upstream |
| — | No Dependabot/Renovate, no SBOM, GitHub Actions not pinned by SHA | `.github/` | Medium | No ([WIQ-SEC-007](../product/FEATURE_INVENTORY.md)) |
| — | Toolchain is very recent (pnpm 12.29, Vite 8.4.4, TypeScript 5.9.3); upgrade risk sits with the project | `package.json` | Low | No |

### 3.8 Missing tests

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-23 | **No desktop (Tauri) end-to-end test**; Playwright uses the browser preview with faked IPC | `playwright.config.ts` | High | **Yes** — verifying any security fix ([WIQ-DX-004](../product/FEATURE_INVENTORY.md)) |
| TD-24 | No Windows/Linux build or runtime verification | CI is Ubuntu-only and never run | High | **Yes** — cross-platform claims ([WIQ-FND-017](../product/FEATURE_INVENTORY.md)) |
| TD-19 | Only one React component test exists (`SafeMarkdown.test.tsx`); no hook or page tests; coverage thresholds apply to `packages/core` only | `vitest.config.ts` | Medium | No |
| TD-20 | `ids.ts` has 0 % coverage | coverage report | Low | No |
| — | No live-tenant test of any Microsoft call except one 403 | `GATES.md` G5 abandoned | **High** | **Yes** — [WIQ-DX-012](../product/FEATURE_INVENTORY.md) gates all "works" claims |
| — | No fuzz tests for import paths | tests | Medium | Partly ([WIQ-COL-009](../product/FEATURE_INVENTORY.md)) |

### 3.9 Accessibility defects

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-27 | Native focus indicators found on 21 of 195 candidate selectors in this audit's CSS count (method approximate); target sizes not verified against WCAG 2.2 (24 px); no manual screen-reader pass; forced-colors untested | CSS grep; scorecard (reported) | Medium | No ([WIQ-UX-008](../product/FEATURE_INVENTORY.md), [WIQ-UX-009](../product/FEATURE_INVENTORY.md)) |
| — | Axe automated scans pass (17) — automated checks find roughly a third of issues; this is not a conformance claim | `tests/e2e` | Info | — |

### 3.10 Documentation gaps and drift

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-15 | ARCHITECTURE.md says 65 Vitest tests (actual 70) and references a nonexistent `styles/global.css` | `ARCHITECTURE.md` | Low | No ([WIQ-DX-007](../product/FEATURE_INVENTORY.md)) |
| — | Licensing statements for Work IQ conflict between Microsoft pages; the repo records one side | `docs/research/API_CAPABILITIES.md` vs this audit's [API_CAPABILITIES](./API_CAPABILITIES.md) | Medium | No — [WIQ-RET-015](../product/FEATURE_INVENTORY.md) |
| — | No user-facing quick-start validated on a clean machine | not verified | Medium | No |

### 3.11 Build, release and repository hygiene

| ID | Item | Evidence | Severity | Blocks features? |
|---|---|---|---|---|
| TD-13 | **Repository has no commits** — everything is untracked; no history, blame, bisect, or protected main | `git log` | High | **Yes** for any collaboration, PR gate or CI evidence ([WIQ-DX-001](../product/FEATURE_INVENTORY.md)) |
| TD-14 | CI has never executed, is Ubuntu-only and lacks audit/SBOM/clippy gates | `.github/workflows/ci.yml` | Medium | Yes — [WIQ-DX-004](../product/FEATURE_INVENTORY.md) |
| TD-30 | No release pipeline: no signing, notarization, updater keys, provenance | repo | High for first release | Yes for any distribution ([WIQ-DX-005](../product/FEATURE_INVENTORY.md)) |
| TD-11 | Prettier check fails on 46 files | `pnpm format:check` | Low | No ([WIQ-DX-002](../product/FEATURE_INVENTORY.md)) |
| TD-01 | Production sourcemaps enabled (12.7 MB map beside a 779 kB bundle) | `vite.config.ts:37` | Low | No ([WIQ-SEC-011](../product/FEATURE_INVENTORY.md)) |
| TD-18 | ~7.9k lines of custom CSS, 38 `!important` in `responsive.css`, dead selectors | `styles/studio/*` | Low–Medium | No ([WIQ-UX-011](../product/FEATURE_INVENTORY.md)) |
| TD-21 | React Compiler lint rules disabled | `eslint.config.js` | Low | No |
| TD-35 | Unused mobile icon directories (android/ios) | `src-tauri/icons` | Low | No ([WIQ-DX-011](../product/FEATURE_INVENTORY.md)) |

## 4. Blocking-debt sequence

The items that must be cleared before feature work scales, in order:

1. **TD-13** — create history (one day; enables everything else including CI evidence).
2. **TD-09 → TD-10 → TD-03/TD-04** — schema versioning, tolerant reads, bounded hydration, retention.
3. **SR-01, SR-02, SR-03 (+ TD-06)** — authority moved into Rust.
4. **TD-23, TD-24** — runtime E2E and Windows/Linux builds so steps 2–3 are verifiable on the platforms users run.
5. Live-tenant verification ([WIQ-DX-012](../product/FEATURE_INVENTORY.md)) — in parallel; limited by access to a licensed tenant, not engineering.
6. **TD-22** — crate split before the CLI work in Phase 5.

Low-severity hygiene (TD-01, TD-05, TD-11, TD-15, TD-16, TD-35) is bundled in [QUICK_WINS](../planning/QUICK_WINS.md).
