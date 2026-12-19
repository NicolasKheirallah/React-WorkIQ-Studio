import { describe, expect, it } from 'vitest';
import {
  aggregateMetric,
  citationMetrics,
  costFromReportedUsage,
  errorRate,
  evaluateRetrievalCase,
  meanReciprocalRankAtK,
  ndcgAtK,
  precisionAtK,
  recallAtK,
} from './evaluation';

describe('retrieval metrics', () => {
  const relevant = ['a', 'b', 'c'];
  const retrieved = ['x', 'a', 'y', 'b'];

  it('computes precision and recall at K with deduplicated relevant IDs', () => {
    expect(precisionAtK(relevant, retrieved, 2)).toBeCloseTo(0.5);
    expect(precisionAtK(['a', 'a'], ['a'], 2)).toBeCloseTo(0.5);
    expect(recallAtK(relevant, retrieved, 4)).toBeCloseTo(2 / 3);
    expect(recallAtK(relevant, retrieved, 2)).toBeCloseTo(1 / 3);
  });

  it('uses K as the precision denominator even for short result lists', () => {
    expect(precisionAtK(['a'], ['a'], 4)).toBeCloseTo(0.25);
  });

  it('computes reciprocal rank and returns zero when nothing relevant is found', () => {
    expect(meanReciprocalRankAtK(relevant, retrieved, 4)).toBe(0.5);
    expect(meanReciprocalRankAtK(relevant, ['x', 'y'], 4)).toBe(0);
    expect(meanReciprocalRankAtK([], ['x'], 4)).toBe(0);
  });

  it('computes binary nDCG with rank discount and duplicate suppression', () => {
    expect(ndcgAtK(['a', 'b'], ['a', 'b'], 2)).toBeCloseTo(1);
    expect(ndcgAtK(['a', 'b'], ['x', 'a', 'b'], 3)).toBeGreaterThan(0);
    expect(ndcgAtK(['a', 'b'], ['x', 'a', 'b'], 3)).toBeLessThan(1);
    expect(ndcgAtK(['a'], ['a', 'a'], 2)).toBeCloseTo(1);
    expect(ndcgAtK(['a'], ['x'], 2)).toBe(0);
  });

  it('returns a complete metric object and rejects invalid k', () => {
    const metrics = evaluateRetrievalCase({ expectedIds: relevant, retrievedIds: retrieved, k: 4 });
    expect(metrics).toMatchObject({
      precisionAtK: 0.5,
      mrrAtK: 0.5,
    });
    expect(metrics.ndcgAtK).toBeGreaterThan(0);
    expect(() => precisionAtK(relevant, retrieved, 0)).toThrow(RangeError);
  });
});

describe('citations, aggregates and cost', () => {
  it('leaves undefined citation denominators as null', () => {
    expect(citationMetrics(['a', 'b'], ['a', 'x'])).toEqual({
      citationPrecision: 0.5,
      citationRecall: 0.5,
    });
    expect(citationMetrics([], [])).toEqual({ citationPrecision: null, citationRecall: null });
    expect(citationMetrics(['a'], [])).toEqual({ citationPrecision: null, citationRecall: 0 });
  });

  it('aggregates only finite metrics and reports the count', () => {
    expect(aggregateMetric([1, null, 0.5, undefined, 0])).toEqual({ mean: 0.5, count: 3 });
    expect(aggregateMetric([null, undefined])).toEqual({ mean: 0, count: 0 });
  });

  it('computes error rate safely', () => {
    expect(errorRate(10, 2)).toBeCloseTo(0.2);
    expect(errorRate(0, 2)).toBe(0);
    expect(errorRate(2, 5)).toBe(1);
  });

  it('never invents cost when any usage figure is missing', () => {
    expect(costFromReportedUsage([0.25, 0.5])).toBeCloseTo(0.75);
    expect(costFromReportedUsage([0.25, null])).toBeNull();
    expect(costFromReportedUsage([])).toBeNull();
  });
});
