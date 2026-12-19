export interface RetrievalResultView {
  id?: string;
  title: string;
  url?: string;
  markdown: string;
  metadata: Record<string, unknown>;
  relevanceScore?: number;
}

export interface AskAnswerView {
  response: string;
  conversationId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Join all text content blocks from a tool result. Never returns HTML. */
export function contentText(result: unknown): string {
  if (!isRecord(result) || !Array.isArray(result.content)) return '';
  return result.content
    .filter(
      (block): block is Record<string, unknown> =>
        isRecord(block) && block.type === 'text' && typeof block.text === 'string',
    )
    .map((block) => String(block.text))
    .join('\n');
}

/** Work IQ retrieve tool (public preview) puts authoritative results in application/vnd.ms-workiq.retrieval. */
export function extractRetrievalResults(result: unknown): RetrievalResultView[] | null {
  if (!isRecord(result) || !isRecord(result.structuredContent)) return null;
  const payload = result.structuredContent['application/vnd.ms-workiq.retrieval'];
  if (!isRecord(payload) || !Array.isArray(payload.results)) return null;
  return payload.results.filter(isRecord).map((raw, index) => {
    const metadata: Record<string, unknown> = {};
    if (isRecord(raw.metadata)) Object.assign(metadata, raw.metadata);
    for (const key of [
      'lastModifiedDateTime',
      'sensitivityLabel',
      'resourceMetadata',
      'source',
      'statusCode',
    ]) {
      if (raw[key] !== undefined) metadata[key] = raw[key];
    }
    const url = firstString(
      raw.url,
      raw.webUrl,
      raw.sourceUrl,
      isRecord(raw.source) ? raw.source.url : undefined,
    );
    const title = firstString(
      raw.title,
      raw.name,
      isRecord(raw.source) ? raw.source.title : undefined,
    );
    const markdown =
      typeof raw.markdown === 'string'
        ? raw.markdown
        : typeof raw.text === 'string'
          ? raw.text
          : '';
    const relevanceScore =
      typeof raw.relevanceScore === 'number'
        ? raw.relevanceScore
        : typeof raw.score === 'number'
          ? raw.score
          : undefined;
    return {
      ...(typeof raw.id === 'string' ? { id: raw.id } : {}),
      title: title ?? `Source ${index + 1}`,
      ...(url ? { url } : {}),
      markdown,
      metadata,
      ...(relevanceScore !== undefined ? { relevanceScore } : {}),
    };
  });
}

/** The Work IQ ask tool returns a JSON string inside a text content block: { response, conversationId }. */
export function extractAskAnswer(result: unknown): AskAnswerView | null {
  if (!isRecord(result) || !Array.isArray(result.content)) return null;
  for (const block of result.content) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue;
    const text = block.text.trim();
    if (!text.startsWith('{')) continue;
    try {
      const parsed: unknown = JSON.parse(text);
      if (isRecord(parsed) && typeof parsed.response === 'string') {
        return {
          response: parsed.response,
          ...(typeof parsed.conversationId === 'string'
            ? { conversationId: parsed.conversationId }
            : {}),
        };
      }
    } catch {
      // Not every text block is JSON; continue.
    }
  }
  return null;
}

export function toolResultIsError(result: unknown): boolean {
  return isRecord(result) && result.isError === true;
}

export function toolResultSummary(result: unknown, limit = 240): string {
  const text = contentText(result).replace(/\s+/g, ' ').trim();
  if (text) return text.length > limit ? `${text.slice(0, limit)}…` : text;
  if (isRecord(result) && result.structuredContent !== undefined) {
    try {
      const encoded = JSON.stringify(result.structuredContent);
      return encoded.length > limit ? `${encoded.slice(0, limit)}…` : encoded;
    } catch {
      return 'Structured result';
    }
  }
  return 'No textual summary was returned.';
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return undefined;
}
