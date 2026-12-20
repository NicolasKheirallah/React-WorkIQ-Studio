import { sanitizeForExport } from '@workiq-studio/core';
import type { CopilotRetrievalPayload, CopilotRetrievalResult, GraphApiVersion } from './ipc-types';
import {
  readRetrievalHits,
  retrievalHitTitle,
  type RetrievalExtractView,
  type RetrievalHitView,
} from './retrieval';

export type RetrievalRunMode = 'demo' | 'live';
export type RetrievalSlot = 'A' | 'B';

export interface RetrievalRunError {
  message: string;
  code?: string;
  retryable?: boolean;
  details?: unknown;
  status?: number;
  requestId?: string;
}

/** The page's session-only record of one retrieval query. Reports are built from this shape. */
export interface RetrievalRun {
  id: string;
  slot: RetrievalSlot;
  mode: RetrievalRunMode;
  payload: CopilotRetrievalPayload;
  apiVersion: GraphApiVersion;
  includeThumbnails: boolean;
  result?: CopilotRetrievalResult;
  error?: RetrievalRunError;
  durationMs: number;
  /** `batch` means Graph exposed only the whole-batch latency, not a per-query value. */
  latencyScope: 'request' | 'batch';
}

export interface RetrievalUsageField {
  path: string;
  value: string;
}

const USAGE_ROOT_KEYS = /^(usage|cost|costs|billing|credits|copilotcredits|consumption)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function scalarText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'null';
  return null;
}

function flattenUsage(
  value: unknown,
  path: string,
  out: RetrievalUsageField[],
  depth: number,
): void {
  if (out.length >= 60 || depth > 5) return;
  const scalar = scalarText(value);
  if (scalar !== null) {
    out.push({ path, value: scalar });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => flattenUsage(entry, `${path}[${index}]`, out, depth + 1));
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      flattenUsage(child, path ? `${path}.${key}` : key, out, depth + 1);
    }
  }
}

/**
 * Show only usage/cost fields the response actually reported. Absence is a valid answer:
 * the Retrieval API docs do not promise a usage payload, and Studio never estimates cost.
 */
export function reportedUsageFields(result: unknown): RetrievalUsageField[] {
  if (!isRecord(result)) return [];
  const out: RetrievalUsageField[] = [];
  for (const [key, value] of Object.entries(result)) {
    if (!USAGE_ROOT_KEYS.test(key)) continue;
    flattenUsage(value, key, out, 0);
  }
  return out;
}

/** Highest extract score for a hit, or undefined when the response omitted every score. */
export function bestHitScore(hit: RetrievalHitView): number | undefined {
  let best: number | undefined;
  for (const extract of hit.extracts) {
    if (typeof extract.relevanceScore === 'number' && Number.isFinite(extract.relevanceScore)) {
      best = best === undefined ? extract.relevanceScore : Math.max(best, extract.relevanceScore);
    }
  }
  return best;
}

function normalizedHitKey(hit: RetrievalHitView): string {
  if (hit.webUrl) {
    try {
      const url = new URL(hit.webUrl);
      return `url:${url.protocol}//${url.host.toLowerCase()}${url.pathname}${url.search}`;
    } catch {
      return `url:${hit.webUrl.trim()}`;
    }
  }
  const title = retrievalHitTitle(hit);
  const firstExtract = hit.extracts[0]?.text ?? '';
  return `content:${title}\u0000${firstExtract.slice(0, 240)}`;
}

export type HitComparisonStatus = 'shared' | 'only-a' | 'only-b';

export interface RetrievalHitComparisonRow {
  key: string;
  title: string;
  webUrl?: string;
  status: HitComparisonStatus;
  aRank?: number;
  bRank?: number;
  /** Positive means the URL moved up in B; negative means it moved down. */
  rankMovement?: number;
  aScore?: number;
  bScore?: number;
  scoreDelta?: number;
}

export interface RetrievalComparison {
  rows: RetrievalHitComparisonRow[];
  shared: number;
  onlyA: number;
  onlyB: number;
  identicalOrder: boolean;
}

interface IndexedHit {
  rank: number;
  score?: number;
  hit: RetrievalHitView;
}

