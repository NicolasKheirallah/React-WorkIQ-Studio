/** Path hints, paging links and synthetic replies for the Graph request builder. */

export interface GraphResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  durationMs: number;
}

/**
 * Commonly needed least-privileged delegated permissions, as a starting point only: the
 * endpoint's own reference page is the authority.
 */
export const PERMISSION_MAP: ReadonlyArray<{
  method: string;
  path: RegExp;
  label: string;
  scope: string;
}> = [
  { method: 'GET', path: /^\/me\/?$/, label: '/me', scope: 'User.Read' },
  { method: 'GET', path: /^\/me\/messages/, label: '/me/messages', scope: 'Mail.Read' },
  { method: 'POST', path: /^\/me\/sendMail/i, label: '/me/sendMail', scope: 'Mail.Send' },
  { method: 'GET', path: /^\/me\/(events|calendar)/, label: '/me/events', scope: 'Calendars.Read' },
  { method: 'GET', path: /^\/me\/drive/, label: '/me/drive', scope: 'Files.Read' },
  { method: 'GET', path: /^\/sites/, label: '/sites', scope: 'Sites.Read.All' },
  { method: 'GET', path: /^\/users/, label: '/users', scope: 'User.ReadBasic.All' },
  { method: 'GET', path: /^\/groups/, label: '/groups', scope: 'GroupMember.Read.All' },
  { method: 'GET', path: /^\/me\/chats/, label: '/me/chats', scope: 'Chat.ReadBasic' },
  {
    method: 'GET',
    path: /^\/me\/joinedTeams/,
    label: '/me/joinedTeams',
    scope: 'Team.ReadBasic.All',
  },
  { method: 'GET', path: /^\/me\/todo/, label: '/me/todo', scope: 'Tasks.Read' },
  { method: 'GET', path: /^\/me\/contacts/, label: '/me/contacts', scope: 'Contacts.Read' },
  {
    method: 'POST',
    path: /^\/copilot\/retrieval/i,
    label: '/copilot/retrieval',
    scope: 'Files.Read.All + Sites.Read.All (or ExternalItem.Read.All)',
  },
  {
    method: 'POST',
    path: /^\/copilot\/search/i,
    label: '/copilot/search (beta)',
    scope: 'Files.Read.All + Sites.Read.All',
  },
  {
    method: 'POST',
    path: /^\/copilot\/conversations/i,
    label: '/copilot/conversations (beta)',
    scope:
      'Sites.Read.All + Mail.Read + People.Read.All + OnlineMeetingTranscript.Read.All + Chat.Read + ChannelMessage.Read.All + ExternalItem.Read.All',
  },
  {
    method: 'GET',
    path: /^\/copilot\/users\/[^/]+\/onlineMeetings\/[^/]+\/aiInsights/i,
    label: '/copilot/users/{id}/onlineMeetings/{id}/aiInsights',
    scope: 'OnlineMeetingAiInsight.Read.All',
  },
  {
    method: 'GET',
    path: /^\/copilot\/costManagement/i,
    label: '/copilot/costManagement/* (beta, admin)',
    scope: 'CopilotCostManagement.Read.All (admin role)',
  },
  {
    method: 'GET',
    path: /^\/copilot\/admin\/catalog\/packages/i,
    label: '/copilot/admin/catalog/packages (admin)',
    scope: 'CopilotPackages.Read.All',
  },
  {
    method: 'GET',
    path: /^\/copilot\/reports/i,
    label: '/copilot/reports/* (admin)',
    scope: 'Reports.Read.All',
  },
  {
    method: 'GET',
    path: /^\/external\/connections/i,
    label: '/external/connections',
    scope: 'ExternalConnection.Read.All',
  },
  {
    method: 'POST',
    path: /^\/search\/query/i,
    label: '/search/query',
    scope: 'Files.Read.All / Mail.Read / ExternalItem.Read.All',
  },
  {
    method: 'GET',
    path: /^\/me\/insights\//i,
    label: '/me/insights/{used|trending|shared}',
    scope: 'Sites.Read.All',
  },
];

export interface GraphPreset {
  id: string;
  label: string;
  method: string;
  url: string;
  body?: string;
  category: 'copilot' | 'connectors' | 'admin-ro' | 'core';
}

