import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const script = resolve(process.cwd(), 'scripts/verify-live-record.mjs');

function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    kind: 'workiq-studio.live-verification-record',
    commit: '3e7d4c1',
    startedAt: '2026-12-20T09:00:00Z',
    finishedAt: '2026-12-20T10:00:00Z',
    os: 'macOS 15 arm64',
    runtime: 'desktop',
    tenantKind: 'own test',
    licence: 'status only',
    checks: [{ id: 'LV-01', result: 'blocked', note: 'No test tenant available' }],
    secretsIncluded: false,
    ...overrides,
  };
}

function run(
  content: Record<string, unknown>,
  extraArgs: string[] = [],
): ReturnType<typeof spawnSync> {
  const directory = mkdtempSync(join(tmpdir(), 'live-record-test-'));
  try {
    const path = join(directory, 'record.json');
    writeFileSync(path, JSON.stringify(content));
    return spawnSync(process.execPath, [script, path, ...extraArgs], { encoding: 'utf8' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('live verification record validator', () => {
  it('accepts an incomplete but structurally valid record and reports missing checks', () => {
    const result = run(record());
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('LIVE RECORD VALID');
    expect(result.stdout).toContain('LIVE RECORD INCOMPLETE');
  });

  it('requires every check to be present and passing with --require-complete', () => {
    expect(run(record(), ['--require-complete']).status).toBe(2);
    const complete = record({
      checks: Array.from({ length: 16 }, (_, index) => ({
        id: `LV-${String(index + 1).padStart(2, '0')}`,
        result: 'pass',
        note: 'Synthetic validator check',
      })),
    });
    const passed = run(complete, ['--require-complete']);
    expect(passed.status).toBe(0);
    expect(passed.stdout).toContain('16 pass');
  });

  it('rejects Bearer values, JWT-like values and token-shaped field names', () => {
    const bearer = run(
      record({
        checks: [
          { id: 'LV-01', result: 'blocked', note: 'Bearer abcdefghijklmnopqrstuvwxyz1234567890' },
        ],
      }),
    );
    expect(bearer.status).toBe(1);
    expect(bearer.stderr).toContain('Bearer token');
    const field = run(record({ access_token: 'opaque' }));
    expect(field.status).toBe(1);
    expect(field.stderr).toContain('secret-named field');
  });

  it('rejects unknown/duplicate check ids, invalid results and a non-false secretsIncluded', () => {
    expect(run(record({ checks: [{ id: 'LV-99', result: 'pass', note: 'x' }] })).status).toBe(1);
    const duplicated = record({
      checks: [
        { id: 'LV-01', result: 'blocked', note: 'first' },
        { id: 'LV-01', result: 'blocked', note: 'second' },
      ],
    });
    expect(run(duplicated).status).toBe(1);
    expect(run(record({ secretsIncluded: true })).status).toBe(1);
    expect(run(record({ checks: [{ id: 'LV-01', result: 'maybe', note: 'x' }] })).status).toBe(1);
  });
});
