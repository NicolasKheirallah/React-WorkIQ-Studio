import { beforeEach, describe, expect, it } from 'vitest';
import { listDocuments, pruneDocuments, putDocument } from './storage';

describe('browser document storage', () => {
  beforeEach(() => window.localStorage.clear());

  it('prunes the oldest documents of one collection only', async () => {
    window.localStorage.setItem(
      'workiq-studio.documents.traces',
      JSON.stringify({
        old: { document: 1, createdAt: 1, updatedAt: 1 },
        mid: { document: 2, createdAt: 2, updatedAt: 2 },
        new: { document: 3, createdAt: 3, updatedAt: 3 },
      }),
    );
    await putDocument('saved_requests', 'kept', {});

    expect(await pruneDocuments('traces', 2)).toBe(1);
    expect((await listDocuments('traces')).map((entry) => entry.id)).toEqual(['new', 'mid']);
    expect(await listDocuments('saved_requests')).toHaveLength(1);
  });

  it('limits a listing to the newest documents', async () => {
    await putDocument('traces', 'a', {});
    await putDocument('traces', 'b', {});
    expect(await listDocuments('traces', 1)).toHaveLength(1);
  });
});
