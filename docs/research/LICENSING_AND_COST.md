# Licensing, billing and cost

**Research snapshot:** 2026-12-18 (Europe/Stockholm). **No contract, invoice, tenant billing portal or Microsoft account team was consulted.** This is a documentation summary, not legal, financial or procurement advice. Read the current Microsoft Product Terms and your own agreement; figures can change.

## 1. Bottom line

- **Work IQ API reached general availability on 2026-06-16.** Microsoft's GA notice says there is **no separate Work IQ API subscription, SKU, or per-user license**. Access is billed through a **consumption model using Copilot Credits**.
- **Work IQ API usage is not a Microsoft 365 Copilot license entitlement.** Microsoft's overview and December 2026 Copilot Credits Guide say API access is independent of Microsoft 365 Copilot licensing and is available through usage-based billing; native Copilot experiences carry no incremental Work IQ charge, but API calls in your own or third-party agents consume Copilot Credits.
- **Required regardless of the licence question:** tenant enablement; delegated Entra authentication with tenant-wide admin consent; **Copilot Credits usage-based billing enabled**; calling users covered by a **spending policy that includes the Work IQ API service**; users' existing Microsoft 365 data permissions; and tenant policy coverage. Missing billing/consent typically appears as 401/403, not a free fallback.
- **The Microsoft 365 Copilot licence prerequisite is genuinely unresolved in official documentation.** Several current pages say API access is independent of Copilot licensing. An older Foundry quickstart still says every calling user needs a Copilot licence, and the A2A quickstart has a residual statement about a recently assigned Copilot licence and index build time. Do not state either side as universal fact; verify the exact integration path and tenant with Microsoft or a tenant admin.

## 2. What is charged

Official sources describe a two-part model:

| Consumption | Published rate | Confidence / caveats |
|---|---|---|
| **Work IQ Tools API** — actions/tools invoked through Work IQ | **Static 0.1 Copilot Credits per API call** | Stated in the GA notice and Dec 2026 Copilot Credits Guide. Which individual MCP tools count as Tools vs Chat/Context is not enumerated publicly. |
| **Work IQ Chat/Context API** — query-style grounding, retrieval, reasoning | **Variable**, driven by models, runtime, context and tools | No formula or credits-per-message table is published in the Work IQ section. |
| **Native Copilot experiences** (Work IQ in Microsoft Copilot chats, Word/Excel/PowerPoint, native agents) | No incremental Work IQ charge | Covered by the Copilot subscription for those experiences. A Copilot licence does not make API calls free. |
| **Work IQ API use in custom/third-party agents** | Billed in Copilot Credits under the tenant's billing/spending policy | Copilot Credits are pooled at tenant level and shared with other eligible Microsoft AI services. |

The guide gives **illustrative** task ranges: light **15–30** Copilot Credits per task; medium **30–60**; heavy **60–100** (for examples such as triaging email/meetings, synthesising interviews, or compiling roadmap summaries). These are explicitly illustrative, depend on complexity, and are **not a quote, a fixed per-request price, or a forecasting basis**. The GA notice likewise says examples/prices are illustrative. Do not convert them into a $/call estimate and present it as fact.

The Copilot Credits Guide (Dec 2026) mentions **$0.01 per Copilot Credit** for the Microsoft Copilot Studio pay-as-you-go meter and lists P3 tiers. That is not a Work IQ-specific dollar price; the Work IQ docs do not publish a standalone Work IQ price. Actual rates depend on agreement and purchase channel and can change.

