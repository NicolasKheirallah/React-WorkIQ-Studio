import type { JsonSchema } from '@workiq-studio/core';
import type { McpConnectResult, McpTool } from './ipc-types';

/**
 * Offline synthetic catalog modelled on the public Work IQ MCP tool shapes.
 * Nothing in this module contacts Microsoft 365. Every response is deliberately labelled synthetic
 * and follows the documented result envelopes closely enough to exercise the real UI.
 */

const objectSchema = (
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
});

const string = (description: string, extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: 'string',
  description,
  ...extra,
});

const inlineAnnotations = (
  readOnlyHint: boolean,
  destructiveHint = false,
): Record<string, unknown> => ({
  readOnlyHint,
  destructiveHint,
  idempotentHint: readOnlyHint,
  openWorldHint: true,
});

export const DEMO_SERVER_INFO = {
  name: 'workiq-demo',
  version: '0.1.0',
  title: 'Work IQ Studio synthetic demo catalog',
};

export const DEMO_CONNECT_INFO: Omit<McpConnectResult, 'sessionId' | 'connectedAt' | 'transport'> =
  {
    protocolVersion: '2026-07-28',
    era: 'modern',
    server: DEMO_SERVER_INFO,
    capabilities: { tools: { listChanged: false } },
    instructions:
      'Synthetic demo catalog. Tool definitions mirror the public Work IQ MCP reference, but every result is generated locally and never contacts Microsoft 365. Use the connection dialog to connect to a real MCP endpoint from the desktop app.',
    warnings: [
      'Synthetic demo catalog: tools, sources, people and answers are local fixtures. No Microsoft 365 data is read or changed.',
      'ask is classified as review-required because its documented grant is broader than read-only; read-only mode blocks it until you explicitly approve it.',
    ],
    tools: [],
  };

