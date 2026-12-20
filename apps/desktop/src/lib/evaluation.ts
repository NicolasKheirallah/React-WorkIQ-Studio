/**
 * A small evaluation of retrieval: run a dataset of queries, check which expected sources came
 * back, and compare with an earlier run. It measures retrieval only, not answer quality.
 */

export interface EvalCase {
  id: string;
  query: string;
  expectedUrls: string[];
  tags: string[];
}

export interface EvalResult {
  id: string;
  query: string;
  hits: number;
  /** Share of expected sources that came back; absent when the case expects none. */
  recall?: number;
  /** Position of the first expected source, 1-based; 0 when none came back. */
  rank?: number;
  durationMs: number;
  error?: string;
  /** Sources returned, normalised, so two runs (or two profiles) can be told apart. */
  urls?: string[];
  /** With repeated runs: the share that returned the same set of sources as the first. */
  stability?: number;
}

export const MAX_CASES = 500;
/** The documented Retrieval API limit per user. */
export const REQUESTS_PER_HOUR = 200;
const HOUR = 3_600_000;

export function parseDataset(text: string): EvalCase[] {
  const seen = new Set<string>();
  const cases: EvalCase[] = [];
  text.split('\n').forEach((line, index) => {
    if (!line.trim()) return;
    const fail = (why: string) => new Error(`Line ${index + 1}: ${why}`);
    let entry: Record<string, unknown>;
    try {
      entry = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw fail('not valid JSON.');
    }
    const query = typeof entry?.query === 'string' ? entry.query.trim() : '';
    if (!query) throw fail('needs a "query".');
    if (query.length > 1500) throw fail('the query is longer than 1,500 characters.');
    const id = typeof entry.id === 'string' && entry.id ? entry.id : `case-${index + 1}`;
    if (seen.has(id)) throw fail(`the id "${id}" is used twice.`);
    seen.add(id);
    const strings = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    cases.push({ id, query, expectedUrls: strings(entry.expectedUrls), tags: strings(entry.tags) });
  });
  if (cases.length > MAX_CASES) throw new Error(`A dataset holds at most ${MAX_CASES} cases.`);
  return cases;
}