Sources: [GA notice](https://www.microsoft.com/en-us/licensing/news/work-iq-general-availability) · [Copilot Credits Guide (PDF)](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/bade/documents/products-and-services/en-us/ai/CopilotCreditsGuide.pdf) · [Work IQ overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/) · [Usage-based billing overview](https://learn.microsoft.com/en-us/copilot/plan/usage-based-billing-overview-copilot-credits).

## 3. Conflicting licence statements (must remain visible)

| Source | Claim | Studio's reading |
|---|---|---|
| [Work IQ GA notice](https://www.microsoft.com/en-us/licensing/news/work-iq-general-availability) | No separate Work IQ API subscription/SKU/per-user licence; billed via Copilot Credits | Current general licensing notice |
| [Work IQ overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/) (2026-11-19) | API access independent of Microsoft 365 Copilot licensing; usage-based billing; unlicensed users billed on usage | Strongest general statement that Copilot licence is not required for API access |
| [Copilot Credits Guide](https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/microsoft/bade/documents/products-and-services/en-us/ai/CopilotCreditsGuide.pdf) (Dec 2026) | Work IQ APIs are not included as Copilot licence entitlements; native experience no incremental charge | Distinguishes API consumption from Copilot subscription |
| [Foundry: Connect to Work IQ, full guide](https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/tools/work-iq) (2026-12-11) | Work IQ API via A2A/REST/MCP uses Copilot Credits and "doesn't use connector licensing"; connector-backed M365 tools may require Copilot licence per calling user | Most granular current statement: path-dependent |
| [Foundry quickstart](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/quickstart/foundry) (2026-07-01) | "A Microsoft 365 Copilot license for each user who calls Work IQ through your agent" | Conflicts with newer sources; likely stale blanket wording; **unverified** |
| [Work IQ A2A quickstart](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/quickstart) (2026-12-16) | Troubleshooting mentions recently assigned Copilot licence and 15–30 minute index warm-up for empty answers | Residual/agent-dependent statement; do not generalise |
| [Pre-GA work-iq-samples README](https://github.com/microsoft/work-iq-samples/blob/main/README.md) (2026-05-14) | Says Copilot licence on test user is required | Stale pre-GA; current A2A quickstart explains 403 differently (billing coverage) |

**Practical planning stance:** for a custom app calling Work IQ MCP/A2A/REST directly, current general sources indicate the commercial gate is usage-based billing plus spending-policy coverage. Some Foundry connector paths and certain Copilot-backed agents may still require Copilot licensing/index readiness. Verify in writing for your path. Native Copilot experiences having no incremental Work IQ charge does **not** mean API calls are free.

## 4. Funding, policies and limits

- **Copilot Credits are a shared tenant pool**, not allocated per user. Spending policies are **limit-based controls**, not reservations; they control who can consume, against which billing method, and the caps. When a user reaches a limit, access stops or is limited until the limit is raised/reset (monthly reset per policy). Policies can cover all users or specific security groups; overlapping policies select one policy to apply in full (highest per-user limit, then largest overall limit, then newest). Prior consumption carries across group moves.
- **Auto-apply new services is on by default** in spending policies. Admins can turn it off to review new services before adding them.
- **Billing method:** admin center requires a subscription/billing method and a policy covering Work IQ API. Billing method has defaults; when prepaid credits are exhausted, pay-as-you-go can continue automatically unless configured otherwise. The docs describe prepaid capacity packs, Copilot Credit P3 (layered over PAYG), and PAYG; they do not publish one universal Work IQ-only purchase route.
- **The service name to look for** in policy setup is **"Work IQ API for custom apps and agents"** according to Work IQ integration docs; confirm this exact label in your tenant.
- **Numeric rate limits:** no public Work IQ numeric rate limit or quota was found. MCP tool responses can return HTTP 200 with `isError: true` and a downstream 429; the Work IQ MCP server does not auto-retry. Honor a supplied retry delay when available (not always forwarded), use bounded exponential backoff with jitter where retrying is safe, and do not auto-retry policy denials. Do not transfer the legacy Copilot Retrieval API's documented 200 requests/user/hour to Work IQ.
- **`fetch` limits** are not rate limits: default `$top` 25 / cap 100, chat messages max 10 per request, `$skip`/`$skiptoken` blocked, `fetch_blob` default 4 MB raw file limit.

Sources: [Usage-based billing setup](https://learn.microsoft.com/en-us/copilot/implement/usage-based-billing-copilot-credits-setup) · [Manage Copilot Credits](https://learn.microsoft.com/en-us/copilot/implement/usage-based-billing-manage-copilot-credits) · [Billing overview](https://learn.microsoft.com/en-us/copilot/plan/usage-based-billing-overview-copilot-credits) · [Work IQ MCP tool reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) · [MCP retrieve prerequisites](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve).

## 5. Billing for previews and other APIs

- **`retrieve`** (public preview) requires tenant enablement, usage-based billing and a spending policy covering Work IQ API, delegated `WorkIQAgent.Ask`, and any relevant MCP policy. It is not a separate free preview except that its tools are part of Work IQ API consumption. The exact Chat/Context vs Tools credit classification per tool is not public.
- **Listen** (preview) notes that wake notifications are not charged during preview; fetching events/content uses standard Work IQ tool calls; preview pricing can change before GA. Other preview families' exact credit treatment was not separately stated.
- **Legacy Microsoft 365 Copilot Retrieval API / Chat API** have their own licensing/billing. The Credits Guide says older APIs such as Retrieval and Chat keep their existing treatment for now. Do not copy Work IQ rates or quota conclusions to them, or vice versa. The Retrieval API (Graph REST) has documented limits including 200 requests/user/hour, query ≤1500 characters, 1–25 results, one data source per request.
- The Copilot Credits Guide notes prices are in USD and subject to change; it does not supersede the Microsoft Product Terms. Reseller prices are set by the reseller.

## 6. What Studio shows and intentionally does not calculate

- Studio **does not** display a cost estimate, quota meter, billing status or license entitlement. It has no billing API or tenant admin integration. It does not claim a Copilot licence requirement either way.
- Studio shows the selected scopes and profile capabilities as local metadata only. Consent, billing, policy and licence coverage happen in Microsoft 365 admin center / Entra and are outside the app.
- The Evaluation core supports **cost aggregation only from usage numbers you explicitly supply**; it does not call a pricing service, invent rates, or treat synthetic demo latency/usage as billing data. No billing Telemetry is sent by Studio.
- Before running a live workload, admins should agree on expected credit consumption with Microsoft/their partner and configure a spending policy that covers the Work IQ API service for the intended users.

## 7. Practical admin checklist

1. Tenant enabled for Work IQ (service principal/provisioning).
2. Copilot Credits usage-based billing configured with valid billing method.
3. Spending policy covers "Work IQ API for custom apps and agents" for the calling users; monitor credits.
4. Entra app registration has the needed delegated Work IQ scopes and admin consent; Directory/Global admins may be separate from billing admins.
5. Confirm the licence question for the exact integration path and any connector/Foundry/agent dependency with Microsoft or a tenant administrator.
6. Verify current pricing and limits in your agreement/admin center before capacity planning.

## 8. Open questions to confirm in writing

- Does a specific custom app or Foundry agent path require a Microsoft 365 Copilot licence per caller? (Official sources conflict.)
- Which MCP/A2A/REST operations are classified as Work IQ Tools (0.1 credit/call) vs Chat/Context (variable)?
- What is the variable-rate formula and a defensible workload estimate?
- Which purchase construct and per-credit price applies under our agreement (AI Flex, P3, PAYG meter, capacity packs)?
- Numeric service limits, concurrency and retry guarantees.
- CLI EULA status: GA release 1.0.1 ships text titled "Pre-Release or Evaluation Use Terms"; obtain clarification/legal review before production use. Studio never auto-accepts it.

See the raw notes for exact quotations, page dates and the full source table: [`docs/research/notes/licensing.md`](./notes/licensing.md).
