import type {
  CopilotRetrievalPayload,
  CopilotRetrievalResult,
  GraphApiVersion,
  RetrievalDataSource,
} from './ipc-types';

export const QUERY_MAX_CHARS = 1500;
export const MAX_RESULTS_LIMIT = 25;
export const MAX_FILTER_CHARS = 2000;
export const MAX_METADATA_FIELDS = 25;
export const MAX_METADATA_FIELD_LENGTH = 256;
export const MAX_CONNECTION_IDS = 50;
export const MAX_CONNECTION_ID_LENGTH = 256;
export const MAX_BATCH_REQUESTS = 20;
const MAX_THUMBNAIL_BASE64_CHARS = 2_000_000;
const SAFE_THUMBNAIL_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export const RETRIEVAL_DATA_SOURCES: ReadonlyArray<{
  id: RetrievalDataSource;
  label: string;
  hint: string;
  requiredScopes: string[];
}> = [
  {
    id: 'sharePoint',
    label: 'SharePoint',
    hint: 'SharePoint sites and document libraries the signed-in user can access.',
    requiredScopes: ['Files.Read.All', 'Sites.Read.All'],
  },
  {
    id: 'oneDriveBusiness',
    label: 'OneDrive for Business',
    hint: 'The signed-in user’s OneDrive content.',
    requiredScopes: ['Files.Read.All', 'Sites.Read.All'],
  },
  {
    id: 'externalItem',
    label: 'Copilot connectors',
    hint: 'Connector content only. Optionally restrict to specific connection IDs below.',
    requiredScopes: ['ExternalItem.Read.All'],
  },
  {
    id: 'sharePointEmbedded',
    label: 'SharePoint Embedded',
    hint: 'App-owned SharePoint Embedded containers. Requires a containerTypeId.',
    requiredScopes: ['Files.Read.All', 'Sites.Read.All'],
  },
];

export const DEFAULT_RETRIEVAL_QUERY = 'How do I request access to the Contoso design system?';

export interface RetrievalDraft {
  queryString: string;
  dataSource: RetrievalDataSource;
  maximumNumberOfResults: string;
  resourceMetadata: string;
  filterExpression: string;
  connectionIds: string;
  containerTypeId?: string;
}

export const DEFAULT_RETRIEVAL_DRAFT: RetrievalDraft = {
  queryString: DEFAULT_RETRIEVAL_QUERY,
  dataSource: 'sharePoint',
  maximumNumberOfResults: '10',
  resourceMetadata: 'title, author',
  filterExpression: '',
  connectionIds: '',
  containerTypeId: '',
};

/** Split comma/newline-separated values into trimmed, non-empty, unique strings. */
export function parseList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

export function requiredScopesForDataSource(dataSource: RetrievalDataSource): string[] {
  return RETRIEVAL_DATA_SOURCES.find((source) => source.id === dataSource)?.requiredScopes ?? [];
}

export function retrievalDraftProblem(draft: RetrievalDraft): string | null {
  const query = draft.queryString.trim();
  if (!query) return 'Enter a natural-language query before running retrieval.';
  if (Array.from(query).length > QUERY_MAX_CHARS) {
    return `The query is ${Array.from(query).length.toLocaleString()} characters; the Copilot Retrieval API accepts at most ${QUERY_MAX_CHARS.toLocaleString()}.`;
  }

  const maximum = Number(draft.maximumNumberOfResults);
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > MAX_RESULTS_LIMIT) {
    return `Maximum results must be a whole number from 1 to ${MAX_RESULTS_LIMIT}.`;
  }

  const metadata = parseList(draft.resourceMetadata);
  if (metadata.length > MAX_METADATA_FIELDS) {
    return `Request at most ${MAX_METADATA_FIELDS} resource metadata fields.`;
  }
  if (metadata.some((field) => Array.from(field).length > MAX_METADATA_FIELD_LENGTH)) {
    return `Each resource metadata field name must be at most ${MAX_METADATA_FIELD_LENGTH} characters.`;
  }

  const filter = draft.filterExpression.trim();
  if (Array.from(filter).length > MAX_FILTER_CHARS) {
    return `The filter expression is longer than this client’s ${MAX_FILTER_CHARS.toLocaleString()}-character safety limit. Microsoft Graph does not publish a filter length limit; shorten the KQL or remove it.`;
  }

  const connections = parseList(draft.connectionIds);
  if (connections.length > 0 && draft.dataSource !== 'externalItem') {
    return 'Connector connection IDs can only be used with the Copilot connectors (externalItem) data source.';
  }
  if (connections.length > MAX_CONNECTION_IDS) {
    return `At most ${MAX_CONNECTION_IDS} connector connection IDs are allowed in this client.`;
  }
  if (connections.some((id) => Array.from(id).length > MAX_CONNECTION_ID_LENGTH)) {
    return `Each connector connection ID must be at most ${MAX_CONNECTION_ID_LENGTH} characters.`;
  }
  const containerTypeId = (draft.containerTypeId ?? '').trim();
  if (draft.dataSource === 'sharePointEmbedded' && !containerTypeId) {
    return 'SharePoint Embedded retrieval requires a containerTypeId.';
  }
  if (draft.dataSource !== 'sharePointEmbedded' && containerTypeId) {
    return 'containerTypeId can only be used with the SharePoint Embedded data source.';
  }
  if (Array.from(containerTypeId).length > MAX_CONNECTION_ID_LENGTH) {
    return `containerTypeId must be at most ${MAX_CONNECTION_ID_LENGTH} characters.`;
  }
  return null;
}

