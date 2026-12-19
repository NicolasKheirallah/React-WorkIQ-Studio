# Developer-tooling landscape for Work IQ Studio

Verification date: **2026-12-18**. Primary sources only: official Microsoft Learn / GitHub pages, official product docs, and the local clones `/tmp/m365copilot-docs` (commit `05bb80f4a1f52aa1344b3db9fbf3c0c8bb6b75a4`, 2026-12-17) and `/tmp/workiq-research`. Status: **[Verified]** from the cited source; **[Analysis]** our judgement; **[Not found]** = not present in the sources checked (not proof of absence). Package versions were read from the npm registry on 2026-12-18.

## 1. Microsoft's first-party Work IQ surfaces

### 1.1 Work IQ MCP (remote) — Microsoft's own inspector-adjacent surface

- One remote MCP endpoint, `https://workiq.svc.cloud.microsoft/mcp`, with OAuth protected-resource metadata at `https://workiq.svc.cloud.microsoft/.well-known/oauth-protected-resource`; Entra delegated auth, scope `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`. [Verified] https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview and the Work IQ MCP quickstarts (`docs/work-iq/mcp/quickstart/*.md`).
- Design: a small set of generic tools over resource paths — entity tools (`fetch`, `fetch_blob`, `create_entity`, `update_entity`, `delete_entity`, `do_action`, `call_function`), Copilot tools (`ask`, `retrieve`, `list_agents`), schema tools (`get_schema`, `search_paths`). The overview table lists 12 tools; the Work IQ overview page says "10 generic tools" — the docs disagree, so treat the live `tools/list` as the source of truth. [Verified: both pages; discrepancy noted]
- Responses carry authoritative data in `structuredContent` (e.g. `application/vnd.ms-workiq.retrieval`); the MCP `content` array may be empty. `retrieve` is public preview. [Verified] https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve
- **Interactive demo**: the Work IQ docs link `https://aka.ms/copilot.dev?page=%2Fwork-iq%2Fmcp&server=workiq-remote`, saying you can "inspect tool schemas, load examples, and preview responses in Demo mode". There are also demo links for A2A and REST. [Verified: Work IQ MCP overview; demo behavior beyond that sentence not verified]
- **Gap vs. proposed workbench [Analysis]**: the demo covers schema inspection and canned previews, apparently hosted; the docs do not describe local recording, trace storage, replay, evaluation suites, redaction, OAuth-flow diagnostics, or A2A/REST/Copilot correlation. Those remain a plausible differentiator, but the demo overlaps the "inspect schemas" entry point.

### 1.2 Work IQ CLI and MCP server

- Official product: Microsoft Work IQ CLI, GA **June 16, 2026**; installs as `@microsoft/workiq` (npm `latest` = **1.0.1** on 2026-12-18) and runs as `workiq ask` (CLI) or `workiq mcp` ("Start MCP stdio server for agent communication"). Platform support: Windows x64/ARM64, Linux x64/ARM64, macOS x64/ARM64, WSL with browser support. Node.js required, usage-based billing/Copilot Studio plan, admin consent. [Verified]
  - https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/cli (local `docs/work-iq/cli.md`)
  - https://registry.npmjs.org/@microsoft/workiq/latest
- The local, stdio MCP server is a different integration from the hosted Work IQ MCP endpoint: the marketplace README says the hosted `workiq` plugin "does not need a local Node.js runtime or launch an NPX server", while the separate CLI-backed path uses `npx -y @microsoft/workiq mcp`. [Verified] https://github.com/microsoft/work-iq
- **Gap [Analysis]**: this is a query client, not an inspector. The docs expose no request/response trace browser, schema explorer for arbitrary servers, OAuth debugger, redaction, or evaluation harness in the CLI docs; it emits queries to Work IQ only.

### 1.3 Plugin marketplace (`microsoft/work-iq`) and `microsoft/work-iq-mcp`

