/** Plain-text checks on a response, and a runner for a collection of saved read requests. */
import { classifyTool } from '@workiq-studio/core';
import type { McpTool, SavedRequest } from './ipc-types';
import { jsonLeaves } from './json-paths';
import { resolveVariables } from './variables';

export interface CallOutcome {
  isError: boolean;
  durationMs: number;
  result: unknown;
}

export interface RunRow {
  id: string;
  name: string;
  state: 'passed' | 'failed' | 'skipped';
  detail: string;
  durationMs?: number;
}

export function evaluateAssertions(lines: readonly string[], outcome: CallOutcome) {
  const text = () => (JSON.stringify(outcome.result) ?? '').toLowerCase();
  const paths = () => jsonLeaves(outcome.result, '', 10_000).rows.map((row) => row.path);
  const has = (path: string) =>
    paths().some(
      (leaf) => leaf === path || leaf.startsWith(`${path}.`) || leaf.startsWith(`${path}[`),
    );

  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      let match: RegExpExecArray | null;
      let passed = false;
      if ((match = /^status\s*=\s*(success|error)$/i.exec(line))) {
        passed = outcome.isError === (match[1]!.toLowerCase() === 'error');
      } else if ((match = /^contains\s+(.+)$/i.exec(line))) {
        passed = text().includes(match[1]!.toLowerCase());
      } else if ((match = /^under\s+(\d+)\s*ms$/i.exec(line))) {
        passed = outcome.durationMs < Number(match[1]);
      } else if ((match = /^(has|lacks)\s+(\$\S*)$/i.exec(line))) {
        passed = has(match[2]!) === (match[1]!.toLowerCase() === 'has');
      }
      return { line, passed };
    });
}

const SET_LINE = /^set\s+([A-Za-z_][\w.-]*)\s*=\s*(\$\S*)$/i;

/** The value at `$.a.b[0]`; a string holding JSON (as MCP text content often does) is opened. */
export function valueAt(root: unknown, path: string): unknown {
  let value = root;
  for (const step of path.slice(1).match(/[^.[\]]+/g) ?? []) {
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value) as unknown;
      } catch {
        return undefined;
      }
    }
    if (value === null || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[step];
  }
  return value;
}

export async function runCollection(
  requests: readonly SavedRequest[],
  tools: readonly McpTool[],
  call: (toolName: string, args: Record<string, unknown>) => Promise<CallOutcome>,
  {
    stopOnFailure = false,
    variables = {},
  }: { stopOnFailure?: boolean; variables?: Record<string, string> } = {},
): Promise<RunRow[]> {
  const rows: RunRow[] = [];
  // `set name = $.path` lines pass a value on to the requests that follow.
  const passed: Record<string, string> = { ...variables };
  for (const request of requests) {
    const row = (state: RunRow['state'], detail: string, durationMs?: number) =>
      rows.push({ id: request.id, name: request.name, state, detail, durationMs });
    if (stopOnFailure && rows.some((entry) => entry.state === 'failed')) {
      row('skipped', 'Not run: stopped after a failure.');
      continue;
    }
    const tool = tools.find((entry) => entry.name === request.toolName);
    if (!tool) {
      row('skipped', 'The connected server has no such tool.');
      continue;
    }
    // A run is unattended, so anything that could write is left for the Playground.
    if (classifyTool(tool).requiresApproval) {
      row('skipped', 'Needs approval; run it in the Playground.');
      continue;
    }
    try {
      const outcome = await call(
        request.toolName,
        resolveVariables(request.arguments, passed).value,
      );
      const lines = (request.assertions ?? []).map((line) => line.trim()).filter(Boolean);
      const wanted = lines.filter((line) => !SET_LINE.test(line));
      const checks = evaluateAssertions(wanted.length ? wanted : ['status = success'], outcome);
      for (const line of lines) {
        const match = SET_LINE.exec(line);
        if (!match) continue;
        const value = valueAt(outcome.result, match[2]!);
        const usable = ['string', 'number', 'boolean'].includes(typeof value);
        if (usable) passed[match[1]!] = String(value);
        else {
          delete passed[match[1]!];
          checks.push({ line, passed: false });
        }
      }
      const failed = checks.filter((check) => !check.passed);
      row(
        failed.length ? 'failed' : 'passed',
        failed.length
          ? `Failed: ${failed.map((check) => check.line).join('; ')}`
          : `${checks.length} check${checks.length === 1 ? '' : 's'} passed.`,
        outcome.durationMs,
      );
    } catch (error) {
      row('failed', (error as { message?: string }).message ?? 'The call failed.');
    }
  }
  return rows;
}

export function runReport(rows: readonly RunRow[]): string {
  const count = (state: RunRow['state']) => rows.filter((row) => row.state === state).length;
  return [
    '# Collection run',
    '',
    `${count('passed')} passed, ${count('failed')} failed, ${count('skipped')} skipped`,
    '',
    '| Request | Result | Detail |',
    '| --- | --- | --- |',
    ...rows.map(
      (row) =>
        `| ${row.name.replaceAll('|', '\\|')} | ${row.state} | ${row.detail.replaceAll('|', '\\|')} |`,
    ),
  ].join('\n');
}

/** Requests whose result changed since the run kept as the baseline. */
export function compareRuns(baseline: readonly RunRow[], current: readonly RunRow[]): string[] {
  return current.flatMap((row) => {
    const before = baseline.find((entry) => entry.id === row.id);
    return before && before.state !== row.state
      ? [`${row.name}: ${before.state} → ${row.state}`]
      : [];
  });
}

/** Rows of `{{variables}}` for data-driven runs: a JSON array of flat objects, or nothing. */
export function parseDataRows(text: string): Array<Record<string, string>> {
  if (!text.trim()) return [];
  const rows = JSON.parse(text) as unknown;
  const flat = (row: unknown) =>
    row !== null &&
    typeof row === 'object' &&
    !Array.isArray(row) &&
    Object.values(row).every((value) => ['string', 'number', 'boolean'].includes(typeof value));
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 100 || !rows.every(flat)) {
    throw new Error('Give a JSON array of 1 to 100 flat objects.');
  }
  return rows.map((row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key, String(value)])),
  );
}

/** One pass over the requests per data row (or a single pass without data). */
export async function runPasses(
  requests: Parameters<typeof runCollection>[0],
  tools: Parameters<typeof runCollection>[1],
  call: Parameters<typeof runCollection>[2],
  options: Parameters<typeof runCollection>[3] & { data?: Array<Record<string, string>> } = {},
): Promise<RunRow[]> {
  const passes = options.data?.length ? options.data : [{}];
  const rows: RunRow[] = [];
  for (const [index, row] of passes.entries()) {
    if (options.stopOnFailure && rows.some((entry) => entry.state === 'failed')) break;
    const named = requests.map((request) => ({
      ...request,
      // Distinct ids keep table keys and run comparison apart between rows.
      ...(passes.length > 1
        ? { id: `${request.id}#${index + 1}`, name: `${request.name} [row ${index + 1}]` }
        : {}),
    }));
    const variables = { ...options.variables, ...row };
    rows.push(...(await runCollection(named, tools, call, { ...options, variables })));
  }
  return rows;
}
