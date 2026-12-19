/** Compares the permissions a profile asks for with those in the current token. */
import type { AuthStatus } from './ipc-types';
import { scopeResource, shortScope } from './scopes';

export interface PermissionRow {
  name: string;
  /** Null until there is a token to read. */
  granted: boolean | null;
  needsAdminConsent: boolean;
}

export interface PermissionReport {
  rows: PermissionRow[];
  consentRequired: boolean;
  summary: string;
}

const CONSENT_ERROR = /AADSTS(65001|90094)|consent_required|admin(?:istrator)? consent/i;

export function diagnosePermissions(
  requested: readonly string[],
  status: AuthStatus | undefined,
): PermissionReport {
  const token = status?.state === 'authenticated' ? status : undefined;
  const held = new Set(token?.scopes.map((scope) => shortScope(scope).toLowerCase()));
  const rows = requested
    .filter((scope) => scopeResource(scope) !== 'oidc')
    .map((scope) => ({
      name: shortScope(scope),
      granted: token ? held.has(shortScope(scope).toLowerCase()) : null,
      // Work IQ and tenant-wide Graph permissions are granted by an administrator.
      needsAdminConsent: scopeResource(scope) === 'workiq' || /\.All$/.test(scope),
    }));
  const missing = rows.filter((row) => row.granted === false).length;

  if (!token && status?.message && CONSENT_ERROR.test(status.message)) {
    return {
      rows,
      consentRequired: true,
      summary: 'Consent has not been granted for this app registration.',
    };
  }
  return {
    rows,
    consentRequired: missing > 0,
    summary: !token
      ? 'Sign in to see which permissions were granted.'
      : missing === 0
        ? 'The token holds every requested permission.'
        : `${missing} requested permission${missing === 1 ? ' is' : 's are'} not in the token.`,
  };
}

export function adminConsentUrl(tenant: string, clientId: string): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(tenant.trim())}/adminconsent?client_id=${encodeURIComponent(clientId.trim())}`;
}
