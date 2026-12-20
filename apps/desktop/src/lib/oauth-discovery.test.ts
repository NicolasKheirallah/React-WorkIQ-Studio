import { describe, expect, it } from 'vitest';
import { discoverOAuth } from './oauth-discovery';

describe('discoverOAuth', () => {
  it('follows the resource metadata to the authorization server', async () => {
    const pages: Record<string, string> = {
      'https://s.example/.well-known/oauth-protected-resource':
        '{"authorization_servers":["https://login.example/t/v2.0"],"scopes_supported":["a"]}',
      'https://login.example/t/v2.0/.well-known/openid-configuration':
        '{"authorization_endpoint":"https://login.example/auth","code_challenge_methods_supported":["S256"]}',
    };
    const steps = await discoverOAuth('https://s.example/mcp', async (url) => {
      if (!pages[url]) throw new Error('404');
      return pages[url];
    });
    expect(steps.map((step) => step.ok)).toEqual([true, false, true]);
    expect(steps[2]!.summary).toContain('PKCE S256');
    expect(steps[2]!.summary).toContain('no dynamic registration');
  });
});
