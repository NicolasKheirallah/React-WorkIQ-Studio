import { describe, expect, it } from 'vitest';
import {
  evaluateAssertions,
  runCollection,
  runReport,
  compareRuns,
  parseDataRows,
} from './assertions';
import type { SavedRequest } from './ipc-types';

const outcome = {
  isError: false,
  durationMs: 40,
  result: { content: [{ type: 'text', text: 'Launch moved' }], n: 1 },
};

describe('evaluateAssertions', () => {
  it('checks status, text, latency and paths', () => {
    const results = evaluateAssertions(
      ['status = success', 'contains launch', 'under 100 ms', 'has $.n', 'lacks $.missing'],
      outcome,
    );
    expect(results.map((entry) => entry.passed)).toEqual([true, true, true, true, true]);
    expect(
      evaluateAssertions(['under 10 ms', 'status = error'], outcome).every((e) => !e.passed),
    ).toBe(true);
  });

  it('fails a line it does not understand rather than skipping it', () => {
    expect(evaluateAssertions(['looks good'], outcome)[0]).toMatchObject({ passed: false });
  });
});

const request = (name: string, toolName: string, assertions: string[] = []): SavedRequest => ({
  id: name,
  name,
  createdAt: '',
  toolName,
  transportKind: 'demo',
  arguments: {},
  assertions,
});

describe('runCollection', () => {
  it('runs read tools in order and never calls a write tool', async () => {
    const called: string[] = [];
    const rows = await runCollection(
      [request('a', 'fetch', ['has $.n']), request('b', 'delete_entity'), request('c', 'gone')],
      ['fetch', 'delete_entity'].map((name) => ({
        name,
        inputSchema: { type: 'object' as const },
      })),
      async (name) => {
        called.push(name);
        return outcome;
      },
    );
    expect(called).toEqual(['fetch']);
    expect(rows.map((row) => row.state)).toEqual(['passed', 'skipped', 'skipped']);
    expect(runReport(rows)).toContain('1 passed, 0 failed, 2 skipped');
    expect(
      compareRuns(
        rows,
        rows.map((row) => ({ ...row, state: 'failed' as const })),
      ),
    ).toEqual(['a: passed → failed', 'b: skipped → failed', 'c: skipped → failed']);
  });
});

describe('data rows', () => {
  it('parses flat rows and rejects other shapes', () => {
    expect(parseDataRows('')).toEqual([]);
    expect(parseDataRows('[{"n": 1, "on": true}]')).toEqual([{ n: '1', on: 'true' }]);
    expect(() => parseDataRows('{"n": 1}')).toThrow('array');
    expect(() => parseDataRows('[{"n": {}}]')).toThrow('flat');
  });
});

describe('chaining', () => {
  it('passes a value from one request to the next', async () => {
    const sent: unknown[] = [];
    const request = (id: string, args: Record<string, unknown>, assertions?: string[]) => ({
      id,
      name: id,
      toolName: 'fetch',
      createdAt: '',
      transportKind: 'demo' as const,
      arguments: args,
      ...(assertions ? { assertions } : {}),
    });
    const rows = await runCollection(
      [
        request('one', {}, ['set who = $.content[0].text.id']),
        request('two', { path: '/users/{{who}}' }),
        request('three', {}, ['set nothing = $.absent']),
      ],
      [{ name: 'fetch', annotations: { readOnlyHint: true }, inputSchema: { type: 'object' } }],
      async (_name, args) => {
        sent.push(args);
        return { isError: false, durationMs: 1, result: { content: [{ text: '{"id":"u1"}' }] } };
      },
    );
    expect(sent[1]).toEqual({ path: '/users/u1' });
    expect(rows.map((row) => row.state)).toEqual(['passed', 'passed', 'failed']);
  });
});
