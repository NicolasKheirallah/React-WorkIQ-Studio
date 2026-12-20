/** Which sign-in metadata an MCP server publishes. Only public documents are read. */

export interface DiscoveryStep {
  url: string;
  ok: boolean;
  summary: string;
}

export async function discoverOAuth(
  endpoint: string,
  get: (url: string) => Promise<string>,
): Promise<DiscoveryStep[]> {
  const steps: DiscoveryStep[] = [];
  const read = async (url: string, describe: (body: Record<string, unknown>) => string) => {
    try {
      const body = JSON.parse(await get(url)) as Record<string, unknown>;
      steps.push({ url, ok: true, summary: describe(body) });
      return body;
    } catch (error) {
      steps.push({ url, ok: false, summary: (error as { message?: string }).message ?? 'Failed.' });
      return null;
    }
  };
  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];

  const origin = new URL(endpoint).origin;
  const resource = await read(
    `${origin}/.well-known/oauth-protected-resource`,
    (body) =>
      `Authorization servers: ${list(body.authorization_servers).join(', ') || 'none'}. Scopes: ${list(body.scopes_supported).join(' ') || 'not listed'}.`,
  );
  const server = list(resource?.authorization_servers)[0];
  if (!server) return steps;

  const base = server.replace(/\/$/, '');
  for (const document of ['oauth-authorization-server', 'openid-configuration']) {
    const found = await read(`${base}/.well-known/${document}`, (body) =>
      [
        list(body.code_challenge_methods_supported).includes('S256')
          ? 'PKCE S256'
          : 'PKCE not advertised',
        body.registration_endpoint ? 'dynamic registration' : 'no dynamic registration',
        body.client_id_metadata_document_supported ? 'client ID metadata documents' : '',
      ]
        .filter(Boolean)
        .join(', '),
    );
    if (found) break;
  }
  return steps;
}
