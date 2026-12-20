import { describe, expect, it } from 'vitest';
import { queryHints, summariseHits } from './retrieval-insights';

const hit = (webUrl: string | undefined, meta: Record<string, string> = {}, label?: string) => ({
  webUrl,
  resourceType: 'listItem',
  resourceMetadata: meta,
  sensitivityLabelDisplayName: label,
  extracts: [],
});

describe('summariseHits', () => {
  it('counts duplicates, hosts, unlabelled and stale hits', () => {
    const summary = summariseHits(
      [
        hit('https://a.test/sites/x/1.docx', { lastModifiedDateTime: '2020-01-01T00:00:00Z' }),
        hit('https://a.test/sites/x/1.docx', {}, 'General'),
        hit('https://b.test/2.pdf'),
        hit(undefined),
      ],
      new Date('2026-12-20'),
    );
    expect(summary).toEqual({
      duplicates: 1,
      missingUrl: 1,
      unlabelled: 3,
      stale: 1,
      hosts: [
        ['a.test', 2],
        ['b.test', 1],
      ],
      types: [['listItem', 4]],
    });
  });
});

describe('queryHints', () => {
  it('suggests one specific sentence and says nothing about a good query', () => {
    expect(queryHints('budget', '')).toHaveLength(1);
    expect(queryHints('What is the plan? Who owns it?', '')).toHaveLength(1);
    expect(queryHints('What changed in the launch plan this week?', 'Path:"x"')).toEqual([]);
  });
});
