import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input } from '@fluentui/react-components';
import {
  Add20Regular,
  ArrowClockwise20Regular,
  CheckmarkCircle20Regular,
  Code20Regular,
  Delete20Regular,
  Info20Regular,
  Key20Regular,
  Play16Filled,
  Stop16Filled,
  Warning20Regular,
} from '@fluentui/react-icons';
import { createProfile, useAppStore, type ConnectionProfile } from '@/app/store';
import { navigate, useRoute } from '@/app/routes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  activeResource,
  ensureOidcScopes,
  profileCapabilities,
  SCOPE_OPTIONS,
  scopeSelectionProblem,
  shortScope,
} from '@/lib/scopes';
import { desktop, isTauriRuntime, openExternalUrl, toApiError } from '@/lib/ipc';
import type { AuthRequest, AuthStatus, CliDetection } from '@/lib/ipc-types';
import { expiryLabel, formatDateTime } from '@/lib/format';
import { ConnectionChecks } from './ConnectionChecks';
import { ErrorExplanations } from '@/components/ErrorExplanations';
import { RegistrationHelper } from './RegistrationHelper';
import { WORKIQ_MCP_ENDPOINT } from '@/lib/connection-test';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTH_STATE_LABEL: Record<AuthStatus['state'], string> = {
  authenticated: 'Connected',
  signedOut: 'Not signed in',
  error: 'Check failed',
};

function profileProblem(profile: ConnectionProfile): string | null {
  if (!profile.name.trim()) return 'Name is required.';
  if (!profile.tenant.trim()) return 'Tenant ID, verified domain or authority alias is required.';
  if (!UUID_RE.test(profile.clientId.trim())) {
    return 'Application (client) ID must be a GUID from your Entra app registration.';
  }
  const scopeProblem = scopeSelectionProblem(profile.scopes);
  if (scopeProblem) return scopeProblem;
  return null;
}

function buildAuthRequest(profile: ConnectionProfile): AuthRequest {
  return {
    profileId: profile.id,
    clientId: profile.clientId.trim(),
    tenant: profile.tenant.trim(),
    scopes: ensureOidcScopes(profile.scopes),
  };
}

function cloneProfile(profile: ConnectionProfile): ConnectionProfile {
  return { ...profile, scopes: [...profile.scopes] };
}

function statusDotClass(status: AuthStatus | undefined): string {
  if (!status) return 'profile-dot profile-dot--unknown';
  if (status.state === 'authenticated') return 'profile-dot profile-dot--ok';
  if (status.state === 'error') return 'profile-dot profile-dot--error';
  return 'profile-dot profile-dot--idle';
}

