# Competitive and tooling landscape

**Research snapshot:** 2026-12-18. Based only on official documentation and registries; no competitor product was installed, benchmarked or penetration-tested. "Gap" statements are analysis of what the cited docs describe, not proof that a capability does not exist in a closed product. Raw notes: [`notes/competitive.md`](./notes/competitive.md).

## 1. The space

Work IQ is reachable through several protocol surfaces (MCP, A2A, REST, local CLI) plus Microsoft Graph sibling APIs. A developer choosing tooling faces three kinds of overlap: general API/MCP clients, Microsoft's first-party Work IQ surfaces, and agent-building toolchains. Work IQ Studio should be useful beside them, not claim to replace all of them.

## 2. First-party Microsoft surfaces

| Surface | What official docs show | Gap relative to Studio's thesis |
|---|---|---|
| **Work IQ remote MCP** (`https://workiq.svc.cloud.microsoft/mcp`) | Remote Streamable HTTP endpoint; OAuth protected-resource metadata; 12-tool reference catalog; **hosted interactive demo** at `aka.ms/copilot.dev` (Work IQ page) that docs say lets you inspect schemas, load examples and preview responses in Demo mode | The demo overlaps schema inspection. Microsoft docs do not describe local trace storage, offline fixtures, collections, redaction, request history, cross-protocol workbench or evaluations. Demo behaviour beyond that sentence was not inspected. |
| **Work IQ local MCP / CLI** (`@microsoft/workiq`) | GA (docs); `workiq ask` and `workiq mcp`; Node.js-based local stdio server; broad platform list; EULA step; usage-based billing/admin consent prerequisites | It is a query client and local MCP bridge, not a wire inspector per its docs. Studio can detect and optionally launch it (with trust confirmation) rather than reimplement the query UX. |
| **Work IQ A2A / REST** | JSON-RPC A2A gateway; REST conversation/chat/stream endpoints; official sample clients in .NET/Rust/Swift under `microsoft/work-iq-samples` | These are API endpoints and code samples, not an interactive local workbench. Studio has Work IQ REST Chat and an A2A Playground (demo + mocked desktop path, live unverified): 1.0/0.3 send, stream, get, cancel, task timeline and paused replies. No task subscription or push notifications. |
| **Official Work IQ plugin collection** (`microsoft/work-iq`) | GitHub Copilot/agent plugins (`workiq` 3.7.3 at research time), skills and hosted plugin config; `workiq` plugin connects directly to the hosted MCP endpoint (no local Node required) | Prescriptive agent skills/configuration; no local trace/collection/eval workbench documented. Version identifiers across repo/npm/plugin differ — always read at runtime. |
| **Microsoft 365 Agents Toolkit** | Authoring/building/debugging agents for Microsoft 365 Copilot, Teams and Office; VS Code/Visual Studio/CLI; tunneling, SSO, CI/CD | Complementary authoring lifecycle. Studio is not an agent authoring tool. |
| **Work IQ Dev Tools (`wiqd`)** | Agentic CLI/coding-assistant plugin for building, debugging, validating, publishing and monitoring declarative agents for Work IQ; plugin manifest validation, provision/package/share, YAML-defined evals for deployed agent components; private source; uses MSAL, keychain, MCP SDK, OpenTelemetry | Covers agent authoring/deployment and component evals. Its README does not describe a wire-level MCP/A2A/REST inspector, protocol task console, local-first trace schema or redaction pipeline. Studio can be complementary; it is not an alternative to wiqd for agent lifecycle. |
| **Copilot Studio / Microsoft 365 admin center** | Configure agents, tenant policy, billing and governance | Administrative control plane; Studio doesn't replace it and doesn't modify tenant policy/billing. |

