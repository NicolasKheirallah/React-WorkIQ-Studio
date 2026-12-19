# Quality scorecard (audit baseline and target)

_Scored 2026-12-19 by the author of this plan from the evidence listed per metric. Scores are **judgements, not measurements**, except where a command result is cited. A score is marked **provisional** when the main evidence is missing (for example, any live-tenant behaviour). This file complements the project's own [docs/QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md), which records gate results and an AI-assisted visual review; see §3 for why scores differ._

## 1. Scorecard

| Metric | Weight | Current | Target | Weighted now |
|---|---|---|---|---|
| Functional completeness | 15% | 2.5 | 9.5 | 0.38 |
| Microsoft API compatibility | 12% | 4.0 | 9.5 | 0.48 |
| Security | 15% | 6.0 | 9.5 | 0.90 |
| Architecture | 10% | 7.0 | 9.0 | 0.70 |
| Reliability | 10% | 5.0 | 9.5 | 0.50 |
| Developer experience | 10% | 5.5 | 9.5 | 0.55 |
| UI/UX and Fluent 2 | 10% | 7.5 | 9.5 | 0.75 |
| Performance | 6% | 6.0 | 9.0 | 0.36 |
| Accessibility | 5% | 7.0 | 9.0 | 0.35 |
| Test quality | 5% | 6.5 | 9.0 | 0.33 |
| Documentation | 2% | 8.5 | 9.0 | 0.17 |
| **Overall** | 100% | **5.46** | **9.36** | **5.46** |

