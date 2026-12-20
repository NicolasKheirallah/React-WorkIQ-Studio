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
  signaturesCount: number;
  supportsAuthenticatedExtendedCard: boolean;
  warnings: string[];
}

export interface JwsVerificationResult {
  valid: boolean;
  algorithm?: string;
  kid?: string;
  message: string;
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
    signaturesCount: list(card.signatures).length,
    supportsAuthenticatedExtendedCard: card.supportsAuthenticatedExtendedCard === true,
    warnings,
  };
}

/** RFC 8785 JSON Canonicalization Scheme (JCS) deterministic serialization. */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalizeJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`).join(',')}}`;
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const raw = atob(normalized + pad);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Verify an A2A v1.0 Agent Card's RFC 7515 JWS signature using RFC 8785 JCS and Web Crypto. */
export async function verifyAgentCardSignature(
  cardJson: string,
  jwkJson: string,
): Promise<JwsVerificationResult> {
  try {
    const card = record(JSON.parse(cardJson));
    const signatures = list(card.signatures);
    if (signatures.length === 0) {
      return { valid: false, message: 'This agent card has no signatures array.' };
    }
    const sig = signatures[0]!;
    const protectedB64 = text(sig.protected);
    const signatureB64 = text(sig.signature);
    if (!protectedB64 || !signatureB64) {
      return {
        valid: false,
        message: 'First signature entry is missing protected header or signature bytes.',
      };
    }
    const header = record(JSON.parse(new TextDecoder().decode(base64UrlToBytes(protectedB64))));
    const alg = text(header.alg);
    const kid = text(header.kid) || undefined;

    const unsignedCard = { ...card };
    delete unsignedCard.signatures;
    const payloadB64 = bytesToBase64Url(new TextEncoder().encode(canonicalizeJson(unsignedCard)));
    const signingInput = new TextEncoder().encode(`${protectedB64}.${payloadB64}`);
    const signatureBytes = base64UrlToBytes(signatureB64);

    const jwk = JSON.parse(jwkJson) as JsonWebKey;
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return {
        valid: false,
        algorithm: alg,
        kid,
        message: 'Web Crypto SubtleCrypto is unavailable in this environment.',
      };
    }

    let importAlg: RsaHashedImportParams | EcKeyImportParams;
    let verifyAlg: AlgorithmIdentifier | EcdsaParams;
    if (alg === 'RS256') {
      importAlg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
      verifyAlg = { name: 'RSASSA-PKCS1-v1_5' };
    } else if (alg === 'ES256') {
      importAlg = { name: 'ECDSA', namedCurve: 'P-256' };
      verifyAlg = { name: 'ECDSA', hash: 'SHA-256' };
    } else {
      return {
        valid: false,
        algorithm: alg,
        kid,
        message: `Unsupported JWS algorithm "${alg || 'none'}". Supported: RS256, ES256.`,
      };
    }

    const key = await subtle.importKey('jwk', jwk, importAlg, false, ['verify']);
    const valid = await subtle.verify(verifyAlg, key, signatureBytes, signingInput);
    return {
      valid,
      algorithm: alg,
      kid,
      message: valid
        ? `Valid ${alg} JWS signature${kid ? ` (kid: ${kid})` : ''} over RFC 8785 canonical card.`
        : `Signature verification failed for ${alg}${kid ? ` (kid: ${kid})` : ''}.`,
    };
  } catch (error) {
    return {
      valid: false,
      message: error instanceof Error ? error.message : 'Could not verify JWS signature.',
    };
  }
}
