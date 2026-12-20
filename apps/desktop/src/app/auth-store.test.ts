import { beforeEach, describe, expect, it } from 'vitest';
import { isProfileReadyForAuth, useAuthStore } from './auth-store';
import { createProfile } from './store';

beforeEach(() => {
  useAuthStore.setState({ statuses: {}, checking: {}, signingInId: null });
});

describe('useAuthStore', () => {
  it('validates whether a profile has a valid tenant and client GUID', () => {
    const empty = createProfile('Empty');
    expect(isProfileReadyForAuth(empty)).toBe(false);

    const ready = createProfile(
      'Contoso',
      '11111111-2222-3333-4444-555555555555',
      'contoso.onmicrosoft.com',
    );
    expect(isProfileReadyForAuth(ready)).toBe(true);
  });

  it('tracks and clears profile status', () => {
    useAuthStore.getState().setStatus('p1', {
      state: 'authenticated',
      scopes: ['WorkIQ.Read'],
      hasRefreshToken: true,
    });
    expect(useAuthStore.getState().statuses.p1?.state).toBe('authenticated');

    useAuthStore.getState().clearStatus('p1');
    expect(useAuthStore.getState().statuses.p1).toBeUndefined();
  });
});