export const DEMO_TOOLS: McpTool[] = [
  {
    name: 'retrieve',
    title: 'Retrieve grounding evidence',
    description:
      'Searches Microsoft 365 data and connected Copilot sources. Returns model-friendly grounding Markdown with source metadata. The grounding strategy is the default; the tool is in public preview in Microsoft documentation. In this demo, results are synthetic.',
    inputSchema: objectSchema(
      {
        query: string('Natural-language query describing what to search for.', { minLength: 1 }),
        strategy: {
          type: 'string',
          enum: ['grounding', 'copilot'],
          default: 'grounding',
          description:
            'Retrieval strategy. Use copilot when sources may be outside the Microsoft 365 index.',
        },
        capabilities: {
          type: 'array',
          description:
            'Optional source allow-list. Omit or use [] to search all sources available to the agent and strategy.',
          items: objectSchema(
            {
              name: {
                type: 'string',
                enum: [
                  'People',
                  'Meetings',
                  'OneDriveAndSharePoint',
                  'Email',
                  'TeamsMessages',
                  'GraphConnectors',
                ],
                description: 'Source capability name.',
              },
              items_by_url: {
                type: 'array',
                description:
                  'Optional canonical SharePoint or OneDrive locations to scope the request.',
                items: objectSchema({ url: string('Canonical SharePoint or OneDrive URL.') }, [
                  'url',
                ]),
              },
            },
            ['name'],
          ),
        },
        agentId: string(
          'Optional agent ID. Do not combine a non-default agentId with a non-empty capabilities array.',
        ),
      },
      ['query'],
    ),
    annotations: { ...inlineAnnotations(true), idempotentHint: true },
  },
  {
    name: 'ask',
    title: 'Ask Microsoft 365 Copilot',
    description:
      'Asks Microsoft 365 Copilot (or a specific agent) a natural-language question. The response is returned as a JSON string inside a text content block. This tool is review-required in Studio because WorkIQAgent.Ask can include write access available to the agent.',
    inputSchema: objectSchema(
      {
        question: string('Natural-language question to ask.', { minLength: 1 }),
        agentId: string('Optional agent ID. Omit for the built-in Microsoft 365 Copilot agent.'),
        fileUrls: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional OneDrive or SharePoint file URLs to use as context.',
        },
        conversationId: string('Optional conversation ID to continue an existing conversation.'),
        timeZone: string('Optional IANA time zone identifier, for example Europe/Stockholm.'),
      },
      ['question'],
    ),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'list_agents',
    description:
      'Lists available agents that can be used with ask. Takes no parameters. The built-in Microsoft 365 Copilot agent is always included.',
    inputSchema: objectSchema({}),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'fetch',
    description:
      'Reads one or more entities by relative resource path. Supports fetching multiple paths. Per-tenant policy limits collection sizes; this synthetic demo does not enforce tenant policy.',
    inputSchema: objectSchema(
      {
        entityUrls: {
          type: 'array',
          minItems: 1,
          items: { type: 'string', pattern: '^/' },
          description: 'Relative resource paths such as /me/messages or /me/events/{event-id}.',
        },
        query: string(
          'Optional natural-language intent used by Work IQ for untrusted-content sanitization.',
        ),
        agentId: string('Reserved for future use.'),
      },
      ['entityUrls'],
    ),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'fetch_blob',
    description:
      'Fetches binary content such as a document or image from a relative Work IQ path, returned as a Base64-encoded string with metadata.',
    inputSchema: objectSchema(
      {
        path: string('Relative path to the binary content.', { minLength: 1 }),
        format: string('Optional file conversion format, for example pdf.'),
        agentId: string('Reserved for future use.'),
      },
      ['path'],
    ),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'call_function',
    description:
      'Calls a Microsoft Graph function to compute derived data (for example a calendar view or delta query), or runs a connector read operation. This tool is documented for read/derived-data scenarios.',
    inputSchema: objectSchema(
      {
        functionUrl: string(
          'Relative function path or URL with query string, for example /me/calendarView.',
          { minLength: 1 },
        ),
        jsonBody: {
          description: 'Optional JSON object or JSON-encoded string for the function.',
          anyOf: [{ type: 'object' }, { type: 'string' }],
        },
        agentId: string('Reserved for future use.'),
      },
      ['functionUrl'],
    ),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'create_entity',
    title: 'Create entity',
    description:
      'Creates a new entity in a collection. Side-effecting operation: review the exact payload before approving.',
    inputSchema: objectSchema(
      {
        parentUrl: string('Relative collection path, for example /me/events.', { minLength: 1 }),
        jsonBody: string(
          'Entity data encoded as a JSON string (not a JSON object) that matches the resource schema.',
          { minLength: 2 },
        ),
        agentId: string('Reserved for future use.'),
      },
      ['parentUrl', 'jsonBody'],
    ),
    annotations: inlineAnnotations(false),
  },
  {
    name: 'update_entity',
    title: 'Update entity',
    description:
      'Updates an existing entity. Side-effecting operation: review the exact payload before approving.',
    inputSchema: objectSchema(
      {
        entityUrl: string('Relative path of the entity to update.', { minLength: 1 }),
        jsonBody: string('Entity data encoded as a JSON string (not a JSON object).', {
          minLength: 2,
        }),
        agentId: string('Reserved for future use.'),
      },
      ['entityUrl', 'jsonBody'],
    ),
    annotations: inlineAnnotations(false),
  },
  {
    name: 'delete_entity',
    title: 'Delete entity',
    description:
      'Deletes an entity. Destructive operation: it cannot be undone from Studio and is never retried automatically.',
    inputSchema: objectSchema(
      {
        entityUrl: string('Relative path of the entity to delete.', { minLength: 1 }),
        agentId: string('Reserved for future use.'),
      },
      ['entityUrl'],
    ),
    annotations: inlineAnnotations(false, true),
  },
  {
    name: 'do_action',
    title: 'Run action',
    description:
      'Runs a side-effect action such as sending mail or moving an item. Review the action URL and body before approving.',
    inputSchema: objectSchema(
      {
        actionUrl: string('Relative action path, for example /me/messages/{message-id}/send.', {
          minLength: 1,
        }),
        jsonBody: string('Optional action body encoded as a JSON string (not a JSON object).'),
        agentId: string('Reserved for future use.'),
      },
      ['actionUrl'],
    ),
    annotations: inlineAnnotations(false),
  },
  {
    name: 'get_schema',
    description:
      'Retrieves the OpenAPI schema or TypeScript definitions for a specific operation, identified by path or operation ID. Use search_paths first to discover paths.',
    inputSchema: objectSchema(
      {
        operationIds: string(
          'Operation ID of the API, for example me.CreateMessages. Use instead of path.',
        ),
        path: string('API path, for example /me/messages. Use instead of operationIds.'),
        operationType: {
          type: 'string',
          enum: ['fetch', 'create', 'update'],
          description: 'Operation type to retrieve the schema for.',
        },
        format: {
          type: 'string',
          enum: ['jsonschema', 'typescript'],
          description: 'Desired output format. Defaults to jsonschema.',
        },
        backend: string('Reserved for future use.'),
        agentId: string('Reserved for future use.'),
      },
      ['operationType'],
    ),
    annotations: inlineAnnotations(true),
  },
  {
    name: 'search_paths',
    description:
      'Searches available API paths by prefix or regular-expression filter. Use it to discover what fetch, create, update, function and action operations are available before calling get_schema.',
    inputSchema: objectSchema(
      {
        filter: string(
          'Prefix or regex pattern to match API paths, for example messages or .*calendar.*',
          { minLength: 1 },
        ),
        backend: string('Reserved for future use.'),
        agentId: string('Reserved for future use.'),
      },
      ['filter'],
    ),
    annotations: inlineAnnotations(true),
  },
];

