# Architecture review

_Audit date: 2026-12-19 · Baseline: [/ARCHITECTURE.md](../../ARCHITECTURE.md) (descriptive; verified against source in this review) · Related: [SECURITY_REVIEW](./SECURITY_REVIEW.md), [TECHNICAL_DEBT](./TECHNICAL_DEBT.md), [IMPLEMENTATION_PLAN](./IMPLEMENTATION_PLAN.md)_

## 1. Verdict

The architecture is **sound and incrementally improvable — no rewrite is justified**. Responsibilities are correctly split: Rust owns secrets, network, process spawning and storage; the webview renders; a small pure TypeScript package (`packages/core`) holds testable domain logic. Production Rust code is disciplined (only three `unwrap/expect` calls outside tests: `lib.rs`, `auth/mod.rs`, `mcp/http.rs:79`; `panic = "abort"` in release; typed `ApiError` everywhere; response size caps, timeouts, disabled redirects).

The weaknesses are about **who is trusted to decide** (the webview decides things Rust should), **how data evolves** (no migrations), **how surfaces generalise** (each Microsoft surface is a one-off command), and **how the system is proven** (no desktop-runtime tests, no live evidence). Each is addressed with incremental changes below.

### Module boundary assessment

| Area | Assessment |
|---|---|
| `packages/core` (policy, redaction, JSON Schema, evaluation, ids) | Good: pure, tested (83.6 % statements), shared by UI and tests. `ids.ts` untested. |
| Rust `auth/` (1,379 + 149 + 163 + 144 lines) | Good separation (PKCE, JWT decode, secret store trait, service). `mod.rs` mixes service and ~450 lines of tests. |
| Rust `mcp/` (http 1,492; stdio 608; mod 589; protocol 309; tool_headers 318; policy 130) | Good transport split; `http.rs` is large because tests live inline. Dead code present (`capability_warnings`, `ensure_object_result`, `shutdown`). |
| Rust `graph.rs` (660) | Clean fixed-endpoint client; pattern should generalise (see AW-04). |
| Rust `storage.rs` (331) | Correct for documents, not for a product with evolving schemas (AW-02). |
| UI `features/*` | Feature-folder structure is right; three pages exceed ~780 lines (AW-06). |
| UI `lib/ipc.ts` | Thin typed bridge, good; Tauri-runtime detection repeated in eight UI files. |
| Styles | 7.9k lines hand-written CSS beside Fluent v9 tokens (AW-08). |

## 2. Findings

Each finding uses the ten-point record required by the brief.

### AW-01 — The webview decides what the backend should enforce

1. **Current implementation.** `McpCallToolRequest` carries `read_only_mode` and `allow_write` (`mcp/mod.rs:46-58`); the Rust handler honours them (`:269-292`). `McpHttpConnectRequest` carries the endpoint and the auth profile, and the HTTP transport attaches the bearer token to that endpoint (`http.rs:67-100,404,471,552`). `mcp_stdio_connect` spawns the supplied command (`stdio.rs:54-68`); the trust checkbox is UI-only. Profile scopes and tenant are webview-supplied `AuthRequest` fields.
2. **Problem.** The documented trust model (THREAT_MODEL Boundary A) treats the webview as less trusted than Rust, but safety-relevant decisions are made on webview-supplied data.
3. **Consequences.** Any script that can call `invoke` (XSS, malicious dependency, devtools in a debug build) can run write-like tools, send a Work IQ/Graph token to an arbitrary HTTPS host, or execute an arbitrary local command. CSP and no-HTML-injection reduce likelihood; they do not make the boundary real.
4. **Recommended solution.** Rust-owned policy state and single-use approval tokens (WIQ-SEC-001); token-host/audience allow-list with Rust-stored consents (WIQ-AUTH-003); Rust-stored stdio trust records with env scrub and lifecycle (WIQ-SEC-003). TypeScript policy remains for UI hints only.
5. **Alternatives.** (a) Native confirmation dialogs for every sensitive action (simplest, worse UX); (b) separate privileged window with its own IPC capability (more isolation, more complexity); (c) accept and document (rejected: contradicts stated model).
6. **Trade-offs.** Slightly more IPC round trips; approval UX must be Rust-rendered; tests migrate to the new shapes.
7. **Migration.** Add new commands beside old; switch UI; delete boolean fields and add a CI test that old shape is rejected.
8. **Testing.** Rust token lifecycle/replay/hash-binding tests; host-matching table tests (look-alike domains, punycode, trailing dots); process-leak and env-scrub tests; Playwright mocked-IPC assertions that no booleans are sent.
9. **Effort.** SEC-001 6 d + AUTH-003 4 d + SEC-003 5 d = **15 person-days**.
10. **Priority.** **Critical** → Must, P1.

