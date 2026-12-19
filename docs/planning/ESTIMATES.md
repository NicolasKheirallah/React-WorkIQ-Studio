# Estimates

_Estimates are planning aids derived from the registry ([feature-registry.json](../product/feature-registry.json)); they are **not delivery dates**. The project has no commit history and therefore no measured velocity (TD-13), so every number rests on the author's judgement of similar work. Expect ±40 % on individual items and larger error on items marked low confidence._

## 1. Method

- **Size scale** (from the brief): XS < 1 day · S 1–3 days · M 4–10 days · L 2–4 weeks (≈10–20 days) · XL > 4 weeks (> 20 days). Each feature's effort is a single figure in person-days for one experienced developer, covering design, build, tests and documentation for that feature, **excluding** the project-level overhead below.
- **Overhead factor 1.25** on the sum of base days: code review, integration across features, rework from review/QA, CI repairs, release chores.
- **Productive week = 4.5 days** (meetings, support, context switching).
- **Agent-assisted scenario.** Per-feature factors on build/test effort by work type: security/auth 0.90, tenant-dependent 0.95, UI 0.60, general code 0.55, DX/QA 0.80, documentation 0.50 — **then** the same 1.25 overhead. Rationale: agents compress boilerplate, tests and UI scaffolding; they do not compress security review, protocol subtleties, live-tenant verification, or human review. No feature is assumed to be finished faster than it can be reviewed.
- **Team of three.** Solo days ÷ (1 + 0.7 × 2): two extra developers at 70 % parallel efficiency. Critical path and tenant access are **not** compressible by headcount.
- **Excluded:** Won't-Have items; waiting time for tenant/licence provisioning, signing certificates, or external pen-test scheduling.

## 2. Totals by phase

| Phase | Items | Base person-days | Solo days (×1.25) | Solo weeks | Agent-assisted days | Agent weeks | Team-of-3 days | Team weeks (calendar) |
|---|---|---|---|---|---|---|---|---|
| P1 | 30 | 107 | 134 | 29.7 | 106 | 23.6 | 56 | 12.4 |
| P2 | 22 | 98 | 123 | 27.2 | 85 | 18.9 | 51 | 11.3 |
| P3 | 28 | 167 | 209 | 46.4 | 122 | 27.1 | 87 | 19.3 |
| P4 | 16 | 81 | 101 | 22.5 | 60 | 13.2 | 42 | 9.4 |
| P5 | 14 | 94 | 118 | 26.1 | 67 | 14.8 | 49 | 10.9 |
| P6 | 32 | 270 | 338 | 75.0 | 192 | 42.7 | 141 | 31.3 |
| P7 | 22 | 126 | 158 | 35.0 | 104 | 23.2 | 66 | 14.6 |
| **Total** | 164 | 943 | 1179 | 262 | 736 | 164 | 491 | 109 |

Reading guide: "Solo weeks" is productive-week calendar time for one developer working only on the project; "Team weeks (calendar)" divides by the team efficiency but ignores the dependency chains below, so treat it as a lower bound.

### Must-Have subset

142 base person-days (178 with overhead) for the 25 new Must-Have features (existing retained capabilities are counted at 0 days). By phase:

| Phase | Must items | Base person-days | Solo days (×1.25) | Solo weeks |
|---|---|---|---|---|
| P1 | 16 | 78 | 98 | 21.7 |
| P2 | 6 | 34 | 43 | 9.4 |
| P3 | 0 | 0 | 0 | 0.0 |
| P4 | 0 | 0 | 0 | 0.0 |
| P5 | 0 | 0 | 0 | 0.0 |
| P6 | 0 | 0 | 0 | 0.0 |
| P7 | 3 | 30 | 38 | 8.3 |
| **Total** | 25 | 142 | 178 | 39.4 |

**Scale warning.** The full non-Won't scope is several person-years; one developer cannot deliver it in one or two years. The plan only works as a *priority order*: the Must list is the minimum credible product, P1–P3 Shoulds are the next layer, and P6 breadth and all Could-Haves are the first things to cut or hand to contributors. Phase exit criteria in [PHASES](./PHASES.md) use Must items where a phase has them (P1, P2, P7) and a maintainer-selected Should scope elsewhere.

## 3. Split by activity

Per-feature splits would be false precision. The table gives the planning ratios used when a feature is broken into agent tasks; apply them to a feature's base days.