/**
 * Build the request fields that the Rust backend validates again. Explicit undefined
 * fields are omitted so optional Graph properties are not sent as null.
 */
/**
 * Reported thumbnail page from the beta surface. Graph documents `mediaType` on the
 * resource page but its example spells the same field `mimeType`; accept either.
 */
export interface RetrievalThumbnailView {
  pageNumber?: number;
  mediaType: string;
  dataUrl: string;
}

export function retrievalPayload(draft: RetrievalDraft): CopilotRetrievalPayload {
  const filter = draft.filterExpression.trim();
  const metadata = parseList(draft.resourceMetadata);
  const connections = parseList(draft.connectionIds);
  const containerTypeId = (draft.containerTypeId ?? '').trim();
  return {
    queryString: draft.queryString.trim(),
    dataSource: draft.dataSource,
    maximumNumberOfResults: Number(draft.maximumNumberOfResults),
    ...(filter ? { filterExpression: filter } : {}),
    ...(metadata.length > 0 ? { resourceMetadata: metadata } : {}),
    ...(draft.dataSource === 'externalItem' && connections.length > 0
      ? { connectionIds: connections }
      : {}),
    ...(draft.dataSource === 'sharePointEmbedded' && containerTypeId ? { containerTypeId } : {}),
  };
}

export interface RetrievalExtractView {
  text: string;
  relevanceScore?: number;
  pageNumbers?: number[];
}

export interface RetrievalHitView {
  webUrl?: string;
  resourceType?: string;
  sensitivityLabelDisplayName?: string;
  resourceMetadata: Record<string, string>;
  extracts: RetrievalExtractView[];
  thumbnails?: RetrievalThumbnailView[];
  thumbnailWarnings?: string[];
}