Sources: [Work IQ MCP overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview) · [MCP overview demo link](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview) · [Work IQ CLI](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/cli) · [A2A overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview) · [REST overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview) · [microsoft/work-iq](https://github.com/microsoft/work-iq) · [work-iq-samples](https://github.com/microsoft/work-iq-samples) · [Work IQ Dev Tools](https://github.com/microsoft/wiqd) · [Agents Toolkit](https://github.com/OfficeDev/microsoft-365-agents-toolkit).

## 3. Generic developer tools

| Tool | Strengths documented | Where Studio could differ (analysis) |
|---|---|---|
| **MCP Inspector** (official reference) | Web/CLI/TUI clients, stdio + HTTP, both legacy and modern protocol eras, config files, OAuth state, MCP Apps/Skills/Tasks/Events, monitoring sidebar, threat model docs | Protocol-generic and MCP-only. Studio adds a Work IQ-shaped conservative policy, read-only mode, per-call approval, sanitized local traces, collections and demo fixtures. **Studio does not implement most advanced MCP features Inspector has.** Do not claim feature superiority. |
| **Postman** | First-class MCP requests, tools/resources/prompts, server-initiated features, scripts/tests/Collection Runner, OAuth 2.1 debugger, environment export to MCP hosts. Collection-centric HTTP workflows. | General-purpose and collection-centric. No dedicated Work IQ auth defaults, A2A task UI, Copilot evaluation or local-first default policy found in official docs. Postman is far ahead on scripting, environments and collaboration. Studio is earlier and local-first. |
| **Microsoft Graph Explorer** | Explore Graph, sample queries, permissions consent/modify, code snippets, history/HAR export, shareable queries, token tab | Graph only, not Work IQ MCP/A2A/REST. Useful benchmark for permission visibility and history; Studio now has a narrower Graph Explorer request builder (demo + mocked path, live unverified) without consent UI, SDK snippets, HAR export or a token tab. |
| **Dev Proxy** | Simulating/mocking APIs, testing resilience, request inspection, throttling/errors for Microsoft 365/Graph scenarios | Developer proxy for fault injection/testing; not a Work IQ protocol workbench UI. Studio's synthetic demo is not a proxy. |
| **Copilot Studio** | Building agents, connectors, flows, governance; broad ecosystem | Authoring/runtime platform; not a local wire-level debugging workbench. |

Sources: [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector) · [Postman MCP requests](https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/overview) · [Postman OAuth debugger](https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/oauth-debugger) · [Graph Explorer overview](https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview) · [Graph Explorer features](https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-features) · [Dev Proxy](https://github.com/dotnet/dev-proxy).

## 4. Wedge this alpha actually earns

1. **One local-first workbench around the Work IQ protocol family**, with a synthetic offline catalog that runs without a tenant and honest "live not verified" labels. The alpha delivers the MCP portion only.
2. **Safety defaults designed for agentic tools**: read-only on by default, unclassified `ask` not auto-run, one-off approval for write-like calls, no automatic retry, credential redaction before display/storage/export, explicit message when a write result is ambiguous.
3. **Evidence-oriented inspection**: client-observed timing only, raw JSON next to structured retrieval cards, a Trace Inspector with search/export, and a distinction between measured transport duration and unknown Microsoft-internal steps.
4. **A clean implementation boundary**: Rust owns secrets, network transports and SQLite; the React webview never receives raw tokens and the browser preview never pretends to connect.
5. **Honest capability map**: planned, partial, core-only and blocked features are visible in-app and tied to verification artifacts.

Things this alpha does **not** earn: "production-ready", "the only tool", "supports every MCP feature", "Work IQ verified", "replaces MCP Inspector/Postman/Graph Explorer/wiqd", "works on all platforms" or "free". Each is contradicted by current scope or unverified. The hosted Work IQ demo already covers schema inspection; Studio's distinct bet is local, sanitized, evidence-producing workbench flows across surfaces.

## 5. Positioning statement and non-claims

> **Work IQ Studio** is an open-source, local-first developer workbench for inspecting, testing, tracing and evaluating Microsoft Work IQ and adjacent Microsoft 365 Copilot APIs. 0.1 alpha covers an MCP Playground (synthetic demo + real desktop transports), Entra PKCE connection profiles, a Copilot Retrieval Inspector (synthetic demo + Graph v1.0 path wired, live unverified), Work IQ Explorer (guarded ask/retrieve, saved conversations, discovery; synthetic + mocked path, live unverified), Copilot Chat API preview and Work IQ REST Chat (synthetic demo + mocked desktop path, live unverified), a Graph Explorer request builder, an A2A Playground and a local agent-card reader, plus Trace Inspector, Collections, Settings and a capability map. Demo and mocked routes remain live-unverified; live tenant verification is blocked in this environment.

Competitor docs change quickly. Re-run the source review before external positioning claims. References in this file are as of the research snapshot; no competitor benchmark or user study was done.
