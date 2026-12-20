import { describe, expect, it, vi } from 'vitest';
import {
  diffEvaluations,
  evaluationReport,
  parseDataset,
  readEvaluationRun,
  runEvaluation,
  summarise,
  waitForSlot,
} from './evaluation';

const dataset = [
  '{"id":"a","query":"launch plan","expectedUrls":["https://Contoso.example/Plan/"]}',
  '{"query":"no truth"}',
].join('\n');

describe('dataset', () => {
  it('reads JSONL, numbering cases that have no id', () => {
    expect(parseDataset(dataset).map((entry) => entry.id)).toEqual(['a', 'case-2']);
    expect(() => parseDataset('{"id":"a"}')).toThrow('Line 1');
    expect(() => parseDataset('{"id":"a","query":"q"}\n{"id":"a","query":"q"}')).toThrow('Line 2');
  });
});

describe('runEvaluation', () => {
  it('scores recall and rank, and only reruns what did not succeed', async () => {
    const cases = parseDataset(dataset);
    const search = vi
      .fn()
      .mockResolvedValueOnce({
        urls: ['https://other', 'https://contoso.example/plan'],
        durationMs: 5,
      })
      .mockRejectedValueOnce(new Error('boom'));
    const first = await runEvaluation(cases, [], search);
    expect(first[0]).toMatchObject({ recall: 1, rank: 2 });
    expect(first[1]).toMatchObject({ error: 'boom' });
    expect(summarise(first)).toMatchObject({ scored: 1, failed: 1, hitRate: 1, mrr: 0.5 });

    search.mockResolvedValueOnce({ urls: [], durationMs: 1 });
    const second = await runEvaluation(cases, first, search);
    expect(search).toHaveBeenCalledTimes(3);
    expect(second[1]!.error).toBeUndefined();

    const worse = second.map((row) => (row.id === 'a' ? { ...row, recall: 0, rank: 0 } : row));
    expect(diffEvaluations(second, worse)).toEqual(['a: recall 100% → 0%, rank 2 → none']);
    expect(evaluationReport(worse, second)).toContain('a: recall 100% → 0%');
    expect(
      readEvaluationRun(JSON.stringify({ kind: 'workiq-studio-eval-run', cases: second })),
    ).toHaveLength(2);
  });

  it('stops at a throttled answer instead of spending more requests', async () => {
    const search = vi.fn().mockRejectedValue({ code: 'throttled', message: 'Too many requests' });
    const rows = await runEvaluation(parseDataset(dataset), [], search);
    expect(search).toHaveBeenCalledTimes(1);
    expect(rows).toHaveLength(1);
  });

  it('measures how stable the sources are over repeated runs and names what changed', async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce({ urls: ['https://a', 'https://b'], durationMs: 1 })
      .mockResolvedValueOnce({ urls: ['https://b', 'https://a'], durationMs: 1 })
      .mockResolvedValueOnce({ urls: ['https://a'], durationMs: 1 });
    const pause = vi.fn(async () => {});
    const [row] = await runEvaluation(parseDataset('{"id":"a","query":"q"}'), [], search, {
      repeats: 3,
      pause,
    });
    expect(pause).toHaveBeenCalledTimes(3);
    expect(row!.stability).toBeCloseTo(2 / 3);
    expect(diffEvaluations([row!], [{ ...row!, urls: ['a', 'c'] }])).toEqual([
      'a: sources: 1 new, 1 gone',
    ]);
  });

  it('waits once the hourly limit is used up', () => {
    const now = 10_000_000;
    expect(waitForSlot([], now)).toBe(0);
    expect(
      waitForSlot(
        Array.from({ length: 200 }, () => now - 1000),
        now,
      ),
    ).toBe(3_599_000);
    expect(
      waitForSlot(
        Array.from({ length: 200 }, () => now - 3_600_001),
        now,
      ),
    ).toBe(0);
  });
});
