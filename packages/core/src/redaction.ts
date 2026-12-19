/**
 * Conservative, local redaction for anything that might be logged, traced or exported.
 *
 * Redaction is intentionally a one-way transform: the result never contains the original
 * secret. It walks plain JSON-like values only (what MCP and REST responses are made of).
 */

export const REDACTED = '[REDACTED]';

export interface RedactionOptions {
  /** Mask email addresses too. Off by default because email text is useful diagnostic data. */
  redactEmails?: boolean;
  /** Additional key names (case/separator insensitive) that should always be masked. */
  extraSensitiveKeys?: readonly string[];
}

const TOKEN_USAGE_KEYS = new Set([
  'tokencount',
  'tokensusage',
  'maxtokens',
  'totaltokens',
  'inputtokens',
  'outputtokens',
  'prompttokens',
  'completiontokens',
  'cachedtokens',
  'reasoningtokens',
]);

const SENSITIVE_KEYS = new Set([
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'password',
  'passwd',
  'pwd',
  'passphrase',
  'secret',
  'clientsecret',
  'apikey',
  'xapikey',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'bearertoken',
  'authtoken',
  'apitoken',
  'sessiontoken',
  'securitytoken',
  'privatekey',
  'connectionstring',
  'credential',
  'credentials',
  'signature',
  'hmac',
  'sas',
  'sastoken',
]);

const SENSITIVE_QUERY_KEYS = new Set([
  'code',
  'access_token',
  'refresh_token',
  'id_token',
  'client_secret',
  'client_assertion',
  'assertion',
  'sig',
  'signature',
  'token',
  'api_key',
  'apikey',
  'key',
  'password',
  'pwd',
  'sas',
  'sv',
  'se',
  'sp',
  'sr',
  'st',
  'sig',
]);

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\b(Bearer|Basic|DPoP)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const QUERY_SECRET_RE =
  /([?&](?:code|access_token|refresh_token|id_token|client_secret|client_assertion|assertion|sig|signature|token|api_key|apikey|key|password|pwd|sas)=)([^&#\s]*)/gi;
const URL_USERINFO_RE = /\b(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Whether a property/key name should be treated as a credential container. */
export function isSensitiveKey(key: string, extra?: readonly string[]): boolean {
  const normalized = normalizeKey(key);
  if (!normalized) return false;
  if (TOKEN_USAGE_KEYS.has(normalized)) return false;
  if (SENSITIVE_KEYS.has(normalized)) return true;
  if (extra?.some((candidate) => normalizeKey(candidate) === normalized)) return true;
  // Names like `x-api-key`, `userPassword`, `oauthAccessToken`, `session_token` are credentials.
  // Token-count style fields were excluded above.
  if (normalized.endsWith('token')) return true;
  if (normalized.endsWith('secret') || normalized.endsWith('password') || normalized.endsWith('apikey')) {
    return true;
  }
  return false;
}

/** Redact credential-shaped substrings from free text without mangling normal diagnostic text. */
export function redactText(text: string, options: RedactionOptions = {}): string {
  let output = text
    .replace(JWT_RE, REDACTED)
    .replace(BEARER_RE, (_match, scheme: string) => `${scheme} ${REDACTED}`)
    .replace(QUERY_SECRET_RE, (_match, prefix: string) => `${prefix}${REDACTED}`)
    .replace(URL_USERINFO_RE, (_match, scheme: string) => `${scheme}${REDACTED}@`);

  if (options.redactEmails) {
    output = output.replace(EMAIL_RE, '[REDACTED_EMAIL]');
  }
  return output;
}

function sanitizeUrlString(text: string, options: RedactionOptions): string {
  const trimmed = text.trim();
  if (!/^https?:\/\//i.test(trimmed)) return redactText(text, options);

  try {
    const url = new URL(trimmed);
    if (url.username) url.username = REDACTED;
    if (url.password) url.password = REDACTED;
    const sensitiveParams: string[] = [];
    for (const [key, value] of url.searchParams) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) || isSensitiveKey(key, options.extraSensitiveKeys)) {
        sensitiveParams.push(key);
      } else if (value) {
        url.searchParams.set(key, redactText(value, options));
      }
    }
    for (const key of sensitiveParams) {
      url.searchParams.set(key, REDACTED);
    }
    return url.toString();
  } catch {
    return redactText(text, options);
  }
}

function walk(value: unknown, options: RedactionOptions, depth: number, seen: WeakSet<object>): unknown {
  if (depth > 64) return '[TRUNCATED_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Do not parse arbitrary prose as a URL; only let URL-shaped strings take the URL path.
    return /^https?:\/\//i.test(value.trim()) ? sanitizeUrlString(value, options) : redactText(value, options);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return typeof value === 'bigint' ? String(value) : value;
  }
  if (typeof value !== 'object') return String(value);

  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => walk(item, options, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key, options.extraSensitiveKeys)) {
      output[key] = REDACTED;
    } else {
      output[key] = walk(child, options, depth + 1, seen);
    }
  }
  return output;
}

/**
 * Deep-clone a JSON-like value with credential fields and credential-shaped strings masked.
 * Arrays, nested objects and URL query parameters are handled without mutating the input.
 */
export function redactValue<T>(value: T, options: RedactionOptions = {}): T {
  return walk(value, options, 0, new WeakSet<object>()) as T;
}

/** Redact only sensitive header values, preserving header names and safe headers. */
export function redactHeaders(
  headers: Record<string, string> | undefined,
  options: RedactionOptions = {},
): Record<string, string> {
  if (!headers) return {};
  const output: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    output[key] = isSensitiveKey(key, options.extraSensitiveKeys) ? REDACTED : redactText(value, options);
  }
  return output;
}

/** A quick check used by tests and export diagnostics. */
export function containsCredentialShape(value: unknown): boolean {
  if (typeof value === 'string') {
    return new RegExp(`${JWT_RE.source}|${BEARER_RE.source}`).test(value);
  }
  if (Array.isArray(value)) return value.some(containsCredentialShape);
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(
      ([key, child]) => isSensitiveKey(key) || containsCredentialShape(child),
    );
  }
  return false;
}