| Feature type | Research / spec | Backend (Rust) | Frontend | Tests | Docs | Integration | Security review |
|---|---:|---:|---:|---:|---:|---:|---:|
| Security / auth (SEC, AUTH) | 10 % | 40 % | 10 % | 25 % | 5 % | 5 % | 5 % (+ external review in P7) |
| Persistence / platform (FND, PERF) | 10 % | 35 % | 15 % | 25 % | 5 % | 10 % | — |
| Surface / protocol (WIQ, MCP, A2A, GRF, REST, RET) | 15 % | 30 % | 20 % | 20 % | 5 % | 10 % | — (checklist only) |
| Observability / evaluation (TRC, EVL, COL) | 10 % | 25 % | 25 % | 25 % | 5 % | 10 % | — |
| UI / UX (UX) | 10 % | 5 % | 50 % | 20 % | 5 % | 10 % | — |
| Developer experience (DX) | 5 % | 20 % | 5 % | 40 % | 10 % | 20 % | — |

## 4. Critical path

**Must-only longest dependency chain:** WIQ-DX-004 (10d) → WIQ-DX-005 (12d) = **22 days**

**Must + Should longest dependency chain:** WIQ-FND-002 (3d) → WIQ-FND-005 (8d) → WIQ-COL-004 (8d) → WIQ-COL-005 (8d) → WIQ-COL-007 (15d) → WIQ-COL-008 (6d) = **48 days**

Calendar critical path is dominated by something the dependency graph cannot show: **access to a licensed Microsoft 365 tenant** (WIQ-AUTH-002, WIQ-WIQ-001, WIQ-RET-003 are blocked on it, and nine P3–P6 features depend on their results). Treat tenant availability as the schedule's real critical resource.

Beyond the graph, the effective critical path is **access to a licensed Microsoft 365 tenant with Work IQ enabled and an admin able to grant consent**. Until it exists, live verification ([WIQ-DX-012](../product/FEATURE_INVENTORY.md)) cannot start; the plan continues with mock-verified work, but claims stay labelled "mock-verified".

## 5. Delivery scenarios

| Scenario | Assumptions | Implication |
|---|---|---|
| **1. One experienced developer** | Full-time on the project, 4.5 productive days/week, no prior familiarity cost beyond a week of ramp-up, tenant available by end of P1 | The "Solo" column above. Must-Have scope alone is roughly nine months of productive time; the whole non-Won't scope is on the order of five years. Cut Could-Haves first, then P6 breadth |
| **2. One developer with autonomous coding agents** | Developer reviews every change, owns security-sensitive code, runs live verification; agents implement scoped slices per [IMPLEMENTATION_PLAN](../engineering/IMPLEMENTATION_PLAN.md) §4; CI exists before agents start | The "Agent-assisted" column. Gains concentrate in UI, tests, CLI, docs; little in P1 security work or live verification. Review is the bottleneck: budget the 1.25 overhead, do not drop it. Risk: plausible-looking but wrong Microsoft behaviour — evidence-file gate mitigates |
| **3. Small team of three** | Developer A: Rust/security/data; B: UI/design system; C: tooling/tests/CLI; shared review; conflict zones respected ([DEPENDENCY_GRAPH](../engineering/DEPENDENCY_GRAPH.md) §7) | The "Team" column as a lower bound. P1 parallelizes into Trust (A), Proof (C), Hygiene/Design foundations (B). P5/P6 parallelize well. Coordination and merge conflicts in `mcp/*` and `McpPlayground.tsx` erode gains |

None of these is a commitment. Re-estimate after P1 using measured throughput.

## 6. Confidence and what would change the numbers

| Item | Confidence | Main uncertainty |
|---|---|---|
| P1 security and data items | Medium–High | Windows/Linux keychain/WebView surprises |
| Live-verification dependent items | **Low** | Real Work IQ behaviour; licensing; rate limits |
| A2A client ([WIQ-A2A-002](../product/FEATURE_INVENTORY.md)) | Low–Medium | Streaming, task states, version matrix |
| Provider SDK ([WIQ-FND-016](../product/FEATURE_INVENTORY.md)) | Low | Design depends on two real adapters |
| CLI ([WIQ-COL-007](../product/FEATURE_INVENTORY.md)) | Medium | Crate split ripple |
| Release/signing ([WIQ-DX-005](../product/FEATURE_INVENTORY.md)) | Medium | Certificates, notarization, Windows signing service availability |
| UX items | Medium | Manual accessibility findings volume |

## 7. Estimation hygiene

1. After each phase, compare planned vs actual and update the factor table here.
2. Record actuals per feature in the registry (`actualDays`) once history exists.
3. Never present a single date; present ranges and the dependency on tenant access.