function indexHits(hits: RetrievalHitView[]): Map<string, IndexedHit> {
  const index = new Map<string, IndexedHit>();
  hits.forEach((hit, offset) => {
    const key = normalizedHitKey(hit);
    if (index.has(key)) return;
    index.set(key, {
      rank: offset + 1,
      ...(bestHitScore(hit) !== undefined ? { score: bestHitScore(hit) } : {}),
      hit,
    });
  });
  return index;
}

/** Match two retrieval result sets by normalized URL (falling back to title/extract). */
export function compareRetrievalHits(
  aHits: RetrievalHitView[],
  bHits: RetrievalHitView[],
): RetrievalComparison {
  const a = indexHits(aHits);
  const b = indexHits(bHits);
  const rows: RetrievalHitComparisonRow[] = [];
  for (const [key, aHit] of a) {
    const bHit = b.get(key);
    const title = retrievalHitTitle(aHit.hit);
    const webUrl = aHit.hit.webUrl ?? bHit?.hit.webUrl;
    rows.push({
      key,
      title,
      ...(webUrl ? { webUrl } : {}),
      status: bHit ? 'shared' : 'only-a',
      aRank: aHit.rank,
      ...(bHit ? { bRank: bHit.rank, rankMovement: aHit.rank - bHit.rank } : {}),
      ...(aHit.score !== undefined ? { aScore: aHit.score } : {}),
      ...(bHit?.score !== undefined
        ? {
            bScore: bHit.score,
            ...(aHit.score !== undefined
              ? { scoreDelta: Math.round((bHit.score - aHit.score) * 10_000) / 10_000 }
              : {}),
          }
        : {}),
    });
  }
  for (const [key, bHit] of b) {
    if (a.has(key)) continue;
    rows.push({
      key,
      title: retrievalHitTitle(bHit.hit),
      ...(bHit.hit.webUrl ? { webUrl: bHit.hit.webUrl } : {}),
      status: 'only-b',
      bRank: bHit.rank,
      ...(bHit.score !== undefined ? { bScore: bHit.score } : {}),
    });
  }
  const rankOf = (row: RetrievalHitComparisonRow) => Math.min(row.aRank ?? 999, row.bRank ?? 999);
  rows.sort((left, right) => rankOf(left) - rankOf(right) || left.title.localeCompare(right.title));
  const shared = rows.filter((row) => row.status === 'shared').length;
  return {
    rows,
    shared,
    onlyA: rows.filter((row) => row.status === 'only-a').length,
    onlyB: rows.filter((row) => row.status === 'only-b').length,
    identicalOrder:
      rows.length === shared &&
      rows.every(
        (row) => row.aRank !== undefined && row.bRank !== undefined && row.aRank === row.bRank,
      ),
  };
}

export interface RetrievalReportOptions {
  generatedAt?: string;
  redactEmails?: boolean;
  appVersion?: string;
}

export interface RetrievalReportHit {
  title: string;
  webUrl?: string;
  resourceType?: string;
  sensitivityLabelDisplayName?: string;
  resourceMetadata: Record<string, string>;
  extracts: RetrievalExtractView[];
  thumbnailCount?: number;
  thumbnailPages?: number[];
  thumbnailWarnings?: string[];
}

export interface RetrievalJsonReport {
  kind: 'workiq-studio.retrieval-report';
  schemaVersion: 1;
  generatedAt: string;
  appVersion?: string;
  notes: string[];
  runs: Array<
    RetrievalRun & {
      hitCount: number | null;
      bestScore: number | null;
      reportedUsage: RetrievalUsageField[];
      hits: RetrievalReportHit[];
      shapeWarning?: string;
    }
  >;
  comparison?: RetrievalComparison;
}

function reportNotes(runs: RetrievalRun[]): string[] {
  const notes: string[] = [];
  if (runs.some((run) => run.mode === 'demo')) {
    notes.push('Synthetic demo runs are local fixture data, not Microsoft 365 content.');
  }
  if (runs.some((run) => run.mode === 'live')) {
    notes.push(
      'Live-path runs are sent from the desktop Rust backend; this build has not verified a live success path. Tokens never appear in this report.',
    );
  }
  notes.push(
    'Latency values are measured by this client. Usage/cost is shown only when the response reported it; no cost is estimated.',
  );
  return notes;
}