function normalise(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${decodeURIComponent(parsed.pathname)}${parsed.search}`
      .replace(/\/$/, '')
      .toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((url) => b.includes(url));

/** `got` is already normalised. */
function score(entry: EvalCase, got: readonly string[]): Pick<EvalResult, 'recall' | 'rank'> {
  if (entry.expectedUrls.length === 0) return {};
  const expected = new Set(entry.expectedUrls.map(normalise));
  const found = [...expected].filter((url) => got.includes(url)).length;
  return { recall: found / expected.size, rank: got.findIndex((url) => expected.has(url)) + 1 };
}

/** Milliseconds to wait before another request fits in the rolling hour. */
export function waitForSlot(sent: readonly number[], now: number): number {
  const recent = sent.filter((at) => now - at < HOUR);
  return recent.length < REQUESTS_PER_HOUR
    ? 0
    : recent[recent.length - REQUESTS_PER_HOUR]! + HOUR - now;
}

export async function runEvaluation(
  cases: readonly EvalCase[],
  previous: readonly EvalResult[],
  search: (query: string) => Promise<{ urls: string[]; durationMs: number }>,
  options: {
    signal?: AbortSignal;
    pause?: (entry: EvalCase) => Promise<void>;
    onResult?: (results: EvalResult[]) => void;
    /** Calls per case. The first is scored; the rest measure how stable the sources are. */
    repeats?: number;
  } = {},
): Promise<EvalResult[]> {
  const done = new Map(previous.filter((row) => !row.error).map((row) => [row.id, row]));
  const results = () => cases.flatMap((entry) => done.get(entry.id) ?? []);
  const repeats = Math.max(1, Math.min(options.repeats ?? 1, 5));
  for (const entry of cases) {
    if (options.signal?.aborted) break;
    if (done.has(entry.id)) continue;
    const base = { id: entry.id, query: entry.query };
    const runs: Array<{ urls: string[]; durationMs: number }> = [];
    let failure: { code?: string; message?: string } | undefined;
    for (let index = 0; index < repeats; index += 1) {
      await options.pause?.(entry);
      if (options.signal?.aborted) break;
      try {
        const { urls, durationMs } = await search(entry.query);
        runs.push({ urls: urls.map(normalise), durationMs });
      } catch (caught) {
        failure = caught as { code?: string; message?: string };
        break;
      }
    }
    const first = runs[0];
    if (!first && !failure) break;
    done.set(
      entry.id,
      failure
        ? { ...base, hits: 0, durationMs: 0, error: failure.message ?? 'Failed.' }
        : {
            ...base,
            hits: first!.urls.length,
            durationMs: first!.durationMs,
            urls: first!.urls,
            ...score(entry, first!.urls),
            ...(runs.length > 1
              ? {
                  stability:
                    runs.filter((run) => sameSet(run.urls, first!.urls)).length / runs.length,
                }
              : {}),
          },
    );
    options.onResult?.(results());
    // A throttled user stays throttled for a while; nothing is retried on their behalf.
    if (failure && /throttl|429|too many/i.test(`${failure.code} ${failure.message}`)) break;
  }
  return results();
}

const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;

export function summarise(results: readonly EvalResult[]) {
  const scored = results.filter((row) => row.recall !== undefined && !row.error);
  const mean = (pick: (row: EvalResult) => number) =>
    scored.length ? scored.reduce((sum, row) => sum + pick(row), 0) / scored.length : 0;
  return {
    cases: results.length,
    scored: scored.length,
    failed: results.filter((row) => row.error).length,
    hitRate: mean((row) => (row.rank ? 1 : 0)),
    meanRecall: mean((row) => row.recall ?? 0),
    mrr: mean((row) => (row.rank ? 1 / row.rank : 0)),
    stability: average(results.flatMap((row) => row.stability ?? [])),
  };
}

const percent = (value?: number) => (value === undefined ? 'n/a' : `${Math.round(value * 100)}%`);

export function diffEvaluations(
  baseline: readonly EvalResult[],
  current: readonly EvalResult[],
): string[] {
  return current.flatMap((row) => {
    const before = baseline.find((entry) => entry.id === row.id);
    if (!before) return [];
    if (!before.error !== !row.error) {
      return [`${row.id}: ${row.error ? 'now fails' : 'no longer fails'}`];
    }
    const changes: string[] = [];
    if (before.recall !== row.recall || before.rank !== row.rank) {
      changes.push(
        `recall ${percent(before.recall)} → ${percent(row.recall)}, rank ${before.rank || 'none'} → ${row.rank || 'none'}`,
      );
    }
    if (before.urls && row.urls && !sameSet(before.urls, row.urls)) {
      const added = row.urls.filter((url) => !before.urls!.includes(url)).length;
      const gone = before.urls.filter((url) => !row.urls!.includes(url)).length;
      changes.push(`sources: ${added} new, ${gone} gone`);
    }
    return changes.length ? [`${row.id}: ${changes.join('; ')}`] : [];
  });
}

export function evaluationReport(
  results: readonly EvalResult[],
  baseline: readonly EvalResult[] = [],
): string {
  const total = summarise(results);
  const cell = (text: string) => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
  const changes = diffEvaluations(baseline, results);
  return [
    '# Retrieval evaluation',
    '',
    `${total.cases} cases, ${total.scored} scored, ${total.failed} failed.`,
    `Hit rate ${percent(total.hitRate)}, mean recall ${percent(total.meanRecall)}, MRR ${total.mrr.toFixed(2)}.`,
    ...(total.stability === undefined
      ? []
      : [`Stability over repeated runs ${percent(total.stability)}.`]),
    ...(baseline.length
      ? ['', '## Changes from the baseline', '', ...(changes.length ? changes : ['None.'])]
      : []),
    '',
    '| Case | Query | Hits | Recall | Rank | ms |',
    '| --- | --- | --- | --- | --- | --- |',
    ...results.map(
      (row) =>
        `| ${cell(row.id)} | ${cell(row.query)} | ${row.error ? cell(row.error) : row.hits} | ${percent(row.recall)} | ${row.rank || ''} | ${Math.round(row.durationMs)} |`,
    ),
  ].join('\n');
}

export function readEvaluationRun(text: string): EvalResult[] {
  const data = JSON.parse(text) as { kind?: string; cases?: unknown };
  if (data?.kind !== 'workiq-studio-eval-run' || !Array.isArray(data.cases)) {
    throw new Error('This is not an evaluation run saved by WorkIQ Studio.');
  }
  return (data.cases as EvalResult[]).filter((row) => typeof row?.id === 'string');
}
