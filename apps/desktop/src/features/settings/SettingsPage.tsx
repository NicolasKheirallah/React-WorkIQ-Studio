import { SHORTCUT_ACTIONS, shortcutLabel, shortcutProblem } from '@/lib/shortcuts';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Select, Switch } from '@fluentui/react-components';
import {
  ArrowClockwise20Regular,
  Checkmark16Filled,
  Delete20Regular,
  HardDrive20Regular,
  History20Regular,
  Info20Regular,
  Keyboard20Regular,
  PaintBrush20Regular,
  ShieldCheckmark20Regular,
  Folder20Regular,
} from '@fluentui/react-icons';
import { requestReadOnly } from '@/lib/read-only';
import { buildDiagnostics } from '@/lib/diagnostics';
import { copyText } from '@/lib/download';
import { desktop } from '@/lib/ipc';
import { useAppStore } from '@/app/store';
import { useLibraryStore } from '@/app/library-store';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ThemePreference } from '@/theme';
import { EnvironmentsSection } from './EnvironmentsSection';
import { ApprovalLog } from './ApprovalLog';
import { BackupControls } from './BackupControls';
import { CrashReportsSection } from './CrashReportsSection';
import { appVersionLabel } from '@/lib/app-version';

const THEMES: Array<{ id: ThemePreference; label: string; description: string }> = [
  {
    id: 'dark',
    label: 'Dark',
    description: 'Dim neutral surfaces with light text and blue accents.',
  },
  {
    id: 'light',
    label: 'Light',
    description: 'Bright neutral surfaces with dark text and blue accents.',
  },
  { id: 'system', label: 'Follow system', description: 'Match this computer’s appearance.' },
];

const SETTINGS_SECTIONS = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'safety', label: 'Execution safety' },
  { id: 'environments', label: 'Environments' },
  { id: 'data', label: 'Local data' },
  { id: 'keyboard', label: 'Keyboard' },
  { id: 'about', label: 'About' },
] as const;

type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

