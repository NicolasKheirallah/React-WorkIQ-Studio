import { expect, test } from '@playwright/test';
import type { TraceRecord } from '../../apps/desktop/src/lib/trace';
import { expectNoAxeViolations, readLocalDocuments } from './helpers';

test('Work IQ REST demo creates a conversation, sends context and records rest traces', async ({
  page,
}) => {
  await page.goto('/#/workiq-rest');
  await expect(page.getByRole('heading', { name: 'Work IQ REST Chat', level: 1 })).toBeVisible();
  await expect(page.locator('.chat-preview-warning')).toContainText('Text-only REST chat');
  await expect(page.getByRole('button', { name: 'Synthetic demo', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Production /rest', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Live Work IQ (desktop)', exact: true }),
  ).toBeDisabled();
  await expect(page.locator('.chat-conversation-chip')).toContainText('not created yet');

  await page.locator('#workiq-rest-timezone').fill('Not/AZone');
  await page.locator('#workiq-rest-message').fill('What changed this week?');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-error')).toContainText('not a recognised IANA time zone');
  await expect(page.locator('.chat-turn')).toHaveCount(0);

  await page.locator('#workiq-rest-timezone').fill('Europe/Stockholm');
  await page.locator('#workiq-rest-context').fill('First synthetic fact.\nSecond fact.');
  await page
    .locator('#workiq-rest-files')
    .fill('https://contoso.sharepoint.com/sites/launch/plan.docx');
  await page.getByRole('checkbox', { name: 'Web grounding for this turn' }).uncheck();
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response__text').first()).toContainText('Synthetic demo answer');
  await expect(page.locator('.chat-synthetic')).toHaveText('SYNTHETIC FIXTURE');
  await expect(page.locator('.chat-conversation-chip')).toContainText(/demo-rest[_-]/);
  await expect(page.locator('.chat-conversation-chip')).toContainText('1 server turn');
  await expect(page.locator('.chat-attributions').first()).toContainText(
    'Contoso launch plan — synthetic demo',
  );
  await expect(page.locator('#workiq-rest-message')).toHaveValue('');
  await expectNoAxeViolations(page, 'Work IQ REST synthetic answer');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces).map((entry) => entry.document);
  expect(traces).toHaveLength(2);
  expect(traces.every((trace) => trace.protocol === 'rest' && trace.surface === 'rest')).toBe(true);
  expect(traces.every((trace) => trace.synthetic === true)).toBe(true);
  expect(traces.filter((trace) => trace.operation === 'POST /rest/conversations')).toHaveLength(1);
  const turnTrace = traces.find((trace) => trace.operation.endsWith('/chat'))!;
  expect(turnTrace.operation).toBe('POST /rest/conversations/{conversationId}/chat');
  expect(turnTrace.request.arguments).toMatchObject({
    message: { text: 'What changed this week?' },
    locationHint: { timeZone: 'Europe/Stockholm' },
    contextualResources: {
      files: [{ uri: 'https://contoso.sharepoint.com/sites/launch/plan.docx' }],
      webContext: { isWebEnabled: false },
    },
    additionalContext: [{ text: 'First synthetic fact.' }, { text: 'Second fact.' }],
  });

  await page.getByRole('button', { name: 'Beta /rest/beta (preview)', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Beta /rest/beta (preview)', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.chat-turn')).toHaveCount(0);
  await expect(page.locator('.chat-conversation-chip')).toContainText('not created yet');
  await page.locator('#workiq-rest-message').fill('Beta-path question');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-conversation-chip')).toContainText(/demo-rest[_-]/);

  const afterBeta = Object.values(await readLocalDocuments<TraceRecord>(page, 'traces')).map(
    (entry) => entry.document,
  );
  expect(afterBeta).toHaveLength(4);
  expect(afterBeta.some((trace) => trace.operation === 'POST /rest/beta/conversations')).toBe(true);
  expect(
    afterBeta.some(
      (trace) => trace.operation === 'POST /rest/beta/conversations/{conversationId}/chat',
    ),
  ).toBe(true);
});

