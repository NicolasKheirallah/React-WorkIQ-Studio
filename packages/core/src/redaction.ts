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
  /**
   * Also mask long random-looking values that match no known secret format. Used for exports:
   * fields that hold identifiers and links by name are exempt.
   */
  maskOpaque?: boolean;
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

/** Secrets recognisable by their own format, wherever they appear. */
const SECRET_SHAPES: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[0-9A-Za-z_-]{35}/g,
  // Microsoft Entra refresh tokens and client secrets.
  /\b[01]\.A[A-Za-z0-9_-]{60,}(?:\.[A-Za-z0-9_-]+)*/g,
  /(?<![A-Za-z0-9_~.-])[A-Za-z0-9_~.-]{3}8Q~[A-Za-z0-9_~.-]{31,}/g,
];
/** `AccountKey=…` in Azure connection strings and `--api-key …` on a command line keep their name. */
const NAMED_SECRET_RE =
  /((?:AccountKey|SharedAccessKey|SharedAccessSignature|Password|Pwd)=|--(?:api[-_]?key|access[-_]?token|token|client[-_]?secret|secret|password)[= ])([^;\s"']+)/gi;
const OPAQUE_CANDIDATE_RE = /[A-Za-z0-9_+=~-]{40,}/g;
const IDENTIFIER_KEY_RE = /(?:id|ids|url|uri|etag|ctag|cursor|hash|link|name)$/i;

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
  if (
    normalized.endsWith('secret') ||
    normalized.endsWith('password') ||
    normalized.endsWith('apikey')
  ) {
    return true;
  }
  return false;
}

/** Long, mixed-case, high-entropy text is more likely a key than a word, path or GUID. */
function looksOpaque(candidate: string): boolean {
  if (!/[a-z]/.test(candidate) || !/[A-Z]/.test(candidate) || !/[0-9]/.test(candidate))
    return false;
  const counts = new Map<string, number>();
  for (const character of candidate) counts.set(character, (counts.get(character) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const share = count / candidate.length;
    entropy -= share * Math.log2(share);
  }
  return entropy >= 4.3;
}

/** Redact credential-shaped substrings from free text without mangling normal diagnostic text. */
export function redactText(text: string, options: RedactionOptions = {}): string {
  let output = text
    .replace(JWT_RE, REDACTED)
    .replace(BEARER_RE, (_match, scheme: string) => `${scheme} ${REDACTED}`)
    .replace(QUERY_SECRET_RE, (_match, prefix: string) => `${prefix}${REDACTED}`)
    .replace(URL_USERINFO_RE, (_match, scheme: string) => `${scheme}${REDACTED}@`)
    .replace(NAMED_SECRET_RE, (_match, prefix: string) => `${prefix}${REDACTED}`);
  for (const shape of SECRET_SHAPES) output = output.replace(shape, REDACTED);
  if (options.maskOpaque) {
    output = output.replace(OPAQUE_CANDIDATE_RE, (candidate) =>
      looksOpaque(candidate) ? REDACTED : candidate,
    );
  }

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
      if (
        SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) ||
        isSensitiveKey(key, options.extraSensitiveKeys)
      ) {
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

function walk(
  value: unknown,
  options: RedactionOptions,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (depth > 64) return '[TRUNCATED_DEPTH]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Do not parse arbitrary prose as a URL; only let URL-shaped strings take the URL path.
    return /^https?:\/\//i.test(value.trim())
      ? sanitizeUrlString(value, options)
      : redactText(value, options);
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
      const childOptions = IDENTIFIER_KEY_RE.test(key)
        ? { ...options, maskOpaque: false }
        : options;
      output[key] = walk(child, childOptions, depth + 1, seen);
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

/**
 * Redaction for data that leaves the app. `masked` counts every masked value in the result,
 * including those already masked when the record was stored.
 */
export function sanitizeForExport<T>(
  value: T,
  options: RedactionOptions = {},
): { value: T; masked: number } {
  const sanitized = redactValue(value, { ...options, maskOpaque: true });
  const masked =
    (JSON.stringify(sanitized) ?? '').match(/\[REDACTED(?:_EMAIL)?\]|%5BREDACTED%5D/g)?.length ?? 0;
  return { value: sanitized, masked };
}

/** Redact only sensitive header values, preserving header names and safe headers. */
export function redactHeaders(
  headers: Record<string, string> | undefined,
  options: RedactionOptions = {},
): Record<string, string> {
  if (!headers) return {};
  const output: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    output[key] = isSensitiveKey(key, options.extraSensitiveKeys)
      ? REDACTED
      : redactText(value, options);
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
