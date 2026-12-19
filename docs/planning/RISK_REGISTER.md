# Risk register

_Likelihood (L) and impact (I) rated 1–5; score = L×I. Owner roles are placeholders for whoever runs the project. Review at each phase exit. Related: [ESTIMATES](./ESTIMATES.md), [SECURITY_REVIEW](../engineering/SECURITY_REVIEW.md), [API_CAPABILITIES](../engineering/API_CAPABILITIES.md) §10._

| ID | Risk | L | I | Score | Mitigation | Trigger / early warning | Owner |
|---|---|:-:|:-:|:-:|---|---|---|
| R-01 | **No access to a licensed tenant** with Work IQ enabled and admin consent; live verification blocked | 4 | 5 | 20 | Request a Microsoft 365 developer/test tenant (or partner/MVP route) at project start; plan P1 so mock-verified work proceeds; label claims "mock-verified"; do not ship "verified" copy | No tenant by end of P1 week 2 | Product |
| R-02 | Work IQ live behaviour differs from documentation (tool names, errors, MCP era) | 4 | 4 | 16 | Live harness first ([WIQ-DX-012](../product/FEATURE_INVENTORY.md)); manifest-driven contract check ([WIQ-WIQ-010](../product/FEATURE_INVENTORY.md)); keep UI generic over discovered tools | First live `tools/list` mismatch | Engineering |
| R-03 | Security boundary refactor introduces regressions in the working alpha | 3 | 4 | 12 | Tests-first; keep old shapes behind a flag until tests pass; runtime E2E before merging | Failing E2E smoke | Engineering |
| R-04 | Windows/Linux keychain or WebView differences break sign-in or CSP | 3 | 4 | 12 | Early Windows/Linux CI ([WIQ-FND-017](../product/FEATURE_INVENTORY.md)); explicit fallback messaging; [WIQ-AUTH-010](../product/FEATURE_INVENTORY.md) | Linux without Secret Service; WebView2 policy errors | Engineering |
| R-05 | Licensing conflict (Copilot licence vs credits) leaks into product copy and misleads users | 3 | 3 | 9 | Copy says what the 403 literally says; entitlement diagnostics list documented possibilities ([WIQ-RET-015](../product/FEATURE_INVENTORY.md)); recheck at GA | Microsoft docs change | Product |
| R-06 | Microsoft error strings/shapes change; classifier rules rot | 4 | 2 | 8 | Rule table with evidence and last-verified date; contract check; fail soft to raw error | Unclassified-error rate in traces | Engineering |
| R-07 | Preview features and protocols change (Work IQ `retrieve`, MCP/A2A revisions, OTel conventions) | 4 | 3 | 12 | Preview badges from manifest; pin convention versions; nightly change detection ([WIQ-INN-004](../product/FEATURE_INVENTORY.md)) | Spec release notes | Engineering |
| R-08 | Refactor churn / merge conflicts in `mcp/*`, `storage.rs`, `McpPlayground.tsx` | 3 | 3 | 9 | Conflict-zone rule; one writer per zone; small PRs | Rebase pain | Engineering |
| R-09 | Wire capture records sensitive content or tokens | 2 | 5 | 10 | Capture metadata only by default; allowlist export; Secret wrapper types; redaction corpus | Redaction test failure | Security |
| R-10 | OpenTelemetry GenAI/MCP conventions unstable | 4 | 2 | 8 | Export marked experimental; version-pinned; Could-Have only | Convention renames | Engineering |
| R-11 | Scope creep into a benchmark platform or Postman clone | 4 | 3 | 12 | Won't-Have list; interchange with Copilot RAG Benchmark; review every new feature against [DIFFERENTIATION_STRATEGY](../product/DIFFERENTIATION_STRATEGY.md) | Feature requests for scripting/LLM judges | Product |
| R-12 | Evaluation runs exhaust per-user quotas (200 requests/hour) or incur cost | 3 | 3 | 9 | Pacing by default, dry-run mode, cost/quota preview ([WIQ-EVL-003](../product/FEATURE_INVENTORY.md)) | 429 rate in runs | Engineering |
| R-13 | A2A client and provider SDK take longer than estimated | 3 | 3 | 9 | Ship agent-card viewer first; delay SDK until two adapters exist | P6 mid-point review | Engineering |
| R-14 | Signing/notarization/updater setup delays release | 3 | 3 | 9 | Start certificate and account procurement in P4; dry-run signing on a fork | No certificate by P5 | Release |
| R-15 | Independent security review finds major issues late | 3 | 4 | 12 | Schedule review at RC; fix SR-01..SR-03 early; internal checklist | Review slot slips | Security |
| R-16 | Accessibility manual pass finds many defects late | 3 | 3 | 9 | Fluent components first; early partial pass at P3; forced-colors snapshots | axe/manual disagreement | Design |
| R-17 | Solo-maintainer bus factor / contributor drought | 3 | 4 | 12 | ADRs, architecture diagrams ([WIQ-DX-013](../product/FEATURE_INVENTORY.md)), good-first-issue taxonomy, small PRs | Review latency > 2 weeks | Project lead |
| R-18 | Agent-written changes introduce subtle incorrect Microsoft behaviour or security regressions | 3 | 4 | 12 | Evidence-file gate; mandatory human review of security zones; tests-first; no agent merges of release workflows | Mock-only tests asserting Microsoft claims | Engineering |
| R-19 | Dependency risk: very recent toolchain (Vite 8, pnpm 12) and four unmaintained transitive crates | 2 | 3 | 6 | Renovate + audit in CI ([WIQ-SEC-007](../product/FEATURE_INVENTORY.md)); pin; track upstream | New advisory | Engineering |
| R-20 | Estimates are wrong because there is no velocity baseline | 5 | 2 | 10 | Re-baseline after P1; show ranges; avoid dates | Actuals > 1.5× plan | Project lead |
| R-21 | Competitor adds first-party Work IQ support (e.g. Postman collection, MCP Inspector preset) | 3 | 3 | 9 | Differentiate on diagnostics and evidence rather than raw calling; consider integrating | Competitor releases | Product |
| R-22 | The brief's "Copilot RAG Benchmark" and "Agent Gateway" projects are unverified; overlap judgements may be wrong | 3 | 2 | 6 | Inspect the benchmark project before P5; verify Agent Gateway naming ([API_CAPABILITIES](../engineering/API_CAPABILITIES.md) RG-7) | Contradicting evidence | Product |

## Top risks to watch first

R-01 (tenant access), R-02 (documentation vs reality), R-03/R-18 (regression and agent-error risk), R-07 (spec churn), R-11 (scope creep), R-17 (maintainer capacity).
