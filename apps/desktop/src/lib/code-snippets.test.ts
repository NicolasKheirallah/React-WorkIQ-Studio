import { describe, expect, it } from 'vitest';
import { codeSnippet } from './code-snippets';
import type { SavedRequest } from './ipc-types';

const request: SavedRequest = {
  id: 'r',
  name: 'x',
  createdAt: '',
  toolName: 'fetch',
  transportKind: 'http',
  endpoint: 'https://example.test/mcp',
  arguments: { path: "/me/o'brien", note: '$(rm -rf /)' },
};

describe('codeSnippet', () => {
  it('keeps the token in a variable, never in the text', () => {
    for (const language of ['curl', 'http', 'typescript', 'python'] as const) {
      const code = codeSnippet(request, language);
      expect(code, language).toContain('https://example.test/mcp');
      expect(code, language).toContain('tools/call');
      expect(code, language).toMatch(/TOKEN|\{\{token\}\}/);
    }
  });

  it('quotes for the shell so argument values cannot run', () => {
    const code = codeSnippet(request, 'curl')!;
    expect(code).toContain("'\\''");
    expect(code.match(/--data '/g)).toHaveLength(1);
  });

  it('has nothing to offer for a transport without an endpoint', () => {
    expect(
      codeSnippet({ ...request, transportKind: 'stdio', endpoint: undefined }, 'curl'),
    ).toBeNull();
  });
});
