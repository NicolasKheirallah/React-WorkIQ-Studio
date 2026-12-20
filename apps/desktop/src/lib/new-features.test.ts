import { describe, expect, it } from 'vitest';
import {
  buildAskArguments,
  buildRetrieveArguments,
  DEFAULT_ASK_DRAFT,
  DEFAULT_RETRIEVE_DRAFT,
  extractAgentList,
  SYNTHETIC_TRANSCRIPT_SEGMENTS,
  WORKIQ_LIMIT_HINTS,
  WORKIQ_PATH_PRESETS,
} from './workiq';
import {
  extractBlobResult,
  extractMcpAppResource,
  extractResourceLinks,
  extractRetrievalResults,
} from './mcp-result';
import {
  buildSearchPayload,
  DEFAULT_SEARCH_DRAFT,
  parseCopilotSearchResult,
  runSyntheticCopilotSearch,
  searchDraftProblem,
} from './copilot-search';
import {
  DEFAULT_RETRIEVAL_DRAFT,
  retrievalDraftProblem,
  retrievalPayload,
  runSyntheticRetrieval,
} from './retrieval';
import { buildChatTurnBody, DEFAULT_CHAT_DRAFT, parseInlineEntityTags } from './chat';
import {
  buildWorkIqRestTurnBody,
  DEFAULT_WORKIQ_REST_DRAFT,
  workIqRestDraftProblem,
} from './workiq-rest';
import { buildA2aCall, readA2aEvent } from './a2a';
import { canonicalizeJson, readAgentCard, verifyAgentCardSignature } from './agent-card';
import {
  buildGraphSdkSnippet,
  COPILOT_GRAPH_PRESETS,
  demoGraph,
  permissionHint,
} from './graph-explorer';
import { activeResource, IQ_ENDPOINT_PRESETS, SCOPE } from './scopes';
import { explainError } from './explain-error';
import {
  parseElicitation,
  readCacheHints,
  readCompletions,
  readResourceTemplates,
} from './mcp-server';
import { parseInsufficientScopeChallenge } from './oauth-discovery';

describe('Work IQ Explorer & MCP result enhancements', () => {
  it('includes agentId and fileUrls on ask arguments', () => {
    const args = buildAskArguments({
      ...DEFAULT_ASK_DRAFT,
      question: 'Summarize Q4',
      agentId: 'agent-123',
      fileUrlsText: 'https://contoso.sharepoint.com/sites/Launch/plan.docx\n',
    });
    expect(args).toEqual({
      question: 'Summarize Q4',
      agentId: 'agent-123',
      fileUrls: ['https://contoso.sharepoint.com/sites/Launch/plan.docx'],
    });
  });

  it('builds scoped retrieve arguments for SharePoint, Email, and Connectors', () => {
    const args = buildRetrieveArguments({
      ...DEFAULT_RETRIEVE_DRAFT,
      query: 'launch',
      capabilities: ['OneDriveAndSharePoint', 'Email', 'GraphConnectors'],
      itemsByUrlText: 'https://contoso.sharepoint.com/sites/Launch',
      itemsBySharepointIdsText: 'site1,web1,list1,item1',
      sharedMailbox: 'support@contoso.com',
      connectionIdsText: 'jira, servicenow',
      additionalSearchTerms: 'priority:P1',
    });
    const caps = args.capabilities as Array<Record<string, unknown>>;
    expect(caps[0]).toMatchObject({
      name: 'OneDriveAndSharePoint',
      items_by_url: [{ url: 'https://contoso.sharepoint.com/sites/Launch' }],
      items_by_sharepoint_ids: [
        { site_id: 'site1', web_id: 'web1', list_id: 'list1', unique_id: 'item1' },
      ],
    });
    expect(caps[1]).toMatchObject({ name: 'Email', shared_mailbox: 'support@contoso.com' });
    expect(caps[2]).toMatchObject({
      name: 'GraphConnectors',
      connections: [{ connection_id: 'jira' }, { connection_id: 'servicenow' }],
      additional_search_terms: 'priority:P1',
    });
  });

  it('parses list_agents output and exposes workload presets and transcript fixtures', () => {
    const agents = extractAgentList({
      content: [
        {
          type: 'text',
          text: JSON.stringify([{ agentId: 'a1', name: 'Launch Bot', provider: 'Contoso' }]),
        },
      ],
    });
    expect(agents).toEqual([{ agentId: 'a1', name: 'Launch Bot', provider: 'Contoso' }]);
    expect(WORKIQ_PATH_PRESETS.some((p) => p.prefix === '/sharepoint/')).toBe(true);
    expect(SYNTHETIC_TRANSCRIPT_SEGMENTS.length).toBeGreaterThan(0);
    expect(WORKIQ_LIMIT_HINTS.length).toBeGreaterThan(0);
  });

  it('extracts sensitivityLabel.displayName, entityUrl, fetch_blob, resource_link, and MCP App ui://', () => {
    const retrieved = extractRetrievalResults({
      structuredContent: {
        'application/vnd.ms-workiq.retrieval': {
          results: [
            {
              title: 'Launch Plan',
              webUrl: 'https://contoso.sharepoint.com/sites/Launch/plan.docx',
              entityUrl: '/drives/d1/items/i1',
              entityType: 'driveItem',
              sensitivityLabel: { displayName: 'Confidential' },
              contentProtection: 'encrypted',
              markdown: 'Plan text',
            },
          ],
        },
      },
    });
    expect(retrieved?.[0]).toMatchObject({
      sensitivityLabelDisplayName: 'Confidential',
      entityUrl: '/drives/d1/items/i1',
      entityType: 'driveItem',
      contentProtection: 'encrypted',
    });

    const blob = extractBlobResult({
      structuredContent: {
        base64Content: btoa('hello'),
        contentType: 'text/plain',
        blobName: 'note.txt',
      },
    });
    expect(blob).toMatchObject({ contentType: 'text/plain', blobName: 'note.txt', sizeBytes: 5 });

    const links = extractResourceLinks({
      content: [{ type: 'resource_link', uri: 'workiq://doc/1', title: 'Spec' }],
    });
    expect(links).toEqual([{ uri: 'workiq://doc/1', title: 'Spec' }]);

    const app = extractMcpAppResource({
      content: [{ type: 'resource', resource: { uri: 'ui://dashboard', text: '<h1>Hi</h1>' } }],
    });
    expect(app).toEqual({ uri: 'ui://dashboard', html: '<h1>Hi</h1>' });
  });
});

