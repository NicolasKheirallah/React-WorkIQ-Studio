/** Plain-text checks on a response, and a runner for a collection of saved read requests. */
import { classifyTool } from '@workiq-studio/core';
import type { McpTool, SavedRequest } from './ipc-types';
import { jsonLeaves } from './json-paths';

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

export async function runCollection(
  requests: readonly SavedRequest[],
  tools: readonly McpTool[],
  call: (toolName: string, args: Record<string, unknown>) => Promise<CallOutcome>,
  { stopOnFailure = false } = {},
): Promise<RunRow[]> {
  const rows: RunRow[] = [];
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
      const outcome = await call(request.toolName, request.arguments);
      const checks = evaluateAssertions(
        request.assertions?.length ? request.assertions : ['status = success'],
        outcome,
      );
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
