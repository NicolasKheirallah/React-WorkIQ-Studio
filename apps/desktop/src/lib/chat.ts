import { CHAT_API_SCOPES, shortScope } from './scopes';
import type { AuthRequest } from './ipc-types';
export { CHAT_API_SCOPES };

export type ChatApiScope = (typeof CHAT_API_SCOPES)[number];

/** Local defensive bounds; the docs reviewed do not publish a message-length limit. */
export const CHAT_MESSAGE_MAX_CHARS = 8000;
export const CHAT_MAX_FILE_URIS = 20;
export const CHAT_MAX_FILE_URI_CHARS = 2048;

export interface ChatDraft {
  message: string;
  timeZone: string;
  fileUrisText: string;
  webEnabled: boolean;
  /** Optional additionalContext lines (`text` or `text | description`). */
  additionalContextText?: string;
}

export const DEFAULT_CHAT_DRAFT: ChatDraft = {
  message: '',
  timeZone: '',
  fileUrisText: '',
  webEnabled: true,
  additionalContextText: '',
};

export interface CopilotChatCreateRequest {
  auth: AuthRequest;
}

export interface CopilotChatTurnRequest {
  auth: AuthRequest;
  conversationId: string;
  message: string;
  timeZone: string;
  fileUris: string[];
  webEnabled: boolean;
  additionalContext?: string[];
}

export interface CopilotChatResult {
  result: Record<string, unknown>;
  durationMs: number;
  status: number;
  requestId?: string;
}

export interface CopilotChatStreamResult {
  snapshots: unknown[];
  eventCount: number;
  durationMs: number;
  status: number;
  requestId?: string;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** `scopes` may contain full Work IQ URIs; Graph Chat scopes are bare delegated permission names. */
export function chatApiMissingScopes(scopes: readonly string[]): ChatApiScope[] {
  const present = new Set(scopes.map(shortScope));
  return CHAT_API_SCOPES.filter((scope) => !present.has(scope));
}

export function chatApiReady(scopes: readonly string[]): boolean {
  return chatApiMissingScopes(scopes).length === 0;
}

export function validIanaTimeZone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: trimmed }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function parseFileUris(text: string): string[] {
  const seen = new Set<string>();
  const uris: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const uri = line.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    uris.push(uri);
  }
  return uris;
}

export function chatDraftProblem(draft: ChatDraft): string | null {
  const message = draft.message.trim();
  if (!message) return 'Enter a message before sending a chat turn.';
  const length = Array.from(message).length;
  if (length > CHAT_MESSAGE_MAX_CHARS) {
    return `The message is ${length.toLocaleString()} characters; this client's local safety limit is ${CHAT_MESSAGE_MAX_CHARS.toLocaleString()}.`;
  }
  const timeZone = draft.timeZone.trim();
  if (!timeZone) {
    return 'Enter the required IANA time zone for locationHint (for example Europe/Stockholm).';
  }
  if (!validIanaTimeZone(timeZone)) {
    return `“${timeZone}” is not a recognised IANA time zone. Example: Europe/Stockholm.`;
  }
  const files = parseFileUris(draft.fileUrisText);
  if (files.length > CHAT_MAX_FILE_URIS) {
    return `At most ${CHAT_MAX_FILE_URIS} unique OneDrive or SharePoint file URIs can be attached to one turn.`;
  }
  for (const [index, uri] of files.entries()) {
    if (Array.from(uri).length > CHAT_MAX_FILE_URI_CHARS) {
      return `File URI ${index + 1} is longer than the ${CHAT_MAX_FILE_URI_CHARS.toLocaleString()}-character local limit.`;
    }
    let parsed: URL;
    try {
      parsed = new URL(uri);
    } catch {
      return `File URI ${index + 1} is not a valid absolute URL.`;
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return `File URI ${index + 1} must be an https OneDrive or SharePoint file URL.`;
    }
    if (parsed.username || parsed.password) {
      return `File URI ${index + 1} must not contain credentials.`;
    }
  }
  return null;
}

