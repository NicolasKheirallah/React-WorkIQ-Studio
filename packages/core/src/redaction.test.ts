import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  containsCredentialShape,
  isSensitiveKey,
  redactHeaders,
  redactText,
  redactValue,
} from './redaction';

describe('redaction', () => {
  it('masks sensitive property names at any depth without mutating input', () => {
    const input = {
      Authorization: 'Bearer abcdefghijklmnop',
      nested: {
        access_token: 'super-secret',
        refresh_token: 'another-secret',
        email: 'alex@contoso.example',
        tokenCount: 123,
      },
      clientSecret: 'top-secret',
    };
    const snapshot = structuredClone(input);
    const output = redactValue(input);

    expect(output.Authorization).toBe(REDACTED);
    expect(output.nested.access_token).toBe(REDACTED);
    expect(output.nested.refresh_token).toBe(REDACTED);
    expect(output.nested.email).toBe('alex@contoso.example');
    expect(output.nested.tokenCount).toBe(123);
    expect(output.clientSecret).toBe(REDACTED);
    expect(input).toEqual(snapshot);
  });

  it('recognises credential key variants including token-usage allowlist', () => {
    expect(isSensitiveKey('x-api-key')).toBe(true);
    expect(isSensitiveKey('oauthAccessToken')).toBe(true);
    expect(isSensitiveKey('userPassword')).toBe(true);
    expect(isSensitiveKey('Set-Cookie')).toBe(true);
    expect(isSensitiveKey('inputTokens')).toBe(false);
    expect(isSensitiveKey('max_tokens')).toBe(false);
    expect(isSensitiveKey('dashboard')).toBe(false);
  });

  it('redacts bearer, JWT, query-string and userinfo credentials in free text', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signatureValue123';
    const text = `Authorization: Bearer abcdef123456; token ${jwt}; see https://user:pass@contoso.example/a?code=secret-code&safe=1`;
    const output = redactText(text);

    expect(output).not.toContain('abcdef123456');
    expect(output).not.toContain(jwt);
    expect(output).not.toContain('pass@contoso');
    expect(output).not.toContain('secret-code');
    expect(output).toContain('safe=1');
  });

  it('preserves URL structure while replacing sensitive query values', () => {
    const output = redactValue('https://graph.microsoft.com/v1.0/me?access_token=abc123&$select=displayName');
    expect(output).toBe(
      'https://graph.microsoft.com/v1.0/me?access_token=%5BREDACTED%5D&%24select=displayName',
    );
  });

  it('supports opt-in email redaction and extra sensitive keys', () => {
    expect(redactText('mail alex@contoso.example', { redactEmails: true })).toContain(
      '[REDACTED_EMAIL]',
    );
    expect(redactValue({ xTrace: 'visible', apiKey: 'secret' }, { extraSensitiveKeys: ['x-trace'] })).toEqual({
      xTrace: REDACTED,
      apiKey: REDACTED,
    });
  });

  it('redacts headers by name while keeping safe diagnostic values', () => {
    const headers = redactHeaders({
      Authorization: 'Bearer abcdefghijkl',
      'content-type': 'application/json',
      'x-request-id': 'req-123',
    });
    expect(headers.Authorization).toBe(REDACTED);
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-request-id']).toBe('req-123');
  });

  it('detects credential shapes in raw data', () => {
    expect(containsCredentialShape({ nested: { client_secret: 'abc' } })).toBe(true);
    expect(containsCredentialShape({ tokenCount: 6, text: 'hello' })).toBe(false);
  });
});
