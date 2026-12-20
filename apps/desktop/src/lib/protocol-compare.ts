import type { RouteId } from '@/app/routes';

export type ProtocolCoverage = 'partial' | 'planned';

export interface ProtocolEntry {
  id: string;
  name: string;
  family: string;
  protocol: string;
  coverage: ProtocolCoverage;
  coverageNote: string;
  route?: RouteId;
  routeLabel?: string;
  scopeResource: string;
  scopes: string[];
  authNote: string;
  request: string;
  response: string;
  stream: string;
  state: string;
  limits: string;
  bestFor: string;
  notFor: string;
  sources: Array<{ label: string; url: string }>;
}

/**
 * Documentation-derived comparison snapshot (2026-12-20).
 * This is a guide to contracts, not a claim that live calls were made or that the surfaces
 * can substitute for one another.
 */
export const PROTOCOL_ENTRIES: ProtocolEntry[] = [
  {
    id: 'workiq-mcp-ask',
    name: 'Work IQ MCP · ask',
    family: 'Work IQ MCP',
    protocol: 'MCP tool call (`tools/call`) inside a session',
    coverage: 'partial',
    coverageNote:
      'Wired in the MCP Playground and Work IQ Explorer; synthetic and mocked live paths, unverified',
    route: 'workiq',
    routeLabel: 'Open Work IQ Explorer',
    scopeResource: 'Work IQ resource · api://workiq.svc.cloud.microsoft',
    scopes: ['WorkIQAgent.Ask'],
    authNote:
      'The documented grant is broad: it includes read/write access available to agents. Treat ask as review-required.',
    request:
      'MCP tools/call for `ask`: question plus optional time zone and a server-returned conversationId. The live tool inputSchema is authoritative.',
    response:
      'A JSON string in text content shaped { response, conversationId }. It is not a structured retrieval result or a REST conversation object.',
    stream: 'No streaming contract is documented for this tool. One MCP response per call.',
    state:
      'The server may return conversationId for follow-ups. Studio stores transcripts locally on a separate collection; it is not server-side history.',
    limits:
      'Unclassified in Studio: read-only blocks it and a one-time approval is required. The documented scope includes write access. Tool availability and schema are tenant-dependent.',
    bestFor: 'Asking Copilot or a named Work IQ agent from inside an MCP session.',
    notFor:
      'A drop-in replacement for Work IQ REST Chat or the Graph Copilot Chat API. Its result is a text JSON payload, not a REST conversation resource.',
    sources: [
      {
        label: 'Work IQ MCP tool reference',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference',
      },
    ],
  },
  {
    id: 'workiq-mcp-retrieve',
    name: 'Work IQ MCP · retrieve',
    family: 'Work IQ MCP',
    protocol: 'MCP tool call (`tools/call`) · public preview tool',
    coverage: 'partial',
    coverageNote:
      'Wired in the MCP Playground and Work IQ Explorer synthetic paths; live unverified',
    route: 'workiq',
    routeLabel: 'Open Work IQ Explorer',
    scopeResource: 'Work IQ resource · api://workiq.svc.cloud.microsoft',
    scopes: ['WorkIQAgent.Ask'],
    authNote:
      'The access token is for the Work IQ resource, not Microsoft Graph. Tenant tool availability can differ.',
    request:
      'query plus strategy (`grounding` or `copilot`) and optional capabilities allow-list. A non-default agentId must not be combined with a non-empty capabilities array.',
    response:
      'Structured content at structuredContent["application/vnd.ms-workiq.retrieval"], with results[] (markdown, ids, webUrl, optional relevanceScore). Do not read only the content text.',
    stream: 'No streaming contract is documented for this tool; one MCP response per call.',
    state:
      'Stateless per call from Studio: no conversationId. Empty results can be a legitimate no-results answer.',
    limits:
      'retrieve is a public preview tool; it may be absent for a tenant. `GraphConnectors` requires the copilot strategy. Presence of a source link is not permission to follow it.',
    bestFor:
      'Grounding citations from an MCP session, using Work IQ grounding or copilot strategy.',
    notFor:
      'The Graph-hosted Copilot Retrieval API. They share a word, not a URL, permission set or response schema.',
    sources: [
      {
        label: 'Work IQ retrieve tool',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve',
      },
    ],
  },
  {
    id: 'workiq-rest-chat',
    name: 'Work IQ REST Chat',
    family: 'Work IQ REST',
    protocol: 'JSON REST conversation · production /rest or preview /rest/beta',
    coverage: 'partial',
    coverageNote:
      'Wired demo + mocked desktop path; live unverified. REST overview has no preview banner; Studio has not independently verified GA status.',
    route: 'workiq-rest',
    routeLabel: 'Open Work IQ REST Chat',
    scopeResource: 'Work IQ resource · api://workiq.svc.cloud.microsoft',
    scopes: ['WorkIQAgent.Ask'],
    authNote:
      'Delegated only; app-only and personal Microsoft accounts are not supported. A WorkIQ.Read token is not enough for this chat.',
    request:
      'POST /conversations with {} to create, then POST /conversations/{id}/chat or /chatOverStream. Body: message.text, required IANA locationHint.timeZone, optional additionalContext, contextualResources.files[].uri, webContext.isWebEnabled.',
    response:
      'copilotConversation JSON. Messages carry response text; structured attributions and sensitivity labels appear when the service returns them. chatOverStream sends SSE data payloads carrying updated conversation snapshots.',
    stream:
      'chatOverStream uses text/event-stream. Snapshots are read to completion; they are not documented token deltas. Studio does not paint incrementally.',
    state:
      'Server conversation id from the create response; Studio resets locally and does not save conversations. No documented conversation list/delete.',
    limits:
      'Text-only: no actions, tools, uploads, long-running tasks or model selection. Gateway timeouts possible; no numeric REST limits are published. Beta path is preview and unsupported for production.',
    bestFor:
      'A documented Work IQ conversation flow over ordinary JSON REST, including SSE conversation snapshots.',
    notFor:
      'The Graph-hosted Copilot Chat API or MCP ask. No Graph endpoint or Graph token is interchangeable with this host.',
    sources: [
      {
        label: 'Work IQ REST overview',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/overview',
      },
      {
        label: 'Create conversation',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/rest/copilotroot-post-conversations',
      },
    ],
  },
  {
    id: 'copilot-chat-api',
    name: 'Copilot Chat API',
    family: 'Graph Copilot',
    protocol: 'Graph-hosted JSON REST conversation · beta only',
    coverage: 'partial',
    coverageNote:
      'Wired demo + mocked desktop beta path; live unverified and a changing preview contract',
    route: 'chat',
    routeLabel: 'Open Copilot Chat',
    scopeResource: 'Microsoft Graph · https://graph.microsoft.com',
    scopes: [
      'Sites.Read.All',
      'Mail.Read',
      'People.Read.All',
      'OnlineMeetingTranscript.Read.All',
      'Chat.Read',
      'ChannelMessage.Read.All',
      'ExternalItem.Read.All',
    ],
    authNote:
      'All seven current delegated Graph permissions are required by Studio’s gate. Do not substitute CopilotChat.Read, which is not in the current permission table.',
    request:
      'POST /beta/copilot/conversations with {}. Then POST /beta/copilot/conversations/{id}/chat or /chatOverStream with message.text, locationHint.timeZone, contextualResources.files[].uri and per-turn webContext.isWebEnabled.',
    response:
      'beta copilotConversation JSON with messages, state/status, turnCount, attributions and sensitivity labels when returned. Echoed prompts are not treated as answers.',
    stream:
      'chatOverStream sends SSE conversation snapshots. No token-delta protocol is documented in the reviewed preview; Studio reads snapshots then displays them.',
    state:
      'Server conversation id; no saved chats and no server conversation list in Studio. The beta API is preview only.',
    limits:
      'Broad seven-permission footprint and Microsoft 365 Copilot licence dependency. No Graph v1.0 chat endpoint is documented. No adaptive-card render or image attribution; no tools/actions.',
    bestFor:
      'Exploring the current Graph-hosted Copilot conversation preview contract with a complete Graph profile.',
    notFor:
      'Work IQ REST Chat or MCP ask. It has a different host, audience, permissions and preview status.',
    sources: [
      {
        label: 'Copilot Chat API overview',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/overview',
      },
      {
        label: 'Create conversation',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/copilotroot-post-conversations',
      },
    ],
  },
  {
    id: 'copilot-retrieval-api',
    name: 'Copilot Retrieval API',
    family: 'Graph Copilot',
    protocol: 'Microsoft Graph v1.0 · retrieval request',
    coverage: 'partial',
    coverageNote:
      'Wired demo + mocked desktop v1.0/beta/$batch paths; live call returned 403 and remains unverified',
    route: 'retrieval',
    routeLabel: 'Open Retrieval Inspector',
    scopeResource: 'Microsoft Graph · https://graph.microsoft.com',
    scopes: ['Files.Read.All + Sites.Read.All', 'ExternalItem.Read.All (connector alternative)'],
    authNote:
      'Delegated Graph coverage depends on the selected data source. Connector data needs ExternalItem.Read.All; licences and tenant enablement are tenant-admin matters.',
    request:
      'POST /v1.0/copilot/retrieval with a natural-language query, one dataSource, 1–25 results, optional KQL filter, resource metadata and connector configuration. Beta optionally adds thumbnails/page numbers.',
    response:
      'Retrieval hits with extracts, metadata, optional cosine-similarity score and object-shaped sensitivity labels. No separate citation object is invented.',
    stream: 'Request-response only; no streaming endpoint in this API.',
    state:
      'Stateless per request. A/B comparison is two requests; Studio batches them with Graph $batch on desktop.',
    limits:
      'Query ≤1,500 chars, 1–25 results, 200 requests/user/hour (documented). One data source per request. Live success and beta remain unverified here.',
    bestFor:
      'Grounding hits from indexed SharePoint, OneDrive or connector content with source metadata.',
    notFor:
      'Generating an answer, continuing a conversation or replacing Work IQ retrieve. The shared term “retrieval” hides different APIs.',
    sources: [
      {
        label: 'Copilot Retrieval API',
        url: 'https://learn.microsoft.com/en-us/microsoft-365-copilot/extensibility/api/ai-services/retrieval/copilotroot-retrieval',
      },
    ],
  },
  {
    id: 'graph-resource',
    name: 'Microsoft Graph resource API',
    family: 'Microsoft Graph',
    protocol: 'Direct resource REST · GET/POST/PATCH/DELETE + paging/delta',
    coverage: 'planned',
    coverageNote: 'Profile scope metadata only; Graph Explorer is still planned, not implemented',
    scopeResource: 'Microsoft Graph · https://graph.microsoft.com',
    scopes: ['Resource-specific delegated scopes', 'User.Read (Studio profile metadata)'],
    authNote:
      'Use the smallest delegate scope the resource requires. Scope names in a profile do not prove consent, licensing or tenant policy.',
    request:
      'Direct resource paths such as /me, /sites, /drives or /users with query options ($select, $filter, $top, $skiptoken, delta).',
    response:
      'Microsoft Graph resource JSON with @odata context / pagination links; schemas vary by resource.',
    stream:
      'Request-response for resource reads; Graph change notifications are a separate subscription mechanism not implemented in Studio.',
    state:
      'No managed conversation or task. Paging/delta state uses Graph-provided links or tokens.',
    limits:
      'Not a Copilot answer surface. Permissions, tenant policy and paging rules vary by resource. Studio has no Graph Explorer or arbitrary paging UI yet.',
    bestFor:
      'Reading or changing a specific Microsoft 365 resource directly when you know its Graph schema.',
    notFor:
      'A natural-language answer or grounding-hit API. Do not treat Graph as one uniform permission or response contract.',
    sources: [
      {
        label: 'Microsoft Graph documentation',
        url: 'https://learn.microsoft.com/en-us/graph/overview',
      },
    ],
  },
  {
    id: 'workiq-a2a',
    name: 'Work IQ A2A',
    family: 'Work IQ A2A',
    protocol: 'Agent-to-agent JSON-RPC 2.0 · task lifecycle',
    coverage: 'partial',
    coverageNote:
      'A local pasted agent-card reader exists in Work IQ Explorer; no A2A message or task transport is implemented',
    route: 'workiq',
    routeLabel: 'Open the local card reader',
    scopeResource: 'Work IQ resource · api://workiq.svc.cloud.microsoft',
    scopes: ['WorkIQAgent.Ask'],
    authNote:
      'Delegated only. The A2A-Version header selects the contract (1.0 with the header, 0.3 by default); a JSON-RPC method mismatch can return -32601.',
    request:
      'POST /a2a/ from JSON-RPC methods such as SendMessage, SendStreamingMessage, GetTask, CancelTask and SubscribeToTask (1.0 names). Agent card: GET /a2a/.well-known/agent-card.json.',
    response:
      'JSON-RPC task/message results; task state follows the A2A task lifecycle rather than chat turnCount. Task responses appear under result.task.',
    stream:
      'A2A may stream messages/task updates over SSE; no such subscription is implemented in Studio.',
    state:
      'A server task with states. input-required and auth-required pauses are Work IQ-specific and documented for A2A 1.0 only; a plain SendMessage is not enough to resume them.',
    limits:
      'Only a local agent-card reader is implemented. No fetch, A2A stream, task listing/cancellation/subscription or paused-task interaction. A2A REST binding is not offered by the Work IQ gateway.',
    bestFor:
      'Long-lived agent tasks and human-in-the-loop paused task interactions once an A2A client exists.',
    notFor:
      'A chat endpoint. A task is not a conversation turn and cannot be substituted for REST Chat or MCP ask.',
    sources: [
      {
        label: 'Work IQ A2A overview',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/overview',
      },
      {
        label: 'A2A task interactions',
        url: 'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/a2a/handle-task-interactions',
      },
    ],
  },
];