export function parseChatAdditionalContext(text: string | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Build the Chat API continuation request body. Web grounding defaults on; the UI sends
 * isWebEnabled explicitly so the per-turn choice is visible in request previews and traces.
 */
export function buildChatTurnBody(draft: ChatDraft): Record<string, unknown> {
  const files = parseFileUris(draft.fileUrisText).map((uri) => ({ uri }));
  const context = parseChatAdditionalContext(draft.additionalContextText);
  return {
    message: { text: draft.message.trim() },
    locationHint: { timeZone: draft.timeZone.trim() },
    contextualResources: {
      ...(files.length > 0 ? { files } : {}),
      webContext: { isWebEnabled: draft.webEnabled },
    },
    ...(context.length > 0 ? { additionalContext: context.map((text) => ({ text })) } : {}),
  };
}

export interface InlineEntityToken {
  kind: 'text' | 'Person' | 'File' | 'Event';
  value: string;
}

/** Split documented inline `<Person>`, `<File>`, and `<Event>` tags into safe display tokens. */
export function parseInlineEntityTags(text: string): InlineEntityToken[] {
  const tokens: InlineEntityToken[] = [];
  const pattern = /<(Person|File|Event)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      tokens.push({ kind: 'text', value: text.slice(lastIndex, index) });
    }
    const rawKind = match[1]?.toLowerCase();
    const kind: InlineEntityToken['kind'] =
      rawKind === 'person' ? 'Person' : rawKind === 'file' ? 'File' : 'Event';
    tokens.push({ kind, value: (match[2] ?? '').trim() });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

export interface ChatAttribution {
  attributionType?: string;
  attributionSource?: string;
  providerDisplayName?: string;
  seeMoreWebUrl?: string;
  imageWebUrl?: string;
  imageFavIcon?: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface ChatMessage {
  id?: string;
  odataType?: string;
  text: string;
  createdDateTime?: string;
  adaptiveCardsCount: number;
  adaptiveCards?: Record<string, unknown>[];
  attributions: ChatAttribution[];
  sensitivityLabel?: string;
}

export interface ChatConversation {
  id?: string;
  displayName?: string;
  state?: string;
  status?: string;
  createdDateTime?: string;
  turnCount?: number;
  messages: ChatMessage[];
  messageCount: number;
  raw: Record<string, unknown>;
}

function parseAttribution(value: unknown): ChatAttribution | null {
  if (!isRecord(value)) return null;
  const attribution: ChatAttribution = {
    ...(optionalString(value.attributionType)
      ? { attributionType: optionalString(value.attributionType) }
      : {}),
    ...(optionalString(value.attributionSource)
      ? { attributionSource: optionalString(value.attributionSource) }
      : {}),
    ...(optionalString(value.providerDisplayName)
      ? { providerDisplayName: optionalString(value.providerDisplayName) }
      : {}),
    ...(optionalString(value.seeMoreWebUrl)
      ? { seeMoreWebUrl: optionalString(value.seeMoreWebUrl) }
      : {}),
    ...(optionalString(value.imageWebUrl)
      ? { imageWebUrl: optionalString(value.imageWebUrl) }
      : {}),
    ...(optionalString(value.imageFavIcon)
      ? { imageFavIcon: optionalString(value.imageFavIcon) }
      : {}),
    ...(typeof value.imageWidth === 'number' && Number.isFinite(value.imageWidth)
      ? { imageWidth: value.imageWidth }
      : {}),
    ...(typeof value.imageHeight === 'number' && Number.isFinite(value.imageHeight)
      ? { imageHeight: value.imageHeight }
      : {}),
  };
  return Object.keys(attribution).length > 0 ? attribution : null;
}

function parseChatMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null;
  const sensitivity = value.sensitivityLabel;
  const sensitivityLabel =
    isRecord(sensitivity) && typeof sensitivity.displayName === 'string'
      ? sensitivity.displayName
      : typeof sensitivity === 'string'
        ? sensitivity
        : undefined;
  return {
    ...(optionalString(value.id) ? { id: optionalString(value.id) } : {}),
    ...(optionalString(value['@odata.type'])
      ? { odataType: optionalString(value['@odata.type']) }
      : {}),
    text: typeof value.text === 'string' ? value.text : '',
    ...(optionalString(value.createdDateTime)
      ? { createdDateTime: optionalString(value.createdDateTime) }
      : {}),
    adaptiveCardsCount: Array.isArray(value.adaptiveCards) ? value.adaptiveCards.length : 0,
    ...(Array.isArray(value.adaptiveCards) && value.adaptiveCards.length > 0
      ? { adaptiveCards: value.adaptiveCards.filter(isRecord) }
      : {}),
    attributions: Array.isArray(value.attributions)
      ? value.attributions
          .map(parseAttribution)
          .filter((item): item is ChatAttribution => item !== null)
      : [],
    ...(sensitivityLabel ? { sensitivityLabel } : {}),
  };
}

/** Parse a `copilotConversation` defensively. Nothing is invented when fields are absent. */
export function parseChatConversation(value: unknown): ChatConversation | null {
  if (!isRecord(value)) return null;
  const messages = Array.isArray(value.messages)
    ? value.messages
        .map(parseChatMessage)
        .filter((message): message is ChatMessage => message !== null)
    : [];
  const state = optionalString(value.state);
  const status = optionalString(value.status);
  return {
    ...(optionalString(value.id) ? { id: optionalString(value.id) } : {}),
    ...(optionalString(value.displayName)
      ? { displayName: optionalString(value.displayName) }
      : {}),
    ...(state ? { state } : {}),
    ...(status ? { status } : {}),
    ...(optionalString(value.createdDateTime)
      ? { createdDateTime: optionalString(value.createdDateTime) }
      : {}),
    ...(typeof value.turnCount === 'number' && Number.isFinite(value.turnCount)
      ? { turnCount: value.turnCount }
      : {}),
    messages,
    messageCount: messages.length,
    raw: value,
  };
}

function isResponseTyped(message: ChatMessage): boolean {
  return /responsemessage/i.test(message.odataType ?? '');
}

function normalizedText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The reviewed Graph docs show a response-type message alongside an echoed prompt, but not a
 * dedicated `role` field. Prefer an explicit ResponseMessage `@odata.type`; otherwise hide an
 * exact echo of the prompt. That fallback is an inference, not server-authored role metadata.
 */
export function responseMessagesForTurn(
  conversation: ChatConversation,
  question: string,
): ChatMessage[] {
  const echo = normalizedText(question);
  let echoIndex = -1;
  for (let index = conversation.messages.length - 1; index >= 0; index -= 1) {
    if (normalizedText(conversation.messages[index]!.text) === echo) {
      echoIndex = index;
      break;
    }
  }
  const scoped =
    echoIndex >= 0 ? conversation.messages.slice(echoIndex + 1) : conversation.messages;
  const typed = scoped.filter(isResponseTyped);
  if (typed.length > 0) return typed;
  const withoutEcho = scoped.filter(
    (message) => message.text.trim() && normalizedText(message.text) !== echo,
  );
  if (withoutEcho.length > 0) return withoutEcho;
  return scoped.slice(-1);
}

export function collectAttributions(messages: readonly ChatMessage[]): ChatAttribution[] {
  const seen = new Set<string>();
  const out: ChatAttribution[] = [];
  for (const message of messages) {
    for (const attribution of message.attributions) {
      const key = JSON.stringify([
        attribution.attributionType,
        attribution.attributionSource,
        attribution.providerDisplayName,
        attribution.seeMoreWebUrl,
        attribution.imageWebUrl,
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(attribution);
    }
  }
  return out;
}

/** The last conversation snapshot is the most complete one; snapshots are not token deltas. */
export function latestChatSnapshot(snapshots: readonly unknown[]): ChatConversation | null {
  for (let index = snapshots.length - 1; index >= 0; index -= 1) {
    const parsed = parseChatConversation(snapshots[index]);
    if (parsed) return parsed;
  }
  return null;
}