- `https://github.com/microsoft/work-iq` is Microsoft's official Work IQ plugin collection for GitHub Copilot and other agents. Marketplace `version` entries as read 2026-12-18: `workiq` **3.7.3** (retrieve-first guidance over the hosted MCP endpoint), `microsoft-365-agents-toolkit` **1.4.0** (declarative-agent scaffolding, install, evaluation skills), `workiq-productivity` **1.0.0** (local Work IQ CLI-backed productivity skills). Install example for Copilot CLI: `/plugin marketplace add microsoft/work-iq`; `/plugin install workiq@work-iq`. Also documented: install from `github/copilot-plugins` as `workiq@copilot-plugins`. [Verified: repo README/marketplace.json; Work IQ CLI docs]
- **Repo naming drift:** `https://github.com/microsoft/work-iq-mcp` returned HTTP 301 to `https://github.com/microsoft/work-iq` on 2026-12-18 (GitHub API). The repo description is still "MCP Server and CLI for accessing Work IQ", but its README is the plugin-marketplace README; the npm `@microsoft/workiq` package points at `github.com/microsoft/work-iq`. The in-repo `server.json` lists version `0.2.8` while npm `latest` is `1.0.1` and the plugin is `3.7.3`. [Verified: GitHub API, npm registry, repo files] → Do not pin product identity/version from one registry; read it at runtime.
- **Gap [Analysis]**: marketplace content is prescriptive skills + MCP config for agents, not a workbench UI. No trace capture, replay, or cross-protocol view is documented.

### 1.4 Work IQ A2A and REST

- A2A: JSON-RPC endpoint `https://workiq.svc.cloud.microsoft/a2a/`; v1.0 and v0.3 via `A2A-Version`; cards at `/.well-known/agent-card.json`; synchronous `SendMessage`, streaming `SendStreamingMessage`, `GetTask`, `CancelTask`, `SubscribeToTask`; paused tasks at `TASK_STATE_INPUT_REQUIRED` / `TASK_STATE_AUTH_REQUIRED` with a Work IQ-specific interaction data part. [Verified] https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview ; …/a2a/handle-task-interactions
- REST: `POST https://workiq.svc.cloud.microsoft/rest/conversations` to create; `…/rest/conversations/{conversationId}/chat` (synchronous) and `…/chatOverStream` (streamed); permissions table shows delegated `WorkIQAgent.Ask` only. REST limitations: text-only responses, no actions, no long-running tasks, gateway timeouts possible. [Verified] https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview ; …/rest/copilotconversation-chat ; …/rest/copilotroot-post-conversations (local `docs/work-iq/rest/*`).
- `microsoft/work-iq-samples` has official sample clients: .NET (A2A SDK, raw A2A, REST), Rust (A2A with MSAL + token caching), Swift (SwiftUI A2A). [Verified] https://github.com/microsoft/work-iq-samples (local clone commit 2026-05-14; README targets `workiq.svc.cloud.microsoft`).
- **Gap [Analysis]**: these are code samples, not a local tool. Nothing in the sources offers an interactive A2A task timeline, multi-turn resume UI, or combined REST/A2A/MCP view.

### 1.5 Microsoft 365 Agents Toolkit and Work IQ Dev Tools (`wiqd`)

- **Microsoft 365 Agents Toolkit** is real and active: tools for Visual Studio, VS Code and CLI for building agents/apps for Microsoft 365 Copilot, Teams and Office; full-stack debugging, hot reload, secure tunneling, Microsoft 365 Agents Playground, SSO, CI/CD. [Verified] https://github.com/OfficeDev/microsoft-365-agents-toolkit (`dev` branch README) and the Work IQ marketplace's `microsoft-365-agents-toolkit` plugin (skills include `m365-agent-evaluator`, `declarative-agent-developer`, `install-atk`).
- **Work IQ Dev Tools (`wiqd`) is real.** Official repo: https://github.com/microsoft/wiqd — "the agentic experience for developers building, debugging, validating, publishing and monitoring declarative agents for Work IQ". npm `@microsoft/wiqd` `latest` = **1.4.0** (`alpha` `1.5.0-alpha.20261217.1`, `preview` `1.2.0-preview.1`). It is a CLI plus a coding-assistant plugin for GitHub Copilot CLI / Claude Code, and its source is private. [Verified: repo README, npm registry]
  - Scope: create/compose plugins (skills, connectors, optional declarative agent), LSP-grade manifest validation ("validate --mode deep"), guided fixes, provision/package/share/publish, and YAML-defined **quality evals for deployed declarative-agent components** ("not whole-plugin validation"). [Verified, wiqd README]
  - npm dependencies include `@azure/msal-node`, `keytar`, `@modelcontextprotocol/sdk`, OpenTelemetry exporters (i.e. Entra auth, OS credential storage, MCP SDK, telemetry). [Verified, npm registry metadata]
