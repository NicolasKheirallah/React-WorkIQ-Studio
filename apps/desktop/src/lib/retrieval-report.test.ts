import { describe, expect, it } from 'vitest';
import type { CopilotRetrievalResult } from './ipc-types';
import {
  buildSyntheticRetrievalResult,
  DEFAULT_RETRIEVAL_DRAFT,
  retrievalPayload,
  type RetrievalHitView,
} from './retrieval';
import {
  bestHitScore,
  buildRetrievalJsonReport,
  buildRetrievalMarkdownReport,
  compareRetrievalHits,
  reportedUsageFields,
  type RetrievalRun,
} from './retrieval-report';

function hit(
  webUrl: string | undefined,
  score: number | undefined,
  title = webUrl ?? 'Untitled',
): RetrievalHitView {
  return {
    ...(webUrl ? { webUrl } : {}),
    resourceMetadata: { title },
    extracts: [
      {
        text: `Extract for ${title}`,
        ...(score !== undefined ? { relevanceScore: score } : {}),
      },
    ],
  };
}

describe('reported usage', () => {
  it('returns nothing when a response reports no usage or cost', () => {
    expect(reportedUsageFields({ retrievalHits: [] })).toEqual([]);
    expect(reportedUsageFields(null)).toEqual([]);
  });

  it('serialises only usage/cost fields that are present, including nested values', () => {
    expect(
      reportedUsageFields({
        retrievalHits: [],
        usage: { inputTokens: 120, outputTokens: 8, totalTokens: 128 },
        cost: { currency: 'USD', amount: 0.1 },
        requestId: 'ignored',
      }),
    ).toEqual([
      { path: 'usage.inputTokens', value: '120' },
      { path: 'usage.outputTokens', value: '8' },
      { path: 'usage.totalTokens', value: '128' },
      { path: 'cost.currency', value: 'USD' },
      { path: 'cost.amount', value: '0.1' },
    ]);
  });
});

describe('hit comparison', () => {
  it('matches by normalized URL, preserves normalized identity and reports scores and movement', () => {
    const comparison = compareRetrievalHits(
      [
        hit('https://Contoso.example/a', 0.9, 'A'),
        hit('https://contoso.example/b', 0.7, 'B'),
        hit('https://contoso.example/only-a', undefined, 'Only A'),
      ],
      [
        hit('https://contoso.example/b', 0.8, 'B'),
        hit('https://contoso.example/c', 0.6, 'C'),
        hit('https://contoso.example/a', 0.95, 'A'),
      ],
    );
    expect(comparison.shared).toBe(2);
    expect(comparison.onlyA).toBe(1);
    expect(comparison.onlyB).toBe(1);
    expect(comparison.identicalOrder).toBe(false);
    const byUrl = Object.fromEntries(
      comparison.rows.map((row) => [row.webUrl?.split('/').pop() ?? row.title, row]),
    );
    expect(byUrl.a).toMatchObject({
      status: 'shared',
      aRank: 1,
      bRank: 3,
      rankMovement: -2,
      aScore: 0.9,
      bScore: 0.95,
      scoreDelta: 0.05,
    });
    expect(byUrl.b).toMatchObject({
      status: 'shared',
      aRank: 2,
      bRank: 1,
      rankMovement: 1,
      scoreDelta: 0.1,
    });
    expect(byUrl['only-a']).toMatchObject({ status: 'only-a', aRank: 3 });
    expect(byUrl.c).toMatchObject({ status: 'only-b', bRank: 2, bScore: 0.6 });
    expect(byUrl['only-a']?.bScore).toBeUndefined();
  });

  it('does not treat an absent relevance score as zero and detects identical order', () => {
    const first = [hit('https://contoso.example/a', undefined, 'A')];
    const second = [hit('https://contoso.example/a', undefined, 'A')];
    const comparison = compareRetrievalHits(first, second);
    expect(comparison.identicalOrder).toBe(true);
    expect(comparison.rows[0]?.aScore).toBeUndefined();
    expect(comparison.rows[0]?.scoreDelta).toBeUndefined();
    expect(bestHitScore(hit('https://contoso.example/a', undefined))).toBeUndefined();
  });

  it('uses the title and first extract as a stable fallback when no URL exists', () => {
    const comparison = compareRetrievalHits(
      [hit(undefined, 0.3, 'Same title')],
      [hit(undefined, 0.3, 'Same title')],
    );
    expect(comparison.shared).toBe(1);
    expect(comparison.rows[0]?.webUrl).toBeUndefined();
  });
});

