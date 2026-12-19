# Decision log

_Decisions taken **in this planning pass** (2026-12-19) by the plan's author, with rationale and revisit triggers. They are proposals until a maintainer accepts them; accepted ones should be recorded as ADRs in [docs/adr](../adr) (existing ADR-0001…0006 are unchanged by this log). Status: **Proposed** unless stated._

| ID | Decision | Status |
|---|---|---|
| D-01 | Keep the architecture: Tauri 2 + React + Fluent v9 + Rust core; no rewrite | Proposed |
| D-02 | Re-sequence the brief's phases: security, live verification and durable data first | Proposed |
| D-03 | Strict Must-Have entry criteria; demote anything that is not required for core value, correctness, security, reproducibility or release acceptance | Proposed |
| D-04 | No generic REST client or scripting sandbox | Proposed |
| D-05 | Graph is a scoped diagnostic surface in P6, not a Graph Explorer clone | Proposed |
| D-06 | Evaluation is "lite"; interchange with Copilot RAG Benchmark instead of duplication | Proposed |
| D-07 | No LLM-judge evaluators and no AI-generated error explanations for now | Proposed |
| D-08 | No OBO/client-secret/confidential-client flows | Proposed |
| D-09 | No Graph-hosted Copilot Chat API playground (beta); use Work IQ REST chat | Proposed |
| D-10 | No MCP sampling/roots or hosted MCP Apps UI | Proposed |
| D-11 | Verification labels: every Microsoft-facing capability is "live-verified", "mock-verified" or "not verified" | Proposed |
| D-12 | Keep dual-era MCP (modern + legacy) until live evidence says otherwise | Proposed |
| D-13 | Rust is the authority for policy, token destinations and process execution | Proposed |
| D-14 | Scores are provisional where evidence is missing; no unverified claim counts toward a target | Proposed |
| D-15 | No cloud sync, default telemetry, or plugin marketplace | Proposed |
| D-16 | Provider/extension SDK waits for two real adapters | Proposed |
| D-17 | Estimates are ranges without dates until a velocity baseline exists | Proposed |

---

## D-01 Keep the architecture
- **Context.** The code is disciplined (3 non-test unwraps, typed errors, bounded I/O); weaknesses are about authority, data evolution and proof, not technology choice ([ARCHITECTURE_REVIEW](../engineering/ARCHITECTURE_REVIEW.md)).
- **Decision.** Incremental improvements AW-01…AW-10; no rewrite or framework change.
- **Alternatives.** Electron (larger runtime, more attack surface); Rust-native UI (loses Fluent React); Tauri with a thinner webview (not needed).
- **Consequences.** WebView differences across OSes must be tested ([WIQ-FND-017](../product/FEATURE_INVENTORY.md)).
- **Revisit if.** Windows/Linux runtime testing shows unfixable WebView issues.

## D-02 Re-sequence phases
- **Context.** The alpha has never succeeded against Microsoft; the security boundary is advisory; the repository has no history.
- **Decision.** P1 = trust and truth (SEC-001/AUTH-003/SEC-003, schema versioning, runtime E2E, mock server, live harness, history). Fluent token convergence moves to P7. Graph and REST breadth move out of P2.
- **Alternatives.** Follow the brief's order (UI first) — rejected: new surfaces would inherit the unsafe model.
- **Consequences.** Users see fewer new screens early; the first releases feel like hardening. Mitigated by P2's onboarding value.
- **Revisit if.** Tenant access is unavailable (re-plan P1 around mock-verified work).

## D-03 Must-Have discipline
- **Context.** The first draft produced 58 new Musts; 37 were demoted after testing each against the entry criteria.
- **Decision.** Must = needed for a core workflow, correctness/security, reliable integration, reproducibility, or release acceptance. 25 new Musts remain (142 base person-days (178 with overhead)).
- **Consequences.** Several useful items are Should; the phase plan lists them so they are not forgotten.
- **Revisit if.** Phase exit reviews find a Should that blocks a core workflow.

## D-04 No generic REST client or scripting
- **Context.** Postman, Bruno and Insomnia already do this; a generic client that attaches Microsoft tokens to arbitrary URLs is also a token-exfiltration surface (SR-02).
- **Decision.** Provide raw-request editing only on first-party surfaces with a host allow-list ([WIQ-REST-002](../product/FEATURE_INVENTORY.md)); export "copy as code" ([WIQ-REST-004](../product/FEATURE_INVENTORY.md)) and Postman/`.http` interop ([WIQ-COL-010](../product/FEATURE_INVENTORY.md)). No pre-request scripts.
- **Alternatives.** Embed a scripting sandbox (large security and maintenance cost).
- **Revisit if.** Users repeatedly need chaining beyond [WIQ-COL-006](../product/FEATURE_INVENTORY.md).

