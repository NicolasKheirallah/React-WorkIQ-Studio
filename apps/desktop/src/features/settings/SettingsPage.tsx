import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Select, Switch, ToggleButton } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  Checkmark16Filled,
  Code20Regular,
  Delete20Regular,
  Folder20Regular,
  HardDrive20Regular,
  History20Regular,
  Info20Regular,
  Keyboard20Regular,
  PaintBrush20Regular,
  PlugConnected20Regular,
  ShieldCheckmark20Regular,
} from '@fluentui/react-icons';
import { SHORTCUT_ACTIONS, shortcutLabel, shortcutProblem } from '@/lib/shortcuts';
import { requestReadOnly } from '@/lib/read-only';
import { buildDiagnostics } from '@/lib/diagnostics';
import { copyText } from '@/lib/download';
import { desktop } from '@/lib/ipc';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { navigate } from '@/app/routes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ThemePreference } from '@/theme';
import { EnvironmentsSection } from './EnvironmentsSection';
import { ApprovalLog } from './ApprovalLog';
import { BackupControls } from './BackupControls';
import { CrashReportsSection } from './CrashReportsSection';
import { appVersionLabel } from '@/lib/app-version';

const THEMES: Array<{ id: ThemePreference; label: string; description: string }> = [
  { id: 'dark', label: 'Dark', description: 'Low-glare dark surfaces.' },
  { id: 'light', label: 'Light', description: 'Bright neutral surfaces.' },
  { id: 'system', label: 'System', description: 'Follow OS appearance.' },
];

type SettingsTabId = 'general' | 'safety' | 'environments' | 'data' | 'shortcuts' | 'about';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string; icon: ReactNode; summary: string }> =
  [
    {
      id: 'general',
      label: 'General',
      icon: <PaintBrush20Regular />,
      summary: 'Theme, density and panel layouts',
    },
    {
      id: 'safety',
      label: 'Safety & Privacy',
      icon: <ShieldCheckmark20Regular />,
      summary: 'Read-only guard, redaction and approvals',
    },
    {
      id: 'environments',
      label: 'Environments',
      icon: <Code20Regular />,
      summary: 'Reusable {{variable}} placeholders',
    },
    {
      id: 'data',
      label: 'Data & Storage',
      icon: <HardDrive20Regular />,
      summary: 'Backup, retention and local cleanup',
    },
    {
      id: 'shortcuts',
      label: 'Shortcuts',
      icon: <Keyboard20Regular />,
      summary: 'Keyboard bindings',
    },
    {
      id: 'about',
      label: 'About',
      icon: <Info20Regular />,
      summary: 'Version, license and diagnostics',
    },
  ];