export function buildRetrievalJsonReport(
  runs: RetrievalRun[],
  options: RetrievalReportOptions = {},
): RetrievalJsonReport {
  const readings = runs.map((run) => (run.result ? readRetrievalHits(run.result.result) : null));
  const enriched = runs.map((run, index) => {
    const reading = readings[index];
    const hits = reading?.hits ?? [];
    const scores = hits.map(bestHitScore).filter((value): value is number => value !== undefined);
    return {
      ...run,
      hitCount: run.result ? hits.length : null,
      bestScore: scores.length > 0 ? Math.max(...scores) : null,
      reportedUsage: reportedUsageFields(run.result?.result),
      hits: hits.map((hit) => ({
        title: retrievalHitTitle(hit),
        ...(hit.webUrl ? { webUrl: hit.webUrl } : {}),
        ...(hit.resourceType ? { resourceType: hit.resourceType } : {}),
        ...(hit.sensitivityLabelDisplayName
          ? { sensitivityLabelDisplayName: hit.sensitivityLabelDisplayName }
          : {}),
        resourceMetadata: { ...hit.resourceMetadata },
        extracts: hit.extracts.map((extract) => ({
          ...extract,
          ...(extract.pageNumbers ? { pageNumbers: [...extract.pageNumbers] } : {}),
        })),
        ...(hit.thumbnails?.length
          ? {
              thumbnailCount: hit.thumbnails.length,
              thumbnailPages: [
                ...new Set(
                  hit.thumbnails
                    .map((thumbnail) => thumbnail.pageNumber)
                    .filter((value): value is number => value !== undefined),
                ),
              ],
            }
          : {}),
        ...(hit.thumbnailWarnings?.length ? { thumbnailWarnings: [...hit.thumbnailWarnings] } : {}),
      })),
      ...(reading?.shapeWarning ? { shapeWarning: reading.shapeWarning } : {}),
    };
  });
  const comparison =
    readings[0] && readings[1]
      ? compareRetrievalHits(readings[0].hits, readings[1].hits)
      : undefined;
  const report: RetrievalJsonReport = {
    kind: 'workiq-studio.retrieval-report',
    schemaVersion: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    ...(options.appVersion ? { appVersion: options.appVersion } : {}),
    notes: reportNotes(runs),
    runs: enriched,
    ...(comparison ? { comparison } : {}),
  };
  return sanitizeForExport(report, { redactEmails: options.redactEmails ?? false }).value;
}

function inlineCode(value: string): string {
  return value.includes('`') ? `\`\` ${value} \`\`` : `\`${value}\``;
}

function scoreText(score: number | undefined): string {
  return score === undefined ? 'not reported' : score.toFixed(2);
}

function movementText(row: RetrievalHitComparisonRow): string {
  if (row.rankMovement === undefined) return 'not in both';
  if (row.rankMovement === 0) return 'same rank';
  return row.rankMovement > 0 ? `up ${row.rankMovement}` : `down ${Math.abs(row.rankMovement)}`;
}