test('Work IQ REST demo streaming reports snapshots and beta chatOverStream', async ({ page }) => {
  await page.goto('/#/workiq-rest');
  await page.getByRole('button', { name: 'Beta /rest/beta (preview)', exact: true }).click();
  await page.locator('#workiq-rest-message').fill('Stream a REST answer');
  await page.getByRole('checkbox', { name: 'Stream with chatOverStream (SSE snapshots)' }).check();
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response-heading')).toContainText('SSE · 2 snapshots');
  await page.locator('.chat-snapshots summary').click();
  await expect(page.locator('.chat-snapshots li')).toHaveCount(2);
  await expect(page.locator('.chat-snapshots')).toContainText('not token deltas');
  await page.locator('.chat-raw summary').click();
  await expect(page.getByLabel('Raw Work IQ REST response for turn 1').first()).toBeVisible();
  await expectNoAxeViolations(page, 'Work IQ REST SSE demo');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces).map((entry) => entry.document);
  const streamTrace = traces.find((trace) => trace.operation.endsWith('/chatOverStream'));
  expect(streamTrace?.operation).toBe(
    'POST /rest/beta/conversations/{conversationId}/chatOverStream',
  );
  expect(Array.isArray(streamTrace!.response.result)).toBe(true);
  expect((streamTrace!.response.result as unknown[]).length).toBe(2);
  expect(traces[0]!.operation).toBe('POST /rest/beta/conversations');
});

