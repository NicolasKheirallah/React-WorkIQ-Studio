import { newId } from '@workiq-studio/core';
import { parseChatConversation, type ChatConversation } from './chat';

const DEMO_DISPLAY_NAME = 'Synthetic demo chat — not Microsoft 365 data';

export function newDemoChatConversationId(): string {
  return newId('demo-chat');
}

/** Synthetic create response shaped like the documented beta copilotConversation fields. */
export function createDemoChatConversation(id: string, nowIso: string): ChatConversation {
  const conversation = parseChatConversation({
    id,
    displayName: DEMO_DISPLAY_NAME,
    state: 'active',
    turnCount: 0,
    createdDateTime: nowIso,
    messages: [],
  });
  if (!conversation) throw new Error('Synthetic chat conversation could not be built.');
  return conversation;
}

function previousRawMessages(conversation: ChatConversation | undefined): unknown[] {
  const messages = conversation?.raw.messages;
  return Array.isArray(messages) ? messages : [];
}

/**
 * Create one synthetic multi-turn response. The text, attribution links and labels are all
 * clearly fictional; no Microsoft 365 request is made. Keeps previous conversation messages
 * so a follow-up demonstrates the same snapshot shape the documented beta API returns.
 */
export function buildDemoChatTurn(
  question: string,
  previous: ChatConversation | undefined,
  nowIso: string,
  conversationId?: string,
): ChatConversation {
  const cleanQuestion = question.replace(/\s+/g, ' ').trim();
  const id = conversationId ?? previous?.id ?? newDemoChatConversationId();
  const turnNumber = (previous?.turnCount ?? 0) + 1;
  const responseText = [
    'Synthetic demo answer — no Microsoft 365 request was made.',
    '',
    `For the fictional question “${cleanQuestion.slice(0, 180)}”, the local fixture highlights three priorities:`,
    '1. Confirm the customer-validation checkpoint owner and time.',
    '2. Close the two open pilot dependencies: admin consent and support hand-off review.',
    '3. Keep a contingency slot for the data-migration rehearsal.',
    '',
    'Attribution links and the sensitivity label below are fixture data for rendering only. This is not Copilot output.',
  ].join('\n');
  const raw = {
    id,
    displayName: DEMO_DISPLAY_NAME,
    state: 'active',
    turnCount: turnNumber,
    createdDateTime: previous?.createdDateTime ?? nowIso,
    messages: [
      ...previousRawMessages(previous),
      {
        id: newId('chat-message'),
        text: cleanQuestion,
        createdDateTime: nowIso,
      },
      {
        id: newId('chat-message'),
        '@odata.type': '#microsoft.graph.copilotConversationResponseMessage',
        text: responseText,
        createdDateTime: nowIso,
        adaptiveCards: [],
        sensitivityLabel: { displayName: 'Internal — synthetic demo' },
        attributions: [
          {
            attributionType: 'citation',
            attributionSource: 'grounding',
            providerDisplayName: 'Contoso launch plan — synthetic demo',
            seeMoreWebUrl: 'https://contoso.example/sharepoint/launch-plan-week-49',
            imageWidth: 96,
            imageHeight: 64,
          },
          {
            attributionType: 'annotation',
            attributionSource: 'model',
            providerDisplayName: 'Synthetic demo model',
          },
        ],
      },
    ],
  };
  const conversation = parseChatConversation(raw);
  if (!conversation) throw new Error('Synthetic chat turn could not be built.');
  return conversation;
}

/**
 * Two labelled snapshots: an intermediate update with no messages, then the final conversation.
 * This mirrors the documented SSE-shaped snapshot semantics without pretending to be deltas.
 */
export function buildDemoChatSnapshots(
  question: string,
  previous: ChatConversation | undefined,
  nowIso: string,
  conversationId?: string,
): unknown[] {
  const final = buildDemoChatTurn(question, previous, nowIso, conversationId);
  const intermediate = {
    ...final.raw,
    messages: [],
  };
  return [intermediate, final.raw];
}
