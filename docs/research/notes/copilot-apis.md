# Microsoft 365 Copilot APIs — verified research notes

**Verification date:** 2026-12-18

**Method.** Primary sources only: Microsoft Learn pages fetched on the verification date, plus the official [MicrosoftDocs/m365copilot-docs](https://github.com/MicrosoftDocs/m365copilot-docs) checkout at commit `05bb80f4a1f52aa1344b3db9fbf3c0c8bb6b75a4` (2026-12-17) to check details that the rendered pages abbreviate. Dates below are the “Last updated” dates displayed on the live Learn pages. “Status” is an editorial label: a page that explicitly says *preview* is **preview**; a documented `v1.0` surface with no preview warning is **GA**; an item whose lifecycle the official pages do not state is **unverified**. This is not a legal or licensing determination.

## 1. Overview, positioning, licensing

The [Microsoft 365 Copilot APIs overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/copilot-apis-overview) (updated 2026-11-09) describes these as AI capabilities that work over Microsoft 365 data: retrieval/grounding, search, conversational responses, meeting insights, interaction export and administration. They are exposed under the Graph namespace (`https://graph.microsoft.com/v1.0/copilot` and `https://graph.microsoft.com/beta/copilot`) and use Microsoft Graph's authentication model. The overview contrasts them with ordinary Microsoft Graph APIs: Graph is for CRUD-style access to Microsoft 365 data; Copilot APIs are for AI reasoning over that data and carry Copilot licensing.

The current overview's “Requirements” says:

- A **Microsoft 365 Copilot license is required for each user** who accesses Microsoft 365 Copilot functionality through these APIs.
- A **Microsoft 365 subscription — E3 or E5 (or equivalent)** — is the foundation.

The Copilot licence is a separate requirement in that statement; E3/E5 is the Microsoft 365 foundation, not by itself the Copilot entitlement. Check the tenant's actual licence assignment before assuming access.

The [security and authentication article](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/copilot-apis-security-authentication) (updated 2026-07-02) says the APIs use Entra ID and Graph's delegated model, enforce Conditional Access, trim results to the signed-in user's permissions, and honor sensitivity labels. See its “Organizational policies enforced by default” section. Licensing is per API: Retrieval, Chat and Search each have their own section below.

### 1.1 Microsoft 365 Copilot APIs versus Work IQ

The [Work IQ API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/api-overview) (updated 2026-11-03) separates **Work IQ**, a workplace-intelligence layer exposed through MCP, A2A and REST, from the Graph-hosted Copilot APIs. Work IQ has its own host, permissions and routes. The REST surface is now at `https://workiq.svc.cloud.microsoft/rest/...`, not on `graph.microsoft.com`. See §4.4.

## 2. Copilot Retrieval API

### 2.1 Lifecycle, endpoint and permissions

Primary references: [Retrieval overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/overview) (updated 2026-08-20); [Retrieve grounding data reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/copilotroot-retrieval) (updated 2026-08-20).

- **Status: GA on the documented `v1.0` surface; beta adds preview capabilities.** The reference shows both `POST https://graph.microsoft.com/v1.0/copilot/retrieval` and `POST https://graph.microsoft.com/beta/copilot/retrieval`. The beta warning says `/beta` APIs are subject to change and are not supported for production. The v1.0 request is not marked preview. No page literally prints “generally available”; this is the status inference described at the top.
- **Availability:** global service only; the page's national-cloud table marks US Gov L4/L5 and 21Vianet unavailable.
- **Auth:** delegated work/school only. Least-privileged table: `Files.Read.All`, `Sites.Read.All` (both required for SharePoint or OneDrive content); higher privileged `ExternalItem.Read.All` for Copilot connectors. Personal Microsoft accounts and app-only tokens are not supported.
- Required headers: `Authorization: Bearer {token}`, `Content-Type: application/json`.

### 2.2 Request contract

Body fields on the v1.0 surface:

| Field | Requirement and documented behavior |
|---|---|
| `queryString` | Required natural-language query; **1,500-character limit**; docs recommend one sentence. |
| `dataSource` | Required; exactly one of `sharePoint`, `oneDriveBusiness`, `externalItem`. **One data source per request; interleaved results are not supported.** |
| `dataSourceConfiguration` | Optional. `externalItem.connections[]` with `connectionId` restricts connector retrieval to those connections. Beta also documents `sharePointEmbedded.containerTypeId` (preview-only). |
| `filterExpression` | Optional KQL scoping. SharePoint/OneDrive properties: `Author`, `FileExtension`, `Filename`, `FileType`, `InformationProtectionLabelId`, `LastModifiedTime`, `ModifiedBy`, `Path`, `SiteID`, `Title`. Connector fields may be used when marked queryable in the connector schema. Supports `AND`, `OR`, `NOT` and comparisons where applicable. **Invalid KQL does not error the query; it runs without scoping.** |
| `resourceMetadata` | Optional string collection of retrievable metadata fields. Default: no metadata. |
| `maximumNumberOfResults` | Optional integer **1–25**; default returns up to 25. |

The API returns unordered results; the overview recommends not truncating `maximumNumberOfResults` unless token budget requires it. The reference's batching example uses `POST https://graph.microsoft.com/v1.0/$batch` (or beta) and says the Retrieval API accepts **up to 20 requests per batch**.

### 2.3 Response and citation metadata

Success is `200 OK` with a `retrievalResponse`: `retrievalHits[]`. Each hit exposes `webUrl`, `resourceType` (evolvable enum: `site`, `list`, `listItem`, `externalItem`, `drive`, `driveItem`, `unknownFutureValue`), `sensitivityLabel`, `resourceMetadata`, and `extracts[]`. `extracts[]` contains `text` and `relevanceScore`. `resourceMetadata` is a string dictionary containing only the requested metadata names (for example `title`, `author`); it is not the whole item.

- **`relevanceScore` is cosine similarity** between `queryString` and the extract, **normalized 0–1**. It can be omitted, and the overview explicitly says an extract returned from Copilot connectors can lack a score. Treat it as a relative similarity value, not a calibrated probability.
- **Citation metadata:** Retrieval has **no `citations` or `attributions` field** in the reviewed schema. The documented grounding identifiers are each hit's `webUrl`, requested `resourceMetadata` (such as title/author), `sensitivityLabel`, and extract text. Build citations from those fields; do not invent a citation object.
- The resource page for `retrievalHit` says “currently, only one text snippet is extracted,” while the reference examples show multiple `extracts`. Treat `extracts` as an array.
- **v1.0 vs beta:** the beta surface adds `includeThumbnails: true`, hit-level `thumbnails[]`, and extract-level `pageNumbers[]`. Thumbnail entries carry `pageNumber`, base64 `content`, and a media-type field. The example spells it `mimeType`, while the [retrievalThumbnail resource page](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/resources/retrievalthumbnail) documents `mediaType`; flag this discrepancy before implementing thumbnails. Beta also documents `sharePointEmbedded` data-source configuration and SharePoint Embedded billing prerequisite.

### 2.4 Documented limits and constraints

From the overview's “Known limitations” (same verification date):

- **Throughput:** up to **200 requests per user per hour**.
- **Coverage:** optimized for context recall; one data source per call; max 25 results; max 1,500 query characters.
- **Files:** table text extraction only for `.doc`, `.docx`, `.pptx` in OneDrive/SharePoint. Non-text content including images and charts is unsupported. Files over **512 MB** with `.docx`, `.pptx` or `.pdf` are unsupported; other extensions over **150 MB** are unsupported. Semantic/hybrid retrieval only for `.doc`, `.docx`, `.pptx`, `.pdf`, `.aspx`, `.one`; other extensions get lexical retrieval only.
- Empty `retrievalHits` means no relevant results. The API inherits the limits of the [Microsoft 365 Copilot semantic index](https://learn.microsoft.com/en-us/microsoftsearch/semantic-index-for-copilot).

### 2.5 SDK examples

No Copilot Retrieval–specific SDK sample was found in the reviewed official pages: examples are raw HTTP and `$batch` JSON. That is not evidence that an SDK cannot send the request. The official Graph JavaScript client is a general HTTP wrapper (see [graph-auth.md](graph-auth.md) §4.2); a SDK use would be a generic authenticated `POST /copilot/retrieval`, not a separately documented Retrieval helper. **Unverified:** whether an official SDK exposes strongly typed Retrieval models at this date.

### 2.6 Licensing and pay-as-you-go

The Retrieval overview says it is included at no extra cost for users with a Microsoft 365 Copilot add-on license. The [Retrieval API pay-as-you-go page](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/retrieval/paygo-retrieval) (updated 2026-06-18) explicitly labels a **preview** route for users without the add-on:

- Tenant-level sources such as SharePoint and Copilot connectors only; **OneDrive (a user-level source) is not available** through pay-as-you-go.
- Prerequisites include an Azure subscription/resource group with owner or contributor access, a Microsoft 365 tenant with admin access, and **at least one Microsoft 365 Copilot license in the tenant before enablement and during use**.
- No SLA applies to this preview. The page's current price table lists **US$0.10 per API call**, metered as a pay-as-you-go Copilot Credit through the Azure subscription. Enablement/disablement can take about two hours to propagate.

## 3. Microsoft 365 Copilot Chat API (Graph-hosted preview)

Primary references: [Chat API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/overview) (updated 2026-07-02); [Create conversation](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/copilotroot-post-conversations) (updated 2026-01-05); [synchronous chat](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/copilotconversation-chat) (updated 2025-10-17); [streamed chat](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/copilotconversation-chatoverstream) (updated 2025-10-17).

### 3.1 Status and route

- **Status: preview.** The overview title says “(Preview),” and every reference page carries the `/beta` warning: APIs under `/beta` are subject to change and use in production is not supported.
- **Graph-hosted endpoint:** `https://graph.microsoft.com/beta/copilot/conversations`. All three operations are beta-only in the current docs; **no Graph `v1.0` Chat endpoint is documented**.
- Create: `POST /beta/copilot/conversations` with `{}`.
- Continue synchronously: `POST /beta/copilot/conversations/{conversationId}/chat`.
- Continue streamed: `POST /beta/copilot/conversations/{conversationId}/chatOverStream`.

### 3.2 Permissions — `CopilotChat.Read` is not what the current pages say

The current overview/reference pages do **not** mention `CopilotChat.Read` (a full search of the official checkout found no occurrence, and the live [Microsoft Graph permissions reference](https://learn.microsoft.com/en-us/graph/permissions-reference), updated 2026-12-02, also had no `CopilotChat` entry when fetched). The create and both continuation pages instead list these **delegated work/school** permissions as least-privileged:

`Sites.Read.All`, `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`, `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`.

The footnote says **all of these Graph permissions are required to call the Chat API**. Higher-privileged, personal accounts and application permissions are not supported. Treat `CopilotChat.Read` as **unverified / not documented as the Chat API scope**; do not encode it from assumption. This is a broad permission footprint and should be a product/security decision, not a default consent request.

### 3.3 Licensing

The overview says the **preview** is included at no extra cost to users with a Microsoft 365 Copilot add-on license. Support for users **without** that license is **not currently available**. No pay-as-you-go route is documented for this Graph Chat API.

### 3.4 Request and response shape

Create sends an empty JSON object and returns `201 Created` with a `copilotConversation` containing `id`, `createdDateTime`, `displayName`, `status` (create example), `turnCount`. Later examples/resource schema call conversation state `state` with values `active`, `disengagedForRai`; `status` versus `state` is a documentation inconsistency to tolerate.

Continuation fields:

- `message.text` — required.
- `locationHint.timeZone` — required, IANA time-zone string (the location object also documents country/region, confidence, latitude, longitude).
- `additionalContext[]` — optional extra grounding; objects have `description` and `text`.
- `contextualResources.files[].uri` — optional OneDrive/SharePoint file URIs; multiple files are shown in examples.
- `contextualResources.webContext.isWebEnabled` — optional boolean; **web grounding defaults on**, and disabling it is a **single-turn** setting that must be repeated for each turn.

Synchronous success is `200 OK` with a `copilotConversation`. Response fields include `id`, `createdDateTime`, `displayName`, `state`, `turnCount`, and `messages[]`. Each response message has `@odata.type` (`#microsoft.graph.copilotConversationResponseMessage` in examples), `id`, `text` (recaps prompt or contains assistant answer), `createdDateTime`, `adaptiveCards` (may be empty), `attributions`, and `sensitivityLabel`. The sensitivity label is documented as the highest/most-restricted label of resources used to create the message.

Streaming success is `200 OK`, `Content-Type: text/event-stream`; **each SSE event contains a `copilotConversation`** (examples show intermediate conversation snapshots, not a documented token-delta schema). Streamed conversations are not supported in Graph Explorer.

### 3.5 Citations and limitations

Chat **does** have first-class attribution data: `messages[].attributions[]` of type `copilotConversationAttribution`, with:

- `attributionType`: `citation` or `annotation` (evolvable enum);
- `attributionSource`: `grounding` or `model` (evolvable enum);
- `providerDisplayName`, `seeMoreWebUrl`, `imageWebUrl`, `imageFavIcon`, `imageWidth`, `imageHeight`.

Example responses also show inline `[^1^]` references and entity markup in `text`; use attributions as structured citation metadata rather than parsing display text as the only source. See the [attribution resource schema](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/resources/copilotconversationattribution) (source-doc date 2025-09-29).

Documented limitations: no actions or content-generation skills (cannot create files, send email or schedule meetings); **text-only responses**; no tools such as code interpreter or graphic art; **no long-running tasks** (such tasks are prone to gateway timeouts); enterprise and web grounding are both on by default (web is opt-out per turn); semantic-index limits apply; output is AI-generated and may be inaccurate; Graph Explorer cannot exercise the stream.

## 4. Search API and the rest of the Copilot API inventory

### 4.1 Copilot Search API — preview

Primary references: [Search overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/search/overview) (updated 2025-10-20) and [Perform search](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/search/copilotroot-search) (updated 2026-01-05).

- **Status: preview** (title/overview and beta warning). Endpoint is **beta only**: `POST https://graph.microsoft.com/beta/copilot/search`.
- **Delegated only**, work/school: `Files.Read.All` + `Sites.Read.All` (least privileged) or `Files.ReadWrite.All` + `Sites.ReadWrite.All` (higher). Personal and application tokens unsupported.
- **Only OneDrive for work or school** is supported today; SharePoint and Copilot connectors are not currently supported.
- Request: `query` required, max **1,500 characters**; `pageSize` **1–100**, default **25**; optional `dataSources.oneDrive.filterExpression` and `resourceMetadataNames`. Only KQL **`path:`** expressions are supported. Supported metadata names: `path`, `author`, `fileName`, `fileType`, `title`, `id`, `driveId`, `siteId`, `listId`, `createdBy`, `lastModifiedTime`, `modifiedBy`.
- Response: `totalCount`, `searchHits[]` ordered by relevance, each with `webUrl`, verbatim `preview` snippet, `resourceType` (for example `driveItem`) and optional `resourceMetadata`. Paging uses `@odata.nextLink` (example: `/beta/copilot/searchNextPage?$skipToken=...`). Page says **up to 20 requests can be batched**.
- Limits: **200 requests/user/hour**; semantic search only on a personalized working set of the user's OneDrive, not all content. Semantic search unavailable for non-textual content (tables, images, charts), files over 512 MB for `.docx`/`.pptx`/`.pdf`, or over 150 MB for other extensions. Supported semantic extensions: `.aspx`, `.docx`, `.pptx`, `.pdf`, `.onepart`, `.doc`, `.html`, `.eml`, `.mp4`, `.loop`, `.one`, `.fluid`, `.png`, `.jpg`, `.json`, `.csv`, `.xml`, `.ppt`.
- Licensing: included at no extra cost with a Microsoft 365 Copilot add-on license; **no support for users without that add-on** is currently available.

### 4.2 Other Copilot APIs linked by the overview

This is a feature inventory only; linked pages were not independently verified in this pass unless stated. “Preview” is the lifecycle label visible in the overview or fetched title; “unverified” means no explicit GA/preview determination was made and is not a claim of GA.

| Capability | Official destination | Lifecycle status read from source | What it does |
|---|---|---|---|
| Interaction Export API | [Export content with Copilot](https://learn.microsoft.com/en-us/microsoftteams/export-teams-content-copilot) (updated 2026-02-25) | **Unverified** — no preview label on the fetched destination | Export/archive Copilot interactions for compliance. |
| AI Interactions Change Notifications API | [official API page](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/change-notifications/aiinteraction-changenotifications) | **Preview** — labelled “(preview)” in the overview; page not fetched | Subscribe to Copilot-interaction changes. |
| Meeting Insights API | [Meeting insights](https://learn.microsoft.com/en-us/microsoftteams/platform/graph-api/meeting-transcripts/meeting-insights) (updated 2026-12-04) | **Unverified** — no preview label in the fetched page title | Retrieve AI-generated meeting notes, action items and topics from Teams meetings. |
| AI Insights Change Notifications API | [official API page](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/change-notifications/aiinsights-changenotifications) | **Preview** — labelled “(preview)” in the overview; page not fetched | Notifications for Teams meeting insights. |
| Copilot usage reports API | [copilotReportRoot](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/reports/resources/copilotreportroot) | **Unverified** — no preview label in the overview; page not fetched | User counts and usage reporting. |
| Package management API | [overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/package/overview) | **Unverified** — no preview label in the overview; page not fetched | Inventory/manage agents in a tenant. |
| Cost Management API | [overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/admin-settings/cost-management/overview) | **Preview** — labelled “(preview)” in the overview; page not fetched | Copilot credit balance, spending policies, per-user consumption, credit requests, approvals. |

“Not independently verified” is not a claim of GA.

### 4.3 Related compliance export

The [Copilot APIs overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/copilot-apis-overview) also links an interaction-export entry; the destination fetched on 2026-12-18 is the [Teams Export content with Copilot article](https://learn.microsoft.com/en-us/microsoftteams/export-teams-content-copilot). Keep exported interaction history separate from the live Retrieval/Chat APIs.

### 4.4 Work IQ REST “chat” is a different API from the Graph-hosted Chat API

Primary references, all live-verified 2026-12-18:

- [Work IQ REST API overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview) — updated 2026-08-21.
- [Work IQ — Create copilotConversation](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotroot-post-conversations) — updated 2026-06-24.
- [Work IQ — copilotConversation: chat](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotconversation-chat) — updated 2026-08-20.
- [Work IQ API permissions reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) — updated 2026-10-30.

**Differences that matter for implementation:**

| | Graph-hosted Copilot Chat API (`api/ai-services/chat`) | Work IQ REST chat (`work-iq/rest`) |
|---|---|---|
| Status | Explicit **preview**, beta-only | Work IQ platform is described as generally available on **2026-06-16** in the [Work IQ CLI page](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/cli); REST overview is not marked preview, but no direct “REST is GA” sentence found → **REST-route GA status unverified**. Its `/rest/beta` route carries the beta warning. |
| Host and base paths | `https://graph.microsoft.com/beta/copilot/...` | `https://workiq.svc.cloud.microsoft/rest/...` and `https://workiq.svc.cloud.microsoft/rest/beta/...` |
| Permission | Seven delegated Graph permissions listed above; **no `CopilotChat.Read`** | Delegated **`WorkIQAgent.Ask`** only; scope is `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`; Work IQ admin enablement and admin consent are required |
| Request/response model | `copilotConversation`, `message.text`, `locationHint`, `contextualResources`, `attributions`, etc. | Same-named `copilotConversation` shapes and examples, but **do not infer transport/auth interchangeability** |

Docs use “Work IQ Chat API” inside the Work IQ sections while the other pages use “Microsoft 365 Copilot Chat API”; both model a `copilotConversation` and a `chat` operation. The host, route prefix and token audience/scope are the reliable discriminators. Use `/work-iq/rest` for Work IQ REST, not `/api/ai-services/chat`. Work IQ also offers MCP and A2A, which are not the Graph Copilot APIs either.

## 5. Working conclusions for product planning

- A **Retrieval-first** RAG design is supported on the documented `v1.0` surface (status inference: **GA**; §2.1) with delegated read scopes (`Files.Read.All` + `Sites.Read.All`, or `ExternalItem.Read.All`). Budget for 25 results, 1,500 query chars, one source per call, 200 calls/user/hour and the extraction/file-size limits.
- The Graph **Copilot Chat API is preview-only and permission-heavy** in the current docs. It is not a drop-in production chat backend, and the often-assumed `CopilotChat.Read` scope is not documented. Validate permissions and tenant admin consent with a test tenant before designing a UI around it.
- **Work IQ REST chat is not the same integration surface**: different host, different delegated permission (`WorkIQAgent.Ask`), different lifecycle wording. Do not send a Graph Chat token to `workiq.svc.cloud.microsoft` or vice versa.
- Retrieval gives grounding URLs/metadata, not Chat-style attributions. Chat gives structured attributions inside each response message.

All links were checked 2026-12-18. Docs are live and can change; re-fetch before relying on a preview detail.