describe('Copilot Search API & SharePoint Embedded Retrieval', () => {
  it('validates and runs synthetic Copilot Search API', async () => {
    expect(searchDraftProblem({ ...DEFAULT_SEARCH_DRAFT, pageSize: '101' })).toContain('100');
    const body = buildSearchPayload({
      ...DEFAULT_SEARCH_DRAFT,
      filterExpression: 'path:"https://contoso-my.sharepoint.com/personal/a"',
    });
    expect(body).toMatchObject({
      query: DEFAULT_SEARCH_DRAFT.query,
      pageSize: 25,
      dataSources: {
        oneDrive: { filterExpression: 'path:"https://contoso-my.sharepoint.com/personal/a"' },
      },
    });
    const res = await runSyntheticCopilotSearch(DEFAULT_SEARCH_DRAFT);
    const parsed = parseCopilotSearchResult(res.result);
    expect(parsed.totalCount).toBe(2);
    expect(parsed.hits.length).toBe(2);
  });

  it('requires containerTypeId for sharePointEmbedded and runs synthetic retrieval', async () => {
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        dataSource: 'sharePointEmbedded',
        containerTypeId: '',
      }),
    ).toContain('containerTypeId');
    const draft = {
      ...DEFAULT_RETRIEVAL_DRAFT,
      dataSource: 'sharePointEmbedded' as const,
      containerTypeId: 'ct-1234',
    };
    expect(retrievalPayload(draft).containerTypeId).toBe('ct-1234');
    const res = await runSyntheticRetrieval(draft);
    expect((res.result.retrievalHits as unknown[]).length).toBe(1);
  });
});