### AW-02 — Persistence has no schema evolution, retention or recovery

1. **Current.** One `documents(collection,id,document JSON,created_at,updated_at)` table created `IF NOT EXISTS` (`storage.rs:60-79`); WAL mode; 4 MB doc cap; list limit default 200 / max 500; UI hydrates with no limit argument (`lib/storage.ts`) and caps memory at 500 (`library-store.ts`). A single unparsable row makes `list()` return `Corrupt`, and `hydrate()` then shows an empty library with an error banner.
2. **Problem.** No `PRAGMA user_version`, no migrations, no pruning, no pagination, no corruption quarantine, no backup.
3. **Consequences.** Any stored-shape change (environments, folders, typed requests, eval datasets, trace `surface`) can strand or corrupt user data; history silently truncates to 200 after restart; the database grows without bound; one bad row hides everything.
4. **Solution.** Migration runner + pre-migration backup (WIQ-FND-002); retention (count/age/size) with explicit user setting and pagination (WIQ-FND-003); quarantine table for unreadable rows (WIQ-FND-004); full snapshot export/restore (WIQ-FND-008).
5. **Alternatives.** Typed tables per collection (better queries, more migration surface); Drizzle/SeaORM (heavier); keep documents but add FTS5 later.
6. **Trade-offs.** Keep the generic document table for flexibility and add typed indexes only where querying demands (trace by time/status/surface).
7. **Migration.** v0 (current) → v1 adds `schema_version` per document and `quarantine`; tests use fixture DBs.
8. **Testing.** Fixture-DB upgrade tests, crash-injection between steps, property test for idempotence, corrupt-row tolerance.
9. **Effort.** 3 + 4 + 2 + 5 = **14 person-days**.
10. **Priority.** **High** → Must (FND-002/003), Should (FND-004/008), P1/P3.

### AW-03 — Single Rust crate and inline tests block reuse

