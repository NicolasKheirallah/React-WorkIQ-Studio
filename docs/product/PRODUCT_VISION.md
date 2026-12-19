# Product vision — Work IQ Studio

_Audit date: 2026-12-19 · Status: proposal for maintainer review · Source of truth for feature IDs: [feature-registry.json](./feature-registry.json) · Prioritization: [MOSCOW_PRIORITIZATION.md](./MOSCOW_PRIORITIZATION.md)_

## 1. Vision

> **Work IQ Studio is the open-source, local-first workbench where a developer goes from "I have a Microsoft 365 tenant" to "I understand exactly what Work IQ, Copilot retrieval and MCP/A2A tools do in my tenant — and can prove it, repeat it and regression-test it."**

It should become the default place to explore, build, test, debug, evaluate and optimise Microsoft 365 AI integrations, by combining the best habits of Postman (reproducible requests), Graph Explorer (permission awareness), MCP Inspector (wire-level protocol visibility), VS Code (keyboard-first, extensible), and AI observability tools (traces, evaluation) — **without** becoming a generic HTTP client or a tenant-administration suite.

### What "exceptional" means here

| Quality | What a user experiences | Why it is the moat |
|---|---|---|
| **Truthful** | Every capability is labelled verified / synthetic / preview / blocked; nothing observable is invented (no fake Microsoft-internal spans, no fabricated citations). | The repository already practises this unusually well (see [QUALITY_SCORECARD](../QUALITY_SCORECARD.md)); it is rare and builds trust with enterprise reviewers. |
| **Safe by default** | Read-only by default, write approval enforced by the backend, tokens never in the webview, exports allowlisted. | AI tools that can act on mail, files and chats need a safety posture competitors with generic clients do not have. |
| **Fast to first live call** | A new user reaches a green “test connection” in minutes, with consent/licence failures explained, not just reported. | Setup (Entra app, admin consent, Work IQ enablement, licensing) is the real barrier today. |
| **Reproducible** | Environments, typed saved requests, replay from trace, git-friendly workspaces, CLI runs. | Turns exploration into regression tests. |
| **Observable** | Correlation IDs, wire frames, comparison of runs, honest latency breakdown. | The thing developers lack when Copilot-class APIs misbehave. |

## 2. Honest starting position (verified 2026-12-19)

- A working **0.1 alpha**: Tauri 2 + React 19 + Fluent UI v9 desktop app; Rust backend for MCP (Streamable HTTP + stdio, modern `2026-07-28` and legacy `2025-11-25`), Entra PKCE, OS-keychain refresh tokens, SQLite documents, and a Graph Copilot Retrieval client.
- Gates re-run in this audit: typecheck/lint/build **pass**, **70** Vitest tests, **61** Rust tests (+1 ignored live probe), **19** Playwright tests including 17 axe scans, core coverage 83.6 % statements (core package only).
- **Nothing has been verified against a live Work IQ endpoint.** The only live evidence is a Graph Retrieval request that returned HTTP 403 (licence). Every "implemented" authentication, MCP and retrieval capability therefore rests on mocks.
- The repository has **no commits** (every file is untracked), the webview supplies the read-only/approval flags the backend "re-checks", and the backend attaches bearer tokens to any HTTPS host the webview names. See [SECURITY_REVIEW](../engineering/SECURITY_REVIEW.md).

## 3. Users and jobs to be done

| Persona | Primary jobs | Pain today | Feature clusters |
|---|---|---|---|
| **Work IQ integrator** (ISV/enterprise developer) | Call `ask`/`retrieve`/`fetch` correctly; understand scopes, policy, throttling | Consent/licence failures are opaque; docs conflict (tool counts, argument names, licence prerequisites) | AUTH-005/007/008, WIQ-007/010/012, RET-015 |
| **Copilot extensibility / agent builder** | Test MCP servers and A2A agents, compare protocol behaviour | Two A2A versions, two MCP eras, no wire view | MCP-005/009/014, A2A-001..004, WIQ-009 |
| **Solutions architect / consultant** | Work across many tenants safely; hand evidence to customers | Tenant mix-ups; no shareable, sanitized evidence | FND-005/006, SEC-008, TRC-006/007, RET-011 |
| **Security / governance reviewer** | Check what an agent can do and what leaves the machine | Descriptions/annotations are untrusted; read-only is only a UX guard | SEC-001/003/005, MCP-014, TRC-009 |
| **Retrieval/evaluation engineer** | Measure grounding quality, detect regressions | Retrieval API results are unordered; no dataset/runner; 200 req/user/hour limit | RET-002/004/005, EVL-002..005 |
| **OSS contributor** | Add a provider or fix a bug without a tenant | No reusable mock server; no desktop E2E | DX-004/006/012 |