function run(
  slot: 'A' | 'B',
  dataSource: 'sharePoint' | 'externalItem',
  options: { query?: string; apiVersion?: 'v1.0' | 'beta' } = {},
): RetrievalRun {
  const draft = { ...DEFAULT_RETRIEVAL_DRAFT, dataSource };
  if (options.query) draft.queryString = options.query;
  const payload = retrievalPayload(draft);
  return {
    id: `run-${slot}`,
    slot,
    mode: 'demo',
    payload,
    apiVersion: options.apiVersion ?? 'v1.0',
    includeThumbnails: false,
    result: buildSyntheticRetrievalResult(draft, { apiVersion: options.apiVersion ?? 'v1.0' }),
    durationMs: 240,
    latencyScope: 'request',
  };
}

describe('retrieval report builders', () => {
  it('builds a sanitized JSON report with comparison and no invented cost', () => {
    const report = buildRetrievalJsonReport(
      [run('A', 'sharePoint'), run('B', 'externalItem')],
      { generatedAt: '2026-12-20T00:00:00.000Z' },
    );
    expect(report.kind).toBe('workiq-studio.retrieval-report');
    expect(report.schemaVersion).toBe(1);
    expect(report.generatedAt).toBe('2026-12-20T00:00:00.000Z');
    expect(report.runs.map((entry) => entry.hitCount)).toEqual([3, 2]);
    expect(report.runs[0]?.bestScore).toBe(0.91);
    expect(report.runs[0]?.reportedUsage).toEqual([]);
    expect(report.comparison).toMatchObject({ shared: 0, onlyA: 3, onlyB: 2 });
    expect(report.notes.join(' ')).toContain('Synthetic demo');
  });

  it('renders Markdown with badges, latency, usage reporting, hits and the comparison table', () => {
    const markdown = buildRetrievalMarkdownReport(
      [run('A', 'sharePoint'), run('B', 'externalItem')],
      { generatedAt: '2026-12-20T00:00:00.000Z' },
    );
    expect(markdown).toContain('# Copilot Retrieval report');
    expect(markdown).toContain('SYNTHETIC DEMO — NOT MICROSOFT 365');
    expect(markdown).toContain('Latency: 240 ms');
    expect(markdown).toContain('Reported usage/cost: not present in this response');
    expect(markdown).toContain('Design system contribution guide (synthetic)');
    expect(markdown).toContain('## Side-by-side comparison');
    expect(markdown).toContain('| only-a |');
    expect(markdown).toContain('| only-b |');
    expect(markdown).toContain('no relevanceScore returned');
  });

  it('redacts credential-shaped text in both JSON and Markdown exports', () => {
    const secret = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
    const unsafeRun = run('A', 'sharePoint', { query: `launch ${secret}` });
    const report = buildRetrievalJsonReport([unsafeRun]);
    const markdown = buildRetrievalMarkdownReport([unsafeRun]);
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(markdown).not.toContain(secret);
    expect(JSON.stringify(report)).toContain('[REDACTED]');
  });

  it('reports usage fields in Markdown when the response supplied them', () => {
    const supplied: CopilotRetrievalResult = {
      result: { retrievalHits: [], usage: { inputTokens: 12, outputTokens: 4 } },
      durationMs: 10,
      status: 200,
    };
    const suppliedRun = { ...run('A', 'sharePoint'), result: supplied };
    const markdown = buildRetrievalMarkdownReport([suppliedRun]);
    expect(markdown).toContain('Reported usage.inputTokens: 12');
    expect(markdown).toContain('Reported usage.outputTokens: 4');
    expect(markdown).toContain('_No retrieval hits returned._');
  });
});
