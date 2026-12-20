import { MAX_FILTER_CHARS, MAX_METADATA_FIELDS, parseList, QUERY_MAX_CHARS } from './retrieval';
import type { CopilotRetrievalResult } from './ipc-types';

export const SEARCH_MAX_PAGE_SIZE = 100;
export const SEARCH_DEFAULT_PAGE_SIZE = 25;

export interface CopilotSearchDraft {
  query: string;
  pageSize: string;
  filterExpression: string;
  resourceMetadataNames: string;
}

export const DEFAULT_SEARCH_DRAFT: CopilotSearchDraft = {
  query: 'quarterly budget analysis',
  pageSize: String(SEARCH_DEFAULT_PAGE_SIZE),
  filterExpression: '',
  resourceMetadataNames: 'title, author',
};

export interface CopilotSearchHitView {
  webUrl?: string;
  preview?: string;
  resourceType?: string;
  resourceMetadata: Record<string, string>;
}

export interface CopilotSearchParsed {
  totalCount?: number;
  hits: CopilotSearchHitView[];
  shapeWarning: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function searchDraftProblem(draft: CopilotSearchDraft): string | null {
  const query = draft.query.trim();
  if (!query) return 'Enter a natural-language query before running Copilot Search.';
  if (Array.from(query).length > QUERY_MAX_CHARS) {
    return `The query is ${Array.from(query).length.toLocaleString()} characters; Copilot Search accepts at most ${QUERY_MAX_CHARS.toLocaleString()}.`;
  }
  const pageSize = Number(draft.pageSize);
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > SEARCH_MAX_PAGE_SIZE) {
    return `pageSize must be a whole number from 1 to ${SEARCH_MAX_PAGE_SIZE}.`;
  }
  if (Array.from(draft.filterExpression.trim()).length > MAX_FILTER_CHARS) {
    return `The filter expression exceeds the ${MAX_FILTER_CHARS.toLocaleString()}-character local safety limit.`;
  }
  const meta = parseList(draft.resourceMetadataNames);
  if (meta.length > MAX_METADATA_FIELDS) {
    return `Request at most ${MAX_METADATA_FIELDS} resourceMetadataNames fields.`;
  }
  return null;
}

export function buildSearchPayload(draft: CopilotSearchDraft): Record<string, unknown> {
  const filter = draft.filterExpression.trim();
  const meta = parseList(draft.resourceMetadataNames);
  return {
    query: draft.query.trim(),
    pageSize: Number(draft.pageSize),
    ...(filter ? { dataSources: { oneDrive: { filterExpression: filter } } } : {}),
    ...(meta.length > 0 ? { resourceMetadataNames: meta } : {}),
  };
}

export function parseCopilotSearchResult(result: unknown): CopilotSearchParsed {
  if (!isRecord(result) || !Array.isArray(result.searchHits)) {
    return {
      hits: [],
      shapeWarning:
        'The response did not include a searchHits array. Inspect Raw JSON to see what Graph returned.',
    };
  }
  const hits: CopilotSearchHitView[] = [];
  for (const item of result.searchHits) {
    if (!isRecord(item)) continue;
    const resourceMetadata: Record<string, string> = {};
    if (isRecord(item.resourceMetadata)) {
      for (const [k, v] of Object.entries(item.resourceMetadata)) {
        if (typeof v === 'string') resourceMetadata[k] = v;
      }
    }
    hits.push({
      ...(typeof item.webUrl === 'string' ? { webUrl: item.webUrl } : {}),
      ...(typeof item.preview === 'string' ? { preview: item.preview } : {}),
      ...(typeof item.resourceType === 'string' ? { resourceType: item.resourceType } : {}),
      resourceMetadata,
    });
  }
  return {
    ...(typeof result.totalCount === 'number' ? { totalCount: result.totalCount } : {}),
    hits,
    shapeWarning: null,
  };
}

export async function runSyntheticCopilotSearch(
  draft: CopilotSearchDraft,
): Promise<CopilotSearchResult> {
  const problem = searchDraftProblem(draft);
  if (problem) throw new Error(problem);
  await new Promise((resolve) => setTimeout(resolve, 180));
  const requested = parseList(draft.resourceMetadataNames);
  const makeMeta = (title: string, author: string) => {
    const out: Record<string, string> = {};
    for (const field of requested) {
      const lower = field.toLowerCase();
      if (lower === 'title') out[field] = title;
      if (lower === 'author') out[field] = author;
    }
    return out;
  };
  return {
    result: {
      totalCount: 2,
      searchHits: [
        {
          webUrl:
            'https://contoso-my.sharepoint.com/personal/alex_contoso_com/Documents/Finance/Q4-Budget-Analysis.xlsx',
          preview:
            'Q4 budget variance summary: cloud infrastructure spend is 6% under forecast; Copilot Credits allocation tracked separately. Synthetic beta search fixture.',
          resourceType: 'driveItem',
          resourceMetadata: makeMeta('Q4-Budget-Analysis.xlsx (synthetic)', 'Alex Rivera'),
        },
        {
          webUrl:
            'https://contoso-my.sharepoint.com/personal/alex_contoso_com/Documents/Launch/Contoso-Launch-Checklist.docx',
          preview:
            'Launch readiness checklist covering security review, tenant enablement, and OneDrive hybrid search validation. Synthetic beta search fixture.',
          resourceType: 'driveItem',
          resourceMetadata: makeMeta('Contoso-Launch-Checklist.docx (synthetic)', 'Priya Nair'),
        },
      ],
    },
    durationMs: 180,
    status: 200,
  };
}

export type CopilotSearchResult = CopilotRetrievalResult;
