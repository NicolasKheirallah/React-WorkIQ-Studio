import { describe, expect, it } from 'vitest';
import { fromHttpFile, fromPostman, isPostman, toHttpFile, toPostman } from './interchange';
import type { SavedRequest } from './ipc-types';

const requests: SavedRequest[] = [
  {
    id: '1',
    name: 'Fetch rows',
    createdAt: '',
    toolName: 'fetch',
    transportKind: 'demo',
    arguments: { a: 1 },
  },
];

describe('interchange', () => {
  it('round-trips through a Postman collection without carrying a token', () => {
    const file = toPostman(requests);
    expect(isPostman(JSON.parse(file))).toBe(true);
    expect(file).toContain('Bearer {{mcp_token}}');
    const { requests: back, skipped } = fromPostman(JSON.parse(file));
    expect(skipped).toBe(0);
    expect(back[0]).toMatchObject({ name: 'Fetch rows', toolName: 'fetch', arguments: { a: 1 } });
  });

  it('round-trips through .http and skips what is not a tool call', () => {
    const file = `${toHttpFile(requests)}\n### other\nGET https://example.com\n`;
    const { requests: back, skipped } = fromHttpFile(file);
    expect(back.map((entry) => entry.name)).toEqual(['Fetch rows']);
    expect(skipped).toBe(1);
  });

  it('keeps folder names from nested items', () => {
    const body = { mode: 'raw', raw: '{"method":"tools/call","params":{"name":"ask"}}' };
    const nested = { item: [{ name: 'Team', item: [{ name: 'q', request: { body } }] }] };
    expect(fromPostman(nested).requests[0]).toMatchObject({ folder: 'Team', arguments: {} });
  });
});
