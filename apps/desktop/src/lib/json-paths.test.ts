import { describe, expect, it } from 'vitest';
import { jsonLeaves } from './json-paths';

describe('jsonLeaves', () => {
  it('lists every leaf with a JSONPath that can be pasted', () => {
    expect(jsonLeaves({ a: [{ 'b c': 1, d: null }], e: {} }).rows).toEqual([
      { path: "$.a[0]['b c']", value: '1' },
      { path: '$.a[0].d', value: 'null' },
      { path: '$.e', value: '{}' },
    ]);
  });

  it('filters by path or value and says when it stopped early', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `item ${i}` }));
    expect(jsonLeaves(many, 'item 7', 10).rows).toEqual([{ path: '$[7].name', value: '"item 7"' }]);
    expect(jsonLeaves(many, '', 10).truncated).toBe(true);
  });
});
