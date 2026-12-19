import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Vitest runs from the repository root. (Vite would rewrite `new URL(…, import.meta.url)`.)
const read = (path: string) => JSON.parse(readFileSync(`apps/desktop/src-tauri/${path}`, 'utf8'));

// Configuration only. That the packaged WebView enforces it still needs a runtime test.
describe('release WebView configuration', () => {
  it('grants the page nothing beyond the Tauri core', () => {
    expect(read('capabilities/default.json').permissions).toEqual(['core:default']);
  });

  it('allows scripts and connections from the app itself only', () => {
    const csp: string = read('tauri.conf.json').app.security.csp;
    const directives = new Map(
      csp.split(';').map((part) => [part.trim().split(' ')[0], part.trim()]),
    );
    expect(directives.get('script-src')).toBe("script-src 'self'");
    expect(directives.get('object-src')).toBe("object-src 'none'");
    expect(directives.get('connect-src')).toBe("connect-src 'self' ipc: http://ipc.localhost");
    expect(csp).not.toContain('unsafe-eval');
  });
});