export const COPILOT_GRAPH_PRESETS: ReadonlyArray<GraphPreset> = [
  {
    id: 'meeting-ai-insights',
    label: 'Meeting AI Insights',
    method: 'GET',
    url: '/v1.0/copilot/users/me/onlineMeetings/demo-meeting-1/aiInsights',
    category: 'copilot',
  },
  {
    id: 'copilot-search',
    label: 'Copilot Search (beta)',
    method: 'POST',
    url: '/beta/copilot/search',
    body: JSON.stringify(
      {
        query: 'quarterly budget analysis',
        pageSize: 10,
        resourceMetadataNames: ['title', 'author'],
      },
      null,
      2,
    ),
    category: 'copilot',
  },
  {
    id: 'external-connections',
    label: 'Copilot Connectors',
    method: 'GET',
    url: '/v1.0/external/connections',
    category: 'connectors',
  },
  {
    id: 'external-schema',
    label: 'Connector Schema',
    method: 'GET',
    url: '/v1.0/external/connections/contosoJira/schema',
    category: 'connectors',
  },
  {
    id: 'cost-balance',
    label: 'Copilot Credits (beta RO)',
    method: 'GET',
    url: '/beta/copilot/costManagement/tenantCreditBalance',
    category: 'admin-ro',
  },
  {
    id: 'agent-packages',
    label: 'Agent 365 Catalog (RO)',
    method: 'GET',
    url: '/v1.0/copilot/admin/catalog/packages',
    category: 'admin-ro',
  },
  {
    id: 'copilot-reports',
    label: 'Usage Summary (RO)',
    method: 'GET',
    url: "/v1.0/copilot/reports/getMicrosoft365CopilotUserCountSummary(period='D30')",
    category: 'admin-ro',
  },
];

export type GraphSdkLanguage = 'typescript' | 'csharp' | 'python' | 'powershell';

/** Generate a copy-ready Microsoft Graph SDK snippet for the current request. */
export function buildGraphSdkSnippet(
  language: GraphSdkLanguage,
  method: string,
  url: string,
  bodyText: string,
): string {
  const cleanPath = url
    .replace(/^https:\/\/graph\.microsoft\.com/, '')
    .replace(/^\/(v1\.0|beta)/, '');
  const version = url.includes('/beta/') ? 'beta' : 'v1.0';
  const hasBody = method !== 'GET' && method !== 'DELETE' && bodyText.trim().length > 0;
  const verbLower = method.toLowerCase();

  switch (language) {
    case 'typescript':
      return [
        `// @microsoft/microsoft-graph-client (${version})`,
        `const result = await graphClient`,
        `  .api(${JSON.stringify(cleanPath)})`,
        ...(version === 'beta' ? [`  .version('beta')`] : []),
        hasBody ? `  .${verbLower}(${bodyText.trim()});` : `  .${verbLower}();`,
      ].join('\n');
    case 'csharp':
      return [
        `// Microsoft.Graph (${version})`,
        `var requestInfo = new RequestInformation`,
        `{`,
        `    HttpMethod = Method.${method},`,
        `    URI = new Uri("https://graph.microsoft.com/${version}${cleanPath}")`,
        `};`,
        ...(hasBody
          ? [
              `requestInfo.SetContentFromScalar(graphClient.RequestAdapter, "application/json", ${JSON.stringify(bodyText.trim())});`,
            ]
          : []),
        `var response = await graphClient.RequestAdapter.SendPrimitiveAsync<Stream>(requestInfo);`,
      ].join('\n');
    case 'python':
      return [
        `# msgraph-sdk (${version})`,
        `from kiota_abstractions.request_information import RequestInformation`,
        `info = RequestInformation()`,
        `info.http_method = "${method}"`,
        `info.url = "https://graph.microsoft.com/${version}${cleanPath}"`,
        ...(hasBody
          ? [
              `info.set_stream_content(${JSON.stringify(bodyText.trim())}.encode(), "application/json")`,
            ]
          : []),
        `result = await client.request_adapter.send_primitive_async(info, "bytes", None)`,
      ].join('\n');
    case 'powershell':
      return [
        `# Microsoft.Graph PowerShell`,
        `Invoke-MgGraphRequest -Method ${method} -Uri "https://graph.microsoft.com/${version}${cleanPath}"${hasBody ? ` -Body @'\n${bodyText.trim()}\n'@ -ContentType "application/json"` : ''}`,
      ].join('\n');
  }
}

