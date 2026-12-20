import { useState } from 'react';
import { Button } from '@fluentui/react-components';
import { Add20Regular, Play16Filled } from '@fluentui/react-icons';
import { createProfile, useAppStore, type ConnectionProfile } from '@/app/store';
import { useAuthStore } from '@/app/auth-store';
import { profilesFor } from '@/lib/profile-auth';
import { ensureOidcScopes, profileCapabilities, SCOPE } from '@/lib/scopes';
import { isTauriRuntime } from '@/lib/ipc';
import { QuickConnectDialog } from '@/features/connections/QuickConnectDialog';

export type RequiredApi = 'workiq-read' | 'workiq-ask' | 'graph' | 'any';

function compatibleProfilesFor(
  profiles: readonly ConnectionProfile[],
  requiredApi: RequiredApi,
): ConnectionProfile[] {
  if (requiredApi === 'graph') return profilesFor(profiles, 'graph');
  if (requiredApi === 'workiq-ask') return profilesFor(profiles, 'workiq');
  if (requiredApi === 'workiq-read') {
    return profiles.filter(
      (p) => p.clientId.trim() && p.tenant.trim() && profileCapabilities(p.scopes).workIqMcp,
    );
  }
  return profiles.filter((p) => p.clientId.trim() && p.tenant.trim());
}

/**
 * Unified signed-in status strip for every workbench page so every surface reflects
 * the user's live Entra ID session and offers 1-click sign-in or companion profile creation.
 */
export function AuthContextBar({ requiredApi }: { requiredApi: RequiredApi }) {
  const profiles = useAppStore((state) => state.profiles);
  const activeProfileId = useAppStore((state) => state.settings.activeProfileId);
  const upsertProfile = useAppStore((state) => state.upsertProfile);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const statuses = useAuthStore((state) => state.statuses);
  const signingInId = useAuthStore((state) => state.signingInId);
  const signInProfile = useAuthStore((state) => state.signInProfile);

  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const isDesktop = isTauriRuntime();

  const compatible = compatibleProfilesFor(profiles, requiredApi);
  const matchedProfile =
    compatible.find((p) => p.id === activeProfileId) ??
    compatible.find((p) => statuses[p.id]?.state === 'authenticated') ??
    compatible[0] ??
    null;

  const matchedStatus = matchedProfile ? statuses[matchedProfile.id] : undefined;

  // Check if the user is signed into *any* profile on this device (e.g. Work IQ when on a Graph page).
  const signedInOther =
    profiles.find((p) => p.id === activeProfileId && statuses[p.id]?.state === 'authenticated') ??
    profiles.find((p) => statuses[p.id]?.state === 'authenticated') ??
    profiles.find((p) => p.id === activeProfileId) ??
    profiles[0] ??
    null;
  const signedInOtherStatus = signedInOther ? statuses[signedInOther.id] : undefined;

  const createCompanionAndSignIn = async () => {
    if (!signedInOther) {
      setQuickConnectOpen(true);
      return;
    }
    if (requiredApi === 'graph') {
      const cleanTenant = signedInOther.tenant.replace(/\.onmicrosoft\.com$/i, '');
      const graphProfile: ConnectionProfile = {
        ...createProfile(
          `${cleanTenant} · Graph`,
          signedInOther.clientId,
          signedInOther.tenant,
        ),
        scopes: ensureOidcScopes([
          SCOPE.graphUserRead,
          SCOPE.graphFilesRead,
          SCOPE.graphSitesRead,
        ]),
      };
      upsertProfile(graphProfile);
      updateSettings({ activeProfileId: graphProfile.id });
      if (isDesktop) await signInProfile(graphProfile);
      return;
    }

    if (requiredApi === 'workiq-ask') {
      const upgraded: ConnectionProfile = {
        ...signedInOther,
        scopes: ensureOidcScopes([...signedInOther.scopes, SCOPE.workiqAsk]),
        updatedAt: new Date().toISOString(),
      };
      upsertProfile(upgraded);
      updateSettings({ activeProfileId: upgraded.id });
      if (isDesktop) await signInProfile(upgraded);
    }
  };

  if (matchedProfile && matchedStatus?.state === 'authenticated') {
    const accountLabel =
      matchedStatus.account?.username ||
      matchedStatus.account?.displayName ||
      matchedProfile.tenant;
    return (
      <div className="auth-context-bar auth-context-bar--ok" role="status">
        <span className="topbar__auth-dot topbar__auth-dot--ok" aria-hidden="true" />
        <span className="auth-context-bar__text">
          <strong>Signed in</strong> as {accountLabel} ({matchedProfile.name})
        </span>
      </div>
    );
  }

  if (matchedProfile) {
    return (
      <div className="auth-context-bar" role="status">
        <span className="topbar__auth-dot" aria-hidden="true" />
        <span className="auth-context-bar__text">
          <strong>{matchedProfile.name}</strong> ({matchedProfile.tenant}) is ready — sign in to run
          live requests.
        </span>
        {isDesktop ? (
          <Button
            size="small"
            appearance="primary"
            icon={<Play16Filled />}
            disabled={signingInId !== null}
            onClick={() => void signInProfile(matchedProfile)}
          >
            {signingInId === matchedProfile.id ? 'Signing in…' : 'Sign in'}
          </Button>
        ) : null}
      </div>
    );
  }

  if (signedInOther) {
    const isSignedIn = signedInOtherStatus?.state === 'authenticated';
    const neededLabel =
      requiredApi === 'graph'
        ? 'a Microsoft Graph token'
        : requiredApi === 'workiq-ask'
          ? 'the WorkIQAgent.Ask scope'
          : 'a Work IQ token';
    const actionLabel =
      requiredApi === 'graph'
        ? `Add Graph profile for ${signedInOther.tenant}`
        : requiredApi === 'workiq-ask'
          ? 'Add WorkIQAgent.Ask & sign in'
          : 'Add tenant profile';

    return (
      <div className="auth-context-bar auth-context-bar--info" role="status">
        <span
          className={`topbar__auth-dot${isSignedIn ? ' topbar__auth-dot--ok' : ''}`}
          aria-hidden="true"
        />
        <span className="auth-context-bar__text">
          <strong>
            {isSignedIn ? `Signed in (${signedInOther.name})` : signedInOther.name}
          </strong>{' '}
          — this page needs {neededLabel}.
        </span>
        <Button
          size="small"
          appearance="secondary"
          disabled={signingInId !== null}
          onClick={() => void createCompanionAndSignIn()}
        >
          {signingInId !== null ? 'Signing in…' : actionLabel}
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="auth-context-bar" role="status">
        <span className="topbar__auth-dot" aria-hidden="true" />
        <span className="auth-context-bar__text">
          No Microsoft 365 tenant connected yet. Add one to run live requests.
        </span>
        <Button
          size="small"
          appearance="primary"
          icon={<Add20Regular />}
          onClick={() => setQuickConnectOpen(true)}
        >
          Add tenant & sign in
        </Button>
      </div>
      <QuickConnectDialog open={quickConnectOpen} onOpenChange={setQuickConnectOpen} />
    </>
  );
}