describe('Chat, REST, A2A 1.0, Graph Explorer, Multi-IQ & MCP 2026-07-28', () => {
  it('supports additionalContext on Graph Chat, geo + description on REST, and inline entity tags', () => {
    const graphBody = buildChatTurnBody({
      ...DEFAULT_CHAT_DRAFT,
      message: 'Hi',
      timeZone: 'UTC',
      additionalContextText: 'Fact A',
    });
    expect(graphBody.additionalContext).toEqual([{ text: 'Fact A' }]);

    const restBody = buildWorkIqRestTurnBody({
      ...DEFAULT_WORKIQ_REST_DRAFT,
      message: 'Hi',
      timeZone: 'Europe/Stockholm',
      additionalContextText: 'Project X | Active launch',
      latitude: '59.33',
      longitude: '18.06',
      countryOrRegion: 'SE',
    });
    expect(restBody.locationHint).toEqual({
      timeZone: 'Europe/Stockholm',
      latitude: 59.33,
      longitude: 18.06,
      countryOrRegion: 'SE',
    });
    expect(restBody.additionalContext).toEqual([
      { text: 'Project X', description: 'Active launch' },
    ]);
    expect(
      workIqRestDraftProblem({
        ...DEFAULT_WORKIQ_REST_DRAFT,
        message: 'Hi',
        timeZone: 'UTC',
        latitude: '95',
      }),
    ).toContain('latitude');

    const tokens = parseInlineEntityTags('Met <Person>Alex</Person> about <File>Plan.docx</File>');
    expect(tokens.filter((t) => t.kind !== 'text')).toEqual([
      { kind: 'Person', value: 'Alex' },
      { kind: 'File', value: 'Plan.docx' },
    ]);
  });

  it('supports A2A 1.0 SubscribeToTask, ListTasks, GetExtendedAgentCard, rich parts, and JWS canonicalization', async () => {
    expect(buildA2aCall('1.0', 'subscribe', { taskId: 't1' })).toEqual({
      method: 'SubscribeToTask',
      params: { id: 't1' },
    });
    expect(buildA2aCall('1.0', 'list', { contextId: 'c1', historyLength: 5 })).toEqual({
      method: 'ListTasks',
      params: { contextId: 'c1', historyLength: 5 },
    });
    expect(buildA2aCall('1.0', 'extendedCard', {})).toEqual({
      method: 'GetExtendedAgentCard',
      params: {},
    });

    const ev = readA2aEvent({
      result: {
        artifactUpdate: {
          taskId: 't1',
          artifact: {
            parts: [
              { text: 'Done' },
              { mediaType: 'application/json', data: { ok: true } },
              { url: 'https://contoso.example/report.pdf', name: 'Report' },
            ],
          },
        },
      },
    });
    expect(ev.parts?.length).toBe(2);
    expect(canonicalizeJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    const card = readAgentCard(
      JSON.stringify({
        name: 'Test Agent',
        supportedInterfaces: [
          {
            url: 'https://workiq.svc.cloud.microsoft/a2a/',
            protocolBinding: 'JSONRPC',
            protocolVersion: '1.0',
          },
        ],
        supportsAuthenticatedExtendedCard: true,
      }),
    );
    expect(card.supportsAuthenticatedExtendedCard).toBe(true);
    const verify = await verifyAgentCardSignature(JSON.stringify({ name: 'Test' }), '{}');
    expect(verify.valid).toBe(false);
  });

  it('provides Graph Copilot presets, permission hints, SDK snippets, Multi-IQ scopes, and MCP 2026-07-28 parsers', () => {
    expect(COPILOT_GRAPH_PRESETS.length).toBeGreaterThanOrEqual(7);
    expect(permissionHint('GET', '/v1.0/copilot/users/me/onlineMeetings/1/aiInsights')).toContain(
      'OnlineMeetingAiInsight.Read.All',
    );
    expect(demoGraph('GET', '/v1.0/external/connections/contosoJira/schema').status).toBe(200);
    expect(buildGraphSdkSnippet('typescript', 'GET', '/v1.0/me', '')).toContain('graphClient');

    expect(activeResource([SCOPE.fabricDefault])).toBe('fabriciq');
    expect(activeResource([SCOPE.foundryDefault])).toBe('foundryiq');
    expect(IQ_ENDPOINT_PRESETS.some((p) => p.id === 'fabriciq-mcp')).toBe(true);

    expect(explainError('EnableWorkIQTranscriptAccess missing')[0]?.code).toBe('transcript-access');
    expect(explainError('403 insufficient_scope')[0]?.code).toBe('step-up-scope');

    const urlElicit = parseElicitation({
      inputRequests: {
        auth1: {
          method: 'elicitation/create',
          params: { mode: 'url', message: 'Sign in', url: 'https://contoso.example/auth' },
        },
      },
    });
    expect(urlElicit?.questions[0]).toMatchObject({
      mode: 'url',
      url: 'https://contoso.example/auth',
    });
    expect(
      readResourceTemplates({ resourceTemplates: [{ uriTemplate: 'doc://{id}', name: 'Doc' }] })
        .length,
    ).toBe(1);
    expect(readCompletions({ completion: { values: ['a', 'b'] } })).toEqual(['a', 'b']);
    expect(readCacheHints({ _meta: { ttlMs: 5000, cacheScope: 'user' } })).toEqual({
      ttlMs: 5000,
      cacheScope: 'user',
    });
    expect(
      parseInsufficientScopeChallenge(
        'Bearer error="insufficient_scope", scope="WorkIQ.Act WorkIQ.Read"',
      ),
    ).toEqual({
      error: 'insufficient_scope',
      scopes: ['WorkIQ.Act', 'WorkIQ.Read'],
    });
  });
});
