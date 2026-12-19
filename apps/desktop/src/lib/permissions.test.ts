import { describe, expect, it } from 'vitest';
import { adminConsentUrl, diagnosePermissions } from './permissions';
import { SCOPE } from './scopes';

const requested = [SCOPE.openid, SCOPE.workiqRead, SCOPE.workiqAsk];

describe('diagnosePermissions', () => {
  it('compares what the profile asks for with what the token holds', () => {
    const report = diagnosePermissions(requested, {
      state: 'authenticated',
      scopes: ['workiq.read'],
      hasRefreshToken: true,
    });
    expect(report.rows).toEqual([
      { name: 'WorkIQ.Read', granted: true, needsAdminConsent: true },
      { name: 'WorkIQAgent.Ask', granted: false, needsAdminConsent: true },
    ]);
    expect(report.consentRequired).toBe(true);
    expect(report.summary).toBe('1 requested permission is not in the token.');
  });

  it('does not guess before there is a token', () => {
    const report = diagnosePermissions(requested, undefined);
    expect(report.rows.every((row) => row.granted === null)).toBe(true);
    expect(report.consentRequired).toBe(false);
    expect(report.summary).toBe('Sign in to see which permissions were granted.');
  });

  it('recognises a consent error from the sign-in service', () => {
    const report = diagnosePermissions(requested, {
      state: 'error',
      scopes: [],
      hasRefreshToken: false,
      message: 'AADSTS65001: The user or administrator has not consented.',
    });
    expect(report.consentRequired).toBe(true);
    expect(report.summary).toBe('Consent has not been granted for this app registration.');
  });
});

describe('adminConsentUrl', () => {
  it('points at the tenant and app, with both values encoded', () => {
    expect(adminConsentUrl('contoso.example', 'abc&x=1')).toBe(
      'https://login.microsoftonline.com/contoso.example/adminconsent?client_id=abc%26x%3D1',
    );
  });
});
