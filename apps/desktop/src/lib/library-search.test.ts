import { describe, expect, it } from 'vitest';
import { searchLibrary } from './library-search';

describe('searchLibrary', () => {
  const saved = [
    { id: 's1', name: 'Budget mail', toolName: 'fetch', arguments: { entityUrls: ['/me'] } },
  ];
  const traces = [
    {
      id: 't1',
      toolName: 'ask',
      timestamp: '2026-12-20T10:00:00Z',
      response: { ok: true },
      request: { arguments: { question: 'budget?' } },
    },
    { id: 't2', timestamp: '2026-12-20T09:00:00Z', response: { ok: false }, request: {} },
  ];

  it('finds saved requests, past calls and tools by name or arguments', () => {
    const found = searchLibrary('budget', saved, traces, [{ name: 'get_budget' }]);
    expect(found.map((item) => [item.group, item.focus])).toEqual([
      ['Saved requests', 'request:s1'],
      ['Past calls', 'trace:t1'],
      ['Tools', ''],
    ]);
  });

  it('stays out of the way until something is typed', () => {
    expect(searchLibrary('a', saved, traces, [])).toEqual([]);
  });
});