- **Gap [Analysis]**: wiqd covers the authoring/validation/deployment lifecycle and agent-component evals. Not found in its README: a wire-level MCP/A2A/REST request inspector, A2A task-state console, OAuth handshake debugger, local-first trace schema, or redaction tooling. A workbench should integrate with wiqd/ATK rather than compete on authoring.

## 2. Generic developer tools

### 2.1 MCP Inspector (reference MCP developer tool)

- Official reference tool, one npm package `@modelcontextprotocol/inspector` exposing **Web**, **CLI** (`--cli`) and **TUI** (`--tui`) clients on a shared core; supports stdio and HTTP transports, config files, OAuth state on disk, both legacy and 2026-07-28 protocol eras; supports MCP Apps, Skills, Tasks, Events and Enterprise-Managed Authorization extensions; web UI has a monitoring sidebar showing the JSON-RPC exchange. [Verified] https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector
- Security posture: stores OAuth tokens/client secrets and stdio `env:` values in the OS keychain when available, otherwise `~/.mcp-inspector/secrets.json` **unencrypted unless a key is supplied**; its docs include its threat model and a `mcpdo` connection daemon. [Verified, same page + linked security/configuration pages]
- **Gap [Analysis]**: MCP-only, protocol-generic. No Work IQ-specific A2A/REST/Copilot views, Work IQ auth defaults, persistent cross-protocol trace/eval, or redaction pipeline found. It is also the tool Microsoft's own docs point users to for reviewing tool descriptions without a model in the loop. The workbench should not re-implement basic MCP request building; it could borrow its UX and export/import configs.

### 2.2 Postman

- Postman (docs marked "Latest (v12)") has first-class **MCP requests**: create MCP requests in collections, interact with tools/resources/prompts and server-initiated capabilities (elicitation, sampling, MCP Apps), subscribe to MCP Events, browse/fetch MCP Skills, add scripts/tests and run them in the Collection Runner, debug **OAuth 2.1** with a step-by-step OAuth Debugger, and export MCP server config to hosts (Agent Mode, Claude Desktop, VS Code, Cursor). [Verified]
  - https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/overview
  - https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/interact
  - https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/scripts-and-tests
  - https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/oauth-debugger
- Scripts can use variables, the Postman Vault and `pm.sendRequest`; MCP requests can run beside HTTP requests. [Verified, scripts page]
- **Gaps [Analysis]**: Postman is general-purpose and collection-centric. The Postman docs sitemap contained no dedicated A2A/agent2agent protocol documentation (grep on 2026-12-18); Work IQ-specific auth/discovery, A2A task state, REST `chatOverStream` semantics, Copilot evaluation and local-first tracing were not found in the cited pages. It is a strong benchmark for OAuth debugging and scripting, not a Work IQ workbench.

### 2.3 Microsoft Graph Explorer

