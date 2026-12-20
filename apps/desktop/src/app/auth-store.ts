import { create } from 'zustand';
import { desktop, isTauriRuntime, toApiError } from '@/lib/ipc';
import type { AuthStatus } from '@/lib/ipc-types';
import { ensureOidcScopes } from '@/lib/scopes';
import { useAppStore, type ConnectionProfile } from './store';

interface AuthState {
  statuses: Record<string, AuthStatus>;
  checking: Record<string, boolean>;
  signingInId: string | null;
  setStatus: (profileId: string, status: AuthStatus) => void;
  clearStatus: (profileId: string) => void;
  checkProfile: (profile: ConnectionProfile) => Promise<AuthStatus | null>;
  checkAllProfiles: (profiles: readonly ConnectionProfile[]) => Promise<void>;
  signInProfile: (profile: ConnectionProfile) => Promise<AuthStatus | null>;
  cancelSignIn: (profileId: string) => void;
  signOutProfile: (profileId: string) => Promise<void>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProfileReadyForAuth(profile: ConnectionProfile): boolean {
  return Boolean(profile.tenant.trim() && UUID_RE.test(profile.clientId.trim()));
}

export const useAuthStore = create<AuthState>((set) => ({
  statuses: {},
  checking: {},
  signingInId: null,

  setStatus: (profileId, status) =>
    set((state) => ({
      statuses: { ...state.statuses, [profileId]: status },
    })),

  clearStatus: (profileId) =>
    set((state) => {
      const next = { ...state.statuses };
      delete next[profileId];
      return { statuses: next };
    }),

  checkProfile: async (profile) => {
    if (!isTauriRuntime() || !isProfileReadyForAuth(profile)) return null;
    set((state) => ({ checking: { ...state.checking, [profile.id]: true } }));
    try {
      const status = await desktop.authStatus({
        profileId: profile.id,
        clientId: profile.clientId.trim(),
        tenant: profile.tenant.trim(),
        scopes: ensureOidcScopes(profile.scopes),
      });
      set((state) => ({
        statuses: { ...state.statuses, [profile.id]: status },
        checking: { ...state.checking, [profile.id]: false },
      }));
      return status;
    } catch (caught) {
      const err = toApiError(caught);
      const status: AuthStatus = {
        state: 'error',
        scopes: [],
        hasRefreshToken: false,
        message: err.message,
      };
      set((state) => ({
        statuses: { ...state.statuses, [profile.id]: status },
        checking: { ...state.checking, [profile.id]: false },
      }));
      return status;
    }
  },

  checkAllProfiles: async (profiles) => {
    if (!isTauriRuntime()) return;
    const ready = profiles.filter(isProfileReadyForAuth);
    await Promise.all(ready.map((profile) => useAuthStore.getState().checkProfile(profile)));
  },

  signInProfile: async (profile) => {
    const { addToast, updateSettings } = useAppStore.getState();
    if (!isTauriRuntime()) {
      addToast({
        tone: 'info',
        title: 'Desktop app required for Microsoft sign-in',
        body: 'Open Work IQ Studio desktop to sign in with Entra ID PKCE.',
      });
      return null;
    }
    if (!isProfileReadyForAuth(profile)) {
      addToast({
        tone: 'warning',
        title: 'Profile incomplete',
        body: 'Add a valid tenant and Application (client) ID in Connections before signing in.',
      });
      return null;
    }
    set({ signingInId: profile.id });
    try {
      const status = await desktop.authBegin({
        profileId: profile.id,
        clientId: profile.clientId.trim(),
        tenant: profile.tenant.trim(),
        scopes: ensureOidcScopes(profile.scopes),
      });
      updateSettings({ activeProfileId: profile.id });
      set((state) => ({
        statuses: { ...state.statuses, [profile.id]: status },
        signingInId: null,
      }));
      addToast({
        tone: 'success',
        title: `Signed in${status.account?.displayName ? ` as ${status.account.displayName}` : ''}`,
        body: `Connected to ${profile.tenant}. Tokens stay in the desktop backend.`,
      });
      return status;
    } catch (caught) {
      const err = toApiError(caught);
      set({ signingInId: null });
      addToast({
        tone: err.code === 'sign_in_cancelled' ? 'info' : 'error',
        title: err.code === 'sign_in_cancelled' ? 'Sign-in cancelled' : 'Sign-in failed',
        body: err.message,
      });
      return null;
    }
  },

  cancelSignIn: (profileId) => {
    void desktop.authCancel(profileId).catch(() => undefined);
  },

  signOutProfile: async (profileId) => {
    const { addToast } = useAppStore.getState();
    if (!isTauriRuntime()) return;
    try {
      await desktop.authSignOut(profileId);
      set((state) => ({
        statuses: {
          ...state.statuses,
          [profileId]: { state: 'signedOut', scopes: [], hasRefreshToken: false },
        },
      }));
      addToast({
        tone: 'success',
        title: 'Signed out',
        body: 'Cached access token and refresh credential were cleared.',
      });
    } catch (caught) {
      addToast({ tone: 'error', title: 'Sign-out failed', body: toApiError(caught).message });
    }
  },
}));
