/** Reads an A2A agent card (1.0 `supportedInterfaces`, or the 0.3 `url` shape). Nothing is fetched. */

export interface AgentCard {
  name: string;
  description: string;
  version: string;
  dialect: '1.0' | '0.3' | 'unknown';
  interfaces: Array<{ url: string; binding: string; version: string }>;
  capabilities: string[];
  skills: Array<{ name: string; description: string }>;
  auth: string[];
  warnings: string[];
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : []);

export function readAgentCard(source: string): AgentCard {
  const card = record(JSON.parse(source));
  const modern = list(card.supportedInterfaces);
  const older = text(card.url)
    ? [
        { url: card.url, transport: card.preferredTransport ?? 'JSONRPC' },
        ...list(card.additionalInterfaces),
      ]
    : [];
  if (modern.length === 0 && older.length === 0) {
    throw new Error('This does not look like an agent card: it lists no interface URL.');
  }
  const dialect = modern.length
    ? '1.0'
    : text(card.protocolVersion).startsWith('0.3')
      ? '0.3'
      : 'unknown';
  const interfaces = (modern.length ? modern : older.map(record)).map((entry) => ({
    url: text(entry.url),
    binding: text(entry.protocolBinding) || text(entry.transport) || 'not stated',
    version: text(entry.protocolVersion) || text(card.protocolVersion) || 'not stated',
  }));

  const warnings: string[] = [];
  if (!text(card.name)) warnings.push('The card has no name.');
  const hosts = new Set<string>();
  for (const { url } of interfaces) {
    try {
      const parsed = new URL(url);
      hosts.add(parsed.host);
      if (parsed.protocol !== 'https:') warnings.push(`${url} does not use https.`);
    } catch {
      warnings.push(`"${url}" is not a URL.`);
    }
  }
  if (hosts.size > 1) {
    warnings.push('Interfaces are on more than one host; check each before sending a token to it.');
  }
  if (list(card.signatures).length === 0) warnings.push('The card is not signed.');

  return {
    name: text(card.name),
    description: text(card.description),
    version: text(card.version),
    dialect,
    interfaces,
    capabilities: Object.entries(record(card.capabilities))
      .filter(([, value]) => value === true)
      .map(([key]) => key),
    skills: list(card.skills)
      .slice(0, 100)
      .map((skill) => ({
        name: text(skill.name) || text(skill.id),
        description: text(skill.description),
      })),
    auth: Object.keys(record(card.securitySchemes)),
    warnings,
  };
}
