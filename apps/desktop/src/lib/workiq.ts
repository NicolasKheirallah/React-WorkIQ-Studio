import { contentText, extractAskAnswer } from './mcp-result';

export const WORKIQ_CAPABILITIES = [
  { name: 'People', hint: 'People and profiles the signed-in user can access.' },
  { name: 'Meetings', hint: 'Calendar meetings and related context.' },
  { name: 'OneDriveAndSharePoint', hint: 'Files and pages in OneDrive and SharePoint.' },
  { name: 'Email', hint: 'Mail the signed-in user can read.' },
  { name: 'TeamsMessages', hint: 'Teams chats and channel messages.' },
  { name: 'GraphConnectors', hint: 'Microsoft 365 Copilot connector content.' },
] as const;

export type WorkIqCapability = (typeof WORKIQ_CAPABILITIES)[number]['name'];
export type RetrievalStrategy = 'grounding' | 'copilot';

export const RETRIEVAL_STRATEGIES: ReadonlyArray<{
  id: RetrievalStrategy;
  label: string;
  hint: string;
}> = [
  {
    id: 'grounding',
    label: 'Grounding',
    hint: 'The usual Work IQ retrieve strategy. Use for content in the Microsoft 365 index.',
  },
  {
    id: 'copilot',
    label: 'Copilot',
    hint: 'Use when sources may be outside the Microsoft 365 index, including some connector content.',
  },
];

export const RETRIEVE_QUERY_MAX_CHARS = 4000;

export interface RetrieveDraft {
  query: string;
  strategy: RetrievalStrategy;
  capabilities: WorkIqCapability[];
  agentId: string;
}

export const DEFAULT_RETRIEVE_DRAFT: RetrieveDraft = {
  query: 'What changed in the Contoso launch plan this week?',
  strategy: 'grounding',
  capabilities: [],
  agentId: '',
};

export interface RetrievalPreset {
  id: string;
  label: string;
  description: string;
  strategy: RetrievalStrategy;
  capabilities: WorkIqCapability[];
}

export const RETRIEVAL_PRESETS: ReadonlyArray<RetrievalPreset> = [
  {
    id: 'all',
    label: 'All sources',
    description: 'Grounding strategy with no capability allow-list.',
    strategy: 'grounding',
    capabilities: [],
  },
  {
    id: 'documents',
    label: 'Documents',
    description: 'OneDrive and SharePoint content only.',
    strategy: 'grounding',
    capabilities: ['OneDriveAndSharePoint'],
  },
  {
    id: 'meetings',
    label: 'Meetings',
    description: 'Calendar meetings only.',
    strategy: 'grounding',
    capabilities: ['Meetings'],
  },
  {
    id: 'mail-teams',
    label: 'Mail & Teams',
    description: 'Email and Teams messages.',
    strategy: 'grounding',
    capabilities: ['Email', 'TeamsMessages'],
  },
  {
    id: 'connectors',
    label: 'Connectors · Copilot',
    description: 'Connector content with the Copilot strategy.',
    strategy: 'copilot',
    capabilities: ['GraphConnectors'],
  },
];

export function sameCapabilitySet(
  left: readonly WorkIqCapability[],
  right: readonly WorkIqCapability[],
): boolean {
  if (left.length !== right.length) return false;
  const set = new Set(left);
  return right.every((item) => set.has(item));
}

export function matchingPresetId(draft: RetrieveDraft): string | null {
  const matching = RETRIEVAL_PRESETS.find(
    (preset) =>
      preset.strategy === draft.strategy &&
      sameCapabilitySet(preset.capabilities, draft.capabilities),
  );
  return matching?.id ?? null;
}

export function applyRetrievalPreset(draft: RetrieveDraft, presetId: string): RetrieveDraft {
  const preset = RETRIEVAL_PRESETS.find((candidate) => candidate.id === presetId);
  if (!preset) return draft;
  return { ...draft, strategy: preset.strategy, capabilities: [...preset.capabilities] };
}

export function toggleRetrievalCapability(
  draft: RetrieveDraft,
  capability: WorkIqCapability,
): RetrieveDraft {
  const capabilities = draft.capabilities.includes(capability)
    ? draft.capabilities.filter((item) => item !== capability)
    : [...draft.capabilities, capability];
  return { ...draft, capabilities };
}

export function retrievalDraftProblem(draft: RetrieveDraft): string | null {
  const query = draft.query.trim();
  if (!query) return 'Enter a natural-language query before running retrieve.';
  if (Array.from(query).length > RETRIEVE_QUERY_MAX_CHARS) {
    return `The query is ${Array.from(query).length.toLocaleString()} characters; this client's local guard is ${RETRIEVE_QUERY_MAX_CHARS.toLocaleString()}.`;
  }
  const allowed = new Set<string>(WORKIQ_CAPABILITIES.map((item) => item.name));
  const unknown = draft.capabilities.filter((item) => !allowed.has(item));
  if (unknown.length > 0) return `Unknown capability: ${unknown.join(', ')}.`;
  if (draft.agentId.trim() && draft.capabilities.length > 0) {
    return 'Do not combine a non-default agentId with a non-empty capabilities array.';
  }
  return null;
}

export function buildRetrieveArguments(draft: RetrieveDraft): Record<string, unknown> {
  return {
    query: draft.query.trim(),
    strategy: draft.strategy,
    ...(draft.capabilities.length > 0
      ? { capabilities: draft.capabilities.map((name) => ({ name })) }
      : {}),
    ...(draft.agentId.trim() ? { agentId: draft.agentId.trim() } : {}),
  };
}