export function SettingsPage() {
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const addToast = useAppStore((state) => state.addToast);
  const resetLayouts = useAppStore((state) => state.resetLayouts);
  const traces = useLibraryStore((state) => state.traces);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const profiles = useAppStore((state) => state.profiles);
  const profileCount = profiles.length;
  const clearTraces = useLibraryStore((state) => state.clearTraces);
  const clearSavedRequests = useLibraryStore((state) => state.clearSavedRequests);
  const [clearTracesOpen, setClearTracesOpen] = useState(false);
  const pruneTraces = useLibraryStore((state) => state.pruneTraces);
  const [pendingRetention, setPendingRetention] = useState<number | null>(null);
  const [clearRequestsOpen, setClearRequestsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('appearance');
  const scrollRef = useRef<HTMLDivElement>(null);
  const navLockRef = useRef<number | null>(null);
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
            body: 'Read it through before pasting it into an issue.',
          }
        : { tone: 'error', title: 'Clipboard unavailable' },
    );
  };
  const jumpTo = (id: SettingsSectionId) => {
    setActiveSection(id);
    if (navLockRef.current !== null) window.clearTimeout(navLockRef.current);
    navLockRef.current = window.setTimeout(() => {
      navLockRef.current = null;
    }, 700);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(id)
      ?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const sections = SETTINGS_SECTIONS.map((section) => document.getElementById(section.id)).filter(
      (element): element is HTMLElement => element !== null,
    );
    const onScroll = () => {
      // Keep the explicitly chosen destination highlighted while its smooth scroll settles.
      if (navLockRef.current !== null) return;
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 6) {
        setActiveSection('about');
        return;
      }
      const threshold = root.getBoundingClientRect().top + 140;
      let current: SettingsSectionId = 'appearance';
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= threshold)
          current = section.id as SettingsSectionId;
      }
      setActiveSection(current);
    };
    onScroll();
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      root.removeEventListener('scroll', onScroll);
      if (navLockRef.current !== null) window.clearTimeout(navLockRef.current);
    };
  }, []);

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
    <div className="page-scroll" tabIndex={0} ref={scrollRef}>
      <div className="page-inner page-inner--settings">
        <header className="page-header">
          <div>
            <h1>Settings</h1>
            <p className="page-subtitle">
              Manage appearance, execution safety, local data and keyboard shortcuts on this device.
            </p>
          </div>
        </header>

        <div className="settings-layout">
          <aside className="settings-aside" aria-label="Settings sections">
            <nav className="settings-nav" aria-label="Jump to settings section">
              <div className="settings-nav__label">On this page</div>
              {SETTINGS_SECTIONS.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  className={`settings-nav__item${activeSection === section.id ? ' settings-nav__item--active' : ''}`}
                  aria-current={activeSection === section.id ? 'location' : undefined}
                  onClick={() => jumpTo(section.id)}
                >
                  {section.label}
                </button>
              ))}
            </nav>
            <p className="settings-aside__note">
              Preferences stay on this device. Microsoft tokens live only in the desktop backend.
            </p>
          </aside>

          <div className="settings-content">
            <section className="settings-section" id="appearance">
              <div className="settings-section__head">
                <span className="settings-section__icon" aria-hidden="true">
                  <PaintBrush20Regular />
                </span>
                <div>
                  <h2>Appearance</h2>
                  <p>Choose a theme and how tightly panels pack their content.</p>
                </div>
              </div>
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
                    <span className={`theme-swatch theme-swatch--${theme.id}`} aria-hidden="true">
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
              <div className="settings-row">
                <div>
                  <strong>Interface density</strong>
                  <p>
                    Compact tightens rows and control padding while keeping every label and action
                    visible.
                  </p>
                </div>
                <div className="segmented" role="group" aria-label="Interface density">
                  {(['comfortable', 'compact'] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      className={`segmented__item${settings.density === density ? ' segmented__item--active' : ''}`}
                      aria-pressed={settings.density === density}
                      onClick={() => updateSettings({ density })}
                    >
                      {density === 'comfortable' ? 'Comfortable' : 'Compact'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <strong>Resizable panel layouts</strong>
                  <p>
                    Reset the MCP Playground and timeline split sizes to their defaults. Content and
                    traces are untouched.
                  </p>
                </div>
                <Button
                  appearance="secondary"
                  icon={<ArrowClockwise20Regular />}
                  onClick={() => {
                    resetLayouts();
                    addToast({ tone: 'success', title: 'Panel layouts reset to defaults' });
                  }}
                >
                  Reset panel layouts
                </Button>
              </div>
            </section>

            <section className="settings-section" id="safety">
              <div className="settings-section__head">
                <span className="settings-section__icon" aria-hidden="true">
                  <ShieldCheckmark20Regular />
                </span>
                <div>
                  <h2>Execution safety</h2>
                  <p>
                    The default is deliberately strict. You can relax read-only mode for a session;
                    writes still need one-off approval.
                  </p>
                </div>
              </div>
              <div className="settings-row">
                <div>
                  <strong>Read-only mode</strong>
                  <p>
                    Blocks write-like and unclassified MCP tools. This is a local UX guard, not a
                    substitute for least-privilege OAuth grants or tenant policy.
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
                  <strong>Persist response bodies in local traces</strong>
                  <p>
                    When off, traces keep request metadata, status and timings but omit response
                    payloads. Credentials are always redacted in either mode.
                  </p>
                </div>
                <Switch
                  checked={settings.persistResponseBodies}
                  onChange={(_, data) => updateSettings({ persistResponseBodies: data.checked })}
                  label={settings.persistResponseBodies ? 'On' : 'Off'}
                  aria-label="Persist response bodies in local traces"
                />
              </div>
              <div className="settings-row">
                <div>
                  <strong>Also redact email-shaped text in traces and exports</strong>
                  <p>
                    Off by default so diagnostics keep useful context. Turn this on to mask email
                    addresses in stored trace payloads, saved-request exports and copied JSON.
                  </p>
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
                  Read-only mode does not change your OAuth grant. If your profile has{' '}
                  <code>WorkIQAgent.Ask</code> or <code>WorkIQ.Act</code>, the Entra token itself
                  can reach broader capabilities. Review the Work IQ permission reference and tenant
                  policy, and keep admin consent scoped to your app registration.
                </span>
              </div>
              <ApprovalLog />
            </section>

            <EnvironmentsSection />

            <section className="settings-section" id="data">
              <div className="settings-section__head">
                <span className="settings-section__icon" aria-hidden="true">
                  <HardDrive20Regular />
                </span>
                <div>
                  <h2>Local data</h2>
                  <p>
                    Records are stored on this machine.{' '}
                    {isDesktop
                      ? 'The desktop app uses SQLite for traces and saved requests.'
                      : 'This browser preview uses localStorage.'}
                  </p>
                </div>
              </div>
              <BackupControls />
              <p className="storage-summary">
                Stored on this device: <strong>{profileCount}</strong> connection profile
                {profileCount === 1 ? '' : 's'}, <strong>{traces.length}</strong> trace
                {traces.length === 1 ? '' : 's'} and <strong>{savedRequests.length}</strong> saved
                request{savedRequests.length === 1 ? '' : 's'}. Studio sends no telemetry.
              </p>
              <div className="settings-row">
                <div>
                  <strong>Trace retention</strong>
                  <p>
                    Older traces are permanently deleted once the limit is passed. Saved requests
                    are never removed.
                  </p>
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
              <div className="settings-row">
                <div>
                  <strong>Local trace history</strong>
                  <p>
                    Remove all stored traces. The sanitized export is a separate file and is not
                    affected.
                  </p>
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
                  <strong>Saved requests</strong>
                  <p>Remove all saved MCP requests. Exported collection files are not affected.</p>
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
              <CrashReportsSection />
              <div className="callout callout--info">
                <Info20Regular aria-hidden="true" />
                <span>
                  To fully sign out, remove tokens in <strong>Connections</strong>. Deleting a
                  profile removes its OS credential store entry. Studio sends no default telemetry
                  and does not upload traces, collections or enterprise content.
                </span>
              </div>
            </section>

            <section className="settings-section" id="keyboard">
              <div className="settings-section__head">
                <span className="settings-section__icon" aria-hidden="true">
                  <Keyboard20Regular />
                </span>
                <div>
                  <h2>Keyboard and dialogs</h2>
                  <p>Built keyboard-first; every control can also be reached with Tab and Enter.</p>
                </div>
              </div>
              <dl className="shortcut-list">
                {SHORTCUT_ACTIONS.map((action) => (
                  <div key={action.id}>
                    <dt>
                      <kbd>{shortcutLabel(settings.shortcuts[action.id])}</kbd> /{' '}
                      <kbd>Ctrl {settings.shortcuts[action.id].toUpperCase()}</kbd>
                    </dt>
                    <dd>
                      {action.label}{' '}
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
                    <kbd>↑</kbd> <kbd>↓</kbd> then <kbd>Enter</kbd>
                  </dt>
                  <dd>Move through commands and run the selected one.</dd>
                </div>
                <div>
                  <dt>
                    <kbd>Esc</kbd>
                  </dt>
                  <dd>Close the command palette or any dialog.</dd>
                </div>
                <div>
                  <dt>
                    <kbd>Tab</kbd>
                  </dt>
                  <dd>Move forward through controls; the focus ring is always visible.</dd>
                </div>
              </dl>
            </section>

            <section className="settings-section settings-section--about" id="about">
              <div className="about-mark" aria-hidden="true">
                <Info20Regular />
              </div>
              <div>
                <h2>
                  Work IQ Studio <span className="alpha-pill">{appVersionLabel()}</span>
                </h2>
                <p>
                  An open-source, local-first workbench for Microsoft Work IQ, MCP, Copilot APIs and
                  Microsoft Graph. Not affiliated with or endorsed by Microsoft. Microsoft,
                  Microsoft 365, Copilot and Work IQ are trademarks of the Microsoft group of
                  companies.
                </p>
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
                  There is no automatic update check. New builds are installed only from a manually
                  downloaded release after reviewing its checksum/signature evidence. See{' '}
                  <code>docs/UPDATE_POLICY.md</code>.
                </p>
                <Button appearance="secondary" onClick={() => void copyDiagnostics()}>
                  Copy diagnostics
                </Button>
              </div>
            </section>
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
