import { expect, test } from '@playwright/test';
import type { TraceRecord } from '../../apps/desktop/src/lib/trace';
import type { ConversationRecord } from '../../apps/desktop/src/lib/workiq';
import { expectNoAxeViolations, readLocalDocuments } from './helpers';

test('Work IQ Explorer gates ask, continues a conversation, saves history and deletes it', async ({
  page,
}) => {
  await page.goto('/#/workiq?focus=demo');
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();
  await expect(page.locator('.workiq-connection-strip')).toContainText('Offline demo workspace');
  await expect(page.locator('.workiq-mode-badge')).toContainText(
    'SYNTHETIC DEMO — NOT MICROSOFT 365',
  );
  await expect(
    page.getByRole('heading', { name: 'No turns in this conversation yet' }),
  ).toBeVisible();
  await expect(page.locator('.workiq-readonly-note')).toContainText('Read-only mode is on');

  await page.getByRole('button', { name: 'Ask Copilot', exact: true }).click();
  await expect(page.locator('.workiq-conversation .inline-error')).toContainText(
    'Read-only mode is on',
  );
  await expect(page.locator('.workiq-turn')).toHaveCount(0);

  await page.getByRole('switch', { name: 'Read-only execution mode' }).click();
  await expect(page.locator('.workiq-readonly-note')).toHaveCount(0);
  await page.getByRole('button', { name: 'Review & ask', exact: true }).click();
  await expect(page.locator('.approval-surface')).toBeVisible();
  await expect(page.locator('.approval-surface')).toContainText('ask');
  await page
    .locator('.approval-surface')
    .getByRole('button', { name: 'Approve once and run', exact: true })
    .click();

  await expect(page.locator('.workiq-turn')).toHaveCount(1);
  await expect(page.locator('.workiq-turn').first()).toContainText('What should I prioritize');
  await expect(page.locator('.workiq-answer-markdown')).toContainText(
    'Synthetic demo answer — no Microsoft 365 request was made.',
  );
  await expect(page.locator('.workiq-turn__meta')).toContainText('SYNTHETIC FIXTURE');
  await expect(page.locator('.workiq-conversation-meta')).toContainText('demo-conversation-');
  await expect(page.locator('.workiq-conversation-meta')).toContainText('1 turn');
  await expect(page.locator('.workiq-history__list')).toContainText('1 turn');
  // The closing approval dialog keeps the page hidden from assistive technology for a moment.
  await expect(page.locator('.approval-surface')).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('aria-hidden', 'true');
  await expectNoAxeViolations(page, 'Work IQ Explorer after an ask');

  const followUp = 'What are the open launch dependencies?';
  await page.getByLabel('Question for Copilot').fill(followUp);
  await page.getByRole('button', { name: 'Review & ask', exact: true }).click();
  await page
    .locator('.approval-surface')
    .getByRole('button', { name: 'Approve once and run', exact: true })
    .click();
  await expect(page.locator('.workiq-turn')).toHaveCount(2);
  await expect(page.locator('.workiq-turn').nth(1)).toContainText(followUp);
  await expect(page.locator('.workiq-conversation-meta')).toContainText('2 turns');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces)
    .map((entry) => entry.document)
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
  expect(traces).toHaveLength(2);
  expect(traces.every((trace) => trace.toolName === 'ask')).toBe(true);
  expect(traces.every((trace) => trace.policy?.approved === true)).toBe(true);
  expect(traces.every((trace) => trace.synthetic === true)).toBe(true);
  expect(traces.some((trace) => trace.response.status === 'success')).toBe(true);
  const followUpTrace = traces.find(
    (trace) => (trace.request.arguments as Record<string, unknown>).question === followUp,
  );
  expect(followUpTrace?.request.arguments).toMatchObject({
    question: followUp,
    conversationId: expect.stringMatching(/^demo-conversation-/),
  });
  expect(followUpTrace?.response.omitted).not.toBe(true);

  const storedConversations = await readLocalDocuments<ConversationRecord>(
    page,
    'workiq_conversations',
  );
  expect(Object.values(storedConversations)).toHaveLength(1);
  const saved = Object.values(storedConversations)[0]!.document;
  expect(saved.turns).toHaveLength(2);
  expect(saved.serverConversationId).toMatch(/^demo-conversation-/);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();
  await expect(page.locator('.workiq-history__list')).toContainText(saved.title);
  await page.getByRole('button', { name: /^Open conversation: / }).click();
  await expect(page.locator('.workiq-turn')).toHaveCount(2);
  await expect(page.locator('.workiq-answer-markdown').first()).toContainText(
    'Synthetic demo answer',
  );

  await page
    .getByRole('button', { name: `Delete conversation: ${saved.title}`, exact: true })
    .click();
  await expect(page.locator('.confirm-surface')).toContainText('Delete this conversation?');
  await page
    .locator('.confirm-surface')
    .getByRole('button', { name: 'Delete conversation', exact: true })
    .click();
  await expect(page.locator('.workiq-history__list')).toHaveCount(0);
  await expect(page.locator('.workiq-turn')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No turns in this conversation yet' }),
  ).toBeVisible();
  const afterDelete = await readLocalDocuments<ConversationRecord>(page, 'workiq_conversations');
  expect(Object.keys(afterDelete)).toHaveLength(0);
});