export const DEMO_SAMPLES: Record<string, Record<string, unknown>> = {
  retrieve: {
    query: 'What changed in the Contoso launch plan this week?',
    strategy: 'grounding',
    capabilities: [{ name: 'OneDriveAndSharePoint' }, { name: 'TeamsMessages' }],
  },
  ask: {
    question: 'What should I prioritize for the Contoso launch this week?',
    timeZone: 'Europe/Stockholm',
  },
  list_agents: {},
  fetch: {
    entityUrls: ['/me/messages?$top=3&$select=subject,from,receivedDateTime'],
  },
  fetch_blob: {
    path: '/drives/demo-drive/items/demo-launch-brief/content',
    format: 'pdf',
  },
  call_function: {
    functionUrl: '/me/calendarView',
  },
  create_entity: {
    parentUrl: '/me/events',
    jsonBody:
      '{"subject":"Contoso launch checkpoint","start":"2026-12-19T09:00:00","end":"2026-12-19T09:30:00"}',
  },
  update_entity: {
    entityUrl: '/me/events/demo-event',
    jsonBody: '{"showAs":"tentative"}',
  },
  delete_entity: {
    entityUrl: '/me/events/demo-event',
  },
  do_action: {
    actionUrl: '/me/messages/demo-message/send',
  },
  get_schema: {
    path: '/me/messages',
    operationType: 'fetch',
    format: 'jsonschema',
  },
  search_paths: {
    filter: 'messages',
  },
};

export interface DemoResult {
  resultType: 'complete';
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError: boolean;
}

const text = (value: string): Array<{ type: 'text'; text: string }> => [
  { type: 'text', text: value },
];

function ok(contentText: string, structuredContent?: Record<string, unknown>): DemoResult {
  return {
    resultType: 'complete',
    content: text(contentText),
    ...(structuredContent ? { structuredContent } : {}),
    isError: false,
  };
}

function toolError(message: string): DemoResult {
  return {
    resultType: 'complete',
    content: text(message),
    isError: true,
  };
}

const DEMO_RETRIEVAL_PAYLOAD = {
  results: [
    {
      id: 'synthetic-doc-launch-plan',
      title: 'Contoso launch plan — week 49',
      url: 'https://contoso.example/sharepoint/launch-plan-week-49',
      markdown:
        '**Customer validation moved earlier.** The week 49 plan now puts enterprise customer validation before the partner webinar, with a go/no-go checkpoint on Friday. **Owner:** Priya Nair (synthetic).',
      lastModifiedDateTime: '2026-12-17T15:20:00Z',
      relevanceScore: 0.94,
      metadata: { source: 'OneDriveAndSharePoint', sensitivityLabel: 'Internal — synthetic demo' },
    },
    {
      id: 'synthetic-teams-thread',
      title: '#launch-readiness · Teams thread',
      url: 'https://contoso.example/teams/launch-readiness/thread/2048',
      markdown:
        'Two open dependencies were raised: the tenant administrator consent window for the pilot and the final review of the support hand-off checklist. No decision was recorded in the thread.',
      lastModifiedDateTime: '2026-12-16T10:05:00Z',
      relevanceScore: 0.81,
      metadata: { source: 'TeamsMessages', sensitivityLabel: 'Internal — synthetic demo' },
    },
    {
      id: 'synthetic-mail-risk',
      title: 'RE: Launch readiness risks',
      url: 'https://contoso.example/outlook/launch-readiness-risks',
      markdown:
        'The risk register was updated to show the data-migration rehearsal as the only red item. A contingency rehearsal is proposed for Thursday. This item is synthetic demo data.',
      lastModifiedDateTime: '2026-12-15T08:42:00Z',
      relevanceScore: 0.73,
      metadata: { source: 'Email', sensitivityLabel: 'Internal — synthetic demo' },
    },
  ],
  resultCount: 3,
  stoppedReason: 'completed',
  searchMetadata: { queryAltered: false, synthetic: true },
};

