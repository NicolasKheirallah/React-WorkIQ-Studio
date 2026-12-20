/** The profiles that can sign in for an API, and the request the backend needs. */
import type { ConnectionProfile } from '@/app/store';
import type { AuthRequest } from './ipc-types';
import { ensureOidcScopes, profileCapabilities, shortScope } from './scopes';

export function profilesFor(profiles: readonly ConnectionProfile[], api: 'graph' | 'workiq') {
  return profiles.filter((profile) => {
    if (!profile.clientId.trim() || !profile.tenant.trim()) return false;
    if (api === 'workiq') return profileCapabilities(profile.scopes).workIqAsk;
    const scopes = profile.scopes.map(shortScope);
    return (
      !scopes.some((scope) => scope.startsWith('WorkIQ')) &&
      scopes.some((scope) => !['openid', 'profile', 'offline_access'].includes(scope))
    );
  });
}

export function authFor(profile: ConnectionProfile): AuthRequest {
  return {
    profileId: profile.id,
    clientId: profile.clientId.trim(),
    tenant: profile.tenant.trim(),
    scopes: ensureOidcScopes(profile.scopes),
  };
}

export const isDesktop = () =>
  typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ === 'object';