/** Which delegated permission opens which surface and tools in Studio. */
export const SURFACE_PERMISSIONS: ReadonlyArray<{
  scope: string;
  api: 'Work IQ' | 'Microsoft Graph';
  opens: string;
}> = [
  {
    scope: 'WorkIQ.Read',
    api: 'Work IQ',
    opens: 'MCP read tools: fetch, search_paths, get_schema, list_agents, retrieve',
  },
  {
    scope: 'WorkIQ.Act',
    api: 'Work IQ',
    opens: 'MCP write tools: create, update, delete and actions',
  },
  { scope: 'WorkIQAgent.Ask', api: 'Work IQ', opens: 'MCP ask and retrieve, A2A, REST chat' },
  {
    scope: 'Files.Read.All + Sites.Read.All',
    api: 'Microsoft Graph',
    opens: 'Retrieval API for SharePoint and OneDrive',
  },
  {
    scope: 'ExternalItem.Read.All',
    api: 'Microsoft Graph',
    opens: 'Retrieval API for Copilot connectors',
  },
];

const resource = (url: string) =>
  url
    .replace(/^https:\/\/graph\.microsoft\.com/, '')
    .replace(/^\/(v1\.0|beta)/, '')
    .split('?')[0]!;

export function permissionHint(method: string, url: string): string | null {
  const path = resource(url);
  const match = PERMISSION_MAP.find((entry) => entry.method === method && entry.path.test(path));
  return match ? `Usually needs ${match.scope}. Check the endpoint’s reference.` : null;
}

export function graphLinks(body: unknown): { next?: string; delta?: string } {
  const root = (body ?? {}) as Record<string, unknown>;
  return {
    ...(typeof root['@odata.nextLink'] === 'string' ? { next: root['@odata.nextLink'] } : {}),
    ...(typeof root['@odata.deltaLink'] === 'string' ? { delta: root['@odata.deltaLink'] } : {}),
  };
}

