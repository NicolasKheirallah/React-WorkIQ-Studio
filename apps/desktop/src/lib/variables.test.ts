import { describe, expect, it } from 'vitest';
import { resolveVariables, variableProblem } from './variables';

describe('resolveVariables', () => {
  it('fills placeholders in nested values and reports the ones without a value', () => {
    const { value, missing } = resolveVariables(
      { url: 'https://{{host}}/x', list: ['{{tenantId}}', 3], other: { q: '{{ nope }} {{nope}}' } },
      { host: 'contoso.example', tenantId: 't-1' },
    );
    expect(value).toEqual({
      url: 'https://contoso.example/x',
      list: ['t-1', 3],
      other: { q: '{{ nope }} {{nope}}' },
    });
    expect(missing).toEqual(['nope']);
  });

  it('does not expand a value that itself looks like a placeholder', () => {
    expect(resolveVariables('{{a}}', { a: '{{b}}', b: 'no' }).value).toBe('{{b}}');
  });

  it('ignores names inherited from Object', () => {
    expect(resolveVariables('{{constructor}}', {}).missing).toEqual(['constructor']);
  });
});

describe('variableProblem', () => {
  it('accepts ordinary identifiers', () => {
    expect(variableProblem('tenantId', '72f988bf-86f1-41af-91ab-2d7cd011db47')).toBeNull();
    expect(variableProblem('endpoint', 'http://127.0.0.1:3333/mcp')).toBeNull();
  });

  it('refuses secrets, by name or by the shape of the value', () => {
    expect(variableProblem('clientSecret', 'x')).toContain('secrets');
    expect(variableProblem('note', `Bearer ${'a'.repeat(40)}`)).toContain('secrets');
  });

  it('refuses names that could not be written in a placeholder', () => {
    expect(variableProblem('two words', 'x')).toContain('Start with a letter');
  });
});