## 4. Product principles

1. **Observable output only.** Show what the API returned and what the client measured; never imply knowledge of Copilot internals.
2. **Fail closed.** Unknown tool ⇒ review-required; unknown host ⇒ no token; unknown redaction target ⇒ omit.
3. **The backend is the trust boundary.** The webview renders; Rust decides (policy, audience, trust, secrets).
4. **Integrate rather than reimplement.** Deep-link to Graph Explorer, import/export Postman/Bruno, emit OTLP, interchange with the benchmark project. Build only what Microsoft-365-AI-specific context makes uniquely valuable.
5. **Reproducibility over cleverness.** Every run can be saved, replayed, diffed and run headless.
6. **Preview is labelled.** `retrieve`, `/rest/beta`, Graph `beta`, PAYG retrieval, sanitization are visibly preview.
7. **Offline demo is a first-class on-ramp**, always labelled synthetic, and hands off to live setup.
8. **Fluent 2 first, craft second.** Use Fluent components and tokens; add custom visuals only where they carry meaning (timelines, diff, provenance).
9. **Accessible by construction.** Keyboard-complete, high-contrast aware, screen-reader verified — not only axe-clean.
10. **No telemetry by default; no secrets at rest outside the OS keychain.**

## 5. Scope guardrails

**In scope:** Work IQ (MCP, A2A, REST chat, CLI-launched local MCP), Microsoft Graph Copilot Retrieval API, a *scoped* Graph view for Work IQ-adjacent diagnostics, generic MCP debugging for servers a Work IQ developer builds, traces, collections, evaluation-lite, automation (CLI/CI).

**Out of scope (see Won't Have):** generic HTTP client and scripting sandbox; tenant administration (consent granting, billing, policy editing); agent authoring/deployment (Agents Toolkit, `wiqd`); Copilot Studio; cloud sync/marketplace; LLM-judge evaluators; default telemetry.

## 6. Information architecture (target)

The current sidebar groups *Playgrounds / Observability / Library / Studio* and shows four "planned" entries (Work IQ Explorer, Graph Explorer, Copilot Chat, Evaluations) that open nothing. Target:

- **Explore** — Work IQ, MCP, Retrieval, (A2A, Graph-lite when shipped)
- **Test** — Collections, Evaluations (appear only when the feature exists; roadmap lives in one place — see WIQ-UX-007)
- **Observe** — Traces
- **Connect** — Connections, Environments, Doctor
- **Studio** — Settings, About/Status (replaces the hand-maintained capability map via WIQ-FND-013)

A persistent **context bar** (environment · profile/tenant · read-only state) is always visible (WIQ-FND-006).

## 7. Success measures

| Measure | Target for 1.0 | How verified |
|---|---|---|
| Time from install to first successful live `list_agents`/`retrieve` (user with admin consent) | ≤ 10 min median | usability sessions (n ≥ 5) |
| Write-like calls executed without a Rust-issued approval token | 0 | security regression test (WIQ-SEC-001) |
| Tokens attached to non-allow-listed hosts without consent | 0 | WIQ-AUTH-003 tests |
| Features labelled "verified" without evidence artifact | 0 | docs gate fed by manifest (WIQ-FND-013) |
| Surfaces live-verified on a real tenant | MCP, Graph retrieval, auth refresh at minimum | live harness (WIQ-DX-012) |
| axe violations / manual screen-reader blockers | 0 / 0 | CI + manual audit (WIQ-UX-009) |
| Platforms with passing desktop E2E | macOS, Windows, Linux | WIQ-DX-004 |

## 8. Release definition: 1.0

All **Must Have** items shipped and evidenced; Should Have items of P1–P5 shipped or explicitly deferred in [DECISION_LOG](../planning/DECISION_LOG.md); independent security review complete; signed installers for three platforms; live-verification evidence published for each surface labelled available.

## 9. Open assumptions (to validate)

- A licensed test tenant with Work IQ enabled will become available (all live work depends on it).
- Microsoft's licensing for Work IQ API access is unresolved in public docs (Copilot Studio's Work IQ page says a Microsoft 365 Copilot licence is required for its integration; the Work IQ API pages describe usage-based Copilot Credits billing) — surfaced, not assumed.
- The sibling "Copilot RAG Benchmark" project was not available to this audit; evaluation interchange (WIQ-EVL-006) is specified as an assumption to be confirmed with its maintainers.