export interface RetrievalHitsRead {
  hits: RetrievalHitView[];
  shapeWarning: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPageNumbers(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<number>();
  for (const raw of value) {
    const parsed = typeof raw === 'number' ? raw : null;
    if (parsed !== null && Number.isInteger(parsed) && parsed >= 1 && parsed <= 100_000) {
      seen.add(parsed);
    }
  }
  return seen.size > 0 ? [...seen].slice(0, 100) : undefined;
}

function readThumbnails(rawThumbnails: unknown): {
  thumbnails: RetrievalThumbnailView[];
  warnings: string[];
} {
  if (!Array.isArray(rawThumbnails)) return { thumbnails: [], warnings: [] };
  const thumbnails: RetrievalThumbnailView[] = [];
  const warnings: string[] = [];
  let skippedUnsafe = 0;
  let skippedTooMany = 0;
  for (const raw of rawThumbnails) {
    if (thumbnails.length >= 25) {
      skippedTooMany += 1;
      continue;
    }
    if (!isRecord(raw) || typeof raw.content !== 'string') {
      skippedUnsafe += 1;
      continue;
    }
    const declaredType =
      typeof raw.mediaType === 'string'
        ? raw.mediaType
        : typeof raw.mimeType === 'string'
          ? raw.mimeType
          : '';
    const mediaType = declaredType.split(';')[0]?.trim().toLowerCase() ?? '';
    const content = raw.content.replace(/\s+/g, '');
    if (
      !SAFE_THUMBNAIL_TYPES.has(mediaType) ||
      content.length < 16 ||
      content.length > MAX_THUMBNAIL_BASE64_CHARS ||
      content.length % 4 === 1 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(content)
    ) {
      skippedUnsafe += 1;
      continue;
    }
    const pageNumber =
      typeof raw.pageNumber === 'number' && Number.isInteger(raw.pageNumber) && raw.pageNumber > 0
        ? raw.pageNumber
        : undefined;
    thumbnails.push({
      ...(pageNumber !== undefined ? { pageNumber } : {}),
      mediaType,
      dataUrl: `data:${mediaType};base64,${content}`,
    });
  }
  if (skippedUnsafe > 0) {
    warnings.push(
      `${skippedUnsafe} thumbnail${skippedUnsafe === 1 ? '' : 's'} omitted: unsupported image type, invalid base64 or over the local size cap.`,
    );
  }
  if (skippedTooMany > 0) {
    warnings.push(
      `${skippedTooMany} thumbnail${skippedTooMany === 1 ? '' : 's'} over the 25-per-hit display cap were omitted.`,
    );
  }
  return { thumbnails, warnings };
}

export type HitOrder = 'returned' | 'score' | 'address';

/** The hits in display order, each with the position it was returned at. */
export function orderHits(
  hits: readonly RetrievalHitView[],
  order: HitOrder,
): { hit: RetrievalHitView; index: number }[] {
  const rows = hits.map((hit, index) => ({ hit, index }));
  // A hit without any score sorts after every scored one.
  const best = (hit: RetrievalHitView) =>
    Math.max(-1, ...hit.extracts.map((extract) => extract.relevanceScore ?? -1));
  if (order === 'score') rows.sort((a, b) => best(b.hit) - best(a.hit) || a.index - b.index);
  if (order === 'address')
    rows.sort(
      (a, b) => (a.hit.webUrl ?? '').localeCompare(b.hit.webUrl ?? '') || a.index - b.index,
    );
  return rows;
}

/**
 * Defensive view over the Graph JSON. `retrievalHits` is the documented array, but
 * sensitivityLabel is a JSON object and relevanceScore can be omitted. Unknown fields
 * are left in Raw JSON rather than discarded.
 */
export function readRetrievalHits(result: unknown): RetrievalHitsRead {
  const root = isRecord(result) ? result : null;
  const rawHits = root?.retrievalHits;
  if (!Array.isArray(rawHits)) {
    return {
      hits: [],
      shapeWarning:
        'The response did not include a retrievalHits array. Inspect Raw JSON to see what Microsoft Graph (or the synthetic provider) returned.',
    };
  }
  let invalidEntries = 0;
  const hits: RetrievalHitView[] = [];
  for (const item of rawHits) {
    if (!isRecord(item)) {
      invalidEntries += 1;
      continue;
    }
    const resourceMetadata: Record<string, string> = {};
    if (isRecord(item.resourceMetadata)) {
      for (const [key, value] of Object.entries(item.resourceMetadata)) {
        if (typeof value === 'string') resourceMetadata[key] = value;
      }
    }
    const extracts: RetrievalExtractView[] = [];
    if (Array.isArray(item.extracts)) {
      for (const rawExtract of item.extracts) {
        if (!isRecord(rawExtract) || typeof rawExtract.text !== 'string') continue;
        const score = rawExtract.relevanceScore;
        const pageNumbers = readPageNumbers(rawExtract.pageNumbers);
        extracts.push({
          text: rawExtract.text,
          ...(typeof score === 'number' && Number.isFinite(score) ? { relevanceScore: score } : {}),
          ...(pageNumbers ? { pageNumbers } : {}),
        });
      }
    }
    const label = isRecord(item.sensitivityLabel) ? item.sensitivityLabel : null;
    const thumbnailRead = readThumbnails(item.thumbnails);
    hits.push({
      ...(typeof item.webUrl === 'string' ? { webUrl: item.webUrl } : {}),
      ...(typeof item.resourceType === 'string' ? { resourceType: item.resourceType } : {}),
      ...(label && typeof label.displayName === 'string'
        ? { sensitivityLabelDisplayName: label.displayName }
        : {}),
      resourceMetadata,
      extracts,
      ...(thumbnailRead.thumbnails.length > 0 ? { thumbnails: thumbnailRead.thumbnails } : {}),
      ...(thumbnailRead.warnings.length > 0 ? { thumbnailWarnings: thumbnailRead.warnings } : {}),
    });
  }
  return {
    hits,
    shapeWarning:
      invalidEntries > 0
        ? `${invalidEntries} retrievalHits entr${invalidEntries === 1 ? 'y was' : 'ies were'} not objects and could not be displayed; see Raw JSON.`
        : null,
  };
}

export function retrievalHitTitle(hit: RetrievalHitView): string {
  for (const wanted of ['title', 'filename', 'name']) {
    const match = Object.entries(hit.resourceMetadata).find(
      ([key]) => key.toLowerCase() === wanted,
    );
    if (match?.[1]) return match[1];
  }
  return (
    Object.values(hit.resourceMetadata).find(Boolean) ?? hit.webUrl ?? 'Untitled retrieval hit'
  );
}

/** Synthetic 96x64 page thumbnails for the offline beta demo; not a Microsoft 365 image. */
const SYNTHETIC_THUMBNAIL_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAKAAAABoCAIAAAD5FmyjAAABR0lEQVR42u3aMQ4BQRiA0SGOIJHQ6YhKoVFxA73KNdSuodJrVVQaEpXYTjQkEodwA7HBWuO9G+x8+e3MrMJiewrEqxRC6DRqFiJKm+RctApxE1hgBEZgBEZgBEZggREYgREYgQmvfi58Um88y+czrCZDIU2wwAiMwAiMwHzhmOQ0YoIRGIERGIERWGAEJsRy0TGdL61XHowGfROMwAIjMBFtslK92zHBCIzACCwwAhP/MWm9O1ivT+u2myYYgRFYYP5sk/X29z8mGIERWGAERmDcRRMyvp02wX6iERiBcReNCUZgBBYYgRGY3zomXa436/VYtVI2wQiMwAhMyk1WDncQmGCBERiBERiB+eYxaX+8/O5ztupVE4zACIzA5HKT9bf7FBOMwAiMwAiMwAIjMAIjMAIjMAILjMAIjMCEzP/RsUnOFiJWd2QrH0U1sopWAAAAAElFTkSuQmCC';

interface SyntheticSource {
  title: string;
  author: string;
  url: string;
  resourceType: string;
  label?: string;
  extracts: Array<{ text: string; relevanceScore?: number }>;
}

/**
 * Synthetic retrieval fixtures. None of this comes from Microsoft 365; names, scores,
 * URLs and labels are invented examples for the offline demo.
 */
const SYNTHETIC_SOURCES: Record<RetrievalDataSource, SyntheticSource[]> = {
  sharePoint: [
    {
      title: 'Design system contribution guide (synthetic)',
      author: 'Contoso Design Ops (synthetic)',
      url: 'https://contoso.example/sites/design/Shared%20Documents/contribution-guide.docx',
      resourceType: 'driveItem',
      label: 'Synthetic — Internal',
      extracts: [
        {
          text: 'To request access to the Contoso design system workspace, submit the design tools access form in the Contoso Service Hub. The form asks for your team, your manager and the sites you need. Example content for the offline demo only.',
          relevanceScore: 0.91,
        },
      ],
    },
    {
      title: 'Design review checklist (synthetic)',
      author: 'Contoso Design Ops (synthetic)',
      url: 'https://contoso.example/sites/design/Shared%20Documents/review-checklist.docx',
      resourceType: 'listItem',
      extracts: [
        {
          text: 'Access requests are reviewed in the weekly design operations triage. Add the workspace name and the role you need. Synthetic example, not a real process.',
          relevanceScore: 0.74,
        },
      ],
    },
    {
      title: 'Design tools onboarding FAQ (synthetic)',
      author: 'Contoso Enablement (synthetic)',
      url: 'https://contoso.example/sites/design/Shared%20Documents/onboarding-faq.docx',
      resourceType: 'driveItem',
      extracts: [
        {
          text: 'Most team members receive design system access through their existing project group. If the workspace does not appear after one business day, contact the design operations mailbox listed on the service page. Synthetic example.',
          relevanceScore: 0.62,
        },
      ],
    },
  ],
  oneDriveBusiness: [
    {
      title: 'Design system onboarding notes (synthetic)',
      author: 'Synthetic author',
      url: 'https://contoso.example/personal/alex/Design%20system%20onboarding%20notes.docx',
      resourceType: 'driveItem',
      extracts: [
        {
          text: 'My onboarding notes: I requested design system access through the service hub, then asked my manager to approve the request. Store these notes in OneDrive only as synthetic demo content.',
          relevanceScore: 0.83,
        },
      ],
    },
    {
      title: 'Access request email draft (synthetic)',
      author: 'Synthetic author',
      url: 'https://contoso.example/personal/alex/Access%20request%20draft.docx',
      resourceType: 'driveItem',
      extracts: [
        {
          text: 'Draft: Please add me to the Contoso design system workspace for the current quarter. I need contributor access to the component library and planning pages. Example text.',
          relevanceScore: 0.58,
        },
      ],
    },
  ],
  externalItem: [
    {
      title: 'Service Hub — How to request design tool access (synthetic connector)',
      author: 'Contoso IT Knowledge (synthetic)',
      url: 'https://contoso.example/service-hub/kb/design-tool-access',
      resourceType: 'externalItem',
      label: 'Synthetic — Internal',
      extracts: [
        {
          text: 'Use the Design tool access request form. Choose Design system as the workspace, select your team, and submit the request. Approvals are routed to the team owner. Synthetic connector content.',
          relevanceScore: 0.88,
        },
      ],
    },
    {
      title: 'Service Hub — Access troubleshooting (synthetic connector)',
      author: 'Contoso IT Knowledge (synthetic)',
      url: 'https://contoso.example/service-hub/kb/access-troubleshooting',
      resourceType: 'externalItem',
      extracts: [
        {
          text: 'If the workspace is still unavailable, open a ticket with the service desk and include the request form confirmation number. Synthetic connector content.',
          // Deliberately omitted: connector extracts may not have a relevanceScore.
        },
      ],
    },
  ],
  sharePointEmbedded: [
    {
      title: 'Contoso Legal Agreement — Container Extract (synthetic)',
      author: 'Contoso App Container (synthetic)',
      url: 'https://contoso.sharepoint.com/contentstorage/CSP_00000000/Agreement-2026.docx',
      resourceType: 'driveItem',
      label: 'Confidential · Synthetic',
      extracts: [
        {
          text: 'Master Services Agreement Section 4.2: access to embedded client containers is governed by containerTypeId permissions and delegated user context. Synthetic SharePoint Embedded fixture.',
          relevanceScore: 0.91,
        },
      ],
    },
  ],
};

/** Build a Graph-shaped synthetic retrieval response honoring requested metadata. */
export function buildSyntheticRetrievalResult(
  draft: RetrievalDraft,
  options: { apiVersion?: GraphApiVersion; includeThumbnails?: boolean } = {},
): CopilotRetrievalResult {
  const payload = retrievalPayload(draft);
  const requested = payload.resourceMetadata ?? [];
  const sources = SYNTHETIC_SOURCES[payload.dataSource];
  const beta = options.apiVersion === 'beta';
  const hits = sources.map((source, hitIndex) => {
    const metadata: Record<string, string> = {};
    for (const field of requested) {
      const lookup = field.toLowerCase();
      if (lookup === 'title') metadata[field] = source.title;
      else if (lookup === 'author') metadata[field] = source.author;
    }
    return {
      webUrl: source.url,
      resourceType: source.resourceType,
      ...(source.label
        ? { sensitivityLabel: { displayName: source.label, isEncrypted: false } }
        : {}),
      resourceMetadata: metadata,
      extracts: source.extracts.map((extract) => ({
        text: extract.text,
        ...(extract.relevanceScore !== undefined ? { relevanceScore: extract.relevanceScore } : {}),
        ...(beta ? { pageNumbers: [Math.min(hitIndex + 1, 3)] } : {}),
      })),
      ...(beta && options.includeThumbnails
        ? {
            thumbnails: [
              {
                pageNumber: 1,
                mediaType: 'image/png',
                content: SYNTHETIC_THUMBNAIL_BASE64,
              },
            ],
          }
        : {}),
    };
  });
  return {
    result: { retrievalHits: hits },
    durationMs: 240,
    status: 200,
  };
}

/** Offline-only synthetic run used by browser preview and demo mode. */
export async function runSyntheticRetrieval(
  draft: RetrievalDraft,
  options: { apiVersion?: GraphApiVersion; includeThumbnails?: boolean } = {},
): Promise<CopilotRetrievalResult> {
  const problem = retrievalDraftProblem(draft);
  if (problem) throw new Error(problem);
  await new Promise((resolve) => setTimeout(resolve, 240));
  return buildSyntheticRetrievalResult(draft, options);
}
