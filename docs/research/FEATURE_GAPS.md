# Feature gaps: Microsoft and protocol docs compared with Studio

Research date: 2026-12-20. Compared against the working tree, including uncommitted changes.

**How to read this.** "Code" means confirmed by reading or searching the source. "Docs" means the linked page says so. Nothing here was tested against a live tenant. Effort is a rough size: S (under a day of work), M (a few days), L (more).

## 1. Behaviour that did not match the docs (all seven fixed 2026-12-20)

Fixed in the working tree and checked against mocks only. The table records what was wrong.

| # | Problem | Evidence | Effort |
|---|---|---|---|
| F1 | **MCP elicitation is not declared.** Studio sends `clientCapabilities: {}`, so a spec-following server must not ask it a question. The elicitation dialog can only appear with a server that breaks that rule. | Code: `src-tauri/src/mcp/protocol.rs:97`. [MCP elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation) | S |
| F2 | **A2A approval and input prompts cannot be answered.** Work IQ pauses a task with a structured payload (`application/vnd.ms-workiq.interaction+json`) and expects `confirmation-response`, `user-input-response` or `auth-response`. Studio reads only `text` parts and replies only with plain text, which the docs say does not authorize actions. | Code: `src/lib/a2a.ts:57`, `:31`. [Handle task interactions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/handle-task-interactions) | M |
| F3 | **A2A sends no location metadata.** `message.metadata.Location` (time zone and offset) is documented as required for time-sensitive questions. | Code: `src/lib/a2a.ts:31`. [Work IQ API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) | S |
| F4 | **Retrieve sources may show as "Source 1, Source 2".** The parser takes titles from `title`/`name`, and the reference lists no title field on results. The synthetic fixtures may hide this. Check against the reference payload, then derive a title from `webUrl` or `resourceMetadata`. | Code: `src/lib/mcp-result.ts`. [Retrieve reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve) | S |
| F5 | **Retrieve failures are only partly read.** `stoppedReason`, `errorCode`, `recoveryAction` and `retryAfterSeconds` in the payload are ignored by the source view. A `stoppedReason: "error"` without `isError` would look like a normal result. | Code: same file. Same reference | S |
| F6 | **The licensing error hint is out of date.** It says Microsoft's pages conflict and mentions pay-as-you-go retrieval. Current guidance is Copilot Credits plus a spending policy that includes the Work IQ API. | Code: `src/lib/explain-error.ts:82`; `LICENSING_AND_COST.md` already has the current position | S |
| F7 | **MCP tasks use the old shape.** The 2026-07-28 Tasks extension needs an opt-in capability, removes `tasks/result`, and adds `tasks/update` and `tasks/cancel`. Keep `tasks/result` for legacy sessions only. | Code: `ServerDialog.tsx:218`, `mcp/mod.rs:72`. [Tasks extension](https://modelcontextprotocol.io/extensions/tasks/overview) | M |

## 2. Improve existing surfaces

### Work IQ Explorer (MCP)
| Feature | Why | Effort |
|---|---|---|
| Agent picker from `list_agents` for ask and retrieve | `agentId` is free text on retrieve and absent on ask | S |
| `fileUrls` on ask | Documented parameter, not exposed | S |
| Retrieve source scoping: `items_by_url`, `items_by_sharepoint_ids`, `shared_mailbox`, `connections[]` with `additional_search_terms` | Only capability names are sent today | M |
| Show the sensitivity label on sources (the Explorer expects a string; the documented value is an object with `displayName`), and `entityType`, `entityUrl`, `contentProtection`; "open in Playground with `fetch`" | Turns a citation into the next call | S |

### MCP Playground
| Feature | Why | Effort |
|---|---|---|
| Preview and save `fetch_blob` content (`base64Content`, `contentType`, `blobName`) | Today it is a large base64 string | M |
| Render `resource_link` blocks and open them with `resources/read` | Not handled | S |
| Work IQ limit hints: `$top` default 25 and max 100, 10 chat messages per request, `$skip` blocked, allowed path prefixes `/me/`, `/users/`, `/sites/` | Prevents avoidable failures. [Tool reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) | S |
| `subscriptions/listen` for `list_changed`; honour `ttlMs` and `cacheScope` | Modern MCP features not implemented | M |
| Step-up sign-in on 403 `insufficient_scope` | Part of the authorization spec | M |

### A2A Playground
| Feature | Why | Effort |
|---|---|---|
| `SubscribeToTask` to recover after a disconnect | Rust already allows the method; the UI has no action | S |
| Agent list that fills in `/a2a/{agent-id}/` | Today the URL is typed by hand | S |
| Render `data` and `url` parts | Only text is read | S |
| `ListTasks`, `historyLength` | For third-party A2A agents; Work IQ pages do not name `ListTasks` | M |
| Verify agent card signatures (JWS) | Currently only warns when unsigned | M |

Drop push notifications from the roadmap for Work IQ: its agent card reports `pushNotifications: false`.

### Chat (Work IQ REST and Graph beta)
| Feature | Why | Effort |
|---|---|---|
| `additionalContext` on Graph chat | Documented; only the REST page sends it | S |
| `description` on context items; latitude, longitude and country on `locationHint` (REST) | Documented fields not offered | S |
| Render inline `<Person>`, `<File>`, `<Event>` tags | They appear in documented response text | S |
| Render Adaptive Cards | Only counted today | M |

### Setup, permissions, diagnostics
| Feature | Why | Effort |
|---|---|---|
| Tenant enablement step: show `az ad sp create --id fdcc1f02-fc51-4226-8753-f668596af7f7` and the Graph equivalent | A required one-time step that Studio never mentions. [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq) | S |
| Error rules for MCP policy denial (mutations are disallowed by default; changes take up to 24 h) | Common cause of blocked writes. [Policy](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/policy-governance-mcp) | S |
| Error rule for multitenant `400 AuthenticationError` (sign in via the user's home tenant) | Documented failure | S |
| Count calls per surface in traces | Helps relate usage to credits without estimating cost | S |

## 3. New features

| Feature | Fit | Notes | Effort |
|---|---|---|---|
| Meeting AI Insights viewer (notes, action items, mentions) | Good | `GET /v1.0/copilot/users/{userId}/onlineMeetings/{id}/aiInsights`; delegated `OnlineMeetingAiInsight.Read.All`; Copilot licence. [Docs](https://learn.microsoft.com/en-us/microsoftteams/platform/graph-api/meeting-transcripts/meeting-insights) | M |
| Copilot Search (hybrid OneDrive search), and add it to Compare | Good, but preview | 200 requests/user/hour, `pageSize` up to 100. Method, path and scopes were not confirmed: find the reference page first. [Overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/search/overview) | M |
| Graph Explorer presets for the `/copilot/*` APIs below, with permission hints | Cheap first step | Current hints cover common Graph paths only | S |
| Credits and spending view (read-only) | Admin only | `/beta/copilot/costManagement/...`; credit amounts, no currency. [Docs](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/cost-management/overview) | M |
| Agent and tool catalog browser | Admin; needs Agent 365 licence | `GET /v1.0/copilot/admin/catalog/packages`, `CopilotPackages.Read.All`. [Docs](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/package/overview) | M |
| Copilot usage reports | Admin role required | `Reports.Read.All`; CSV on v1.0. [Docs](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/reports/resources/copilotreportroot) | M |
| MCP Apps rendering | Later | Needs a sandboxed iframe and a threat-model pass. [Docs](https://modelcontextprotocol.io/extensions/apps/overview) | L |

The three admin items conflict with the roadmap's "no tenant administration" non-goal unless kept strictly read-only.

**Not recommended**
- AI interaction export: application permission only, and Studio is a delegated public client.
- AI interaction and meeting change notifications: need a reachable webhook, which a desktop app does not have.
- MCP Sampling, Roots and Logging: deprecated in 2026-07-28.

## 4. Docs in this repo that lag the code

Both items found here (claims challenges listed as unimplemented, and the outdated `mcp_input_required` message) were fixed on 2026-12-20.

## 5. Watch, not ready

- Third-party reports of roadmap dates for Work IQ memory/context, MCP and A2A elicitation and long-running tasks in early 2027. Not confirmed on a Microsoft page.
- MCP `retrieve` is public preview. Dataverse and Power BI retrieval are roadmap.
- The overview says a single consolidated Work IQ MCP server is "coming soon".

## Limits of this research

- The Copilot Search reference page was not found.
- MCP subscription, caching and client-registration pages were read only through the changelog.
- Per-operation pages for Cost Management and Package Management were mostly not read.