export interface ComparisonUseCase {
  id: string;
  label: string;
  detail: string;
  starts: string[];
  caution: string;
}

export const COMPARE_USE_CASES: ComparisonUseCase[] = [
  {
    id: 'ask',
    label: 'Ask Copilot a question',
    detail: 'Prefer the protocol that already fits your session and app registration.',
    starts: ['workiq-mcp-ask', 'workiq-rest-chat', 'copilot-chat-api'],
    caution:
      'These three are separate contracts. An answer or scope from one does not prove another works; live success is unverified for all three here.',
  },
  {
    id: 'grounding',
    label: 'Get grounding sources for a query',
    detail:
      'Choose the Work IQ MCP retrieve tool or the Graph Copilot Retrieval API, not their namesakes.',
    starts: ['copilot-retrieval-api', 'workiq-mcp-retrieve'],
    caution:
      'Work IQ retrieve lives at the Work IQ host and returns structuredContent; Copilot Retrieval API is Graph v1.0 with its own one-source and result limits. Neither generates an answer.',
  },
  {
    id: 'conversation',
    label: 'Hold a multi-turn REST conversation',
    detail: 'Use a server-returned conversation id and send it back on the next turn.',
    starts: ['workiq-rest-chat', 'copilot-chat-api'],
    caution:
      'Work IQ REST Chat and Graph-hosted Copilot Chat API both return copilotConversation-like JSON, but they have different hosts, scopes and preview statuses. MCP ask uses its own returned conversationId.',
  },
  {
    id: 'task',
    label: 'Run a long-lived agent task with pauses',
    detail: 'A2A is task-shaped. Studio can currently only read a pasted agent card.',
    starts: ['workiq-a2a'],
    caution:
      'Task states input-required and auth-required need the documented A2A 1.0 resume flow; plain SendMessage is not enough. The A2A transport is still planned in Studio.',
  },
  {
    id: 'resource',
    label: 'Read one specific Microsoft 365 resource',
    detail: 'Use the direct Microsoft Graph resource API when its resource scope and schema fit.',
    starts: ['graph-resource'],
    caution:
      'Graph is not a natural-language answer API. Studio has scope metadata but no Graph Explorer, paging, delta or arbitrary request UI yet.',
  },
];

