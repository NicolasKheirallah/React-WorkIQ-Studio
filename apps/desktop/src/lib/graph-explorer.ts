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
];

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
      ? '<edmx:Edmx><!-- synthetic --><EntityType Name="user"/><EntityType Name="message"/></edmx:Edmx>'
      : path === '/$batch'
        ? { responses: [{ id: '1', status: 200, body: { displayName: 'Synthetic User' } }] }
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
