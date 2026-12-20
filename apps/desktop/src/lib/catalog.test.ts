import { describe, expect, it } from 'vitest';
import { compareWithDocumented, diffCatalogs, snapshotTools } from './catalog';

const tool = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  inputSchema: { type: 'object' as const, properties: { a: { type: 'string' as const } } },
  ...extra,
});

describe('diffCatalogs', () => {
  it('reports added, removed and changed tools', () => {
    const before = snapshotTools([
      tool('keep'),
      tool('gone'),
      tool('edit', { description: 'old' }),
    ]);
    const after = snapshotTools([
      tool('edit', { description: 'new', annotations: { destructiveHint: true } }),
      tool('keep'),
      tool('fresh'),
    ]);
    expect(diffCatalogs(before, after)).toEqual({
      added: ['fresh'],
      removed: ['gone'],
      changed: [{ name: 'edit', fields: ['description', 'safety hints'] }],
    });
  });

  it('ignores the order of keys and fields that are not part of the definition', () => {
    const before = snapshotTools([tool('a', { annotations: { x: 1, y: 2 }, policy: 'x' })]);
    const after = snapshotTools([tool('a', { annotations: { y: 2, x: 1 } })]);
    expect(diffCatalogs(before, after)).toEqual({ added: [], removed: [], changed: [] });
  });
});

describe('compareWithDocumented', () => {
  it('reports missing and extra tools and different required arguments', () => {
    const documented = [
      { name: 'fetch', inputSchema: { required: ['entityUrls'] } },
      { name: 'ask', inputSchema: {} },
    ];
    const live = [
      { name: 'fetch', inputSchema: { required: ['paths'] } },
      { name: 'new_tool', inputSchema: {} },
    ];
    expect(compareWithDocumented(documented, live)).toEqual({
      added: ['new_tool'],
      removed: ['ask'],
      changed: [{ name: 'fetch', fields: ['required arguments: paths (documented: entityUrls)'] }],
    });
  });
});