export function SettingsPage() {
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const addToast = useAppStore((state) => state.addToast);
  const resetLayouts = useAppStore((state) => state.resetLayouts);
  const traces = useLibraryStore((state) => state.traces);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const profiles = useAppStore((state) => state.profiles);
  const clearTraces = useLibraryStore((state) => state.clearTraces);
  const clearSavedRequests = useLibraryStore((state) => state.clearSavedRequests);
  const pruneTraces = useLibraryStore((state) => state.pruneTraces);

  const [activeTab, setActiveTab] = useState<SettingsTabId>('general');
  const [clearTracesOpen, setClearTracesOpen] = useState(false);
  const [pendingRetention, setPendingRetention] = useState<number | null>(null);
  const [clearRequestsOpen, setClearRequestsOpen] = useState(false);

  const isDesktop = typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__ === 'object';

  const copyDiagnostics = async () => {
    const app = isDesktop ? await desktop.appInfo().catch(() => null) : null;
    const report = buildDiagnostics({
      app,
      userAgent: navigator.userAgent,
      settings,
      profiles,
      traces,
    });
    addToast(
      (await copyText(report))
        ? {
            tone: 'success',
            title: 'Diagnostics copied',
            body: 'Review before pasting into an issue.',
          }
        : { tone: 'error', title: 'Clipboard unavailable' },
    );
  };

  const onThemeKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
      nextIndex = (index + 1) % THEMES.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      nextIndex = (index - 1 + THEMES.length) % THEMES.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = THEMES.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTheme = THEMES[nextIndex];
    if (!nextTheme) return;
    updateSettings({ theme: nextTheme.id });
    document.getElementById(`theme-option-${nextTheme.id}`)?.focus();
  };

  return (
    <div className="page-scroll" tabIndex={0}>
      <div className="page-inner page-inner--settings">
        <header className="page-header">
          <div>
            <h1>Settings</h1>
            <p className="page-subtitle">
              Configure appearance, safety guards, environment variables and local storage.
            </p>
          </div>
          <div className="page-actions">
            <Button
              appearance="secondary"
              icon={<PlugConnected20Regular />}
              onClick={() => navigate('connections')}
            >
              Manage tenants ({profiles.length})
            </Button>
          </div>
        </header>

        <div className="settings-layout settings-layout--tabbed">
          <aside className="settings-aside" aria-label="Settings categories">
            <div className="settings-nav" role="tablist" aria-orientation="vertical">
              {SETTINGS_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`settings-tab-${tab.id}`}
                    aria-selected={active}
                    aria-controls={`settings-panel-${tab.id}`}
                    className={`settings-nav__item settings-nav__item--tab${active ? ' settings-nav__item--active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <span className="settings-nav__icon" aria-hidden="true">
                      {tab.icon}
                    </span>
                    <span className="settings-nav__text">
                      <strong>{tab.label}</strong>
                      <small>{tab.summary}</small>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="settings-aside__note">
              All preferences stay on this device. No telemetry is sent.
            </p>
          </aside>

          <div
            className="settings-content"
            role="tabpanel"
            id={`settings-panel-${activeTab}`}
            aria-labelledby={`settings-tab-${activeTab}`}
          >
            {activeTab === 'general' ? (
              <section className="settings-card">
                <div className="settings-card__head">
                  <h2>Appearance & layout</h2>
                  <p>Personalize how Work IQ Studio looks and arranges its panels.</p>
                </div>

                <div className="settings-block">
                  <div className="settings-block__label">Theme</div>
                  <div className="theme-grid" role="radiogroup" aria-label="Theme">
                    {THEMES.map((theme, index) => (
                      <button
                        key={theme.id}
                        id={`theme-option-${theme.id}`}
                        type="button"
                        role="radio"
                        aria-checked={settings.theme === theme.id}
                        tabIndex={settings.theme === theme.id ? 0 : -1}
                        className={`theme-option${settings.theme === theme.id ? ' theme-option--active' : ''}`}
                        onClick={() => updateSettings({ theme: theme.id })}
                        onKeyDown={(event) => onThemeKeyDown(event, index)}
                      >
                        <span
                          className={`theme-swatch theme-swatch--${theme.id}`}
                          aria-hidden="true"
                        >
                          <span />
                          <span />
                          <span />
                        </span>
                        <span className="theme-option__text">
                          <strong>{theme.label}</strong>
                          <small>{theme.description}</small>
                        </span>
                        <span className="theme-option__indicator" aria-hidden="true">
                          {settings.theme === theme.id ? <Checkmark16Filled /> : null}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-row">
                  <div>
                    <strong>Interface density</strong>
                    <p>Compact tightens spacing in lists and tables without hiding controls.</p>
                  </div>
                  <div className="segmented-control" role="group" aria-label="Interface density">
                    {(['comfortable', 'compact'] as const).map((density) => (
                      <ToggleButton
                        key={density}
                        size="small"
                        appearance={settings.density === density ? 'primary' : 'subtle'}
                        checked={settings.density === density}
                        onClick={() => updateSettings({ density })}
                      >
                        {density === 'comfortable' ? 'Comfortable' : 'Compact'}
                      </ToggleButton>
                    ))}
                  </div>
                </div>

                <div className="settings-row">
                  <div>
                    <strong>Reset panel layouts</strong>
                    <p>Restore default split sizes in MCP Playground and Trace Inspector.</p>
                  </div>
                  <Button
                    appearance="secondary"
                    icon={<ArrowClockwise20Regular />}
                    onClick={() => {
                      resetLayouts();
                      addToast({ tone: 'success', title: 'Panel layouts reset to defaults' });
                    }}
                  >
                    Reset layouts
                  </Button>
                </div>
              </section>
            ) : null}

            {activeTab === 'safety' ? (
              <section className="settings-card">
                <div className="settings-card__head">
                  <h2>Safety & privacy</h2>
                  <p>
                    Control local execution guards and what gets stored in your trace history.
                  </p>
                </div>

                <div className="settings-row">
                  <div>
                    <strong>Read-only mode</strong>
                    <p>
                      Blocks write-like and unclassified MCP tools locally. Turning this off still
                      requires per-call approval before any write runs.
                    </p>
                  </div>
                  <Switch
                    checked={settings.readOnlyMode}
                    onChange={(_, data) => void requestReadOnly(data.checked)}
                    label={settings.readOnlyMode ? 'On' : 'Off'}
                    aria-label="Default read-only execution mode"
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <strong>Save response bodies in local traces</strong>
                    <p>
                      When off, traces keep only timings and status codes. Credentials are always
                      redacted.
                    </p>
                  </div>
                  <Switch
                    checked={settings.persistResponseBodies}
                    onChange={(_, data) =>
                      updateSettings({ persistResponseBodies: data.checked })
                    }
                    label={settings.persistResponseBodies ? 'On' : 'Off'}
                    aria-label="Persist response bodies in local traces"
                  />
                </div>

                <div className="settings-row">
                  <div>
                    <strong>Redact email addresses in traces and exports</strong>
                    <p>Masks email-shaped text in stored payloads, exports and copied JSON.</p>
                  </div>
                  <Switch
                    checked={settings.redactEmails}
                    onChange={(_, data) => updateSettings({ redactEmails: data.checked })}
                    label={settings.redactEmails ? 'On' : 'Off'}
                    aria-label="Redact email-shaped text"
                  />
                </div>

                <div className="callout callout--subtle">
                  <ShieldCheckmark20Regular aria-hidden="true" />
                  <span>
                    Read-only mode is a local guard, not a substitute for least-privilege Entra
                    permissions. Manage tenant scopes under{' '}
                    <button
                      type="button"
                      className="text-link-button"
                      onClick={() => navigate('connections')}
                    >
                      Connections
                    </button>
                    .
                  </span>
                </div>

                <details className="settings-disclosure">
                  <summary>Write approval log</summary>
                  <ApprovalLog />
                </details>
              </section>
            ) : null}

            {activeTab === 'environments' ? (
              <div className="settings-card">
                <EnvironmentsSection />
              </div>
            ) : null}

            {activeTab === 'data' ? (
              <section className="settings-card">
                <div className="settings-card__head">
                  <h2>Data & storage</h2>
                  <p>
                    {isDesktop
                      ? 'Stored locally in SQLite on this machine.'
                      : 'Stored locally in browser localStorage.'}
                  </p>
                </div>

                <div className="storage-tiles" aria-label="Stored data summary">
                  <div className="storage-tile">
                    <span>Connections</span>
                    <strong>{profiles.length}</strong>
                  </div>
                  <div className="storage-tile">
                    <span>Traces</span>
                    <strong>{traces.length}</strong>
                  </div>
                  <div className="storage-tile">
                    <span>Saved requests</span>
                    <strong>{savedRequests.length}</strong>
                  </div>
                </div>

                <BackupControls />

                <div className="settings-row">
                  <div>
                    <strong>Trace retention limit</strong>
                    <p>Automatically prune older traces once this count is exceeded.</p>
                  </div>
                  <Select
                    aria-label="Trace retention"
                    value={String(settings.traceRetention)}
                    onChange={(_, data) => {
                      const keep = Number(data.value);
                      if (keep === 0) updateSettings({ traceRetention: 0 });
                      else setPendingRetention(keep);
                    }}
                  >
                    <option value="0">Keep all</option>
                    <option value="500">Newest 500</option>
                    <option value="2000">Newest 2,000</option>
                  </Select>
                </div>

                <CrashReportsSection />

                <div className="danger-zone">
                  <h3>Clear local data</h3>
                  <div className="settings-row">
                    <div>
                      <strong>Clear trace history</strong>
                      <p>Permanently remove all {traces.length} stored traces.</p>
                    </div>
                    <Button
                      appearance="secondary"
                      icon={<Delete20Regular />}
                      onClick={() => setClearTracesOpen(true)}
                      disabled={traces.length === 0}
                    >
                      Clear traces
                    </Button>
                  </div>
                  <div className="settings-row">
                    <div>
                      <strong>Clear saved requests</strong>
                      <p>Permanently remove all {savedRequests.length} saved MCP requests.</p>
                    </div>
                    <Button
                      appearance="secondary"
                      icon={<Delete20Regular />}
                      onClick={() => setClearRequestsOpen(true)}
                      disabled={savedRequests.length === 0}
                    >
                      Clear saved requests
                    </Button>
                  </div>
                </div>
              </section>
            ) : null}

            {activeTab === 'shortcuts' ? (
              <section className="settings-card">
                <div className="settings-card__head">
                  <h2>Keyboard shortcuts</h2>
                  <p>Customize shortcut keys or use standard navigation keys across dialogs.</p>
                </div>

                <dl className="shortcut-list">
                  {SHORTCUT_ACTIONS.map((action) => (
                    <div key={action.id}>
                      <dt>
                        <kbd>{shortcutLabel(settings.shortcuts[action.id])}</kbd> /{' '}
                        <kbd>Ctrl {settings.shortcuts[action.id].toUpperCase()}</kbd>
                      </dt>
                      <dd>
                        <span>{action.label}</span>
                        <input
                          className="shortcut-input"
                          aria-label={`Letter for: ${action.label}`}
                          value={settings.shortcuts[action.id].toUpperCase()}
                          onFocus={(event) => event.target.select()}
                          onChange={(event) => {
                            const key = event.target.value.slice(-1).toLowerCase();
                            const problem = shortcutProblem(settings.shortcuts, action.id, key);
                            if (problem) addToast({ tone: 'warning', title: problem });
                            else {
                              updateSettings({
                                shortcuts: { ...settings.shortcuts, [action.id]: key },
                              });
                            }
                          }}
                        />
                      </dd>
                    </div>
                  ))}
                  <div>
                    <dt>
                      <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd>
                    </dt>
                    <dd>Move through command palette items and run the selected action.</dd>
                  </div>
                  <div>
                    <dt>
                      <kbd>Esc</kbd>
                    </dt>
                    <dd>Close the command palette or active dialog.</dd>
                  </div>
                </dl>
              </section>
            ) : null}

            {activeTab === 'about' ? (
              <section className="settings-card" id="about">
                <div className="settings-card__head">
                  <h2>
                    Work IQ Studio <span className="alpha-pill">{appVersionLabel()}</span>
                  </h2>
                  <p>
                    Open-source, local-first developer workbench for Microsoft Work IQ, MCP, Copilot
                    APIs and Microsoft Graph.
                  </p>
                </div>
                <div className="about-meta">
                  <span>
                    <History20Regular aria-hidden="true" /> Local-first by default
                  </span>
                  <span>
                    <Folder20Regular aria-hidden="true" /> Apache-2.0
                  </span>
                  <span>
                    <ShieldCheckmark20Regular aria-hidden="true" /> No default telemetry
                  </span>
                  <span>
                    <Info20Regular aria-hidden="true" /> Manual updates only
                  </span>
                </div>
                <p className="field-help">
                  There is no automatic update check. New builds are installed manually after
                  reviewing release checksums. Not affiliated with or endorsed by Microsoft.
                </p>
                <div>
                  <Button appearance="secondary" onClick={() => void copyDiagnostics()}>
                    Copy diagnostics
                  </Button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingRetention !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRetention(null);
        }}
        title={`Keep only the newest ${pendingRetention?.toLocaleString('en-US') ?? ''} traces?`}
        description="Older traces are permanently deleted now, and again whenever the limit is passed. This cannot be undone."
        confirmLabel="Delete older traces"
        destructive
        onConfirm={async () => {
          const keep = pendingRetention;
          setPendingRetention(null);
          if (keep === null) return;
          updateSettings({ traceRetention: keep });
          await pruneTraces(keep);
        }}
      />
      <ConfirmDialog
        open={clearTracesOpen}
        onOpenChange={setClearTracesOpen}
        title="Clear all local traces?"
        description={`This permanently removes ${traces.length} stored trace${traces.length === 1 ? '' : 's'} from local storage. Saved requests and connection profiles are not affected.`}
        confirmLabel="Clear traces"
        destructive
        onConfirm={async () => {
          await clearTraces();
          addToast({ tone: 'success', title: 'Local traces cleared' });
        }}
      />
      <ConfirmDialog
        open={clearRequestsOpen}
        onOpenChange={setClearRequestsOpen}
        title="Clear saved requests?"
        description={`This permanently removes ${savedRequests.length} saved request${savedRequests.length === 1 ? '' : 's'} from local storage. Exported files are not affected.`}
        confirmLabel="Clear saved requests"
        destructive
        onConfirm={async () => {
          await clearSavedRequests();
          addToast({ tone: 'success', title: 'Saved requests cleared' });
        }}
      />
    </div>
  );
}