1. **Current.** One crate `workiq-studio` (`staticlib/cdylib/rlib`) containing auth, MCP, Graph, storage and the Tauri shell; large files contain their own mock servers inline.
2. **Problem.** A headless CLI, a shared mock server and live-verification tests need `auth/mcp/graph` without the Tauri dependency tree.
3. **Consequences.** CLI/CI (WIQ-COL-007), mock reuse (WIQ-DX-006) and live harness (WIQ-DX-012) either duplicate code or pull in WebKit/Tauri.
4. **Solution.** Cargo workspace: `crates/studio-core` (auth, mcp, graph, storage, policy), `apps/desktop/src-tauri` (thin commands), `crates/studio-cli` later.
5. **Alternatives.** Feature-gate Tauri in the existing crate (quicker, messier); keep single crate and shell out to the app (not viable for CI).
6. **Trade-offs.** A one-off refactor (~4 d) with `git mv` history; no behaviour change.
7. **Migration.** Mechanical: move modules, adjust paths, keep tests green at each step.
8. **Testing.** Existing 61 Rust tests must pass unchanged in the new layout.
9. **Effort.** **4 person-days** (inside WIQ-COL-007's 15 d estimate; schedule early in P5 or earlier if the mock server is Rust).
10. **Priority.** **Medium** → Should, prerequisite of COL-007.

### AW-04 — No common "surface/provider" abstraction; tracing is per-page

1. **Current.** MCP uses `mcp_*` commands with a session manager; Retrieval uses `copilot_retrieval_run`; traces are built in the webview per page (`lib/trace.ts`) and only for MCP; retrieval results are page state.
2. **Problem.** Adding A2A, REST chat and Graph would repeat the pattern three more times, and each would need its own trace/redaction/error mapping.
3. **Consequences.** Inconsistent evidence, duplicated error taxonomies, no wire capture, no uniform comparison/replay.
4. **Solution.** Define `Exchange` (request, response, timing, headers (masked), correlation IDs, surface) and a Rust `Recorder` that every surface adapter uses; adapters implement a small trait (`surface_id`, `audience`, `allowed_hosts`, `classify_error`). Webview receives sanitized `Exchange`s and builds traces from them (WIQ-TRC-002/003, WIQ-RET-002, WIQ-GRF-004).
5. **Alternatives.** Keep per-surface commands and share TS helpers only (cheaper, but wire capture/redaction would live in the less-trusted layer).
6. **Trade-offs.** One more abstraction; resist designing a plugin SDK prematurely (WIQ-FND-016 stays Could).
7. **Migration.** Wrap existing MCP/Graph calls in the recorder first (non-breaking), then add new surfaces on top.
8. **Testing.** Golden `Exchange` fixtures per surface from the mock server; redaction tests at the Rust boundary.
9. **Effort.** Included in TRC-002 (8 d) + TRC-003 (3 d) + RET-002 (4 d).
10. **Priority.** **High** → Should, P2–P4.

### AW-05 — No structured logging or diagnostics channel in Rust

1. **Current.** No `tracing`/`log` crate in `Cargo.toml`; diagnostics are `ApiError` values only.
2. **Problem.** Support issues (keychain failures, stdio crashes, migration errors) leave no local, redacted log.
3. **Consequences.** Hard-to-reproduce bugs; WIQ-FND-012 and WIQ-TRC-007 (diagnostics/bug bundle) have nothing to include.
4. **Solution.** `tracing` + a rotating, size-bounded local log file with a redaction layer, off the webview; "Copy diagnostics" includes the last N redacted lines.
5. **Alternatives.** Rely on OS console only (not user-accessible); `log` crate (less structure).
6. **Trade-offs.** Must guarantee no token ever reaches logs — enforce by types (secret wrapper that Debug-prints `***`).
7. **Migration.** Additive.
8. **Testing.** Tests asserting that formatting a request with a token never contains it (already done for Graph; generalise).
9. **Effort.** **3 person-days** (add to WIQ-FND-012 scope; +1 d).
10. **Priority.** **Medium** → Should, P1.

### AW-06 — Frontend page components own too much state and are large

1. **Current.** `ConnectionsPage` 985 lines, `McpPlayground` 796, `RetrievalPage` 782; request/response state is local React state; there is one persisted preferences store and one library store.
2. **Problem.** State is lost on navigation (hash route change unmounts pages); multi-tab requests, comparison and background runs need a workspace store.
3. **Consequences.** Tabs (WIQ-UX-002), run history, batch runs and replay will become tangled without a state model.
4. **Solution.** Introduce `workspaceStore` (open request documents, active environment, runs) with explicit serialization; split pages into hooks (`useMcpSession`, `useRetrievalRun`) and presentational components; keep Zustand.
5. **Alternatives.** TanStack Query for server state (useful for lists; not for local documents); Redux Toolkit (more ceremony).
6. **Trade-offs.** Refactor cost during feature work; do it incrementally by extracting a hook per feature before adding tabs.
7. **Migration.** Extract hooks behind unchanged UI, then add tabs.
8. **Testing.** Component tests (only `SafeMarkdown.test.tsx` exists — add Vitest + Testing Library for hooks); retain E2E.
9. **Effort.** **6–8 person-days**, folded into WIQ-UX-002 / WIQ-COL-003.
10. **Priority.** **Medium** → Should.

### AW-07 — Test architecture cannot see the desktop runtime

1. **Current.** Playwright drives the Vite preview with a faked (demo) IPC layer for all 19 tests; Rust tests are unit/mock; no WebDriver/`tauri-driver`; the UI has a single component test; coverage thresholds only on `packages/core`.
2. **Problem.** The real IPC, CSP enforcement, keychain, window behaviour and installer behaviour are untested.
3. **Consequences.** Security fixes (AW-01) and cross-platform claims cannot be verified.
4. **Solution.** `tauri-driver` E2E against the mock server on Windows and Linux CI (WIQ-DX-004; `tauri-driver` has no macOS support); component/hook tests; per-package coverage thresholds.
5. **Alternatives.** Playwright with the Electron-style remote debugging is not supported for WebView2/WKWebView uniformly; manual smoke only (insufficient).
6. **Trade-offs.** CI time and flakiness; mitigate with a small smoke suite.
7. **Migration.** Additive job.
8. **Testing.** Smoke: launch, connect to mock, run a read tool, trigger blocked write, restart, data persists.
9. **Effort.** **10 person-days** (WIQ-DX-004).
10. **Priority.** **High** → Must, P1.

### AW-08 — Styling system parallel to Fluent

1. **Current.** Stock `webLightTheme/webDarkTheme` plus ~7,900 lines of custom CSS in eight files; 38 `!important` in `responsive.css`; 7 dead classes and 14 unused custom properties (self-reported in the scorecard).
2. **Problem.** Visual consistency depends on manual CSS rather than Fluent tokens/`makeStyles`; forced-colors behaviour is unverified.
3. **Consequences.** Fluent upgrades risk regressions; high-contrast users may see custom surfaces with insufficient contrast.
4. **Solution.** Converge custom CSS onto Fluent tokens (colour, spacing, radius, type ramp, motion), `@media (forced-colors: active)` rules, visual-regression snapshots (WIQ-UX-010/011/008).
5. **Alternatives.** Rewrite in Griffel `makeStyles` fully (cleanest, expensive); keep CSS files but lint tokens (cheap).
6. **Trade-offs.** Incremental by page; do not block feature work.
7. **Migration.** Token audit → replace hard-coded values → delete dead code → snapshot baseline.
8. **Testing.** Visual diffs in both themes + forced-colors; axe.
9. **Effort.** **8 + 6 + 4 = 18 person-days** (P7).
10. **Priority.** **Low–Medium** → Should, P7.

### AW-09 — Domain knowledge is embedded in prose and hard-coded copy

1. **Current.** Work IQ facts (tool list, scopes, preview flags, doc conflicts) live in Markdown, `demo.ts` and `RoadmapPage.tsx`; the in-app capability map duplicates FEATURES.md.
2. **Problem.** Counts and statuses already drift (65 vs 70 tests; `global.css` reference).
3. **Consequences.** Users may read stale preview/GA labels; maintainers must edit several places.
4. **Solution.** A versioned JSON manifest (`packages/core/manifest/workiq.json`) — surfaces, endpoints, scopes (IDs), tool names, maturity, doc sources, verification evidence — consumed by the UI, docs gate and Doctor (WIQ-FND-013, WIQ-WIQ-011, WIQ-WIQ-010).
5. **Alternatives.** Keep prose; add docs-drift gate only (WIQ-DX-007 — do this regardless).
6. **Trade-offs.** Manifest requires an update process and reviewer attention.
7. **Migration.** Generate the capability map from the manifest, then retire hand-written text.
8. **Testing.** Schema validation test; docs gate compares manifest with FEATURES.md.
9. **Effort.** **3 + 3 + 2 = 8 person-days**.
10. **Priority.** **Medium** → Should, P1–P2.

### AW-10 — Policy logic is duplicated in TypeScript and Rust

1. **Current.** `packages/core/src/policy.ts` (257 lines) and `mcp/policy.rs` (130 lines) must agree; tests exist on both sides.
2. **Problem.** Drift is possible; with AW-01 the Rust copy becomes authoritative.
3. **Consequences.** UI could show "read" while Rust blocks (annoying) or vice versa (dangerous only if the old booleans survive).
4. **Solution.** After WIQ-SEC-001, the UI asks Rust to classify (`mcp_classify_tools`) and caches the answer; keep TS tests as parity fixtures sharing a JSON corpus.
5. **Alternatives.** Compile Rust to WASM for the webview; generate TS from Rust.
6. **Trade-offs.** Extra IPC call on connect; removes duplicate logic over time.
7. **Migration.** Shared JSON fixture corpus now; remove TS classifier later.
8. **Testing.** Parity tests over the corpus.
9. **Effort.** **2 person-days**.
10. **Priority.** **Medium** → Should, after SEC-001.

## 3. What not to change

- Tauri 2 + React + Fluent v9 (ADR-0001): fits; Windows/WebView2 and Linux/WebKitGTK differences are a verification need, not a reason to switch.
- System-browser PKCE with loopback (ADR-0003): correct for public clients; keep.
- Fixed-endpoint Graph client and one-token-resource-per-profile rule: correct and should become the template for all surfaces.
- Dual-era MCP client (ADR-0002): keep; verify live.
- Local-first, sanitized traces (ADR-0004): keep; add allowlist exports.

## 4. Proposed ADRs

| ADR | Decision | Trigger |
|---|---|---|
| 0007 | Rust is the policy and token authority; webview is advisory | WIQ-SEC-001 |
| 0008 | SQLite schema versioning and retention policy | WIQ-FND-002 |
| 0009 | `Exchange`/Recorder model for all surfaces | WIQ-TRC-002 |
| 0010 | Manifest-driven capability and status data | WIQ-FND-013 |
| 0011 | Cargo workspace split for CLI and mock reuse | WIQ-COL-007 |