function retrievalResult(args: Record<string, unknown>): DemoResult {
  const query = typeof args.query === 'string' ? args.query : '';
  const payload = {
    ...DEMO_RETRIEVAL_PAYLOAD,
    searchMetadata: {
      ...DEMO_RETRIEVAL_PAYLOAD.searchMetadata,
      queryEcho: query,
      strategy: typeof args.strategy === 'string' ? args.strategy : 'grounding',
      synthetic: true,
    },
  };
  return ok('', {
    'application/vnd.ms-workiq.retrieval': payload,
  });
}

function askResult(args: Record<string, unknown>): DemoResult {
  const conversationId =
    typeof args.conversationId === 'string' && args.conversationId
      ? args.conversationId
      : `demo-conversation-${Date.now().toString(36)}`;
  const question = typeof args.question === 'string' ? args.question : '';
  const response = [
    '**Synthetic demo answer — no Microsoft 365 request was made.**',
    '',
    `For the fictional question “${question.slice(0, 180)}”, the demo fixture highlights three priorities:`,
    '',
    '1. Confirm the customer-validation checkpoint owner and time.',
    '2. Close the two open pilot dependencies: admin consent and support hand-off review.',
    '3. Keep a contingency slot for the data-migration rehearsal.',
    '',
    'Sources in this fixture are fictional. Connect a real Work IQ profile from the desktop app to ask Copilot with your own permissions.',
  ].join('\n');
  return ok(JSON.stringify({ response, conversationId }));
}

function fetchResult(args: Record<string, unknown>): DemoResult {
  const urls = Array.isArray(args.entityUrls)
    ? args.entityUrls.filter((value): value is string => typeof value === 'string')
    : [];
  const results = urls.map((url, index) => {
    if (url.includes('/me/messages')) {
      return {
        statusCode: 200,
        data: {
          '@odata.context':
            'https://graph.microsoft.com/v1.0/$metadata#users(demo)/messages(subject,from,receivedDateTime) [SYNTHETIC]',
          value: [
            {
              id: 'demo-msg-1',
              subject: 'RE: Launch readiness risks',
              receivedDateTime: '2026-12-17T09:12:00Z',
              isRead: true,
              from: {
                emailAddress: { name: 'Priya Nair (synthetic)', address: 'priya@contoso.example' },
              },
            },
            {
              id: 'demo-msg-2',
              subject: 'Pilot consent window',
              receivedDateTime: '2026-12-16T14:40:00Z',
              isRead: false,
              from: {
                emailAddress: { name: 'Jordan Lee (synthetic)', address: 'jordan@contoso.example' },
              },
            },
            {
              id: 'demo-msg-3',
              subject: 'Support hand-off checklist v3',
              receivedDateTime: '2026-12-15T08:42:00Z',
              isRead: true,
              from: {
                emailAddress: { name: 'Dana Okafor (synthetic)', address: 'dana@contoso.example' },
              },
            },
          ],
        },
      };
    }
    if (url.includes('/me/events')) {
      return {
        statusCode: 200,
        data: {
          value: [
            {
              id: 'demo-event-1',
              subject: 'Contoso launch checkpoint (synthetic)',
              start: { dateTime: '2026-12-19T09:00:00', timeZone: 'Europe/Stockholm' },
              end: { dateTime: '2026-12-19T09:30:00', timeZone: 'Europe/Stockholm' },
              location: { displayName: 'Virtual — synthetic fixture' },
            },
          ],
        },
      };
    }
    return {
      statusCode: 200,
      data: {
        note: `Synthetic demo fallback for path ${url}`,
        index,
        synthetic: true,
      },
    };
  });
  return ok(JSON.stringify({ results }), { results });
}

function schemaFor(operationType: string): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title:
      operationType === 'create'
        ? 'microsoft.graph.event'
        : 'microsoft.graph.messageCollectionResponse',
    type: 'object',
    properties: {
      value: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            subject: { type: 'string' },
            receivedDateTime: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    'x-demo': { synthetic: true, operationType },
  };
}

/**
 * Test hooks, on only in the dev server and the end-to-end build: an argument containing
 * TRIGGER_ERROR returns a synthetic 429 tool error. Release builds treat it as ordinary text.
 */