test('Work IQ Explorer retrieve presets, sources and trace are honest about synthetic data', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#/workiq?focus=demo');
  await page.getByRole('button', { name: 'Retrieve', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Retrieve grounding evidence' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All sources', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'Connectors · Copilot', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copilot', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('checkbox', { name: 'GraphConnectors', exact: true })).toBeChecked();
  await expect(page.locator('.workiq-fieldset').first()).toContainText(
    'Connector content with the Copilot strategy.',
  );

  await page.locator('.workiq-advanced summary').click();
  await page.locator('#workiq-agent-id').fill('agent-123');
  await expect(page.locator('.workiq-retrieve .inline-error')).toContainText('Do not combine');
  await expect(
    page.getByRole('button', { name: 'Retrieve grounding', exact: true }),
  ).toBeDisabled();
  await page.locator('#workiq-agent-id').fill('');
  await expect(page.getByRole('button', { name: 'Retrieve grounding', exact: true })).toBeEnabled();

  await expectNoAxeViolations(page, 'Work IQ Explorer retrieve form');
  await page.getByRole('button', { name: 'Retrieve grounding', exact: true }).click();
  await expect(page.locator('.workiq-source')).toHaveCount(3);
  await expect(page.locator('.workiq-evidence')).toContainText('3 sources');
  await expect(page.locator('.workiq-evidence')).toContainText('SYNTHETIC FIXTURES');
  const firstSource = page.locator('.workiq-source').first();
  await expect(firstSource).toContainText('Contoso launch plan — week 49');
  await expect(firstSource).toContainText('relevance score');
  await expect(firstSource).toContainText('0.94');
  await expect(firstSource).toContainText('OneDriveAndSharePoint');
  await expect(firstSource).toContainText('Customer validation moved earlier');
  await firstSource.getByRole('button', { name: 'Copy citation', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Citation copied');
  const copiedCitation = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedCitation).toContain('Contoso launch plan — week 49');
  expect(copiedCitation).toContain('https://contoso.example/sharepoint/launch-plan-week-49');
  await page.locator('.workiq-raw summary').click();
  await expect(page.getByLabel('Raw Work IQ retrieve result')).toBeVisible();
  await expect(page.getByLabel('Raw Work IQ retrieve result')).toContainText(
    'application/vnd.ms-workiq.retrieval',
  );
  await expectNoAxeViolations(page, 'Work IQ Explorer retrieve sources');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces).map((entry) => entry.document);
  expect(traces).toHaveLength(1);
  expect(traces[0]!.toolName).toBe('retrieve');
  expect(traces[0]!.synthetic).toBe(true);
  expect(traces[0]!.policy?.access).toBe('read');
  expect(traces[0]!.request.arguments).toMatchObject({
    strategy: 'copilot',
    capabilities: [{ name: 'GraphConnectors' }],
  });
  expect((traces[0]!.request.arguments as Record<string, unknown>).query).toBeTruthy();
});

test('Work IQ Explorer discovery browses paths and renders the returned schema', async ({
  page,
}) => {
  await page.goto('/#/workiq?focus=demo');
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paths & schemas' })).toBeVisible();
  await expectNoAxeViolations(page, 'Work IQ Explorer discovery empty');

  await page.getByRole('button', { name: 'Search paths', exact: true }).click();
  await expect(page.locator('.workiq-path')).toHaveCount(6);
  await expect(page.locator('.workiq-path-list')).toContainText('/me/messages');
  await expect(page.locator('.workiq-path-list')).toContainText('function');

  await page.getByRole('button', { name: /^\/me\/messages fetch/ }).click();
  await expect(page.locator('#workiq-schema-operation')).toHaveValue('fetch');
  await page.locator('#workiq-schema-operation').selectOption('create');
  await page.locator('#workiq-schema-format').selectOption('typescript');
  await page.getByRole('button', { name: 'Get schema', exact: true }).click();

  const schemaRegion = page.getByRole('region', {
    name: 'Schema response for create /me/messages',
  });
  await expect(schemaRegion).toBeVisible();
  await expect(schemaRegion).toContainText('microsoft.graph.event');
  await expect(schemaRegion).toContainText('x-demo');
  await expect(page.locator('.workiq-schema-result')).toContainText('JSON was returned');
  await expectNoAxeViolations(page, 'Work IQ Explorer discovery schema');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces)
    .map((entry) => entry.document)
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
  expect(traces.map((trace) => trace.toolName)).toEqual(['search_paths', 'get_schema']);
  expect(traces[0]!.request.arguments).toEqual({ filter: 'messages' });
  expect(traces[1]!.request.arguments).toMatchObject({
    path: '/me/messages',
    operationType: 'create',
    format: 'typescript',
  });

  await page.locator('.workiq-path').filter({ hasText: '/me/calendarView' }).click();
  await expect(page.locator('#workiq-schema-operation')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Get schema', exact: true })).toBeDisabled();
  await expect(page.locator('.workiq-schema-panel')).toContainText(
    'Some operations are not accepted',
  );
  await expect(page.locator('.workiq-schema-result')).toHaveCount(0);
});

test('Work IQ Explorer live path reuses MCP transport and carries the returned conversationId', async ({
  page,
}) => {
  // Create a Work IQ profile in the browser preview first; profile metadata lives in localStorage.
  await page.goto('/#/connections');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await page.locator('#profile-name').fill('Synthetic Work IQ Explorer profile');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('22222222-2222-2222-2222-222222222222');
  await page.getByRole('checkbox', { name: /Work IQ Read/ }).check();
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Synthetic Work IQ Explorer profile' }),
  ).toBeVisible();

  await page.addInitScript(() => {
    const internals = window as any;
    internals.__mockExplorerCalls = { connect: [], tools: [] };
    internals.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: any) => {
        if (cmd === 'documents_list') return [];
        if (cmd === 'documents_quarantined') return 0;
        if (cmd === 'documents_put') {
          return {
            collection: args.collection,
            id: args.id,
            document: args.document,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
        }
        if (cmd === 'documents_prune') return 0;
        if (cmd === 'documents_delete' || cmd === 'documents_clear') return 0;
        if (cmd === 'policy_get_read_only') return true;
        if (cmd === 'policy_set_read_only') return args.enabled;
        if (cmd === 'mcp_http_connect') {
          internals.__mockExplorerCalls.connect.push(args.request);
          const tool = (name: string, description: string) => ({
            name,
            description,
            inputSchema: { type: 'object', properties: {} },
          });
          return {
            sessionId: 'explorer-session',
            transport: 'http',
            protocolVersion: '2026-07-28',
            era: 'modern',
            server: { name: 'mock-explorer', title: 'Mock Work IQ Explorer' },
            capabilities: { tools: {} },
            instructions: 'Synthetic Explorer live-path fixture.',
            tools: [
              tool('ask', 'Ask Copilot'),
              tool('retrieve', 'Retrieve grounding'),
              tool('search_paths', 'Search paths'),
              tool('get_schema', 'Get schema'),
            ],
            warnings: [],
            connectedAt: new Date().toISOString(),
          };
        }
        if (cmd === 'mcp_call_tool') {
          const request = args.request;
          internals.__mockExplorerCalls.tools.push(request);
          if (request.name === 'ask') {
            const conversationId =
              typeof request.arguments.conversationId === 'string' &&
              request.arguments.conversationId
                ? request.arguments.conversationId
                : 'live-conversation-1';
            return {
              requestId: request.requestId,
              durationMs: 11,
              isError: false,
              result: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      response:
                        'Mock live answer from the desktop boundary — not Microsoft 365 data.',
                      conversationId,
                    }),
                  },
                ],
              },
            };
          }
          if (request.name === 'retrieve') {
            return {
              requestId: request.requestId,
              durationMs: 9,
              isError: false,
              result: {
                content: [{ type: 'text', text: 'Mock live retrieve' }],
                structuredContent: {
                  'application/vnd.ms-workiq.retrieval': {
                    results: [
                      {
                        id: 'live-hit',
                        title: 'Mock live source',
                        url: 'https://contoso.example/live-source',
                        markdown: 'Synthetic response from the mocked desktop IPC boundary.',
                        relevanceScore: 0.67,
                        metadata: { source: 'Email' },
                      },
                    ],
                  },
                },
              },
            };
          }
          throw new Error(`Unexpected mock tool: ${request.name}`);
        }
        if (cmd === 'mcp_disconnect') return true;
        throw new Error(`Unexpected command in mock desktop runtime: ${cmd}`);
      },
    };
  });

  await page.goto('/?mockDesktop=1#/workiq?focus=demo');
  await expect(page.getByRole('heading', { name: 'Work IQ Explorer', level: 1 })).toBeVisible();
  await expect(page.locator('.workiq-mode-badge')).toContainText('SYNTHETIC DEMO');
  await page.getByRole('button', { name: 'Connection…', exact: true }).click();
  await expect(page.locator('.connection-surface')).toBeVisible();
  await page.getByRole('button', { name: /Remote MCP/ }).click();
  await expect(page.locator('#mcp-endpoint')).toBeVisible();
  await page
    .locator('#mcp-auth-profile')
    .selectOption({ label: 'Synthetic Work IQ Explorer profile' });
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.locator('.workiq-mode-badge')).toContainText('LIVE MCP CONNECTION');
  await expect(page.locator('.workiq-connection-strip')).toContainText('Mock Work IQ Explorer');

  await page.getByRole('switch', { name: 'Read-only execution mode' }).click();
  await page.getByRole('button', { name: 'Review & ask', exact: true }).click();
  await expect(page.locator('.approval-surface')).toContainText('system dialog');
  await page
    .locator('.approval-surface')
    .getByRole('button', { name: 'Approve once and run', exact: true })
    .click();
  await expect(page.locator('.workiq-turn')).toHaveCount(1);
  await expect(page.locator('.workiq-turn')).toContainText(
    'Mock live answer from the desktop boundary',
  );
  await expect(page.locator('.workiq-turn__meta')).not.toContainText('SYNTHETIC FIXTURE');
  await expect(page.locator('.workiq-conversation-meta')).toContainText('live-conversation-1');

  await page.getByLabel('Question for Copilot').fill('And the follow-up?');
  await page.getByRole('button', { name: 'Review & ask', exact: true }).click();
  await page
    .locator('.approval-surface')
    .getByRole('button', { name: 'Approve once and run', exact: true })
    .click();
  await expect(page.locator('.workiq-turn')).toHaveCount(2);

  const calls = await page.evaluate(() => (window as any).__mockExplorerCalls);
  expect(calls.connect).toHaveLength(1);
  expect(calls.connect[0].endpoint).toContain('workiq.svc.cloud.microsoft');
  expect(calls.connect[0].requiredScopes).toContain('WorkIQ.Read');
  expect(calls.connect[0].auth.scopes.some((scope: string) => scope.endsWith('/WorkIQ.Read'))).toBe(
    true,
  );
  expect(JSON.stringify(calls.connect[0])).not.toMatch(/accessToken|refreshToken/i);
  const asks = calls.tools.filter((call: any) => call.name === 'ask');
  expect(asks).toHaveLength(2);
  expect(asks[0].arguments).not.toHaveProperty('conversationId');
  expect(asks[1].arguments).toEqual({
    question: 'And the follow-up?',
    conversationId: 'live-conversation-1',
  });
  expect(asks.every((call: any) => call.sessionId === 'explorer-session')).toBe(true);

  await page.getByRole('button', { name: 'Retrieve', exact: true }).click();
  await page.getByRole('button', { name: 'Retrieve grounding', exact: true }).click();
  await expect(page.locator('.workiq-source')).toHaveCount(1);
  await expect(page.locator('.workiq-source')).toContainText('Mock live source');
  await expect(page.locator('.workiq-evidence')).toContainText('LIVE MCP');
  await expect(page.locator('.workiq-evidence')).not.toContainText('SYNTHETIC');
});
