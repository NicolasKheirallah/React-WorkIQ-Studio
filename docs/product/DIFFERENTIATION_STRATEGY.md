# Differentiation strategy

_Audit date: 2026-12-19 · Inputs: [COMPETITIVE_ANALYSIS](./COMPETITIVE_ANALYSIS.md), [MOSCOW_PRIORITIZATION](./MOSCOW_PRIORITIZATION.md) §11 · Every idea below was evaluated critically; novelty alone is not a reason to build._

## 1. Strategic thesis

Generic tools (Postman, MCP Inspector, Graph Explorer) already do *protocol-generic* work well. Microsoft's own surfaces (Work IQ demo, CLI, `wiqd`) cover *authoring and first-party demos*. The uncovered ground is **diagnosis and evidence for Microsoft 365 AI integrations in a specific tenant**:

> *"Is this failing because of my request, my scopes, my consent, my licence, the tenant policy, throttling, or the service — and can I prove it, repeat it, and catch it when it changes?"*

Work IQ documentation itself says tools/schemas change, `retrieve` is tenant-dependent, policy changes take up to 24 hours, throttling can arrive inside HTTP 200 responses, and licensing statements differ across pages. Those are exactly the situations a local, evidence-producing workbench handles better than a generic client.

## 2. Evaluation of the proposed differentiators (brief §5 Domain P)

| Idea | Verdict | Class | Reasoning / conditions |
|---|---|---|---|
| Interactive Work IQ capability map → **Work IQ Doctor** | **Build** | Should (WIQ-WIQ-007) | Probe-based, evidence-backed; not a static diagram. Requires live harness first. |
| API permission dependency graph | Defer | Could (WIQ-INN-001) | Microsoft's permissions page does not map permissions to surfaces (verified), so a graph risks inventing relationships. Build only from documented mappings. |
| Retrieval provenance visualization | Defer | Could (WIQ-INN-002) | Valuable after comparison; must show API-observable facts only (site, resource type, label). |
| Side-by-side protocol comparison | **Build (P6)** | Should (WIQ-WIQ-009, RET-012) | Real differentiation but needs three live surfaces. |
| MCP tool compatibility analysis | **Build** | Should (WIQ-MCP-009/014, SEC-005) | Catalog diff + lint + pinning; cheap and defensible. |
| AI-assisted error explanations | **Rules-based only** | Should (WIQ-AUTH-008); LLM variant Won't (WIQ-INN-003) | Deterministic, testable, no data egress. |
| Automatic request reproduction | **Build** | Should (WIQ-MCP-016, TRC-007) | Replay and bug bundle. |
| API change detection | Maintainer tooling | Could (WIQ-INN-004) | Nightly doc/schema diff in CI; informs manifest accuracy. |
| Tenant capability diagnostics | **Build** | Should (WIQ-WIQ-007) | See above. |
| Agent execution visualization | Defer | Could (WIQ-INN-006) | After A2A. |
| Visual workflow composition | **Reject** | Won't (WIQ-INN-005) | Overlaps Power Automate/Copilot Studio; high complexity, low evidence of demand. |
| Developer workspace snapshots | **Build (simple)** | Should (WIQ-FND-008) | Sanitized export/restore; also feeds bug reports. |
| Query optimization suggestions | Defer | Could (WIQ-INN-007) | Rule-based from documented guidance (single sentence; KQL pitfalls). |
| Source relationship exploration | Fold into provenance | Could (WIQ-INN-002) | Avoid a separate feature. |
| Automated API compatibility testing | After runner | Could (WIQ-INN-008) | Matrix over versions/transports/tenants; needs mock server + runner. |
| Intelligent schema exploration | Fold into Path explorer | Should (WIQ-WIQ-004) | Search/paths/schema composition; schemas are live-dependent. |

## 3. Bets and sequencing

1. **P1–P2 (credibility):** backend-enforced safety and live harness. These are not marketable features but are prerequisites for every claim below.
2. **P2–P3 (first value):** consent/licence/throttling diagnostics, onboarding, Doctor, retrieval traces and comparison.
3. **P4 (depth):** correlation IDs, wire inspector, tool lint/pinning, catalog diff, replay.
4. **P5 (scale):** datasets, runner, assertions, CLI, CI — the "regression for Work IQ integrations" story.
5. **P6 (breadth):** cross-surface comparison, A2A, REST chat.

## 4. Positioning statement (proposed; to be validated by maintainers)

> **Work IQ Studio** is the open-source desktop workbench for Microsoft Work IQ and Copilot retrieval. It tells you *why* a call works in one tenant and fails in another, keeps sanitized evidence you can share, and turns explorations into regression tests — without sending a byte anywhere you did not choose.

Claims to avoid until evidenced: "verified against Microsoft 365" (live gate), "production-ready", "replaces Postman/Graph Explorer/MCP Inspector", "supports every MCP feature", "works on all platforms".

## 5. Defensibility and risks

- **Defensible:** tenant-specific diagnosis knowledge encoded as testable rules; mock-server and evidence corpus; trust posture (backend-enforced, local-first).
- **Not defensible alone:** UI polish, generic protocol views.
- **Risks:** Microsoft ships first-party diagnostics (monitor Work IQ policy-governance and Agent 365 announcements); API churn requires manifest maintenance; no live tenant ⇒ cannot validate Doctor probes (P1 blocker).
