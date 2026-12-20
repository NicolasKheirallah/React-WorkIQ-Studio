import { describe, expect, it } from 'vitest';
import {
  extractRetrievalResults,
  retrievalProblem,
  toolResultIsError,
  toolResultSummary,
} from './mcp-result';

const retrieval = (payload: Record<string, unknown>) => ({
  content: [],
  structuredContent: { 'application/vnd.ms-workiq.retrieval': payload },
  isError: false,
});

describe('retrieval sources', () => {
  it('takes titles from resourceMetadata, then from the file name', () => {
    const sources = extractRetrievalResults(
      retrieval({
        results: [
          {
            webUrl: 'https://contoso.sharepoint.com/sites/a/Shared/plan.docx',
            resourceMetadata: { document: { title: 'Customer identity requirements' } },
          },
          { webUrl: 'https://contoso.sharepoint.com/sites/a/Launch%20plan.pptx' },
          { webUrl: 'https://contoso.sharepoint.com/_layouts/15/Doc.aspx?sourcedoc=1' },
        ],
      }),
    )!;
    expect(sources.map((source) => source.title)).toEqual([
      'Customer identity requirements',
      'Launch plan.pptx',
      'Source 3',
    ]);
  });
});

describe('retrieval that did not finish', () => {
  it('counts stoppedReason error as a failure even without isError', () => {
    const result = retrieval({
      results: [],
      stoppedReason: 'error',
      error: 'Denied by policy',
      errorCode: 'PolicyDenied',
      retryAfterSeconds: 30,
    });
    expect(toolResultIsError(result)).toBe(true);
    expect(toolResultSummary(result)).toBe(
      'Retrieval failed. Denied by policy Code: PolicyDenied. Retry after 30 s.',
    );
  });

  it('warns about a cancelled run and says nothing about a completed one', () => {
    const cancelled = retrieval({ results: [], stoppedReason: 'cancelled' });
    expect(toolResultIsError(cancelled)).toBe(false);
    expect(retrievalProblem(cancelled)!.message).toContain('may be incomplete');
    expect(retrievalProblem(retrieval({ results: [], stoppedReason: 'completed' }))).toBeNull();
  });
});