const DEMO_HOOKS = import.meta.env.DEV || import.meta.env.VITE_DEMO_HOOKS === 'true';

function buildDemoResult(name: string, args: Record<string, unknown>): DemoResult {
  const serializedArguments = JSON.stringify(args);
  if (DEMO_HOOKS && serializedArguments.toUpperCase().includes('TRIGGER_ERROR')) {
    return toolError(
      'Synthetic upstream failure (429 Too Many Requests). This is an intentional offline demo error; retry delay is unknown. Work IQ Studio did not retry automatically.',
    );
  }

  switch (name) {
    case 'retrieve':
      return retrievalResult(args);
    case 'ask':
      return askResult(args);
    case 'list_agents':
      return ok(
        JSON.stringify([
          { agentId: 'bizchat-as-gpt-scenario', name: 'Microsoft Copilot', provider: 'Microsoft' },
          {
            agentId: 'demo-launch-coach',
            name: 'Contoso launch coach (synthetic)',
            provider: 'Synthetic demo',
          },
        ]),
      );
    case 'fetch':
      return fetchResult(args);
    case 'fetch_blob':
      return ok('', {
        data: 'U3ludGhldGljIGRlbW8gYmxvYiAtIG5vdCBhIHJlYWwgUERG',
        contentType: 'application/pdf',
        name: 'Contoso-launch-brief-synthetic.pdf',
        sizeBytes: 43,
        statusCode: 200,
        synthetic: true,
      });
    case 'call_function':
      return ok('', {
        data: {
          value: [
            {
              id: 'demo-event-1',
              subject: 'Contoso launch checkpoint (synthetic)',
              start: { dateTime: '2026-12-19T09:00:00', timeZone: 'Europe/Stockholm' },
              isAllDay: false,
            },
            {
              id: 'demo-event-2',
              subject: 'Data-migration contingency rehearsal (synthetic)',
              start: { dateTime: '2026-12-18T15:00:00', timeZone: 'Europe/Stockholm' },
              isAllDay: false,
            },
          ],
        },
        statusCode: 200,
      });
    case 'create_entity':
      return ok('', {
        data: parseJsonBody(args.jsonBody, { id: 'demo-created-entity', synthetic: true }),
        statusCode: 201,
      });
    case 'update_entity':
      return ok('', {
        data: parseJsonBody(args.jsonBody, { id: 'demo-updated-entity', synthetic: true }),
        statusCode: 200,
      });
    case 'delete_entity':
      return ok('', { statusCode: 204, deleted: true, synthetic: true });
    case 'do_action':
      return ok('', {
        statusCode: 202,
        data: { accepted: true, synthetic: true },
      });
    case 'get_schema':
      return ok(
        JSON.stringify(
          schemaFor(typeof args.operationType === 'string' ? args.operationType : 'fetch'),
          null,
          2,
        ),
      );
    case 'search_paths':
      return ok('', {
        paths: [
          { path: '/me/messages', operations: ['fetch', 'create', 'update'] },
          { path: '/me/messages/{message-id}', operations: ['fetch', 'update', 'action'] },
          { path: '/me/events', operations: ['fetch', 'create'] },
          { path: '/me/calendarView', operations: ['function'] },
          { path: '/me/chats/{chat-id}/messages', operations: ['fetch', 'create'] },
          { path: '/sites/{site-id}/lists/{list-id}/items', operations: ['fetch', 'create'] },
        ],
      });
    default:
      return toolError(`Synthetic demo does not implement tool "${name}".`);
  }
}

function parseJsonBody(value: unknown, fallback: Record<string, unknown>): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...(parsed as Record<string, unknown>), synthetic: true };
      }
    } catch {
      return {
        ...fallback,
        note: 'Demo fixture used a fallback because jsonBody was not valid JSON.',
      };
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>), synthetic: true };
  }
  return fallback;
}

/** Invoke the synthetic catalog with a small artificial delay so loading and cancellation states are visible. */
export async function invokeDemoTool(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<DemoResult> {
  if (!DEMO_TOOLS.some((tool) => tool.name === name)) {
    throw new Error(`The synthetic demo catalog does not contain a tool named "${name}".`);
  }
  // TRIGGER_SLOW takes 1.5 s, so cancellation is easy to observe (see DEMO_HOOKS).
  const demoDelayMs =
    DEMO_HOOKS && JSON.stringify(args).toUpperCase().includes('TRIGGER_SLOW') ? 1500 : 180;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, demoDelayMs);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  return buildDemoResult(name, args);
}