export const NAMING_TRAPS: Array<{ title: string; detail: string }> = [
  {
    title: '“retrieve” means two different APIs',
    detail:
      'The Work IQ MCP retrieve tool and the Graph Copilot Retrieval API have different hosts, permission sets and response schemas. Work IQ retrieve returns structuredContent; the Graph API returns hits from one named data source.',
  },
  {
    title: 'Work IQ REST Chat is not Copilot Chat API',
    detail:
      'Work IQ REST lives at workiq.svc.cloud.microsoft/rest and needs WorkIQAgent.Ask. The Graph-hosted Copilot Chat API lives at graph.microsoft.com/beta and needs seven broad delegated Graph permissions — not CopilotChat.Read.',
  },
  {
    title: 'MCP ask is a tool, not a REST endpoint',
    detail:
      'MCP ask is one tools/call in a session whose text content is a JSON string { response, conversationId }. It is not the Graph Chat API, Work IQ REST Chat or a citation result.',
  },
  {
    title: 'A2A task ≠ chat conversation',
    detail:
      'A2A tasks have task states, cancellation and pause/resume semantics. A chat conversation has a turn count and message list; treating one as the other loses the state contract.',
  },
  {
    title: 'The Work IQ API is not a general Microsoft Graph client',
    detail:
      'Work IQ is a Copilot/agent-mediated layer at its own host. Graph remains the direct resource API, with different permissions and resource-specific pagination.',
  },
];

export function findProtocolEntry(id: string): ProtocolEntry | undefined {
  return PROTOCOL_ENTRIES.find((entry) => entry.id === id);
}
