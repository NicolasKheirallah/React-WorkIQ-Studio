export interface RetrievalResultView {
  id?: string;
  title: string;
  url?: string;
  markdown: string;
  metadata: Record<string, unknown>;
  relevanceScore?: number;
  sensitivityLabelDisplayName?: string;
  entityType?: string;
  entityUrl?: string;
  contentProtection?: string;
}

export interface BlobResultView {
  base64Content: string;
  contentType: string;
  blobName?: string;
  sizeBytes: number;
}

export interface ResourceLinkView {
  uri: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

export interface McpAppResourceView {
  uri: string;
  html?: string;
  title?: string;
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

const retrievalPayload = (result: unknown): Record<string, unknown> | null => {
  if (!isRecord(result) || !isRecord(result.structuredContent)) return null;
  const payload = result.structuredContent['application/vnd.ms-workiq.retrieval'];
  return isRecord(payload) ? payload : null;
};

/** `resourceMetadata` holds one object per kind of source, such as `document` or `email`. */
function metadataTitle(metadata: unknown): string | undefined {
  if (!isRecord(metadata)) return undefined;
  return firstString(
    ...Object.values(metadata)
      .filter(isRecord)
      .flatMap((facet) => [facet.title, facet.subject, facet.name]),
  );
}

/** The last part of the address, such as a file name. Ids and bare hosts are no use as titles. */
function urlTitle(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '');
    return /[a-z]{2}/i.test(last) && !/\.aspx$/i.test(last) ? last : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Why a retrieval did not finish, from the payload itself: the service can report this without
 * setting `isError`. Null when it completed.
 */
export function retrievalProblem(result: unknown): { failed: boolean; message: string } | null {
  const payload = retrievalPayload(result);
  if (!payload) return null;
  const reason = firstString(payload.stoppedReason);
  const error = isRecord(payload.error) ? payload.error.message : payload.error;
  const code = firstString(
    payload.errorCode,
    isRecord(payload.error) ? payload.error.code : undefined,
  );
  const failed = reason === 'error' || (isRecord(result) && result.isError === true);
  if (!failed && reason !== 'cancelled') return null;
  const recovery = firstString(payload.recoveryAction);
  const wait = payload.retryAfterSeconds;
  return {
    failed,
    message: [
      failed ? 'Retrieval failed.' : 'Retrieval was cancelled, so results may be incomplete.',
      firstString(error),
      code ? `Code: ${code}.` : undefined,
      recovery ? `Suggested action: ${recovery}.` : undefined,
      typeof wait === 'number' ? `Retry after ${wait} s.` : undefined,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/** Work IQ retrieve tool (public preview) puts authoritative results in application/vnd.ms-workiq.retrieval. */
export function extractRetrievalResults(result: unknown): RetrievalResultView[] | null {
  const payload = retrievalPayload(result);
  if (!payload || !Array.isArray(payload.results)) return null;
  return payload.results.filter(isRecord).map((raw, index) => {
    const metadata: Record<string, unknown> = {};
    if (isRecord(raw.metadata)) Object.assign(metadata, raw.metadata);
    for (const key of [
      'lastModifiedDateTime',
      'sensitivityLabel',
      'resourceMetadata',
      'source',
      'statusCode',
      'entityType',
      'entityUrl',
      'driveId',
      'itemId',
      'chatId',
      'teamId',
      'channelId',
      'messageId',
      'contentProtection',
    ]) {
      if (raw[key] !== undefined) metadata[key] = raw[key];
    }
    const sensitivity = raw.sensitivityLabel;
    const sensitivityLabelDisplayName =
      isRecord(sensitivity) && typeof sensitivity.displayName === 'string'
        ? sensitivity.displayName.trim() || undefined
        : typeof sensitivity === 'string' && sensitivity.trim()
          ? sensitivity.trim()
          : undefined;
    const entityType = firstString(raw.entityType);
    const entityUrl = firstString(raw.entityUrl);
    const contentProtection = firstString(raw.contentProtection);
    const url = firstString(
      raw.url,
      raw.webUrl,
      raw.sourceUrl,
      isRecord(raw.source) ? raw.source.url : undefined,
    );
    const title =
      firstString(raw.title, raw.name, isRecord(raw.source) ? raw.source.title : undefined) ??
      metadataTitle(raw.resourceMetadata) ??
      urlTitle(url);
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
      ...(sensitivityLabelDisplayName ? { sensitivityLabelDisplayName } : {}),
      ...(entityType ? { entityType } : {}),
      ...(entityUrl ? { entityUrl } : {}),
      ...(contentProtection ? { contentProtection } : {}),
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

/** Extract binary blob content returned by Work IQ `fetch_blob`. */
export function extractBlobResult(result: unknown): BlobResultView | null {
  if (!isRecord(result)) return null;
  const sc = isRecord(result.structuredContent) ? result.structuredContent : null;
  const candidate =
    sc && typeof sc.base64Content === 'string'
      ? sc
      : sc && isRecord(sc.blob) && typeof sc.blob.base64Content === 'string'
        ? sc.blob
        : null;
  if (!candidate || typeof candidate.base64Content !== 'string') return null;
  const base64Content = candidate.base64Content.replace(/\s+/g, '');
  if (!base64Content) return null;
  const contentType =
    firstString(candidate.contentType, candidate.mimeType) ?? 'application/octet-stream';
  const blobName = firstString(candidate.blobName, candidate.fileName, candidate.name);
  const padding = base64Content.endsWith('==') ? 2 : base64Content.endsWith('=') ? 1 : 0;
  const sizeBytes = Math.max(0, Math.floor((base64Content.length * 3) / 4) - padding);
  return { base64Content, contentType, ...(blobName ? { blobName } : {}), sizeBytes };
}

/** Extract MCP `resource_link` content blocks from a tool result. */
export function extractResourceLinks(result: unknown): ResourceLinkView[] {
  if (!isRecord(result) || !Array.isArray(result.content)) return [];
  const links: ResourceLinkView[] = [];
  for (const block of result.content) {
    if (!isRecord(block) || block.type !== 'resource_link' || typeof block.uri !== 'string') {
      continue;
    }
    const uri = block.uri.trim();
    if (!uri) continue;
    links.push({
      uri,
      ...(firstString(block.name) ? { name: firstString(block.name) } : {}),
      ...(firstString(block.title) ? { title: firstString(block.title) } : {}),
      ...(firstString(block.description) ? { description: firstString(block.description) } : {}),
      ...(firstString(block.mimeType) ? { mimeType: firstString(block.mimeType) } : {}),
    });
  }
  return links;
}

/** Detect an MCP Apps (`ui://`) resource reference or inline HTML UI resource in a tool result. */
export function extractMcpAppResource(result: unknown): McpAppResourceView | null {
  if (!isRecord(result)) return null;
  if (Array.isArray(result.content)) {
    for (const block of result.content) {
      if (!isRecord(block)) continue;
      if (
        block.type === 'resource_link' &&
        typeof block.uri === 'string' &&
        block.uri.startsWith('ui://')
      ) {
        return {
          uri: block.uri,
          ...(firstString(block.title, block.name)
            ? { title: firstString(block.title, block.name) }
            : {}),
        };
      }
      if (block.type === 'resource' && isRecord(block.resource)) {
        const res = block.resource;
        if (typeof res.uri === 'string' && res.uri.startsWith('ui://')) {
          return {
            uri: res.uri,
            ...(typeof res.text === 'string' ? { html: res.text } : {}),
            ...(firstString(res.title, res.name)
              ? { title: firstString(res.title, res.name) }
              : {}),
          };
        }
      }
    }
  }
  const meta = isRecord(result._meta) ? result._meta : null;
  const uiUri = meta
    ? firstString(meta['ui/resourceUri'], meta['io.modelcontextprotocol/ui'])
    : undefined;
  if (uiUri && uiUri.startsWith('ui://')) {
    return { uri: uiUri };
  }
  return null;
}

export function toolResultIsError(result: unknown): boolean {
  return (isRecord(result) && result.isError === true) || retrievalProblem(result)?.failed === true;
}

export function toolResultSummary(result: unknown, limit = 240): string {
  const problem = retrievalProblem(result);
  // The server may explain itself in the content blocks as well, so keep both.
  const text = [problem?.failed ? problem.message : '', contentText(result)]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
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
