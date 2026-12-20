import { redactValue } from '@workiq-studio/core';
import { deleteDocument, listDocuments, putDocument } from './storage';

export type ChatHistoryCollection = 'chat_conversations' | 'workiq_rest_conversations';

export interface SavedChatHistoryEntry {
  id: string;
  title: string;
  mode: 'demo' | 'live';
  updatedAt: string;
  turnCount: number;
  conversationId?: string;
  turns: Array<{ question: string; answer: string; at: string }>;
}

const MAX_SAVED_CHATS = 40;

function isSavedEntry(value: unknown): value is SavedChatHistoryEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.title === 'string' &&
    (r.mode === 'demo' || r.mode === 'live') &&
    typeof r.updatedAt === 'string' &&
    Array.isArray(r.turns)
  );
}

export async function listSavedChats(
  collection: ChatHistoryCollection,
): Promise<SavedChatHistoryEntry[]> {
  const docs = await listDocuments<SavedChatHistoryEntry>(collection, MAX_SAVED_CHATS);
  return docs
    .map((d) => d.document)
    .filter(isSavedEntry)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveChatHistory(
  collection: ChatHistoryCollection,
  entry: SavedChatHistoryEntry,
): Promise<void> {
  await putDocument(collection, entry.id, redactValue(entry));
}

export async function deleteSavedChat(
  collection: ChatHistoryCollection,
  id: string,
): Promise<void> {
  await deleteDocument(collection, id);
}