Overall now: **5.46** · Target: **9.36** (per-metric targets from the brief weight to this value, which satisfies the brief's overall requirement of ≥ 9.3).

Weights and targets are those specified in the brief. Scale: 1 = absent, 5 = works with known serious gaps, 7 = solid with minor gaps, 9 = excellent with evidence, 10 = exemplary.

## 2. Per-metric assessment

### Functional completeness — now 2.5 → target 9.5

- **Evidence.** 11 of 194 registry items are fully implemented and verified (state 1); most are mock-verified only. Core flows (MCP tools, retrieval demo, traces, collections) work in the browser preview and Rust mocks; no Microsoft call has succeeded.
- **Weaknesses.** Work IQ ask/retrieve playgrounds, environments, evaluation, CLI, A2A, REST chat do not exist; collections are MCP-only.
- **Improvements.** P2–P6 Musts and Shoulds ([ROADMAP](./ROADMAP.md)).
- **Validation.** Feature manifest shows each capability's verification state; acceptance tests per feature; live-evidence artifacts.

### Microsoft API compatibility — now 4.0 (provisional) → target 9.5

- **Evidence.** Clients conform to documentation read this pass (Retrieval v1.0 request shape, Work IQ scopes/audience, MCP dual era, A2A header rule); one live Graph call returned a licence 403.
- **Weaknesses.** No successful live call; conflicting licence documentation; unknown Work IQ MCP era behaviour; no claims-challenge handling.
- **Improvements.** [WIQ-DX-012](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-002](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-001](../product/FEATURE_INVENTORY.md), [WIQ-RET-003](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-004](../product/FEATURE_INVENTORY.md), [WIQ-WIQ-010](../product/FEATURE_INVENTORY.md).
- **Validation.** Live harness evidence artifacts per surface; nightly contract-drift check.

### Security — now 6.0 → target 9.5

- **Evidence.** Good controls ([SECURITY_REVIEW](../engineering/SECURITY_REVIEW.md) §3); clean dependency audits; two Critical design findings (SR-01, SR-02) and one High (SR-03); no independent review; no dynamic testing.
- **Improvements.** [WIQ-SEC-001](../product/FEATURE_INVENTORY.md), [WIQ-AUTH-003](../product/FEATURE_INVENTORY.md), [WIQ-SEC-003](../product/FEATURE_INVENTORY.md), [WIQ-TRC-006](../product/FEATURE_INVENTORY.md), [WIQ-SEC-007](../product/FEATURE_INVENTORY.md), [WIQ-SEC-009](../product/FEATURE_INVENTORY.md), [WIQ-SEC-014](../product/FEATURE_INVENTORY.md).
- **Validation.** Security tests per finding; independent review report with Critical/High closed.

### Architecture — now 7.0 → target 9.0

- **Evidence.** Clean Rust/webview/core split; typed errors; fixed-endpoint client pattern ([ARCHITECTURE_REVIEW](../engineering/ARCHITECTURE_REVIEW.md) §1).
- **Weaknesses.** Webview authority (AW-01), no migrations (AW-02), single crate (AW-03), per-page tracing (AW-04), large components (AW-06).
- **Improvements.** AW-01…AW-10 incrementally.
- **Validation.** ADRs 0007–0011 accepted; module boundaries enforced by tests; CLI built on the shared crate.

### Reliability — now 5.0 → target 9.5

- **Evidence.** Caps/timeouts present; no migrations or retention; one corrupt row hides data; no process shutdown path; no retry policy; never exercised on Windows/Linux or against a real service.
- **Improvements.** [WIQ-FND-002](../product/FEATURE_INVENTORY.md), [WIQ-FND-003](../product/FEATURE_INVENTORY.md), [WIQ-FND-004](../product/FEATURE_INVENTORY.md), [WIQ-FND-011](../product/FEATURE_INVENTORY.md), [WIQ-SEC-003](../product/FEATURE_INVENTORY.md), [WIQ-PERF-003](../product/FEATURE_INVENTORY.md), [WIQ-PERF-002](../product/FEATURE_INVENTORY.md).
- **Validation.** Fixture upgrade tests; crash-injection; soak and large-payload benchmarks.

### Developer experience — now 5.5 → target 9.5

- **Evidence.** One-command gates (`gate-fast`, `gate-rust`, `gate-e2e`, `gate-docs`) are good; no git history, CI never run, format check fails on 46 files, Rust warnings, no mock server for external reuse, no contribution on-ramp validated.
- **Improvements.** [WIQ-DX-001](../product/FEATURE_INVENTORY.md)…[WIQ-DX-013](../product/FEATURE_INVENTORY.md).
- **Validation.** A new contributor completes setup and a first PR from the docs alone; CI green on three OSes.

### UI/UX and Fluent 2 — now 7.5 → target 9.5

- **Evidence.** Fluent v9 base; coherent workspace; good states in screenshots; project's own AI-assisted design review reports ≈9.0–9.1 on 16 criteria ([docs/QUALITY_SCORECARD.md](../QUALITY_SCORECARD.md) §2A). This audit found IA and truthfulness gaps ([UX_AUDIT](../design/UX_AUDIT.md)): stubs in nav, "configured" semantics, no onboarding, no tabs, basic editors.
- **Improvements.** [DESIGN_IMPROVEMENTS](../design/DESIGN_IMPROVEMENTS.md) D-01…D-14.
- **Validation.** Moderated usability sessions with Microsoft 365 developers (none done), visual regression, task-success measures.

### Performance — now 6.0 (partly unverified) → target 9.0

- **Evidence.** 779 kB main chunk (225 kB gzip); response and size caps; no startup/memory measurements; unvirtualized large views.
- **Improvements.** [WIQ-PERF-001](../product/FEATURE_INVENTORY.md), [WIQ-PERF-002](../product/FEATURE_INVENTORY.md), [WIQ-MCP-018](../product/FEATURE_INVENTORY.md), [WIQ-PERF-005](../product/FEATURE_INVENTORY.md).
- **Validation.** Budgets enforced in CI; packaged-build startup and memory on three OSes.

### Accessibility — now 7.0 (automated only) → target 9.0

- **Evidence.** 17 axe scans with 0 violations; dialog focus return; focus-indicator coverage and target sizes unverified; no manual screen-reader pass; forced-colors untested.
- **Improvements.** [WIQ-UX-008](../product/FEATURE_INVENTORY.md), [WIQ-UX-009](../product/FEATURE_INVENTORY.md), D-12.
- **Validation.** Written manual test report (NVDA, Narrator, VoiceOver, keyboard-only); no conformance claim before it exists.

### Test quality — now 6.5 → target 9.0

- **Evidence.** 70 TS tests, 61 Rust tests, 19 E2E; core coverage 83.6 % statements; but UI/Rust-boundary coverage unmeasured, E2E does not exercise the runtime, one component test only.
- **Improvements.** [WIQ-DX-004](../product/FEATURE_INVENTORY.md), [WIQ-DX-006](../product/FEATURE_INVENTORY.md), component/hook tests, Rust coverage, [WIQ-COL-009](../product/FEATURE_INVENTORY.md) fuzzing.
- **Validation.** Coverage thresholds per package; mutation testing spot-checks on policy and redaction.

### Documentation — now 8.5 → target 9.0

- **Evidence.** Extensive and candid; ADRs, threat model, research notes, gates; minor drift (test counts, a missing CSS file reference); conflicting statements are recorded rather than hidden.
- **Improvements.** [WIQ-DX-007](../product/FEATURE_INVENTORY.md), [WIQ-FND-013](../product/FEATURE_INVENTORY.md), [WIQ-DX-013](../product/FEATURE_INVENTORY.md).
- **Validation.** Docs gate checks facts against code; clean-machine quick-start run.

## 3. Differences from the project's own scorecard

| Topic | Project's [QUALITY_SCORECARD](../QUALITY_SCORECARD.md) | This audit | Reason |
|---|---|---|---|
| Visual quality | ≈9.0–9.1 on 16 criteria (AI-assisted critic reviewing screenshots) | 7.5 | The critic judged static appearance; this audit weighs IA truthfulness, onboarding, forced-colors, target size and manual accessibility, which were not tested |
| Gate status | G1–G4 PASS | Reproduced: G1–G3 PASS this session | Agreement |
| Live tenant | G5 abandoned | Treated as the dominant risk (R-01) | Evidence gap, not a gate to ignore |
| Component tests | "no component unit tests exist" | One exists (`SafeMarkdown.test.tsx`, within the 70) | Minor wording drift |
| Coverage | Core-only, stated clearly | Same | Agreement |

## 4. Reaching the target honestly

The weighted target of 9.3 cannot be demonstrated by assertion. It requires: evidence artifacts for Microsoft behaviour; an independent security review; manual accessibility testing; cross-platform CI; and measured performance budgets. Metrics that cannot be evidenced by 1.0 should be reported as **unverified**, not scored.
