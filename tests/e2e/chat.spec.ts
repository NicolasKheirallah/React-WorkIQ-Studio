import { expect, test } from '@playwright/test';
import type { TraceRecord } from '../../apps/desktop/src/lib/trace';
import { expectNoAxeViolations, readLocalDocuments } from './helpers';

test('Copilot Chat demo creates a multi-turn conversation and records chat traces', async ({
  page,
}) => {
  await page.goto('/#/chat');
  await expect(page.getByRole('heading', { name: 'Copilot Chat', level: 1 })).toBeVisible();
  await expect(page.locator('.chat-preview-warning')).toContainText('Preview only');
  await expect(page.locator('.chat-preview-flag')).toContainText('Graph beta preview');
  await expect(page.getByRole('button', { name: 'Synthetic demo', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Live Graph (desktop)', exact: true }),
  ).toBeDisabled();
  await expect(page.locator('.chat-conversation-chip')).toContainText('not created yet');

  await page.locator('#chat-timezone').fill('Not/AZone');
  await page.locator('#chat-message').fill('What changed this week?');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-error')).toContainText('not a recognised IANA time zone');
  await expect(page.locator('.chat-turn')).toHaveCount(0);

  await page.locator('#chat-timezone').fill('Europe/Stockholm');
  await page.locator('#chat-files').fill('http://contoso.example/a.docx');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-error')).toContainText('must be an https');
  await expect(page.locator('.chat-turn')).toHaveCount(0);

  await page.locator('#chat-files').fill('');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response__text').first()).toContainText('Synthetic demo answer');
  await expect(page.locator('.chat-synthetic')).toHaveText('SYNTHETIC FIXTURE');
  await expect(page.locator('.chat-conversation-chip')).toContainText(/demo-chat[_-]/);
  await expect(page.locator('.chat-conversation-chip')).toContainText('1 server turn');
  await expect(page.locator('.chat-attributions').first()).toContainText(
    'Contoso launch plan — synthetic demo',
  );
  await expect(page.locator('.chat-response__meta').first()).toContainText(
    'Internal — synthetic demo',
  );
  await expect(page.locator('.chat-attributions li')).toHaveCount(2);
  await expect(page.locator('#chat-message')).toHaveValue('');
  await expectNoAxeViolations(page, 'Copilot Chat synthetic answer');

  await page.locator('#chat-message').fill('And the follow-up?');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(2);
  await expect(page.locator('.chat-conversation-chip')).toContainText('2 server turns');
  await expect(page.locator('.chat-turn').nth(1).locator('.chat-response__text')).toContainText(
    'And the follow-up?',
  );

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces).map((entry) => entry.document);
  expect(traces).toHaveLength(3);
  expect(
    traces.filter((trace) => trace.operation === 'POST /beta/copilot/conversations'),
  ).toHaveLength(1);
  const turnTraces = traces.filter((trace) => trace.operation.endsWith('/chat'));
  expect(turnTraces).toHaveLength(2);
  expect(traces.every((trace) => trace.protocol === 'chat' && trace.surface === 'chat')).toBe(true);
  expect(traces.every((trace) => trace.synthetic === true)).toBe(true);
  expect(traces.every((trace) => trace.response.ok === true)).toBe(true);
  const firstTurnTrace = turnTraces.find(
    (trace) =>
      (trace.request.arguments as Record<string, unknown>).message !== undefined &&
      ((trace.request.arguments as Record<string, unknown>).message as Record<string, unknown>)
        .text === 'What changed this week?',
  );
  expect(firstTurnTrace?.request.arguments).toMatchObject({
    locationHint: { timeZone: 'Europe/Stockholm' },
    contextualResources: { webContext: { isWebEnabled: true } },
  });
  expect(JSON.stringify(firstTurnTrace?.request.arguments)).not.toContain('auth');

  await page.getByRole('button', { name: 'New conversation', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(0);
  await expect(page.locator('.chat-conversation-chip')).toContainText('not created yet');
});

test('Copilot Chat demo streaming shows conversation snapshots rather than token deltas', async ({
  page,
}) => {
  await page.goto('/#/chat');
  await page.locator('#chat-message').fill('Stream me a synthetic answer');
  await page.getByRole('checkbox', { name: 'Stream with chatOverStream (SSE snapshots)' }).check();
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response-heading')).toContainText('SSE · 2 snapshots');
  await expect(page.locator('.chat-snapshots summary')).toHaveText('SSE snapshots (2)');
  await page.locator('.chat-snapshots summary').click();
  await expect(page.locator('.chat-snapshots li')).toHaveCount(2);
  await expect(page.locator('.chat-snapshots')).toContainText(
    'Snapshot 1: active · 1 · 0 messages',
  );
  await expect(page.locator('.chat-snapshots')).toContainText(
    'Snapshot 2: active · 1 · 2 messages',
  );
  await expect(page.locator('.chat-snapshots')).toContainText('not token deltas');
  await page.locator('.chat-raw summary').click();
  await expect(page.getByLabel('Raw Copilot Chat response for turn 1').first()).toBeVisible();
  await expectNoAxeViolations(page, 'Copilot Chat SSE demo');

  const storedTraces = await readLocalDocuments<TraceRecord>(page, 'traces');
  const traces = Object.values(storedTraces).map((entry) => entry.document);
  const streamTrace = traces.find((trace) => trace.operation.endsWith('/chatOverStream'));
  expect(streamTrace).toBeTruthy();
  expect(streamTrace!.protocol).toBe('chat');
  expect(Array.isArray(streamTrace!.response.result)).toBe(true);
  expect((streamTrace!.response.result as unknown[]).length).toBe(2);
  expect(
    traces.filter((trace) => trace.operation === 'POST /beta/copilot/conversations'),
  ).toHaveLength(1);
});

test('Copilot Chat live path creates a conversation, gates on scopes and calls beta endpoints', async ({
  page,
}) => {
  await page.goto('/#/connections');
  await page.getByRole('button', { name: 'New connection', exact: true }).click();
  await page.locator('#profile-name').fill('Synthetic Chat API profile');
  await page.locator('#profile-tenant').fill('contoso.onmicrosoft.com');
  await page.locator('#profile-client-id').fill('44444444-4444-4444-4444-444444444444');
  await page.getByRole('checkbox', { name: /Work IQ Read/ }).uncheck();
  for (const scope of [
    'Sites.Read.All',
    'Mail.Read',
    'People.Read.All',
    'OnlineMeetingTranscript.Read.All',
    'Chat.Read',
    'ChannelMessage.Read.All',
    'ExternalItem.Read.All',
  ]) {
    await page.getByRole('checkbox', { name: new RegExp(scope.replace(/\./g, '\\.')) }).check();
  }
  await page
    .locator('.connection-form')
    .getByRole('button', { name: 'Save profile', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Synthetic Chat API profile' })).toBeVisible();

  await page.addInitScript(() => {
    const internals = window as any;
    internals.__mockChatCalls = [];
    const history: unknown[] = [];
    let turnCount = 0;
    const conversationId = 'live-chat-conv-1';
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
        if (cmd === 'copilot_chat_create') {
          internals.__mockChatCalls.push({ cmd, request: args.request });
          return {
            result: {
              id: conversationId,
              displayName: 'Mock live Chat',
              state: 'active',
              turnCount: 0,
              createdDateTime: new Date().toISOString(),
              messages: [],
            },
            durationMs: 12,
            status: 201,
            requestId: 'chat-create-1',
          };
        }
        if (cmd === 'copilot_chat_turn' || cmd === 'copilot_chat_turn_stream') {
          const request = args.request;
          internals.__mockChatCalls.push({ cmd, request });
          turnCount += 1;
          const now = new Date().toISOString();
          history.push(
            { id: `user-${turnCount}`, text: request.message, createdDateTime: now },
            {
              id: `response-${turnCount}`,
              '@odata.type': '#microsoft.graph.copilotConversationResponseMessage',
              text: `${cmd === 'copilot_chat_turn_stream' ? 'Mock streamed' : 'Mock sync'} response for turn ${turnCount}.`,
              createdDateTime: now,
              adaptiveCards: [],
              sensitivityLabel: { displayName: 'Internal — mock' },
              attributions: [
                {
                  attributionType: 'citation',
                  attributionSource: 'grounding',
                  providerDisplayName: 'Mock live source',
                  seeMoreWebUrl: 'https://contoso.example/live-source',
                },
              ],
            },
          );
          const conversation = {
            id: conversationId,
            displayName: 'Mock live Chat',
            state: 'active',
            turnCount,
            createdDateTime: now,
            messages: [...history],
          };
          if (cmd === 'copilot_chat_turn_stream') {
            callbacks[args.onEvent.id]?.({
              index: 0,
              message: { ...conversation, messages: [{ text: 'Partly arrived' }] },
            });
            await new Promise((resolve) => setTimeout(resolve, 1500));
            return {
              snapshots: [{ ...conversation, messages: [] }, conversation],
              eventCount: 2,
              durationMs: 31,
              status: 200,
              requestId: 'chat-stream-1',
            };
          }
          return {
            result: conversation,
            durationMs: 22,
            status: 200,
            requestId: 'chat-turn-1',
          };
        }
        throw new Error(`Unexpected command in mock desktop runtime: ${cmd}`);
      },
    };
  });

  await page.goto('/?mockDesktop=1#/chat');
  await expect(page.getByRole('heading', { name: 'Copilot Chat', level: 1 })).toBeVisible();
  const liveMode = page.getByRole('button', { name: 'Live Graph (desktop)', exact: true });
  await expect(liveMode).toBeEnabled();
  await liveMode.click();
  await expect(page.locator('#chat-profile')).toHaveValue(/profile_/);
  await expect(page.locator('.chat-live-settings')).toContainText(
    'All seven permissions are configured on this profile.',
  );
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeEnabled();

  await page.locator('#chat-message').fill('Live sync question');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-turn')).toHaveCount(1);
  await expect(page.locator('.chat-response__text').first()).toContainText(
    'Mock sync response for turn 1',
  );
  await expect(page.locator('.chat-conversation-chip')).toContainText('live-chat-conv-1');
  await expect(page.locator('.chat-conversation-chip')).toContainText('1 server turn');
  await expect(page.locator('.chat-synthetic')).toHaveCount(0);
  await expect(page.locator('.chat-attributions')).toContainText('Mock live source');

  await page.getByRole('checkbox', { name: 'Stream with chatOverStream (SSE snapshots)' }).check();
  await page.locator('#chat-message').fill('Live stream question');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  // Shown while the reply is still arriving, and gone once it is complete.
  await expect(page.getByText('Partly arrived')).toBeVisible();
  await expect(page.getByText('Partly arrived')).toHaveCount(0);
  await expect(page.locator('.chat-turn')).toHaveCount(2);
  await expect(page.locator('.chat-turn').nth(1)).toContainText(
    'Mock streamed response for turn 2',
  );
  await expect(page.locator('.chat-turn').nth(1)).toContainText('SSE · 2 snapshots');
  await expect(page.locator('.chat-conversation-chip')).toContainText('2 server turns');
  await expectNoAxeViolations(page, 'Copilot Chat live answer');

  const calls = await page.evaluate(() => (window as any).__mockChatCalls);
  expect(calls.map((call: any) => call.cmd)).toEqual([
    'copilot_chat_create',
    'copilot_chat_turn',
    'copilot_chat_turn_stream',
  ]);
  const authScopes: string[] = calls[0].request.auth.scopes;
  for (const scope of [
    'Sites.Read.All',
    'Mail.Read',
    'People.Read.All',
    'OnlineMeetingTranscript.Read.All',
    'Chat.Read',
    'ChannelMessage.Read.All',
    'ExternalItem.Read.All',
  ]) {
    expect(authScopes).toContain(scope);
  }
  expect(authScopes).not.toContain('CopilotChat.Read');
  expect(calls[1].request).toMatchObject({
    conversationId: 'live-chat-conv-1',
    message: 'Live sync question',
    webEnabled: true,
    fileUris: [],
  });
  expect(calls[2].request).toMatchObject({
    conversationId: 'live-chat-conv-1',
    message: 'Live stream question',
  });
  expect(JSON.stringify(calls)).not.toMatch(/accessToken|refreshToken/i);
});