## D-05 Scoped Graph
- **Context.** Microsoft Graph Explorer is the official, free, comprehensive tool. Studio's value is diagnosing Work IQ/Copilot problems.
- **Decision.** P6 scoped request builder, per-endpoint permissions, throttling diagnostics; deep link to Graph Explorer for everything else ([WIQ-GRF-005](../product/FEATURE_INVENTORY.md)). Connectors, Search admin, and change notifications are Won't.
- **Revisit if.** Retrieval/Doctor workflows keep requiring the same Graph calls.

## D-06 Evaluation-lite
- **Context.** The brief warns against duplicating Copilot RAG Benchmark. That project was **not inspected** in this pass.
- **Decision.** Studio ships datasets, a paced runner, baselines and reports; defines an interchange schema ([WIQ-EVL-006](../product/FEATURE_INVENTORY.md)); heavy benchmarking stays external.
- **Revisit if.** The benchmark project's scope or licence is incompatible, or inspection shows large overlap/gaps.

## D-07 No LLM judges or AI explanations (for now)
- **Context.** LLM evaluators add dependency, cost, nondeterminism and prompt-injection exposure from untrusted tenant content; offline explanation rules ([WIQ-AUTH-008](../product/FEATURE_INVENTORY.md)) cover the high-value cases.
- **Decision.** Won't Have: [WIQ-EVL-007](../product/FEATURE_INVENTORY.md), [WIQ-INN-003](../product/FEATURE_INVENTORY.md), [WIQ-RET-013](../product/FEATURE_INVENTORY.md).
- **Revisit if.** Local-model evaluators can run with documented isolation and users request them.

## D-08 No OBO/client-secret
- **Context.** Work IQ supports OBO but not app-only; a desktop tool holding client secrets is poor security practice.
- **Decision.** Delegated public-client only ([WIQ-AUTH-015](../product/FEATURE_INVENTORY.md) Won't). Device code only for the headless CLI ([WIQ-AUTH-013](../product/FEATURE_INVENTORY.md), Could).

## D-09 No Copilot Chat API playground
- **Context.** Graph-hosted Chat API is beta with broad permissions; Work IQ REST chat is the documented developer route.
- **Decision.** [WIQ-OUT-001](../product/FEATURE_INVENTORY.md) Won't; [WIQ-WIQ-008](../product/FEATURE_INVENTORY.md) in P6.

## D-10 No sampling/roots/Apps
- **Decision.** A debugger should expose protocol behaviour, not act as a model host or UI container ([WIQ-MCP-012](../product/FEATURE_INVENTORY.md), [WIQ-MCP-013](../product/FEATURE_INVENTORY.md)). Elicitation is supported ([WIQ-MCP-010](../product/FEATURE_INVENTORY.md)) because tools need it.

## D-11 Verification labels
- **Decision.** The manifest ([WIQ-FND-013](../product/FEATURE_INVENTORY.md)) carries a verification state per capability, shown in the UI and docs; the docs gate rejects "supported" without evidence.
- **Why.** Prior alpha reports overstated confidence relative to evidence (no live success).

## D-12 Dual-era MCP
- **Decision.** Keep [ADR-0002](../adr/0002-dual-era-mcp.md); add era display and capture in the protocol inspector. Work IQ's actual era is unknown (RG-5).

## D-13 Rust authority
- **Decision.** Policy, token destinations and command execution are decided in Rust; webview state is advisory. Proposed ADR-0007.

## D-14 Provisional scores
- **Decision.** Scorecard entries without evidence are labelled provisional; the target cannot be claimed met without evidence ([QUALITY_SCORECARD](./QUALITY_SCORECARD.md)).

## D-15 No cloud sync, telemetry, marketplace
- **Decision.** Local-first stays; any future telemetry is opt-in and out of scope now ([WIQ-OUT-003](../product/FEATURE_INVENTORY.md), [WIQ-OUT-004](../product/FEATURE_INVENTORY.md)).

## D-16 SDK deferral
- **Decision.** [WIQ-FND-016](../product/FEATURE_INVENTORY.md) waits until MCP and REST chat adapters exist and share an interface.

## D-17 Estimates without dates
- **Decision.** Publish effort and ranges; re-baseline after P1 ([ESTIMATES](./ESTIMATES.md)).
