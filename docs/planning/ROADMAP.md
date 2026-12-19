# Roadmap

_Planning view of the work in [PHASES](./PHASES.md). Not a delivery promise: dates are deliberately absent because the project has no velocity baseline and the critical path depends on tenant access ([ESTIMATES](./ESTIMATES.md), [RISK_REGISTER](./RISK_REGISTER.md) R-01). This is separate from the repository's top-level [ROADMAP.md](../../ROADMAP.md), which records the pre-audit plan; reconcile it with this file after Phase 1 starts._

## Strategic direction

> **Trust first, then diagnose, then automate.** Make the existing alpha provably correct; turn first-run pain (consent, licence, throttling) into guided diagnostics; add observability and evaluation-lite with a CLI; then widen protocol coverage and polish.

## Milestones

| Milestone | Release | Theme | User-visible outcome | Gate to enter next |
|---|---|---|---|---|
| M0 | — | Research and plan | This document set | Plan reviewed by a human |
| M1 | 0.2 alpha | Trust & truth | Same features, now safe by construction, durable, verified on 3 OSes; live evidence where a tenant exists | P1 exit criteria |
| M2 | 0.3 alpha | Connect & reproduce | First run succeeds with guidance; honest status; environments | P2 exit criteria |
| M3 | 0.4 beta | Work IQ & retrieval depth | Ask/retrieve playgrounds, retrieval comparison, Doctor, tabs | P3 exit criteria |
| M4 | 0.5 beta | Debug & observe | Wire-level inspector, correlation IDs, tool lint, replay | P4 exit criteria |
| M5 | 0.6 beta | Evaluate & automate | Datasets, assertions, CLI, CI example | P5 exit criteria |
| M6 | 0.8 RC | Protocol breadth | REST chat, A2A, MCP resources/elicitation, scoped Graph | P6 exit criteria |
| M7 | 1.0 | Premium UX & hardening | Signed installers, accessibility completed, independent review | 1.0 definition |

## Sequence at a glance

```mermaid
gantt
    title Relative sequencing (effort-ordered, not calendar dates)
    dateFormat  X
    axisFormat  %s
    section Trust
    P1 Trust & truth             :p1, 0, 3
    section Experience
    P2 Connect & reproduce       :p2, 2, 4
    P3 Work IQ & retrieval depth :p3, 4, 7
    section Depth
    P4 Debug & observe           :p4, 6, 9
    P5 Evaluate & automate       :p5, 8, 11
    section Breadth
    P6 Protocol breadth          :p6, 10, 15
    section Finish
    P7 UX & hardening            :p7, 14, 17
```

_The x-axis is a relative ordering of start/overlap, not a duration; see [ESTIMATES](./ESTIMATES.md) for effort._

## What is deliberately not on the roadmap

Generic REST client and scripting, full Graph Explorer, LLM-judge evaluation, AI error explanations, OBO/client-secret flows, MCP sampling/roots/Apps, Copilot Chat (beta) playground, agent authoring/administration, cloud sync, default telemetry. Reasons and revisit triggers: [MOSCOW_PRIORITIZATION](../product/MOSCOW_PRIORITIZATION.md) "Won't Have for Now" and [DECISION_LOG](./DECISION_LOG.md).

## Revisit triggers

| Trigger | Re-plan |
|---|---|
| Live verification contradicts documentation | Re-rank P2–P3; update manifest and docs before building on the assumption |
| Work IQ GA changes limits, scopes or endpoints | Re-run [API_CAPABILITIES](../engineering/API_CAPABILITIES.md) verification; update [WIQ-WIQ-010](../product/FEATURE_INVENTORY.md) baselines |
| MCP or A2A spec revision | Update era matrix and mock server; P6 scope |
| Tenant access unavailable by end of P1 | Keep "mock-verified" labels; do not ship "Work IQ verified" claims; narrow P3 to what mock can prove |
| A competitor ships native Work IQ support | Re-evaluate differentiation ([DIFFERENTIATION_STRATEGY](../product/DIFFERENTIATION_STRATEGY.md)) |