test('Work IQ REST live path requires WorkIQAgent.Ask and calls the production and beta paths', async ({
  page,
}) => {
  await page.goto('/#/connections');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await page.locator('#profile-name').fill('Synthetic Work IQ REST profile');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('55555555-5555-5555-5555-555555555555');
  await page.getByRole('checkbox', { name: /Work IQ Ask/ }).check();
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Synthetic Work IQ REST profile' })).toBeVisible();

  await page.addInitScript(() => {
    const internals = window as any;
    internals.__mockRestCalls = [];
    const history: unknown[] = [];
    let turnCount = 0;
    const conversationIdFor = (version: string) =>
      version === 'beta' ? 'rest-live-beta-1' : 'rest-live-1';
    const callbacks: Array<(message: unknown) => void> = [];
    internals.__TAURI_INTERNALS__ = {
      // What `Channel` needs to receive messages while a command is still running.
      transformCallback: (callback: (message: unknown) => void) => callbacks.push(callback) - 1,
      unregisterCallback: () => undefined,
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
        if (cmd === 'workiq_rest_create') {
          const request = args.request;
          internals.__mockRestCalls.push({ cmd, request });
          turnCount = 0;
          history.length = 0;
          return {
            result: {
              id: conversationIdFor(request.version),
              displayName: 'Mock live Work IQ REST',
              state: 'active',
              turnCount: 0,
              createdDateTime: new Date().toISOString(),
              messages: [],
            },
            durationMs: 14,
            status: 201,
            requestId: 'rest-create-1',
          };
        }
        if (cmd === 'workiq_rest_turn' || cmd === 'workiq_rest_turn_stream') {
          const request = args.request;
          internals.__mockRestCalls.push({ cmd, request });
          turnCount += 1;
          const now = new Date().toISOString();
          history.push(
            { id: `user-${turnCount}`, text: request.message, createdDateTime: now },
            {
              id: `response-${turnCount}`,
              '@odata.type': '#microsoft.graph.copilotConversationResponseMessage',
              text: `${cmd === 'workiq_rest_turn_stream' ? 'Mock REST streamed' : 'Mock REST sync'} response for turn ${turnCount}.`,
              createdDateTime: now,
              adaptiveCards: [],
              sensitivityLabel: { displayName: 'Internal — mock' },
              attributions: [
                {
                  attributionType: 'citation',
                  attributionSource: 'grounding',
                  providerDisplayName: 'Mock Work IQ source',
                  seeMoreWebUrl: 'https://contoso.example/rest-source',
                },
              ],
            },
          );
          const conversation = {
            id: conversationIdFor(request.version),
            displayName: 'Mock live Work IQ REST',
            state: 'active',
            turnCount,
            createdDateTime: now,
            messages: [...history],
          };
          if (cmd === 'workiq_rest_turn_stream') {
            callbacks[args.onEvent.id]?.({
              index: 0,
              message: { ...conversation, messages: [{ text: 'Partly arrived' }] },
            });
            await new Promise((resolve) => setTimeout(resolve, 1500));
            return {
              snapshots: [{ ...conversation, messages: [] }, conversation],
              eventCount: 2,
              durationMs: 33,
              status: 200,
              requestId: 'rest-stream-1',
            };
          }
          return {
            result: conversation,
            durationMs: 24,
            status: 200,
            requestId: 'rest-turn-1',
          };
        }
        throw new Error(`Unexpected command in mock desktop runtime: ${cmd}`);
      },
    };
  });

  await page.goto('/?mockDesktop=1#/workiq-rest');
  await expect(page.getByRole('heading', { name: 'Work IQ REST Chat', level: 1 })).toBeVisible();
  const liveMode = page.getByRole('button', { name: 'Live Work IQ (desktop)', exact: true });
  await expect(liveMode).toBeEnabled();
  await liveMode.click();
  await expect(page.locator('#workiq-rest-profile')).toHaveValue(/profile_/);
  await expect(page.locator('.chat-live-settings')).toContainText(
    'This profile has delegated WorkIQAgent.Ask configured.',
  );

  await page.locator('#workiq-rest-message').fill('Live REST sync question');
  await page.locator('#workiq-rest-context').fill('Mock additional fact.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response__text').first()).toContainText(
    'Mock REST sync response for turn 1',
  );
  await expect(page.locator('.chat-conversation-chip')).toContainText('rest-live-1');
  await expect(page.locator('.chat-synthetic')).toHaveCount(0);
  await expect(page.locator('.chat-attributions')).toContainText('Mock Work IQ source');

  await page.getByRole('button', { name: 'Beta /rest/beta (preview)', exact: true }).click();
  await expect(page.locator('.chat-conversation-chip')).toContainText('not created yet');
  await page.getByRole('checkbox', { name: 'Stream with chatOverStream (SSE snapshots)' }).check();
  await page.locator('#workiq-rest-message').fill('Live REST beta stream question');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  // Shown while the reply is still arriving, and gone once it is complete.
  await expect(page.getByText('Partly arrived')).toBeVisible();
  await expect(page.getByText('Partly arrived')).toHaveCount(0);
  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response__text').first()).toContainText(
    'Mock REST streamed response for turn 1',
  );
  await expect(page.locator('.chat-conversation-chip')).toContainText('rest-live-beta-1');
  await expect(page.locator('.chat-turn').first()).toContainText('SSE · 2 snapshots');
  await expectNoAxeViolations(page, 'Work IQ REST live answer');

  const calls = await page.evaluate(() => (window as any).__mockRestCalls);
  expect(calls.map((call: any) => call.cmd)).toEqual([
    'workiq_rest_create',
    'workiq_rest_turn',
    'workiq_rest_create',
    'workiq_rest_turn_stream',
  ]);
  expect(calls[0].request.version).toBe('production');
  expect(calls[1].request.version).toBe('production');
  expect(calls[1].request.conversationId).toBe('rest-live-1');
  expect(calls[1].request).toMatchObject({
    message: 'Live REST sync question',
    timeZone: 'Europe/Stockholm',
    webEnabled: true,
    additionalContext: ['Mock additional fact.'],
  });
  expect(calls[2].request.version).toBe('beta');
  expect(calls[3].request.version).toBe('beta');
  expect(calls[3].request.conversationId).toBe('rest-live-beta-1');
  expect(calls[3].request.message).toBe('Live REST beta stream question');
  const authScopes: string[] = calls[0].request.auth.scopes;
  expect(authScopes.some((scope) => scope.endsWith('/WorkIQAgent.Ask'))).toBe(true);
  expect(JSON.stringify(calls)).not.toMatch(/accessToken|refreshToken/i);
});