export interface AskDraft {
  question: string;
  timeZone: string;
}

export const DEFAULT_ASK_DRAFT: AskDraft = {
  question: 'What should I prioritize for the Contoso launch this week?',
  timeZone: '',
};

export function askDraftProblem(draft: AskDraft): string | null {
  if (!draft.question.trim()) return 'Enter a question before asking Copilot.';
  const timeZone = draft.timeZone.trim();
  if (timeZone) {
    try {
      new Intl.DateTimeFormat('en', { timeZone }).format(new Date());
    } catch {
      return `“${timeZone}” is not a recognised IANA time zone. Example: Europe/Stockholm.`;
    }
  }
  return null;
}

export function buildAskArguments(
  draft: AskDraft,
  conversationId?: string,
): Record<string, unknown> {
  return {
    question: draft.question.trim(),
    ...(draft.timeZone.trim() ? { timeZone: draft.timeZone.trim() } : {}),
    ...(conversationId ? { conversationId } : {}),
  };
}

export interface AskResultView {
  response: string;
  conversationId?: string;
  /** True when the text block contained the documented JSON { response, conversationId }. */
  structured: boolean;
}

/** Read the documented JSON-string ask response, falling back to plain text without inventing IDs. */
export function readAskResult(result: unknown): AskResultView | null {
  const parsed = extractAskAnswer(result);
  if (parsed) {
    return {
      response: parsed.response,
      ...(parsed.conversationId ? { conversationId: parsed.conversationId } : {}),
      structured: true,
    };
  }
  const text = contentText(result).trim();
  if (!text) return null;
  return { response: text, structured: false };
}

export interface ConversationTurn {
  id: string;
  question: string;
  answer?: string;
  error?: string;
  conversationId?: string;
  timestamp: string;
  synthetic: boolean;
}

export interface ConversationRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  mode: 'demo' | 'live';
  connectionLabel: string;
  serverConversationId?: string;
  turns: ConversationTurn[];
}

export function conversationTitleFor(question: string): string {
  const oneLine = question.replace(/\s+/g, ' ').trim();
  if (!oneLine) return 'Untitled conversation';
  return oneLine.length <= 68 ? oneLine : `${oneLine.slice(0, 67)}…`;
}

export function isConversationRecord(value: unknown): value is ConversationRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== 'string' ||
    typeof record.title !== 'string' ||
    typeof record.createdAt !== 'string' ||
    typeof record.updatedAt !== 'string' ||
    (record.mode !== 'demo' && record.mode !== 'live') ||
    typeof record.connectionLabel !== 'string' ||
    !Array.isArray(record.turns)
  ) {
    return false;
  }
  return record.turns.every((turn) => {
    if (!turn || typeof turn !== 'object' || Array.isArray(turn)) return false;
    const item = turn as Record<string, unknown>;
    return typeof item.id === 'string' && typeof item.question === 'string';
  });
}

export interface PathCatalogEntry {
  path: string;
  operations: string[];
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
}

function pathEntriesFrom(value: unknown): PathCatalogEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: PathCatalogEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    if (typeof record.path !== 'string' || !record.path.trim()) continue;
    entries.push({
      path: record.path.trim(),
      operations: asStringArray(record.operations),
    });
  }
  return entries;
}

/** Read search_paths output from structuredContent or a JSON text block, defensively. */
export function extractPathCatalog(result: unknown): PathCatalogEntry[] {
  const candidates: unknown[] = [];
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const record = result as Record<string, unknown>;
    const structured = record.structuredContent;
    if (structured && typeof structured === 'object' && !Array.isArray(structured)) {
      const content = structured as Record<string, unknown>;
      candidates.push(content.paths, content.results, content.items, content);
    } else {
      candidates.push(structured);
    }
  }
  const text = contentText(result).trim();
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) candidates.push(parsed);
      else if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        candidates.push(record.paths, record.results, record.items);
      }
    } catch {
      // Plain text path listings are not parsed into structures.
    }
  }
  const merged = new Map<string, Set<string>>();
  for (const candidate of candidates) {
    for (const entry of pathEntriesFrom(candidate)) {
      const operations = merged.get(entry.path) ?? new Set<string>();
      for (const operation of entry.operations) operations.add(operation);
      merged.set(entry.path, operations);
    }
  }
  return [...merged.entries()]
    .map(([path, operations]) => ({ path, operations: [...operations] }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

export const SCHEMA_OPERATION_TYPES = ['fetch', 'create', 'update'] as const;
export type SchemaOperationType = (typeof SCHEMA_OPERATION_TYPES)[number];

export interface SchemaTextView {
  text: string;
  format: 'json' | 'text';
}

export function extractSchemaText(result: unknown): SchemaTextView | null {
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const structured = (result as Record<string, unknown>).structuredContent;
    if (structured !== undefined) {
      return { text: JSON.stringify(structured, null, 2), format: 'json' };
    }
  }
  const raw = contentText(result);
  if (!raw.trim()) return null;
  try {
    return { text: JSON.stringify(JSON.parse(raw), null, 2), format: 'json' };
  } catch {
    return { text: raw, format: 'text' };
  }
}

export function conversationModeLabel(mode: ConversationRecord['mode']): string {
  return mode === 'demo' ? 'Synthetic demo' : 'Live MCP';
}
