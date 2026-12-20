import { clearDocuments, deleteDocument, listDocuments, putDocument } from './storage';
import { isConversationRecord, type ConversationRecord } from './workiq';

export const WORKIQ_CONVERSATIONS_COLLECTION = 'workiq_conversations';

/** Saved Explorer conversations, newest first. Unreadable records are ignored, not trusted. */
export async function listConversations(): Promise<ConversationRecord[]> {
  const documents = await listDocuments<ConversationRecord>(WORKIQ_CONVERSATIONS_COLLECTION);
  return documents
    .map((entry) => entry.document)
    .filter(isConversationRecord)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export async function saveConversation(conversation: ConversationRecord): Promise<void> {
  await putDocument(WORKIQ_CONVERSATIONS_COLLECTION, conversation.id, conversation);
}

export async function deleteConversation(conversationId: string): Promise<boolean> {
  return deleteDocument(WORKIQ_CONVERSATIONS_COLLECTION, conversationId);
}

export async function clearConversations(): Promise<number> {
  return clearDocuments(WORKIQ_CONVERSATIONS_COLLECTION);
}