export function batchRows(body: unknown): Array<{ id: string; status: number }> {
  const responses = (body as { responses?: unknown } | null)?.responses;
  if (!Array.isArray(responses)) return [];
  return responses
    .map((entry) => entry as { id?: unknown; status?: unknown })
    .map((entry) => ({ id: String(entry.id), status: Number(entry.status) }))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/** Entity types and their properties from a `$metadata` document. */
export function entityTypes(xml: string): Array<{ name: string; properties: string[] }> {
  const attribute = (tag: string, name: string) =>
    new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
  return [...xml.matchAll(/<EntityType\b[^>]*?(?:\/>|>[\s\S]*?<\/EntityType>)/g)]
    .map(([block]) => ({
      name: attribute(block.slice(0, block.indexOf('>')), 'Name'),
      properties: [...block.matchAll(/<(?:Navigation)?Property\b[^>]*>/g)].map(
        ([tag]) => `${attribute(tag, 'Name')}: ${attribute(tag, 'Type')}`,
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const MAX_RETRIES = 2;
const MAX_WAIT_MS = 30_000;

/** How long to wait before repeating a throttled read, or null to stop. Opt-in only. */
export function retryDelayMs(
  method: string,
  status: number,
  headers: Record<string, string>,
  attempt: number,
): number | null {
  if (method !== 'GET' || (status !== 429 && status !== 503) || attempt >= MAX_RETRIES) return null;
  const asked = Number(headers['retry-after']);
  const wait = Number.isFinite(asked) && asked >= 0 ? asked * 1000 : 1000 * 2 ** attempt;
  return wait <= MAX_WAIT_MS ? wait : null;
}

export function demoGraph(method: string, url: string): GraphResponse {
  const path = resource(url);
  const body =
    path === '/$metadata'
      ? '<edmx:Edmx><!-- synthetic --><EntityType Name="user"><Property Name="displayName" Type="Edm.String"/></EntityType><EntityType Name="message"><Property Name="subject" Type="Edm.String"/></EntityType><EntityType Name="copilotConversation"><Property Name="turnCount" Type="Edm.Int32"/></EntityType></edmx:Edmx>'
      : path === '/$batch'
        ? { responses: [{ id: '1', status: 200, body: { displayName: 'Synthetic User' } }] }
        : /\/aiInsights/i.test(path)
          ? {
              synthetic: true,
              value: [
                {
                  id: 'insight-demo-1',
                  createdDateTime: '2026-12-20T09:15:00Z',
                  meetingNotes: [
                    {
                      title: 'Work IQ Studio Launch Readiness',
                      text: 'Reviewed Copilot Search beta integration, SharePoint Embedded containerTypeId support, and A2A 1.0 JWS verification.',
                    },
                  ],
                  actionItems: [
                    {
                      title: 'Enable Work IQ service principal in test tenant',
                      ownerDisplayName: 'Alex Rivera (Synthetic)',
                      text: 'Run az ad sp create --id fdcc1f02-fc51-4226-8753-f668596af7f7 before live verification.',
                    },
                  ],
                  viewpoint: {
                    mentionEvents: [
                      {
                        speaker: { user: { displayName: 'Priya Nair (Synthetic)' } },
                        transcriptUtterance:
                          'Let us validate the Copilot Retrieval KQL filters before Friday.',
                      },
                    ],
                  },
                },
              ],
            }
          : /\/copilot\/costManagement/i.test(path)
            ? {
                synthetic: true,
                billingMethod: 'CopilotCredits',
                totalCreditsAvailable: 25000,
                creditsConsumedThisCycle: 4120,
                remainingCredits: 20880,
                note: 'Synthetic credit balance fixture — credit counts only, no currency estimate.',
              }
            : /\/copilot\/admin\/catalog\/packages/i.test(path)
              ? {
                  synthetic: true,
                  value: [
                    {
                      id: 'pkg-workiq-demo',
                      displayName: 'Contoso Launch Assistant (Synthetic)',
                      packageType: 'DeclarativeAgent',
                      state: 'Enabled',
                      version: '1.2.0',
                    },
                    {
                      id: 'pkg-servicenow-demo',
                      displayName: 'ServiceNow Knowledge Connector (Synthetic)',
                      packageType: 'ApiPlugin',
                      state: 'Enabled',
                      version: '2.0.1',
                    },
                  ],
                }
              : /\/copilot\/reports/i.test(path)
                ? {
                    synthetic: true,
                    reportPeriod: 'D30',
                    adoptedUsers: 142,
                    activeUsers: 118,
                    hostApps: { teams: 96, word: 74, outlook: 88, copilotChat: 112 },
                  }
                : /\/external\/connections\/[^/]+\/schema/i.test(path)
                  ? {
                      synthetic: true,
                      baseType: 'microsoft.graph.externalItem',
                      properties: [
                        {
                          name: 'title',
                          type: 'String',
                          isQueryable: true,
                          isSearchable: true,
                          isRetrievable: true,
                        },
                        {
                          name: 'status',
                          type: 'String',
                          isQueryable: true,
                          isRefinable: true,
                          isRetrievable: true,
                        },
                        {
                          name: 'priority',
                          type: 'String',
                          isQueryable: true,
                          isRefinable: true,
                          isRetrievable: true,
                        },
                        {
                          name: 'internalNotes',
                          type: 'String',
                          isQueryable: false,
                          isRetrievable: true,
                        },
                      ],
                    }
                  : /\/external\/connections/i.test(path)
                    ? {
                        synthetic: true,
                        value: [
                          {
                            id: 'contosoJira',
                            name: 'Contoso Jira Issues (Synthetic)',
                            state: 'ready',
                            description:
                              'Engineering issues indexed for Copilot Retrieval & Work IQ.',
                          },
                          {
                            id: 'contosoServiceNow',
                            name: 'Contoso ServiceNow KB (Synthetic)',
                            state: 'ready',
                            description: 'IT knowledge articles.',
                          },
                        ],
                      }
                    : /messages/.test(path)
                      ? {
                          value: [{ subject: 'Synthetic subject' }],
                          ...(url.includes('$skiptoken')
                            ? {}
                            : {
                                '@odata.nextLink':
                                  'https://graph.microsoft.com/v1.0/me/messages?$skiptoken=demo',
                              }),
                        }
                      : { synthetic: true, method, path, displayName: 'Synthetic User' };
  return { status: 200, headers: { 'request-id': 'synthetic-request' }, body, durationMs: 12 };
}
