import { describe, expect, it } from 'vitest';
import {
  browserTimeZone,
  buildChatTurnBody,
  CHAT_API_SCOPES,
  CHAT_MESSAGE_MAX_CHARS,
  chatApiMissingScopes,
  chatApiReady,
  chatDraftProblem,
  collectAttributions,
  DEFAULT_CHAT_DRAFT,
  latestChatSnapshot,
  parseChatConversation,
  parseFileUris,
  responseMessagesForTurn,
  validIanaTimeZone,
  type ChatConversation,
  type ChatDraft,
} from './chat';
import {
  buildDemoChatSnapshots,
  buildDemoChatTurn,
  createDemoChatConversation,
  newDemoChatConversationId,
} from './chat-demo';

const draft: ChatDraft = {
  message: '  What changed this week?  ',
  timeZone: 'Europe/Stockholm',
  fileUrisText: '',
  webEnabled: true,
};

describe('Copilot Chat API draft and scope helpers', () => {
  it('requires all seven documented delegated scopes and never asks for CopilotChat.Read', () => {
    expect(CHAT_API_SCOPES).toHaveLength(7);
    expect(chatApiMissingScopes([])).toEqual([...CHAT_API_SCOPES]);
    expect(chatApiReady([...CHAT_API_SCOPES])).toBe(true);
    expect(chatApiMissingScopes(['Sites.Read.All', 'Mail.Read'])).toContain('People.Read.All');
    expect(chatApiMissingScopes(['api://workiq.svc.cloud.microsoft/WorkIQ.Read'])).toHaveLength(7);
    expect(CHAT_API_SCOPES).not.toContain('CopilotChat.Read');
  });

  it('validates IANA time zones and file URI lines without guessing data', () => {
    expect(validIanaTimeZone('Europe/Stockholm')).toBe(true);
    expect(validIanaTimeZone('UTC')).toBe(true);
    expect(validIanaTimeZone('Not/AZone')).toBe(false);
    expect(validIanaTimeZone('  ')).toBe(false);
    expect(browserTimeZone()).toBeTruthy();
    expect(
      parseFileUris(
        ' https://contoso.sharepoint.com/a.docx \n\nhttps://contoso.sharepoint.com/a.docx\nhttps://contoso.sharepoint.com/b.pdf',
      ),
    ).toEqual(['https://contoso.sharepoint.com/a.docx', 'https://contoso.sharepoint.com/b.pdf']);
  });

  it('rejects a missing message, an invalid time zone and unsafe file URIs', () => {
    expect(chatDraftProblem(DEFAULT_CHAT_DRAFT)).toContain('Enter a message');
    expect(
      chatDraftProblem({ ...draft, message: 'a'.repeat(CHAT_MESSAGE_MAX_CHARS + 1) }),
    ).toContain('8,000');
    expect(chatDraftProblem({ ...draft, timeZone: '' })).toContain('required IANA time zone');
    expect(chatDraftProblem({ ...draft, timeZone: 'Not/AZone' })).toContain(
      'not a recognised IANA time zone',
    );
    expect(chatDraftProblem({ ...draft, fileUrisText: 'http://contoso.example/a.docx' })).toContain(
      'https',
    );
    expect(
      chatDraftProblem({ ...draft, fileUrisText: 'https://user:pass@contoso.example/a.docx' }),
    ).toContain('credentials');
    expect(
      chatDraftProblem({
        ...draft,
        fileUrisText: Array.from(
          { length: 21 },
          (_, index) => `https://contoso.example/${index}.docx`,
        ).join('\n'),
      }),
    ).toContain('At most 20');
    expect(
      chatDraftProblem({ ...draft, fileUrisText: `https://contoso.example/${'a'.repeat(2050)}` }),
    ).toContain('longer');
    expect(chatDraftProblem(draft)).toBeNull();
    expect(
      chatDraftProblem({
        ...draft,
        fileUrisText: 'https://contoso.sharepoint.com/sites/launch/plan.docx',
      }),
    ).toBeNull();
  });

  it('builds the continuation body with contextual resources and explicit web grounding', () => {
    const body = buildChatTurnBody({
      ...draft,
      webEnabled: false,
      fileUrisText:
        'https://contoso.sharepoint.com/sites/launch/plan.docx\nhttps://contoso.sharepoint.com/sites/launch/plan.docx\n',
    });
    expect(body).toEqual({
      message: { text: 'What changed this week?' },
      locationHint: { timeZone: 'Europe/Stockholm' },
      contextualResources: {
        files: [{ uri: 'https://contoso.sharepoint.com/sites/launch/plan.docx' }],
        webContext: { isWebEnabled: false },
      },
    });
    const noFiles = buildChatTurnBody(draft);
    expect(noFiles).toEqual({
      message: { text: 'What changed this week?' },
      locationHint: { timeZone: 'Europe/Stockholm' },
      contextualResources: { webContext: { isWebEnabled: true } },
    });
  });
});