- Browser tool for exploring Microsoft Graph: sample tenant or own tenant, sample queries, resources tab, permissions consent ("Modify permissions" is preview), code snippets (C#, JavaScript, Java, Go, PowerShell), Microsoft Graph Toolkit/Adaptive Cards previews, 30-day History exportable as **.har**, shareable query links, and an access-token tab for copying the signed-in token. [Verified]
  - https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview
  - https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-features
- Work IQ's own enablement doc uses Graph Explorer once, for an admin to POST a `servicePrincipal` in Microsoft Graph. [Verified, Work IQ `enable-work-iq.md`]
- **Gap [Analysis]**: Graph Explorer is specifically for Microsoft Graph APIs, not Work IQ's MCP/A2A/REST endpoints. Not found in the cited pages: MCP/A2A protocol support, Work IQ auth, local-first traces, evaluation, redaction. Useful as a pattern for permissions and history, not a direct competitor.

### 2.4 Copilot Studio

- Copilot Studio consumes and publishes MCP and A2A:
  - It can connect an agent to an existing MCP server via an onboarding wizard, or through Microsoft Agent 365 registration (preview); guidance warns users to review tools/resources and trust the operator. [Verified] https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent
  - Copilot Studio MCP: an official MCP server for MCP-compatible clients, launched as `npx -y @microsoft/copilot-studio-mcp@latest` over stdio, to build/update agents and workflows, test and evaluate, publish and deploy, manage workflows. [Verified] https://learn.microsoft.com/en-us/microsoft-copilot-studio/agents-experience/copilot-studio-mcp
  - "MCP client" and "A2A client" channels (preview, early-release environments only) expose a published agent as a remote MCP server or an A2A agent; HTTPS endpoint, Entra user-delegated auth, access checks per caller. [Verified] https://learn.microsoft.com/en-us/microsoft-copilot-studio/agents-experience/publication-channels-mcp-agent-to-agent
  - Work IQ in Copilot Studio: the page is under preview documentation but says Work IQ is generally available in Copilot Studio and added by default to every new agent using the Microsoft Copilot harness. [Verified; note conflicting preview/GA labels on the page] https://learn.microsoft.com/en-us/microsoft-copilot-studio/use-work-iq
- **Gap [Analysis]**: Copilot Studio is a build/run/evaluate environment for Copilot Studio agents, not a standalone wire-level Work IQ workbench. No documented OAuth flow trace view, arbitrary Work IQ A2A task console, local-first trace store, or redaction feature was found.

### 2.5 Dev Proxy

- **Dev Proxy** (moved to `dotnet/dev-proxy`) is an open-source, cross-platform command-line **API simulator** that intercepts network requests to simulate API failures, throttling, slow responses and mock APIs, with a documented Dev Proxy MCP server (`@devproxy/mcp`) to configure it from an AI coding agent; it also covers OpenAI-compatible request routing and CI automation. [Verified] https://github.com/dotnet/dev-proxy
- **Gap [Analysis]**: it is a fault-injection/simulation complement, not an MCP/A2A request inspector or Work IQ client. Not found in its README: Work IQ protocol awareness, trace UI, eval harness. Useful as a later integration (simulate throttling/429s while replaying a Work IQ trace).

## 3. Capability coverage and gaps

Legend: ● documented primary capability · ◐ partial/adjacent · – not found in the cited sources · n/a not Web-based.

| Capability proposed for Work IQ Studio | Work IQ demo | Work IQ CLI | MCP Inspector | Postman | Graph Explorer | wiqd / Agents Toolkit | Copilot Studio | Dev Proxy |
|---|---|---|---|---|---|---|---|---|
| Inspect Work IQ MCP tool schemas | ● (Demo mode) | – | ● (generic MCP) | ● (generic MCP) | n/a | ◐ (MCP connector authoring) | ◐ (MCP channels) | – |
| Invoke MCP tools / view raw requests | ◐ (preview responses, demo) | ◐ (ask only) | ● | ● | – | – | ◐ (agent tool use) | – |
| OAuth flow diagnostics | – | – | ● (OAuth flow + debug docs) | ● (OAuth 2.1 debugger) | ◐ (permissions/token tab) | – | ◐ (Entra sign-in) | – |
| A2A agent card + task timeline | – | – | – | – | – | – | ◐ (A2A channel preview) | – |
| Work IQ REST chat / stream inspection | – | – | – | ◐ (generic HTTP) | – | – | ◐ (agent chat) | – |
| Copilot answers / agent evaluation | ◐ (demo prompts) | ◐ (`ask`) | – | – | – | ● (declarative-agent evals) | ● (test/evaluate) | – |
| Local-first persistent trace of multiple protocols | – | – | ◐ (live JSON-RPC monitor; persistence not found) | ◐ (collections, scripts, Cloud) | ◐ (30-day Graph history/HAR) | – | – | ◐ (intercepts traffic, no workbench trace UI) |
| Redaction / secret handling for shared traces | – | – | ◐ (keychain storage; no redaction workflow found) | ◐ (Vault for scripts) | ◐ (token tab; no redaction found) | ◐ (keytar dependency) | – | – |
| Fault injection / reproducibility | – | – | ◐ (load testing) | ◐ (scripts/tests) | – | – | – | ● |

Sources for row entries are the per-tool sections above. ●/◐ marks an inference about the *scope* of the documented feature, not a claim that undocumented features do not exist. "–" means not found in the sources checked.

### 3.1 Findings [Analysis]

1. **No single documented tool covers the proposed union** — Work IQ MCP + A2A + REST + Copilot inspection with local-first traces, evaluation, and redaction. Each existing product is deliberately scoped: the reference Inspector and Postman are generic MCP/HTTP clients; Work IQ's demo and samples are proof-of-concept surfaces; wiqd and Agents Toolkit own the authoring lifecycle; Copilot Studio owns the agent runtime; Dev Proxy owns fault injection. "Unified Work IQ protocol workbench" is therefore a defensible wedge, not a category that is already occupied in the sources reviewed.
2. **The closest overlap is at both ends.** MCP Inspector/Postman already make single MCP requests easy, and Work IQ's own demo lets people inspect Work IQ tool schemas and preview responses. The differentiator must be **cross-protocol correlation + repeatable local evidence**: one conversation/context correlated across MCP, A2A and REST, a durable redacted trace, and assertions/evals on that trace.
3. **Microsoft's first-party surface is broad and fast-moving.** The platform now publishes MCP and A2A (Copilot Studio channels, Work IQ endpoints) and ships agent-facing tooling (wiqd 1.4.0, Agents Toolkit, Work IQ plugins). A workbench that duplicates authoring/publishing will collide with wiqd; a read-only observability/evaluation companion that uses the official endpoints and exports to them is less likely to.
4. **Documentation drift is itself a risk signal.** Examples: "10" vs 12 generic MCP tools; `work-iq-mcp` redirecting to `work-iq` while the description still says "MCP Server and CLI"; `server.json` 0.2.8 vs npm 1.0.1 vs plugin 3.7.3; the Copilot Studio Work IQ page marked "preview docs" while saying generally available; Work IQ samples from May 2026 still require a Copilot license while current docs use usage-based billing. The workbench should display live-discovered facts (versions, schemas, card contents) and timestamp them rather than embedding documented constants.

## 4. Sources

All retrieved 2026-12-18.

- Work IQ docs (local clone; online base https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/): `mcp/overview`, `mcp/retrieve`, `mcp/quickstart/*`, `a2a/overview`, `a2a/quickstart`, `a2a/handle-task-interactions`, `rest/overview`, `rest/copilotconversation-chat`, `cli`, `index`, `permissions`, `enable-work-iq`.
- https://github.com/microsoft/work-iq (marketplace README, `marketplace.json`, `server.json`, `plugins/*`) and GitHub API `repos/microsoft/work-iq`, `repos/microsoft/work-iq-mcp`.
- https://github.com/microsoft/work-iq-samples
- https://github.com/microsoft/wiqd ; https://registry.npmjs.org/@microsoft%2Fwiqd/latest ; https://registry.npmjs.org/@microsoft%2Fworkiq/latest
- https://github.com/OfficeDev/microsoft-365-agents-toolkit (`dev` README)
- https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector
- https://learning.postman.com/docs/use/send-requests/protocols/mcp-requests/overview ; …/interact ; …/scripts-and-tests ; …/oauth-debugger ; sitemap https://learning.postman.com/sitemap.xml
- https://learn.microsoft.com/en-us/graph/graph-explorer/graph-explorer-overview ; …/graph-explorer-features
- https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-add-existing-server-to-agent ; …/agents-experience/copilot-studio-mcp ; …/agents-experience/publication-channels-mcp-agent-to-agent ; …/use-work-iq
- https://github.com/dotnet/dev-proxy