export function ConnectionsPage() {
  const profiles = useAppStore((state) => state.profiles);
  const upsertProfile = useAppStore((state) => state.upsertProfile);
  const deleteProfile = useAppStore((state) => state.deleteProfile);
  const addToast = useAppStore((state) => state.addToast);
  const route = useRoute();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<ConnectionProfile | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, AuthStatus>>({});
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const [signInBusy, setSignInBusy] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConnectionProfile | null>(null);
  const [cliState, setCliState] = useState<CliDetection | null>(null);
  const [cliChecking, setCliChecking] = useState(false);
  const checkedProfiles = useRef(new Set<string>());
  const focusHandled = useRef(false);
  const isDesktop = isTauriRuntime();

  const selected = profiles.find((profile) => profile.id === selectedId) ?? profiles[0] ?? null;

  const startNew = () => {
    setDraft(createProfile('New Microsoft 365 connection'));
    setEditingId('new');
    setFormError(null);
    setAuthNotice(null);
  };

  useEffect(() => {
    if (route.focus === 'new' && !focusHandled.current) {
      focusHandled.current = true;
      startNew();
      navigate('connections');
    }
  }, [route.focus]);

  const refreshStatus = async (profile: ConnectionProfile) => {
    if (!isTauriRuntime()) return;
    const problem = profileProblem(profile);
    if (problem) return;
    setChecking((current) => ({ ...current, [profile.id]: true }));
    try {
      const status = await desktop.authStatus(buildAuthRequest(profile));
      setStatuses((current) => ({ ...current, [profile.id]: status }));
    } catch (caught) {
      const error = toApiError(caught);
      setStatuses((current) => ({
        ...current,
        [profile.id]: {
          state: 'error',
          scopes: [],
          hasRefreshToken: false,
          message: error.message,
        },
      }));
    } finally {
      setChecking((current) => ({ ...current, [profile.id]: false }));
    }
  };

  useEffect(() => {
    if (!isDesktop) return;
    for (const profile of profiles) {
      if (checkedProfiles.current.has(profile.id)) continue;
      if (profileProblem(profile)) continue;
      checkedProfiles.current.add(profile.id);
      void refreshStatus(profile);
    }
  }, [profiles, isDesktop]);

  const signIn = async (profile: ConnectionProfile) => {
    const problem = profileProblem(profile);
    if (problem) {
      setAuthNotice(problem);
      return;
    }
    if (!isDesktop) {
      addToast({
        tone: 'warning',
        title: 'Microsoft sign-in runs in the desktop app',
        body: 'The browser preview is an offline demo. Open Work IQ Studio desktop to use Entra ID PKCE and the OS keychain.',
      });
      return;
    }
    setAuthNotice(null);
    setSignInBusy(profile.id);
    try {
      const status = await desktop.authBegin(buildAuthRequest(profile));
      setStatuses((current) => ({ ...current, [profile.id]: status }));
      checkedProfiles.current.add(profile.id);
      addToast({
        tone: 'success',
        title: `Signed in${status.account?.displayName ? ` as ${status.account.displayName}` : ''}`,
        body: 'Access tokens stay in the Rust process. Refresh credentials are stored in the OS credential store.',
      });
    } catch (caught) {
      const error = toApiError(caught);
      setAuthNotice(error.message);
      addToast({
        tone: error.code === 'sign_in_cancelled' ? 'info' : 'error',
        title:
          error.code === 'sign_in_cancelled' ? 'Sign-in cancelled' : 'Sign-in did not complete',
        body: error.message,
      });
    } finally {
      setSignInBusy(null);
    }
  };

  const cancelSignIn = (profileId: string) => {
    void desktop.authCancel(profileId).catch(() => undefined);
  };

  const signOut = async (profile: ConnectionProfile) => {
    setAuthNotice(null);
    try {
      await desktop.authSignOut(profile.id);
      setStatuses((current) => ({
        ...current,
        [profile.id]: { state: 'signedOut', scopes: [], hasRefreshToken: false },
      }));
      addToast({
        tone: 'success',
        title: 'Signed out',
        body: 'The cached access token and stored refresh credential were removed.',
      });
    } catch (caught) {
      addToast({ tone: 'error', title: 'Sign-out failed', body: toApiError(caught).message });
    }
  };

  const saveDraft = () => {
    if (!draft) return;
    const name = draft.name.trim();
    const clientId = draft.clientId.trim();
    const tenant = draft.tenant.trim();
    if (!name) {
      setFormError('Give this connection profile a name.');
      return;
    }
    if (clientId && !UUID_RE.test(clientId)) {
      setFormError(
        'The application (client) ID must be a GUID, for example 00000000-0000-0000-0000-000000000000.',
      );
      return;
    }
    if (!tenant) {
      setFormError('Enter your tenant ID, verified domain, or common/organizations/consumers.');
      return;
    }
    if (!/^[A-Za-z0-9.-]+$/.test(tenant)) {
      setFormError(
        'Tenant must be a GUID, verified domain or authority alias — not a URL or path.',
      );
      return;
    }
    const scopeProblem = scopeSelectionProblem(draft.scopes);
    if (scopeProblem) {
      setFormError(scopeProblem);
      return;
    }
    const scopes = ensureOidcScopes(draft.scopes);
    const saved: ConnectionProfile = {
      ...draft,
      name: name.slice(0, 80),
      clientId,
      tenant,
      scopes,
      updatedAt: new Date().toISOString(),
    };
    upsertProfile(saved);
    setSelectedId(saved.id);
    setEditingId(null);
    setDraft(null);
    setFormError(null);
    setStatuses((current) => {
      const next = { ...current };
      delete next[saved.id];
      return next;
    });
    checkedProfiles.current.delete(saved.id);
    addToast({
      tone: 'success',
      title: editingId === 'new' ? 'Connection profile created' : 'Connection profile saved',
      body: 'Sign in again if you changed the client ID, tenant, scopes or app registration.',
    });
  };

  const startEdit = (profile: ConnectionProfile) => {
    setDraft(cloneProfile(profile));
    setEditingId(profile.id);
    setFormError(null);
    setAuthNotice(null);
  };

  const removeProfile = async (profile: ConnectionProfile) => {
    deleteProfile(profile.id);
    if (selectedId === profile.id) setSelectedId(null);
    if (editingId === profile.id) {
      setEditingId(null);
      setDraft(null);
    }
    if (isTauriRuntime()) {
      try {
        await desktop.authSignOut(profile.id);
      } catch {
        // The profile metadata is already gone. A leftover OS keychain entry can be cleared by
        // signing in again under a new profile or removing it from the OS credential viewer.
      }
    }
    checkedProfiles.current.delete(profile.id);
    setStatuses((current) => {
      const next = { ...current };
      delete next[profile.id];
      return next;
    });
    addToast({
      tone: 'success',
      title: 'Connection profile deleted',
      body: 'Its metadata was removed and any stored refresh credential was cleared.',
    });
    setDeleteTarget(null);
  };

  const toggleScope = (scopeId: string) => {
    if (!draft) return;
    const has = draft.scopes.includes(scopeId);
    const option = SCOPE_OPTIONS.find((candidate) => candidate.id === scopeId);
    if (!has && option) {
      const current = activeResource(draft.scopes);
      if (current && current !== option.resource) {
        setFormError(
          'A connection profile can request scopes for only one resource. Clear the selected scopes for the current resource before choosing the other one.',
        );
        return;
      }
    }
    setFormError(null);
    setDraft({
      ...draft,
      scopes: has ? draft.scopes.filter((scope) => scope !== scopeId) : [...draft.scopes, scopeId],
    });
  };

  const detectCli = async () => {
    if (!isTauriRuntime()) return;
    setCliChecking(true);
    try {
      setCliState(await desktop.detectCli());
    } catch (caught) {
      setCliState({
        found: false,
        message: toApiError(caught).message,
        installHint:
          'Install the official Work IQ CLI manually; Work IQ Studio never installs software for you.',
      });
    } finally {
      setCliChecking(false);
    }
  };

  const editingProfile =
    editingId === 'new' ? null : (profiles.find((profile) => profile.id === editingId) ?? null);
  const selectedStatus = selected ? statuses[selected.id] : undefined;
  const selectedProblem = selected ? profileProblem(selected) : null;
  const capabilities = selected ? profileCapabilities(selected.scopes) : null;

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner">
        <header className="page-header">
          <div>
            <h1>Connections</h1>
            <p className="page-subtitle">
              Entra ID app registrations, one token audience per profile and least-privilege
              delegated scopes. Use a Work IQ profile for Work IQ and a separate Microsoft Graph
              profile for Graph. Secrets belong to the desktop backend and the OS credential store.
            </p>
          </div>
          {!draft ? (
            <div className="page-actions">
              <Button
                appearance={profiles.length === 0 ? 'subtle' : 'primary'}
                icon={<Add20Regular />}
                onClick={startNew}
              >
                New connection
              </Button>
            </div>
          ) : null}
        </header>

        {!isDesktop ? (
          <div className="callout callout--info connection-browser-note">
            <Info20Regular aria-hidden="true" />
            <span>
              <strong>Browser preview.</strong> You can create and edit profile metadata here, but
              Microsoft sign-in, OS keychain storage, and Work IQ CLI detection are available only
              in the desktop app. The browser preview remains an offline demo.
            </span>
          </div>
        ) : null}

        {profiles.length === 0 && !draft ? (
          <div className="large-empty">
            <div className="large-empty__icon" aria-hidden="true">
              <Key20Regular />
            </div>
            <h2>Connect a Microsoft 365 tenant</h2>
            <p>
              Work IQ Studio uses your own Entra ID public-client app registration. Create a profile
              with its client ID and tenant, choose only the permissions you need, and sign in
              through your system browser. No client secret is ever stored.
            </p>
            <div className="empty-actions">
              <Button appearance="primary" icon={<Add20Regular />} onClick={startNew}>
                Create your first connection
              </Button>
              <Button
                appearance="secondary"
                onClick={() =>
                  openExternalUrl(
                    'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq',
                  )
                }
              >
                Tenant setup guide
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={`connections-layout${profiles.length === 0 ? ' connections-layout--single' : ''}`}
          >
            {profiles.length > 0 ? (
              <aside className="connection-list" aria-label="Connection profiles">
                <div className="list-section-label">Profiles · {profiles.length}</div>
                {profiles.map((profile) => (
                  <button
                    key={profile.id}
                    type="button"
                    className={`connection-item${selected?.id === profile.id && !editingId ? ' connection-item--active' : ''}`}
                    onClick={() => {
                      setSelectedId(profile.id);
                      setEditingId(null);
                      setDraft(null);
                      setAuthNotice(null);
                    }}
                    aria-pressed={selected?.id === profile.id && !editingId}
                  >
                    <span className={statusDotClass(statuses[profile.id])} aria-hidden="true" />
                    <span className="connection-item__main">
                      <span className="connection-item__name">{profile.name}</span>
                      <span className="connection-item__meta">
                        {profile.tenant || 'tenant not set'} ·{' '}
                        {profileCapabilities(profile.scopes).workIqMcp ? 'Work IQ' : 'Graph'}
                      </span>
                    </span>
                    {profileProblem(profile) ? (
                      <span
                        className="connection-item__incomplete"
                        title={profileProblem(profile) ?? undefined}
                      >
                        incomplete
                      </span>
                    ) : null}
                  </button>
                ))}
              </aside>
            ) : null}

            <section className="connection-detail" aria-label="Connection details">
              {draft ? (
                <ConnectionForm
                  draft={draft}
                  isNew={editingId === 'new'}
                  editingName={editingProfile?.name}
                  formError={formError}
                  onChange={setDraft}
                  onToggleScope={toggleScope}
                  onSave={saveDraft}
                  onCancel={() => {
                    setEditingId(null);
                    setDraft(null);
                    setFormError(null);
                  }}
                />
              ) : selected ? (
                <>
                  <div className="detail-head">
                    <div>
                      <div className="detail-kicker">Microsoft Entra ID · public client · PKCE</div>
                      <h2>{selected.name}</h2>
                      <p className="detail-sub">
                        {selected.tenant} · client{' '}
                        <code>{selected.clientId || 'not configured'}</code>
                      </p>
                    </div>
                    <div className="detail-actions">
                      <Button appearance="secondary" onClick={() => startEdit(selected)}>
                        Edit profile
                      </Button>
                      <Button
                        appearance="subtle"
                        icon={<Delete20Regular />}
                        onClick={() => setDeleteTarget(selected)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>

                  <div className="connection-status-card">
                    <div className="connection-status-card__head">
                      <div className="connection-status-card__identity">
                        <h3 className="connection-status-card__label">Session health</h3>
                        <div className="connection-status-title">
                          <span className={statusDotClass(selectedStatus)} aria-hidden="true" />
                          {selectedStatus ? AUTH_STATE_LABEL[selectedStatus.state] : 'Not checked'}
                        </div>
                      </div>
                      <div className="connection-status-actions">
                        {signInBusy === selected.id ? (
                          <Button
                            appearance="secondary"
                            icon={<Stop16Filled />}
                            onClick={() => cancelSignIn(selected.id)}
                          >
                            Cancel sign-in
                          </Button>
                        ) : (
                          <Button
                            appearance="primary"
                            icon={<Play16Filled />}
                            onClick={() => void signIn(selected)}
                            disabled={
                              !isDesktop ||
                              !!selectedProblem ||
                              selectedStatus?.state === 'authenticated'
                            }
                            title={
                              !isDesktop
                                ? 'Sign-in is available in the desktop app'
                                : (selectedProblem ??
                                  (selectedStatus?.state === 'authenticated'
                                    ? 'Already signed in'
                                    : 'Open the system browser for PKCE sign-in'))
                            }
                          >
                            {selectedStatus?.state === 'authenticated'
                              ? 'Signed in'
                              : 'Sign in with Microsoft'}
                          </Button>
                        )}
                        <Button
                          appearance="secondary"
                          icon={<ArrowClockwise20Regular />}
                          onClick={() => void refreshStatus(selected)}
                          disabled={
                            !isDesktop ||
                            !!selectedProblem ||
                            checking[selected.id] ||
                            signInBusy === selected.id
                          }
                        >
                          {checking[selected.id] ? 'Checking…' : 'Check session'}
                        </Button>
                        {selectedStatus?.state === 'authenticated' ? (
                          <Button appearance="subtle" onClick={() => void signOut(selected)}>
                            Sign out
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {!isDesktop ? (
                      <p className="connection-help">
                        Sign-in, session checks and the OS credential store are available in the
                        desktop app. This browser preview keeps profile metadata locally.
                      </p>
                    ) : null}

                    {signInBusy === selected.id ? (
                      <div className="callout callout--info">
                        <span>
                          <strong>Waiting for your system browser…</strong> Complete sign-in with
                          Microsoft. The backend waits on a loopback callback, validates OAuth
                          state, exchanges the code with PKCE S256 and stores only the refresh
                          credential in the OS credential store. If the browser did not open, cancel
                          and try again.
                        </span>
                      </div>
                    ) : null}

                    {authNotice ? (
                      <div className="callout callout--warning" role="alert">
                        <Warning20Regular aria-hidden="true" />
                        <span>{authNotice}</span>
                      </div>
                    ) : null}

                    {selectedProblem ? (
                      <div className="callout callout--warning">
                        <Warning20Regular aria-hidden="true" />
                        <span>
                          <strong>Profile is incomplete.</strong> {selectedProblem} Choose{' '}
                          <em>Edit profile</em> to fix it before signing in.
                        </span>
                      </div>
                    ) : null}

                    {!selectedStatus && isDesktop && !selectedProblem ? (
                      <p className="connection-help">
                        No session status has been retrieved yet. <strong>Check session</strong>{' '}
                        silently refreshes an existing OS-keychain credential if one exists;
                        otherwise it reports “Not signed in”.
                      </p>
                    ) : null}

                    {selectedStatus?.message ? (
                      <div
                        className={`callout ${selectedStatus.state === 'error' ? 'callout--warning' : 'callout--info'}`}
                      >
                        {selectedStatus.state === 'error' ? (
                          <Warning20Regular aria-hidden="true" />
                        ) : (
                          <Info20Regular aria-hidden="true" />
                        )}
                        <span>{selectedStatus.message}</span>
                      </div>
                    ) : null}

                    {selectedStatus?.state === 'authenticated' ? (
                      <>
                        <div className="detail-facts auth-facts">
                          <div>
                            <span>Account</span>
                            <strong>
                              {selectedStatus.account?.displayName ||
                                selectedStatus.account?.username ||
                                'Microsoft account'}
                            </strong>
                            {selectedStatus.account?.username &&
                            selectedStatus.account.displayName ? (
                              <small>{selectedStatus.account.username}</small>
                            ) : null}
                          </div>
                          <div>
                            <span>Token audience</span>
                            <code>{selectedStatus.audience ?? 'not reported'}</code>
                          </div>
                          <div>
                            <span>Access token expiry</span>
                            <strong>{expiryLabel(selectedStatus.expiresAt)}</strong>
                            {selectedStatus.expiresAt ? (
                              <small>
                                {formatDateTime(
                                  new Date(selectedStatus.expiresAt * 1000).toISOString(),
                                )}
                              </small>
                            ) : null}
                          </div>
                          <div>
                            <span>Refresh credential</span>
                            <strong>
                              {selectedStatus.hasRefreshToken
                                ? 'Stored in OS credential store'
                                : 'None reported'}
                            </strong>
                            <small>
                              Access and refresh tokens are never displayed in this webview.
                            </small>
                          </div>
                        </div>
                        <div className="scope-chip-row" aria-label="Granted scopes">
                          {selectedStatus.scopes
                            .filter(
                              (scope) =>
                                !['openid', 'profile', 'offline_access'].includes(
                                  shortScope(scope),
                                ),
                            )
                            .map((scope) => (
                              <span className="scope-chip" key={scope}>
                                {shortScope(scope)}
                              </span>
                            ))}
                        </div>
                      </>
                    ) : null}
                  </div>

                  <ConnectionChecks key={selected.id} profile={selected} status={selectedStatus} />
                  {authNotice ? <ErrorExplanations text={authNotice} /> : null}
                  <RegistrationHelper profile={selected} />

                  <section className="detail-section">
                    <div className="detail-section__head">
                      <h3>Requested permissions</h3>
                      <span>Least privilege starts here</span>
                    </div>
                    <div className="scope-chip-row" aria-label="Requested API permissions">
                      {ensureOidcScopes(selected.scopes)
                        .filter(
                          (scope) =>
                            !['openid', 'profile', 'offline_access'].includes(shortScope(scope)),
                        )
                        .map((scope) => (
                          <span className="scope-chip" key={scope} title={scope}>
                            {shortScope(scope)}
                          </span>
                        ))}
                    </div>
                    <p className="field-help">
                      Sign-in adds <code>openid</code>, <code>profile</code> and{' '}
                      <code>offline_access</code> automatically. Only the API permissions above are
                      requested for this profile’s single resource.
                    </p>
                    <div className="capability-grid">
                      <CapabilityRow
                        label="Work IQ MCP read"
                        available={capabilities?.workIqRead ?? false}
                        note="WorkIQ.Read"
                      />
                      <CapabilityRow
                        label="Ask, retrieval, A2A and REST chat"
                        available={capabilities?.workIqAsk ?? false}
                        note="WorkIQAgent.Ask · admin consent · broader grant"
                      />
                      <CapabilityRow
                        label="Work IQ writes / actions"
                        available={capabilities?.workIqAct ?? false}
                        note="WorkIQ.Act · still gated by read-only mode and per-call approval"
                      />
                      <CapabilityRow
                        label="Microsoft Graph profile"
                        available={capabilities?.graph ?? false}
                        note="User.Read"
                      />
                      <CapabilityRow
                        label="Copilot Retrieval (Graph)"
                        available={capabilities?.copilotRetrieval ?? false}
                        note="Files.Read.All + Sites.Read.All, or ExternalItem.Read.All"
                      />
                      <CapabilityRow
                        label="Copilot Chat API (preview)"
                        available={capabilities?.copilotChatApi ?? false}
                        note="Seven broad delegated Graph permissions · beta only"
                      />
                    </div>
                    <p className="field-help">
                      These capabilities reflect the scopes you configured, not a guarantee that the
                      tenant has enabled Work IQ, granted consent, assigned billing, or that a
                      particular server exposes the tools. Discover the live catalog before relying
                      on a capability.
                    </p>
                  </section>

                  <section className="detail-section">
                    <div className="detail-section__head">
                      <h3>App registration and admin consent</h3>
                      <span>One-time tenant setup</span>
                    </div>
                    <div className="guide-grid">
                      <div className="guide-step">
                        <div className="guide-step__head">
                          <span className="guide-step__number" aria-hidden="true">
                            1
                          </span>
                          <h4>Register a public client</h4>
                        </div>
                        <p>
                          In Microsoft Entra admin center, create an app registration that supports
                          the account type you need. Under <strong>Authentication</strong>, add the{' '}
                          <em>Mobile and desktop applications</em> platform and a redirect URI of
                          exactly <code>http://localhost</code>. Microsoft ignores the loopback port
                          for native apps, so Studio can bind a free port. Do not enable client
                          secrets.
                        </p>
                      </div>
                      <div className="guide-step">
                        <div className="guide-step__head">
                          <span className="guide-step__number" aria-hidden="true">
                            2
                          </span>
                          <h4>Add delegated Work IQ permissions</h4>
                        </div>
                        <p>
                          Add only what this profile needs: <code>WorkIQ.Read</code> for read-only
                          MCP tools, <code>WorkIQAgent.Ask</code> for ask/retrieve/A2A/REST, and{' '}
                          <code>WorkIQ.Act</code> for writes. Work IQ has its own application ID URI
                          and does not use Graph scopes. All three require tenant administrator
                          consent.
                        </p>
                      </div>
                      <div className="guide-step">
                        <div className="guide-step__head">
                          <span className="guide-step__number" aria-hidden="true">
                            3
                          </span>
                          <h4>Enable the tenant and billing</h4>
                        </div>
                        <p>
                          Work IQ requires tenant enablement and usage-based billing through Copilot
                          Studio/Copilot Credits. A Microsoft 365 Copilot license may also be
                          required depending on the scenario and source. Work IQ Studio cannot
                          provision billing, grant consent or create app registrations.
                        </p>
                      </div>
                      <div className="guide-step">
                        <div className="guide-step__head">
                          <span className="guide-step__number" aria-hidden="true">
                            4
                          </span>
                          <h4>Return and sign in</h4>
                        </div>
                        <p>
                          Paste the <strong>Application (client) ID</strong> and tenant ID or
                          verified domain above. Sign-in uses the system browser and authorization
                          code + PKCE (S256), never an embedded webview or a client secret. Each
                          profile caches its own token per audience.
                        </p>
                      </div>
                    </div>
                    <div className="guide-actions">
                      <Button
                        appearance="secondary"
                        icon={<Info20Regular />}
                        onClick={() =>
                          openExternalUrl(
                            'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq',
                          )
                        }
                      >
                        Enable Work IQ for your tenant
                      </Button>
                      <Button
                        appearance="secondary"
                        onClick={() =>
                          openExternalUrl(
                            'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions',
                          )
                        }
                      >
                        Work IQ permissions reference
                      </Button>
                      <Button
                        appearance="secondary"
                        onClick={() =>
                          openExternalUrl(
                            'https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration',
                          )
                        }
                      >
                        Entra desktop app registration
                      </Button>
                    </div>
                  </section>
                </>
              ) : (
                <div className="pane-empty pane-empty--roomy">
                  <strong>Select or create a connection profile</strong>
                  <p>
                    Profile metadata stays local. Sign-in tokens live only in the desktop backend.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

        <section className="detail-section cli-section">
          <div className="detail-section__head">
            <h3>Local Work IQ CLI</h3>
            <span>Optional · detected only when you ask</span>
          </div>
          <div className="cli-card">
            <div>
              <p>
                Work IQ also ships as a local CLI and MCP stdio server. Studio does not install,
                update or accept its EULA automatically. You can detect an existing{' '}
                <code>workiq</code> executable with <code>workiq version</code>.
              </p>
              {cliState ? (
                <div
                  className={`callout ${cliState.found ? 'callout--info' : 'callout--subtle'}`}
                  role="status"
                >
                  <strong>{cliState.found ? 'CLI found' : 'CLI not detected'}</strong>
                  {cliState.version ? (
                    <>
                      {' '}
                      · <code>{cliState.version}</code> ·{' '}
                      <code>{cliState.executable ?? 'workiq'}</code>
                    </>
                  ) : null}
                  {cliState.message ? <div>{cliState.message}</div> : null}
                  <div className="field-help">{cliState.installHint}</div>
                </div>
              ) : null}
            </div>
            <Button
              appearance="secondary"
              icon={<Code20Regular />}
              onClick={() => void detectCli()}
              disabled={!isDesktop || cliChecking}
              title={isDesktop ? 'Run workiq version' : 'Available in the desktop app'}
            >
              {cliChecking ? 'Detecting…' : 'Detect local CLI'}
            </Button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete this connection profile?"
        description={`“${deleteTarget?.name ?? ''}” will be removed from this machine. Any cached access token and stored refresh credential for the profile are cleared from the OS credential store. Other profiles are not affected.`}
        confirmLabel="Delete profile"
        destructive
        onConfirm={() => (deleteTarget ? removeProfile(deleteTarget) : Promise.resolve())}
      />
    </div>
  );
}

function CapabilityRow({
  label,
  available,
  note,
}: {
  label: string;
  available: boolean;
  note: string;
}) {
  return (
    <div className={`capability-row${available ? ' capability-row--available' : ''}`}>
      <span
        className={`capability-mark${available ? ' capability-mark--on' : ''}`}
        aria-hidden="true"
      >
        {available ? <CheckmarkCircle20Regular /> : <span />}
      </span>
      <span className="capability-row__text">
        <strong>{label}</strong>
        <small>{note}</small>
      </span>
      <span className="capability-row__state">{available ? 'configured' : 'not configured'}</span>
    </div>
  );
}

function ConnectionForm({
  draft,
  isNew,
  formError,
  onChange,
  onToggleScope,
  onSave,
  onCancel,
}: {
  draft: ConnectionProfile;
  isNew: boolean;
  editingName?: string;
  formError: string | null;
  onChange: (profile: ConnectionProfile) => void;
  onToggleScope: (scopeId: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const activeScopes = new Set(draft.scopes);
  const selectedResource = activeResource(draft.scopes);
  const resourceGroups = [
    {
      id: 'workiq' as const,
      title: 'Work IQ resource',
      authority: 'api://workiq.svc.cloud.microsoft',
      options: SCOPE_OPTIONS.filter((option) => option.resource === 'workiq'),
    },
    {
      id: 'graph' as const,
      title: 'Microsoft Graph resource',
      authority: 'https://graph.microsoft.com',
      options: SCOPE_OPTIONS.filter((option) => option.resource === 'graph'),
    },
  ];
  return (
    <div className="connection-form">
      <div className="detail-head">
        <div>
          <div className="detail-kicker">{isNew ? 'New profile' : 'Edit profile'}</div>
          <h2>{isNew ? 'New Microsoft 365 connection' : draft.name || 'Connection profile'}</h2>
          <p className="detail-sub">
            Only metadata is saved here. No secret or access token goes into this form.
          </p>
        </div>
        <div className="detail-actions">
          <Button appearance="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button appearance="primary" onClick={onSave}>
            Save profile
          </Button>
        </div>
      </div>

      {formError ? (
        <div className="callout callout--warning" role="alert">
          <Warning20Regular aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="form-grid">
        <div className="form-field">
          <label className="field-label" htmlFor="profile-name">
            Display name
          </label>
          <Input
            id="profile-name"
            value={draft.name}
            maxLength={80}
            onChange={(_, data) => onChange({ ...draft, name: data.value })}
            placeholder="Contoso production · read-only"
          />
        </div>
        <div className="form-field">
          <label className="field-label" htmlFor="profile-tenant">
            Tenant ID or verified domain
          </label>
          <Input
            id="profile-tenant"
            value={draft.tenant}
            onChange={(_, data) => onChange({ ...draft, tenant: data.value })}
            placeholder="contoso.onmicrosoft.com or common"
            spellCheck={false}
          />
          <p className="field-help">
            Use your home tenant ID or verified domain for Work IQ and single-tenant app
            registrations. <code>common</code>, <code>organizations</code> and{' '}
            <code>consumers</code> are authority aliases; <code>common</code> only works for
            multi-tenant app registrations. Multitenant personal accounts cannot use Work IQ.
          </p>
        </div>
        <div className="form-field">
          <label className="field-label" htmlFor="profile-client-id">
            Application (client) ID
          </label>
          <Input
            id="profile-client-id"
            value={draft.clientId}
            onChange={(_, data) => onChange({ ...draft, clientId: data.value })}
            placeholder="00000000-0000-0000-0000-000000000000"
            spellCheck={false}
          />
          <p className="field-help">
            From your Entra app registration. Studio supplements the scopes below with{' '}
            <code>openid</code>, <code>profile</code> and <code>offline_access</code> for sign-in
            and refresh.
          </p>
        </div>
        <div className="form-field">
          <label className="field-label" htmlFor="profile-endpoint">
            MCP endpoint (optional)
          </label>
          <Input
            id="profile-endpoint"
            value={draft.endpoint ?? ''}
            onChange={(_, data) => onChange({ ...draft, endpoint: data.value || undefined })}
            placeholder={WORKIQ_MCP_ENDPOINT}
            spellCheck={false}
          />
          <p className="field-help">
            Filled in when you choose this profile. A token is still only sent to the API it was
            issued for.
          </p>
        </div>
      </div>

      <section className="scope-picker" aria-label="Delegate permissions">
        <div className="detail-section__head">
          <h3>Delegated permissions</h3>
          <span>One resource per profile · admin consent usually required</span>
        </div>
        <div className="scope-resource-summary">
          <span>Profile resource</span>
          <strong>
            {selectedResource === 'workiq'
              ? 'Work IQ · api://workiq.svc.cloud.microsoft'
              : selectedResource === 'graph'
                ? 'Microsoft Graph · https://graph.microsoft.com'
                : 'No resource selected'}
          </strong>
        </div>
        <p className="field-help scope-resource-help">
          An access token has one audience, so a token request may contain scopes for only one
          resource. Create a separate profile to use the other resource. To switch this profile,
          clear its current resource scopes first; the other resource’s checkboxes are disabled
          until then.
        </p>
        {resourceGroups.map((group) => {
          const blockedByOtherResource = selectedResource !== null && selectedResource !== group.id;
          return (
            <div className="scope-group" key={group.id}>
              <div className="scope-group__head">
                <strong>{group.title}</strong>
                <code>{group.authority}</code>
              </div>
              {blockedByOtherResource ? (
                <p className="field-help">
                  Unavailable while this profile targets{' '}
                  {selectedResource === 'workiq' ? 'Work IQ' : 'Microsoft Graph'}. Clear that
                  resource’s scopes to switch.
                </p>
              ) : null}
              {group.options.map((option) => {
                const checked = activeScopes.has(option.id);
                const disabled = blockedByOtherResource && !checked;
                return (
                  <div
                    className={`scope-option${checked ? ' scope-option--checked' : ''}${disabled ? ' scope-option--disabled' : ''}`}
                    key={option.id}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled}
                      onChange={() => onToggleScope(option.id)}
                      label={
                        <span className="scope-option__label">
                          <strong>{option.label}</strong> <code>{option.short}</code>
                        </span>
                      }
                    />
                    <p className="scope-option__description">{option.description}</p>
                    {checked && option.caution ? (
                      <div className="scope-option__caution">
                        <Warning20Regular aria-hidden="true" />
                        <span>{option.caution}</span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
        <p className="field-help">
          Work IQ permissions are not Microsoft Graph permissions. Requesting{' '}
          <code>WorkIQAgent.Ask</code> can include write access available to agents. Graph scopes
          such as <code>Files.Read.All</code> and <code>Sites.Read.All</code> grant broad read
          access. Studio’s local read-only mode and per-call approval gates are additional
          safeguards, not a replacement for least-privilege app registration and tenant policy.
        </p>
      </section>

      <div className="form-footnote">
        <Info20Regular aria-hidden="true" />
        <span>
          Access and refresh tokens are held only in the Rust backend. The refresh credential is
          stored using the OS keychain (macOS Keychain, Windows Credential Manager, freedesktop
          Secret Service). No client secret is used.
        </span>
      </div>
    </div>
  );
}
