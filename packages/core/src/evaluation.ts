/**
 * Pure retrieval and citation metrics for the future Evaluation Laboratory.
 * Formulas are documented and tested here; no UI or remote evaluation claims are implied.
 */

export interface RetrievalMetrics {
  precisionAtK: number;
  recallAtK: number;
  mrrAtK: number;
  ndcgAtK: number;
}

export interface RetrievalCaseInput {
  expectedIds: readonly string[];
  retrievedIds: readonly string[];
  k: number;
}

export interface CitationMetrics {
  citationPrecision: number | null;
  citationRecall: number | null;
}

export interface MetricAggregate {
  mean: number;
  count: number;
}

function validateK(k: number): number {
  if (!Number.isFinite(k) || k < 1) throw new RangeError('k must be a positive integer');
  return Math.floor(k);
}

function uniq(ids: readonly string[]): Set<string> {
  return new Set(ids.filter((id) => typeof id === 'string' && id.length > 0));
}

/**
 * Precision@K = relevant items in the first K / K.
 * Shorter result lists count missing positions as non-relevant.
 */
export function precisionAtK(
  relevantIds: readonly string[],
  retrievedIds: readonly string[],
  k: number,
): number {
  const limit = validateK(k);
  const relevant = uniq(relevantIds);
  if (relevant.size === 0) return 0;
  let hits = 0;
  for (const id of retrievedIds.slice(0, limit)) {
    if (relevant.has(id)) hits += 1;
  }
  return hits / limit;
}

/** Recall@K = relevant items in the first K / all relevant items. Zero if no relevant items exist. */
export function recallAtK(
  relevantIds: readonly string[],
  retrievedIds: readonly string[],
  k: number,
): number {
  const limit = validateK(k);
  const relevant = uniq(relevantIds);
  if (relevant.size === 0) return 0;
  let hits = 0;
  for (const id of uniq(retrievedIds.slice(0, limit))) {
    if (relevant.has(id)) hits += 1;
  }
  return hits / relevant.size;
}

/** Mean reciprocal rank of the first relevant item in the top K (0 when none is found). */
export function meanReciprocalRankAtK(
  relevantIds: readonly string[],
  retrievedIds: readonly string[],
  k: number,
): number {
  const limit = validateK(k);
  const relevant = uniq(relevantIds);
  if (relevant.size === 0) return 0;
  for (let index = 0; index < Math.min(limit, retrievedIds.length); index += 1) {
    const id = retrievedIds[index];
    if (id !== undefined && relevant.has(id)) return 1 / (index + 1);
  }
  return 0;
}

/**
 * Binary-gain nDCG@K with the standard log2(rank + 1) discount.
 * Duplicate IDs only receive credit at their first occurrence.
 */
export function ndcgAtK(
  relevantIds: readonly string[],
  retrievedIds: readonly string[],
  k: number,
): number {
  const limit = validateK(k);
  const relevant = uniq(relevantIds);
  if (relevant.size === 0) return 0;

  const seen = new Set<string>();
  let dcg = 0;
  for (let index = 0; index < Math.min(limit, retrievedIds.length); index += 1) {
    const id = retrievedIds[index];
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    if (relevant.has(id)) dcg += 1 / Math.log2(index + 2);
  }

  const idealHits = Math.min(limit, relevant.size);
  let idcg = 0;
  for (let index = 0; index < idealHits; index += 1) {
    idcg += 1 / Math.log2(index + 2);
  }
  return idcg === 0 ? 0 : dcg / idcg;
}

export function evaluateRetrievalCase(input: RetrievalCaseInput): RetrievalMetrics {
  const { expectedIds, retrievedIds, k } = input;
  return {
    precisionAtK: precisionAtK(expectedIds, retrievedIds, k),
    recallAtK: recallAtK(expectedIds, retrievedIds, k),
    mrrAtK: meanReciprocalRankAtK(expectedIds, retrievedIds, k),
    ndcgAtK: ndcgAtK(expectedIds, retrievedIds, k),
  };
}

/**
 * Citation precision = cited sources that are in the expected source set / cited sources.
 * Citation recall = expected sources that were cited / expected sources.
 * Undefined denominators return null instead of fabricating a perfect score.
 */
export function citationMetrics(
  expectedSourceIds: readonly string[],
  citedSourceIds: readonly string[],
): CitationMetrics {
  const expected = uniq(expectedSourceIds);
  const cited = uniq(citedSourceIds);
  let hits = 0;
  for (const id of cited) if (expected.has(id)) hits += 1;
  return {
    citationPrecision: cited.size === 0 ? null : hits / cited.size,
    citationRecall: expected.size === 0 ? null : hits / expected.size,
  };
}

export function aggregateMetric(values: readonly (number | null | undefined)[]): MetricAggregate {
  const valid = values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  if (valid.length === 0) return { mean: 0, count: 0 };
  return { mean: valid.reduce((sum, value) => sum + value, 0) / valid.length, count: valid.length };
}

export function errorRate(total: number, failed: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, failed / total));
}

/**
 * Cost is only computable from provider-reported usage/credits. This helper does arithmetic on
 * supplied figures and never invents a price or treats a missing value as zero.
 */
export function costFromReportedUsage(
  usage: readonly (number | null | undefined)[],
): number | null {
  const valid = usage.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  if (valid.length !== usage.length || valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0);
}