describe('Copilot Chat conversation parsing', () => {
  const conversation: ChatConversation = {
    id: 'conv-1',
    displayName: 'Synthetic conversation',
    state: 'active',
    turnCount: 2,
    messageCount: 3,
    messages: [
      {
        id: 'm0',
        text: 'What changed this week?',
        adaptiveCardsCount: 0,
        attributions: [],
      },
      {
        id: 'm1',
        odataType: '#microsoft.graph.copilotConversationResponseMessage',
        text: 'The launch plan moved forward.',
        adaptiveCardsCount: 0,
        sensitivityLabel: 'Confidential',
        attributions: [
          {
            attributionType: 'citation',
            attributionSource: 'grounding',
            providerDisplayName: 'SharePoint',
            seeMoreWebUrl: 'https://contoso.example/source',
          },
        ],
      },
      {
        id: 'm2',
        odataType: '#microsoft.graph.copilotConversationResponseMessage',
        text: 'The second response.',
        adaptiveCardsCount: 1,
        attributions: [
          {
            attributionType: 'citation',
            attributionSource: 'grounding',
            providerDisplayName: 'SharePoint',
            seeMoreWebUrl: 'https://contoso.example/source',
          },
          { attributionType: 'annotation', providerDisplayName: 'Model' },
        ],
      },
    ],
    raw: {},
  };

  it('parses conversation and attribution fields defensively', () => {
    const raw = {
      ...conversation,
      raw: undefined,
      messages: [
        {
          id: 'm0',
          text: 'What changed?',
        },
        {
          '@odata.type': '#microsoft.graph.copilotConversationResponseMessage',
          text: 'Answer',
          attributions: [
            {
              attributionType: 'citation',
              attributionSource: 'grounding',
              providerDisplayName: 'SharePoint',
              seeMoreWebUrl: 'https://contoso.example/source',
              imageWidth: 96,
              imageHeight: 64,
            },
            { ignored: true },
          ],
          adaptiveCards: [{}],
          sensitivityLabel: { displayName: 'Confidential' },
        },
        'not a message',
      ],
    };
    const parsed = parseChatConversation(raw)!;
    expect(parsed.id).toBe('conv-1');
    expect(parsed.state).toBe('active');
    expect(parsed.turnCount).toBe(2);
    expect(parsed.messages).toHaveLength(2);
    expect(parsed.messageCount).toBe(2);
    expect(parsed.messages[1]!.odataType).toContain('ResponseMessage');
    expect(parsed.messages[1]!.adaptiveCardsCount).toBe(1);
    expect(parsed.messages[1]!.sensitivityLabel).toBe('Confidential');
    expect(parsed.messages[1]!.attributions[0]).toEqual({
      attributionType: 'citation',
      attributionSource: 'grounding',
      providerDisplayName: 'SharePoint',
      seeMoreWebUrl: 'https://contoso.example/source',
      imageWidth: 96,
      imageHeight: 64,
    });
    expect(parseChatConversation(null)).toBeNull();
    expect(parseChatConversation({ status: 'active' })?.status).toBe('active');
    expect(parseChatConversation({ messages: 'nope' })?.messages).toEqual([]);
  });

  it('prefers typed response messages and labels the echo fallback as an inference', () => {
    const typed = responseMessagesForTurn(conversation, 'What changed this week?');
    expect(typed.map((message) => message.id)).toEqual(['m1', 'm2']);
    const withoutTypes: ChatConversation = {
      ...conversation,
      messages: [
        { id: 'q', text: 'What changed this week?', adaptiveCardsCount: 0, attributions: [] },
        { id: 'a', text: 'A plain response.', adaptiveCardsCount: 0, attributions: [] },
      ],
    };
    expect(
      responseMessagesForTurn(withoutTypes, 'What changed this week?').map((m) => m.id),
    ).toEqual(['a']);
    // An echoed prompt with no response yet must not be promoted to an answer.
    expect(
      responseMessagesForTurn(
        { ...withoutTypes, messages: [withoutTypes.messages[0]!] },
        'What changed this week?',
      ).map((m) => m.id),
    ).toEqual([]);
    expect(collectAttributions(conversation.messages)).toHaveLength(2);
    expect(latestChatSnapshot([{ id: 'old' }, { id: 'new' }, null])?.id).toBe('new');
    expect(latestChatSnapshot([null, 'x'])).toBeNull();
  });
});

describe('Copilot Chat synthetic demo fixture', () => {
  it('keeps multi-turn state, response-typed messages and labelled attributions', () => {
    const id = newDemoChatConversationId();
    expect(id).toMatch(/^demo-chat[_-]/);
    const created = createDemoChatConversation(id, '2026-12-20T00:00:00.000Z');
    expect(created.turnCount).toBe(0);
    expect(created.messages).toEqual([]);
    expect(created.displayName).toContain('not Microsoft 365 data');

    const first = buildDemoChatTurn('What changed this week?', created, '2026-12-20T00:01:00.000Z');
    expect(first.id).toBe(id);
    expect(first.turnCount).toBe(1);
    expect(first.messageCount).toBe(2);
    const firstResponses = responseMessagesForTurn(first, 'What changed this week?');
    expect(firstResponses).toHaveLength(1);
    expect(firstResponses[0]!.text).toContain('Synthetic demo answer');
    expect(firstResponses[0]!.sensitivityLabel).toBe('Internal — synthetic demo');
    expect(firstResponses[0]!.attributions[0]).toMatchObject({
      attributionType: 'citation',
      seeMoreWebUrl: 'https://contoso.example/sharepoint/launch-plan-week-49',
    });

    const second = buildDemoChatTurn('And the follow-up?', first, '2026-12-20T00:02:00.000Z');
    expect(second.turnCount).toBe(2);
    expect(second.messageCount).toBe(4);
    expect(responseMessagesForTurn(second, 'And the follow-up?')).toHaveLength(1);

    const snapshots = buildDemoChatSnapshots(
      'Streamed follow-up',
      created,
      '2026-12-20T00:03:00.000Z',
    );
    expect(snapshots).toHaveLength(2);
    expect(latestChatSnapshot(snapshots)?.messageCount).toBe(2);
    const intermediate = parseChatConversation(snapshots[0]);
    expect(intermediate?.messages).toEqual([]);
    expect(intermediate?.turnCount).toBe(1);
  });
});
