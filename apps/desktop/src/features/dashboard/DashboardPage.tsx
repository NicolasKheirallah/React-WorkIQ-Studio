import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@fluentui/react-components';
import {
  Add20Regular,
  ArrowRight16Regular,
  BrainCircuit20Regular,
  ChatSparkle20Regular,
  CheckmarkCircle20Regular,
  ColumnTriple20Regular,
  CompassNorthwest20Regular,
  DocumentSearch20Regular,
  Folder20Regular,
  History20Regular,
  Play16Filled,
  PlugConnected20Regular,
  Settings20Regular,
  ShieldCheckmark20Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { useAppStore, type ConnectionProfile } from '@/app/store';
import { useAuthStore } from '@/app/auth-store';
import { useLibraryStore } from '@/app/library-store';
import { navigate, routeHref, type RouteId } from '@/app/routes';
import { activeSession } from '@/features/mcp/session-store';
import { QuickConnectDialog } from '@/features/connections/QuickConnectDialog';
import { isTauriRuntime } from '@/lib/ipc';
import { profileCapabilities } from '@/lib/scopes';
import { formatDuration, relativeTime } from '@/lib/format';

interface WorkbenchCard {
  route: RouteId;
  title: string;
  category: string;
  description: string;
  icon: React.ReactNode;
}

const WORKBENCHES: WorkbenchCard[] = [
  {
    route: 'mcp',
    title: 'MCP Playground',
    category: 'Work IQ',
    description: 'Connect to Work IQ HTTP or local stdio MCP servers, browse tools, and execute calls.',
    icon: <WindowDevTools20Regular />,
  },
  {
    route: 'workiq',
    title: 'Work IQ Explorer',
    category: 'Work IQ',
    description: 'Ask questions, retrieve grounded passages, and discover Work IQ paths and agents.',
    icon: <BrainCircuit20Regular />,
  },
  {
    route: 'retrieval',
    title: 'Retrieval Inspector',
    category: 'Microsoft Graph',
    description: 'Inspect Copilot Retrieval chunks, relevance scores, and KQL filters across SharePoint.',
    icon: <DocumentSearch20Regular />,
  },
  {
    route: 'chat',
    title: 'Copilot Chat',
    category: 'Microsoft Graph',
    description: 'Run multi-turn conversations against the Microsoft Graph Copilot Chat preview API.',
    icon: <ChatSparkle20Regular />,
  },
  {
    route: 'graph',
    title: 'Graph Explorer',
    category: 'Microsoft Graph',
    description: 'Execute Microsoft Graph requests and inspect responses with your tenant token.',
    icon: <CompassNorthwest20Regular />,
  },
  {
    route: 'compare',
    title: 'Compare Surfaces',
    category: 'Analyze',
    description: 'Send the same prompt across multiple Work IQ and Graph APIs side by side.',
    icon: <ColumnTriple20Regular />,
  },
];

export function DashboardPage() {
  const profiles = useAppStore((state) => state.profiles);
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const statuses = useAuthStore((state) => state.statuses);
  const signingInId = useAuthStore((state) => state.signingInId);
  const checkProfile = useAuthStore((state) => state.checkProfile);
  const signInProfile = useAuthStore((state) => state.signInProfile);
  const traces = useLibraryStore((state) => state.traces);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const connected = useSyncExternalStore(activeSession.subscribe, activeSession.get);

  const [quickConnectOpen, setQuickConnectOpen] = useState(false);

  const isDesktop = isTauriRuntime();
  const activeProfile: ConnectionProfile | null =
    profiles.find((p) => p.id === settings.activeProfileId) ?? profiles[0] ?? null;
  const activeStatus = activeProfile ? (statuses[activeProfile.id] ?? null) : null;

  useEffect(() => {
    if (!isDesktop || !activeProfile || statuses[activeProfile.id]) return;
    void checkProfile(activeProfile);
  }, [isDesktop, activeProfile, statuses, checkProfile]);

  const recentTraces = traces.slice(0, 5);

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner page-inner--dashboard">
        <header className="dashboard-hero">
          <div className="dashboard-hero__copy">
            <div className="dashboard-hero__eyebrow">
              <span>Work IQ Studio</span>
              <span className="dashboard-dot" aria-hidden="true">
                ·
              </span>
              <span>{isDesktop ? 'Desktop runtime' : 'Browser preview'}</span>
              {connected ? (
                <>
                  <span className="dashboard-dot" aria-hidden="true">
                    ·
                  </span>
                  <span className="dashboard-hero__session">
                    {connected.synthetic ? 'Offline demo active' : `Connected: ${connected.label}`}
                  </span>
                </>
              ) : null}
            </div>
            <h1>Welcome to Work IQ Studio</h1>
            <p className="page-subtitle">
              Connect your Microsoft 365 tenant to inspect Work IQ, MCP tools, Copilot Retrieval,
              and Microsoft Graph locally — without leaving your machine.
            </p>
          </div>
          <div className="dashboard-hero__actions">
            <Button
              appearance="primary"
              icon={<Add20Regular />}
              onClick={() => setQuickConnectOpen(true)}
            >
              {profiles.length === 0 ? 'Add tenant & sign in' : 'Add tenant'}
            </Button>
            {activeProfile && isDesktop && activeStatus?.state !== 'authenticated' ? (
              <Button
                appearance="secondary"
                icon={<Play16Filled />}
                disabled={signingInId !== null}
                onClick={() => void signInProfile(activeProfile)}
              >
                {signingInId === activeProfile.id
                  ? 'Signing in…'
                  : `Sign in (${activeProfile.name})`}
              </Button>
            ) : (
              <Button
                appearance="secondary"
                icon={<WindowDevTools20Regular />}
                onClick={() => navigate('mcp')}
              >
                Open MCP Playground
              </Button>
            )}
          </div>
        </header>

        <section className="dashboard-stats" aria-label="Workspace overview">
          <button
            type="button"
            className="stat-card"
            onClick={() =>
              profiles.length === 0 ? setQuickConnectOpen(true) : navigate('connections')
            }
          >
            <span className="stat-card__icon stat-card__icon--accent" aria-hidden="true">
              <PlugConnected20Regular />
            </span>
            <span className="stat-card__body">
              <span className="stat-card__label">Active tenant</span>
              <strong className="stat-card__value">
                {activeProfile ? activeProfile.name : 'Not connected'}
              </strong>
              <span className="stat-card__meta">
                {activeProfile
                  ? activeStatus?.state === 'authenticated'
                    ? `Signed in · ${activeProfile.tenant}`
                    : `${activeProfile.tenant} · ${profiles.length} saved`
                  : 'Click to add your first tenant'}
              </span>
            </span>
          </button>

          <button type="button" className="stat-card" onClick={() => navigate('settings')}>
            <span
              className={`stat-card__icon${settings.readOnlyMode ? ' stat-card__icon--success' : ' stat-card__icon--warning'}`}
              aria-hidden="true"
            >
              <ShieldCheckmark20Regular />
            </span>
            <span className="stat-card__body">
              <span className="stat-card__label">Execution safety</span>
              <strong className="stat-card__value">
                {settings.readOnlyMode ? 'Read-only on' : 'Writes enabled'}
              </strong>
              <span className="stat-card__meta">
                {settings.readOnlyMode
                  ? 'Write-like tools are blocked'
                  : 'Every write still requires approval'}
              </span>
            </span>
          </button>

          <button type="button" className="stat-card" onClick={() => navigate('traces')}>
            <span className="stat-card__icon" aria-hidden="true">
              <History20Regular />
            </span>
            <span className="stat-card__body">
              <span className="stat-card__label">Local traces</span>
              <strong className="stat-card__value">{traces.length}</strong>
              <span className="stat-card__meta">
                {traces.length > 0
                  ? `Latest ${relativeTime(traces[0]!.timestamp)}`
                  : 'No requests recorded yet'}
              </span>
            </span>
          </button>

          <button type="button" className="stat-card" onClick={() => navigate('collections')}>
            <span className="stat-card__icon" aria-hidden="true">
              <Folder20Regular />
            </span>
            <span className="stat-card__body">
              <span className="stat-card__label">Saved requests</span>
              <strong className="stat-card__value">{savedRequests.length}</strong>
              <span className="stat-card__meta">
                {savedRequests.length > 0
                  ? 'Ready to replay in MCP Playground'
                  : 'Save reusable MCP tool calls'}
              </span>
            </span>
          </button>
        </section>

        <section className="dashboard-section" aria-labelledby="dashboard-workbenches-heading">
          <div className="dashboard-section__head">
            <div>
              <h2 id="dashboard-workbenches-heading">Workbenches</h2>
              <p>Jump straight into the API or protocol surface you want to inspect.</p>
            </div>
          </div>
          <div className="workbench-grid">
            {WORKBENCHES.map((card) => (
              <a key={card.route} href={routeHref(card.route)} className="workbench-card">
                <div className="workbench-card__top">
                  <span className="workbench-card__icon" aria-hidden="true">
                    {card.icon}
                  </span>
                  <span className="workbench-card__category">{card.category}</span>
                </div>
                <strong className="workbench-card__title">{card.title}</strong>
                <p className="workbench-card__desc">{card.description}</p>
                <span className="workbench-card__cta">
                  Open <ArrowRight16Regular aria-hidden="true" />
                </span>
              </a>
            ))}
          </div>
        </section>

        <div className="dashboard-columns">
          <section className="dashboard-panel" aria-labelledby="dashboard-tenants-heading">
            <div className="dashboard-panel__head">
              <div>
                <h2 id="dashboard-tenants-heading">Tenants & connections</h2>
                <p>Switch active tenant or sign in with Microsoft Entra ID.</p>
              </div>
              <Button appearance="subtle" size="small" onClick={() => navigate('connections')}>
                Manage all
              </Button>
            </div>

            {profiles.length === 0 ? (
              <div className="dashboard-empty">
                <p>
                  No Microsoft 365 tenant is configured yet. Add one with your Entra app Client ID
                  to run live Work IQ and Graph requests.
                </p>
                <div className="dashboard-empty__actions">
                  <Button
                    appearance="primary"
                    size="small"
                    icon={<Add20Regular />}
                    onClick={() => setQuickConnectOpen(true)}
                  >
                    Add tenant & sign in
                  </Button>
                  <Button
                    appearance="subtle"
                    size="small"
                    onClick={() => navigate('mcp', { focus: 'demo' })}
                  >
                    Explore offline demo instead
                  </Button>
                </div>
              </div>
            ) : (
              <div className="dashboard-tenant-list">
                {profiles.map((profile) => {
                  const isActive = activeProfile?.id === profile.id;
                  const caps = profileCapabilities(profile.scopes);
                  return (
                    <div
                      key={profile.id}
                      className={`dashboard-tenant-row${isActive ? ' dashboard-tenant-row--active' : ''}`}
                    >
                      <div className="dashboard-tenant-row__info">
                        <div className="dashboard-tenant-row__name">
                          <strong>{profile.name}</strong>
                          {isActive ? <span className="mini-badge">Active</span> : null}
                        </div>
                        <span className="dashboard-tenant-row__meta">
                          {profile.tenant} · {caps.workIqMcp ? 'Work IQ' : 'Microsoft Graph'}
                        </span>
                      </div>
                      <div className="dashboard-tenant-row__actions">
                        {!isActive ? (
                          <Button
                            size="small"
                            appearance="subtle"
                            onClick={() => updateSettings({ activeProfileId: profile.id })}
                          >
                            Use
                          </Button>
                        ) : null}
                        {isDesktop ? (
                          <Button
                            size="small"
                            appearance={isActive ? 'primary' : 'secondary'}
                            disabled={signingInId !== null}
                            onClick={() => void signInProfile(profile)}
                          >
                            {signingInId === profile.id
                              ? 'Signing in…'
                              : isActive && activeStatus?.state === 'authenticated'
                                ? 'Re-authenticate'
                                : 'Sign in'}
                          </Button>
                        ) : (
                          <Button
                            size="small"
                            appearance="subtle"
                            onClick={() => navigate('connections')}
                          >
                            Details
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div className="dashboard-panel__footer">
                  <Button
                    size="small"
                    appearance="secondary"
                    icon={<Add20Regular />}
                    onClick={() => setQuickConnectOpen(true)}
                  >
                    Add another tenant
                  </Button>
                  <Button
                    size="small"
                    appearance="subtle"
                    onClick={() => navigate('mcp', { focus: 'demo' })}
                  >
                    Try offline demo
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section className="dashboard-panel" aria-labelledby="dashboard-activity-heading">
            <div className="dashboard-panel__head">
              <div>
                <h2 id="dashboard-activity-heading">Recent activity</h2>
                <p>Latest recorded tool calls and API requests on this device.</p>
              </div>
              <Button appearance="subtle" size="small" onClick={() => navigate('traces')}>
                View traces
              </Button>
            </div>

            {recentTraces.length === 0 ? (
              <div className="dashboard-checklist">
                <div className="dashboard-check-item">
                  <CheckmarkCircle20Regular
                    className={profiles.length > 0 ? 'check-done' : 'check-pending'}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>1. Add a Microsoft 365 tenant</strong>
                    <span>Enter your tenant domain and Entra public-client ID.</span>
                  </div>
                </div>
                <div className="dashboard-check-item">
                  <CheckmarkCircle20Regular
                    className={
                      activeStatus?.state === 'authenticated' ? 'check-done' : 'check-pending'
                    }
                    aria-hidden="true"
                  />
                  <div>
                    <strong>2. Sign in through your browser</strong>
                    <span>Uses OAuth PKCE — tokens stay in the desktop backend.</span>
                  </div>
                </div>
                <div className="dashboard-check-item">
                  <CheckmarkCircle20Regular className="check-pending" aria-hidden="true" />
                  <div>
                    <strong>3. Run your first request</strong>
                    <span>Open MCP Playground, Work IQ Explorer, or Retrieval Inspector.</span>
                  </div>
                </div>
                <div className="dashboard-panel__footer">
                  <Button
                    size="small"
                    appearance="subtle"
                    icon={<Settings20Regular />}
                    onClick={() => navigate('settings')}
                  >
                    Review safety & settings
                  </Button>
                </div>
              </div>
            ) : (
              <div className="dashboard-trace-list">
                {recentTraces.map((trace) => (
                  <button
                    key={trace.id}
                    type="button"
                    className="dashboard-trace-row"
                    onClick={() => navigate('traces', { focus: trace.id })}
                  >
                    <span
                      className={`status-dot status-dot--${trace.response.ok ? 'ok' : 'err'}`}
                      aria-hidden="true"
                    />
                    <span className="dashboard-trace-row__main">
                      <strong>{trace.toolName ?? trace.operation ?? trace.surface ?? 'Request'}</strong>
                      <span>
                        {trace.surface ?? trace.protocol} · {relativeTime(trace.timestamp)}
                      </span>
                    </span>
                    <span className="dashboard-trace-row__meta">
                      {formatDuration(trace.response.durationMs)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <QuickConnectDialog open={quickConnectOpen} onOpenChange={setQuickConnectOpen} />
    </div>
  );
}