function quoteBlock(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

/** Human-readable Markdown report for a single run or an A/B comparison. */
export function buildRetrievalMarkdownReport(
  runs: RetrievalRun[],
  options: RetrievalReportOptions = {},
): string {
  const report = buildRetrievalJsonReport(runs, options);
  const lines: string[] = [
    '# Copilot Retrieval report',
    '',
    `Generated: ${report.generatedAt}`,
    ...(report.appVersion ? [`Work IQ Studio ${report.appVersion}`] : []),
    '',
    '## Scope and caveats',
    '',
    ...report.notes.map((note) => `- ${note}`),
    '',
  ];

  for (const run of report.runs) {
    const payload = run.payload;
    const badge =
      run.mode === 'demo'
        ? 'SYNTHETIC DEMO — NOT MICROSOFT 365'
        : `LIVE PATH (UNVERIFIED IN THIS BUILD) · Graph ${run.apiVersion}`;
    lines.push(`## Request ${run.slot}: ${payload.queryString}`, '', `**${badge}**`, '');
    lines.push(`- Data source: ${payload.dataSource}`);
    lines.push(
      `- API surface: ${run.apiVersion === 'beta' ? 'Microsoft Graph beta (preview)' : 'Microsoft Graph v1.0'}`,
    );
    if (run.includeThumbnails) lines.push('- Thumbnails requested: yes (beta preview)');
    if (payload.maximumNumberOfResults !== undefined) {
      lines.push(`- Maximum results: ${payload.maximumNumberOfResults}`);
    }
    if (payload.resourceMetadata?.length) {
      lines.push(`- Resource metadata: ${payload.resourceMetadata.join(', ')}`);
    }
    if (payload.filterExpression) {
      lines.push(`- Filter: ${inlineCode(payload.filterExpression)}`);
    }
    if (payload.connectionIds?.length) {
      lines.push(`- Connector IDs: ${payload.connectionIds.join(', ')}`);
    }
    lines.push(
      `- Latency: ${run.durationMs} ms (${run.latencyScope === 'batch' ? 'whole batch' : 'single request'})`,
    );
    for (const usage of run.reportedUsage) {
      lines.push(`- Reported ${usage.path}: ${usage.value}`);
    }
    if (run.reportedUsage.length === 0) {
      lines.push('- Reported usage/cost: not present in this response');
    }
    lines.push('');

    if (run.error) {
      lines.push(`**${run.error.code ?? 'Request error'}**: ${run.error.message}`, '');
      continue;
    }
    if (!run.result) {
      lines.push('_No response was recorded._', '');
      continue;
    }

    const hits = run.hits;
    lines.push(
      `**${hits.length} ${hits.length === 1 ? 'hit' : 'hits'}** · Graph status ${run.result.status} · best score ${scoreText(run.bestScore ?? undefined)}`,
      '',
    );
    if (run.shapeWarning) lines.push(`> Shape warning: ${run.shapeWarning}`, '');
    if (hits.length === 0 && !run.shapeWarning) {
      lines.push('_No retrieval hits returned._', '');
    }
    hits.forEach((hit, index) => {
      lines.push(`### ${index + 1}. ${hit.title}`, '');
      if (hit.webUrl) lines.push(`- Source: ${hit.webUrl}`);
      if (hit.resourceType) lines.push(`- Resource type: ${hit.resourceType}`);
      if (hit.sensitivityLabelDisplayName) {
        lines.push(`- Sensitivity label: ${hit.sensitivityLabelDisplayName}`);
      }
      const best = bestHitScore(hit);
      lines.push(`- Rank: ${index + 1} · best cosine similarity: ${scoreText(best)}`);
      for (const [key, value] of Object.entries(hit.resourceMetadata)) {
        lines.push(`- Metadata ${key}: ${value}`);
      }
      if (hit.thumbnailCount) {
        const pages = hit.thumbnailPages ?? [];
        lines.push(
          `- Thumbnails returned: ${hit.thumbnailCount}${pages.length ? ` (pages ${pages.join(', ')})` : ''} (image bytes omitted from this Markdown export)`,
        );
      }
      for (const warning of hit.thumbnailWarnings ?? []) lines.push(`- ${warning}`);
      lines.push('');
      for (const extract of hit.extracts) {
        const score =
          extract.relevanceScore === undefined
            ? 'no relevanceScore returned'
            : `cosine similarity ${extract.relevanceScore.toFixed(2)}`;
        const pages = extract.pageNumbers?.length
          ? ` · page${extract.pageNumbers.length === 1 ? '' : 's'} ${extract.pageNumbers.join(', ')}`
          : '';
        lines.push(quoteBlock(extract.text), '', `_${score}${pages}_`, '');
      }
    });
    lines.push('');
  }

  if (report.comparison) {
    const comparison = report.comparison;
    lines.push('## Side-by-side comparison', '');
    lines.push(
      `- Shared URLs: ${comparison.shared}`,
      `- Only in A: ${comparison.onlyA}`,
      `- Only in B: ${comparison.onlyB}`,
      `- Identical order: ${comparison.identicalOrder ? 'yes' : 'no'}`,
      '',
    );
    lines.push('| Status | Source | Rank A | Rank B | Movement | Score A | Score B | Delta |');
    lines.push('|---|---|---:|---:|---|---:|---:|---:|');
    for (const row of comparison.rows) {
      const source = row.webUrl ?? row.title;
      const score = (value: number | undefined) => (value === undefined ? '—' : value.toFixed(2));
      const delta =
        row.scoreDelta === undefined
          ? '—'
          : (row.scoreDelta >= 0 ? '+' : '') + row.scoreDelta.toFixed(2);
      lines.push(
        `| ${row.status} | ${source.replaceAll('|', '\\|')} | ${row.aRank ?? '—'} | ${row.bRank ?? '—'} | ${movementText(row)} | ${score(row.aScore)} | ${score(row.bScore)} | ${delta} |`,
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
