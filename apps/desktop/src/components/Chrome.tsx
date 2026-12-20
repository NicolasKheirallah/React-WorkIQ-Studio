import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Dialog,
  DialogBody,
  DialogSurface,
  Input,
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Switch,
} from '@fluentui/react-components';
import {
  BrainCircuit20Regular,
  CheckmarkCircle20Regular,
  ChevronRight20Regular,
  CompassNorthwest20Regular,
  DataUsage20Regular,
  Desktop20Regular,
  Dismiss20Regular,
  ErrorCircle20Regular,
  Flow20Regular,
  Folder20Regular,
  History20Regular,
  Info20Regular,
  Key20Regular,
  PanelLeftContract20Regular,
  PanelLeftExpand20Regular,
  Search20Regular,
  Settings20Regular,
  ShieldCheckmark20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular,
  Warning20Regular,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { requestReadOnly } from '@/lib/read-only';
import { searchLibrary } from '@/lib/library-search';
import { activeSession, session } from '@/features/mcp/session-store';
import { SURFACE_STATUS } from '@/lib/surface-status';
import { shortcutLabel } from '@/lib/shortcuts';
import { useLibraryStore } from '@/app/library-store';
import { useAppStore, type ToastTone } from '@/app/store';
import { navigate, ROUTE_META, routeHref, useRoute, type RouteId } from '@/app/routes';
import { openExternalUrl } from '@/lib/ipc';
import { useSidebar } from '@/components/useSidebar';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import type { ThemePreference } from '@/theme';

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="logo-mark"
      focusable="false"
    >
      <rect width="32" height="32" rx="7" fill="var(--accent-fill)" />
      <path
        d="M8.25 10.5 12.25 21.5 16 16 19.75 21.5 23.75 10.5"
        fill="none"
        stroke="var(--accent-ink)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8.25" cy="10.5" r="1.65" fill="var(--accent-ink)" />
      <circle cx="16" cy="16" r="1.65" fill="var(--accent-ink)" />
      <circle cx="23.75" cy="10.5" r="1.65" fill="var(--accent-ink)" />
    </svg>
  );
}

interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  route?: RouteId;
  focus?: string;
  planned?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Playgrounds',
    items: [
      { id: 'mcp', label: 'MCP Playground', icon: <WindowDevTools20Regular />, route: 'mcp' },
      {
        id: 'workiq-explorer',
        label: 'Work IQ Explorer',
        icon: <BrainCircuit20Regular />,
        route: 'workiq',
      },
      {
        id: 'graph-explorer',
        label: 'Graph Explorer',
        icon: <CompassNorthwest20Regular />,
        route: 'graph',
      },
      { id: 'a2a', label: 'A2A Playground', icon: <Flow20Regular />, route: 'a2a' },
      { id: 'compare', label: 'Compare surfaces', icon: <Flow20Regular />, route: 'compare' },
      {
        id: 'retrieval-inspector',
        label: 'Retrieval Inspector',
        icon: <DataUsage20Regular />,
        route: 'retrieval',
      },
      {
        id: 'copilot-chat',
        label: 'Copilot Chat',
        icon: <Flow20Regular />,
        route: 'chat',
      },
      {
        id: 'workiq-rest',
        label: 'Work IQ REST',
        icon: <Flow20Regular />,
        route: 'workiq-rest',
      },
    ],
  },
  {
    label: 'Observability',
    items: [
      { id: 'traces', label: 'Trace Inspector', icon: <History20Regular />, route: 'traces' },
    ],
  },
  {
    label: 'Library',
    items: [
      { id: 'collections', label: 'Collections', icon: <Folder20Regular />, route: 'collections' },
      { id: 'connections', label: 'Connections', icon: <Key20Regular />, route: 'connections' },
    ],
  },
  {
    label: 'Studio',
    items: [
      { id: 'settings', label: 'Settings', icon: <Settings20Regular />, route: 'settings' },
      {
        id: 'protocol-contracts',
        label: 'Protocol contracts',
        icon: <Flow20Regular />,
        route: 'protocol-contracts',
      },
      {
        id: 'permissions',
        label: 'Permission inspector',
        icon: <Key20Regular />,
        route: 'permissions',
      },
      {
        id: 'privacy',
        label: 'Privacy & data',
        icon: <ShieldCheckmark20Regular />,
        route: 'privacy',
      },
      { id: 'roadmap', label: 'Capability map', icon: <Flow20Regular />, route: 'roadmap' },
    ],
  },
];

const PLANNED_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) =>
  group.items.filter((item) => item.planned),
);

function NavLink({
  item,
  active,
  profileCount,
}: {
  item: NavItem;
  active: boolean;
  profileCount: number;
}) {
  const title = item.planned
    ? `${item.label} — planned. View capability map.`
    : `${item.label}${item.id === 'connections' ? ` (${profileCount} saved)` : ''}`;
  const body = (
    <>
      <span className="nav-item__icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="nav-item__label">{item.label}</span>
    </>
  );
  if (item.route) {
    return (
      <a
        className={`nav-item${active ? ' nav-item--active' : ''}`}
        href={routeHref(item.route)}
        aria-current={active ? 'page' : undefined}
        title={title}
      >
        {body}
        {item.route === 'connections' && profileCount > 0 ? (
          <span className="nav-item__count" aria-label={`${profileCount} saved connections`}>
            {profileCount}
          </span>
        ) : null}
      </a>
    );
  }
  return (
    <button
      type="button"
      className="nav-item nav-item--planned"
      onClick={() => navigate('roadmap', { focus: item.focus })}
      title={title}
    >
      {body}
    </button>
  );
}

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string }> = [
  { id: 'system', label: 'Follow system' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

function themeLabel(theme: ThemePreference): string {
  if (theme === 'dark') return 'Dark';
  if (theme === 'light') return 'Light';
  return 'Follow system';
}

export function Sidebar({ onOpenCommand }: { onOpenCommand: () => void }) {
  const shortcuts = useAppStore((state) => state.settings.shortcuts);
  const location = useRoute();
  const profileCount = useAppStore((state) => state.profiles.length);
  const navRef = useRef<HTMLElement | null>(null);
  const { collapsed, toggle } = useSidebar();
  const toggleLabel = collapsed ? 'Expand menu' : 'Collapse menu';

  // On the horizontal phone/tablet bar the active route can sit outside the visible
  // range. Bring it into the middle of the scroller without moving the page itself.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    const active = nav.querySelector<HTMLElement>('.nav-item--active');
    if (!active) return;
    const navRect = nav.getBoundingClientRect();
    const itemRect = active.getBoundingClientRect();
    if (itemRect.left >= navRect.left && itemRect.right <= navRect.right) return;
    const centered =
      nav.scrollLeft + itemRect.left - navRect.left - (navRect.width - itemRect.width) / 2;
    nav.scrollLeft = Math.max(0, Math.min(nav.scrollWidth - nav.clientWidth, centered));
  }, [location.route, profileCount]);

  return (
    <aside className="sidebar">
      <a className="brand" href="#/mcp" aria-labelledby="brand-wordmark">
        <LogoMark size={32} />
        <span className="brand-copy" id="brand-wordmark">
          <span className="brand-name">Work IQ Studio</span>
          <span className="brand-edition">Local workbench · v0.1</span>
        </span>
      </a>
      <button
        type="button"
        className="sidebar-toggle"
        onClick={toggle}
        aria-label={toggleLabel}
        title={`${toggleLabel} (${shortcutLabel(shortcuts.sidebar)})`}
      >
        {collapsed ? (
          <PanelLeftExpand20Regular aria-hidden="true" />
        ) : (
          <PanelLeftContract20Regular aria-hidden="true" />
        )}
      </button>

      <nav ref={navRef} className="nav-scroll" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => {
          const shipped = group.items.filter((item) => !item.planned);
          if (shipped.length === 0) return null;
          return (
            <div className="nav-group" key={group.label}>
              <div className="nav-group__label">{group.label}</div>
              {shipped.map((item) => (
                <NavLink
                  key={item.id}
                  item={item}
                  active={location.route === item.route}
                  profileCount={profileCount}
                />
              ))}
            </div>
          );
        })}
        {PLANNED_ITEMS.length > 0 ? (
          <details className="nav-group nav-planned">
            <summary className="nav-planned__summary">
              <ChevronRight20Regular className="nav-planned__chevron" aria-hidden="true" />
              <span>Planned</span>
              <span className="nav-planned__count">{PLANNED_ITEMS.length}</span>
            </summary>
            {PLANNED_ITEMS.map((item) => (
              <NavLink key={item.id} item={item} active={false} profileCount={profileCount} />
            ))}
          </details>
        ) : null}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-footnote">
          <span>
            <strong>Local-first.</strong> No telemetry. Requests leave this machine only when you
            send them.
          </span>
        </div>
        <button
          type="button"
          className="command-mini"
          onClick={onOpenCommand}
          aria-label={`Command palette ${shortcutLabel(shortcuts.palette)} — open command palette`}
        >
          <Search20Regular aria-hidden="true" />
          <span>Command palette</span>
          <kbd>{shortcutLabel(shortcuts.palette)}</kbd>
        </button>
      </div>
    </aside>
  );
}

function themeIcon(theme: ThemePreference): ReactElement {
  if (theme === 'dark') return <WeatherMoon20Regular />;
  if (theme === 'light') return <WeatherSunny20Regular />;
  return <Desktop20Regular />;
}

/** Shown once there is a choice to make; each page still shows the profile it will use. */
function ProfileSwitcher() {
  const profiles = useAppStore((state) => state.profiles);
  const activeProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  if (profiles.length < 2) return null;
  return (
    <select
      className="native-select native-select--compact topbar__profile"
      aria-label="Profile for live pages"
      title="Live pages start from this profile where it can be used."
      value={profiles.some((profile) => profile.id === activeProfileId) ? activeProfileId : ''}
      onChange={(event) => updateSettings({ activeProfileId: event.target.value })}
    >
      <option value="">Profile: automatic</option>
      {profiles.map((profile) => (
        <option key={profile.id} value={profile.id}>
          {profile.name}
        </option>
      ))}
    </select>
  );
}

export function Topbar({ onOpenCommand }: { onOpenCommand: () => void }) {
  const shortcuts = useAppStore((state) => state.settings.shortcuts);
  const location = useRoute();
  const meta = ROUTE_META[location.route];
  const status = SURFACE_STATUS[location.route];
  const connected = useSyncExternalStore(activeSession.subscribe, activeSession.get);
  const [headerNode, setHeaderNode] = useState<HTMLElement | null>(null);
  const theme = useAppStore((state) => state.settings.theme);
  const readOnlyMode = useAppStore((state) => state.settings.readOnlyMode);
  const setTheme = useAppStore((state) => state.setTheme);
  const addToast = useAppStore((state) => state.addToast);
  const isDesktop =
    typeof window !== 'undefined' &&
    typeof window.__TAURI_INTERNALS__ === 'object' &&
    window.__TAURI_INTERNALS__ !== null;

  return (
    <header className="topbar" ref={setHeaderNode}>
      <div className="topbar__context">
        <span className="topbar__route">{meta.label}</span>
        <span className={`runtime-pill${isDesktop ? ' runtime-pill--desktop' : ''}`}>
          {isDesktop ? 'Desktop' : 'Browser preview'}
        </span>
        {status ? (
          <span className="surface-status" title={status.note}>
            Docs: {status.label}
          </span>
        ) : null}
        {connected ? (
          <a
            className="surface-status"
            href={routeHref('mcp')}
            title={connected.synthetic ? 'Demo connection' : `Connected: ${connected.label}`}
          >
            {connected.synthetic ? 'Demo connection' : `Connected: ${connected.label}`}
          </a>
        ) : null}
      </div>
      <button
        type="button"
        className="command-trigger"
        onClick={onOpenCommand}
        aria-label={`Jump to a page or run an action… ${shortcutLabel(shortcuts.palette)}. Open command palette`}
      >
        <Search20Regular aria-hidden="true" />
        <span className="command-trigger__text">Jump to a page or run an action…</span>
        <kbd>{shortcutLabel(shortcuts.palette)}</kbd>
      </button>
      <div className="topbar__actions">
        <ProfileSwitcher />
        <div className="readonly-control">
          <Switch
            checked={readOnlyMode}
            onChange={async (_, data) => {
              const effective = await requestReadOnly(data.checked);
              if (effective !== data.checked) return;
              addToast(
                effective
                  ? {
                      tone: 'success',
                      title: 'Read-only mode on',
                      body: 'Write-like and unclassified tools are blocked.',
                    }
                  : {
                      tone: 'warning',
                      title: 'Read-only mode off',
                      body: 'Write-like tools still require an explicit approval for every single call.',
                    },
              );
            }}
            label="Read-only"
            aria-label="Read-only execution mode"
            size="small"
          />
        </div>
        <Menu
          positioning="below-end"
          // Keep the popover inside the banner landmark (the topbar header) so axe's
          // region rule is satisfied; Fluent otherwise portals it to document.body.
          mountNode={headerNode ?? undefined}
          checkedValues={{ theme: [theme] }}
          onCheckedValueChange={(_, data) => {
            const next = data.checkedItems[0] as ThemePreference | undefined;
            if (next) setTheme(next);
          }}
        >
          <MenuTrigger disableButtonEnhancement>
            <button
              type="button"
              className="icon-button"
              aria-label={`Theme: ${themeLabel(theme)}. Change theme.`}
              title={`Theme: ${themeLabel(theme)}`}
            >
              {themeIcon(theme)}
            </button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {THEME_OPTIONS.map((option) => (
                <MenuItemRadio
                  key={option.id}
                  name="theme"
                  value={option.id}
                  icon={themeIcon(option.id)}
                >
                  {option.label}
                </MenuItemRadio>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </header>
  );
}

const TOAST_ICON: Record<ToastTone, ReactNode> = {
  info: <Info20Regular />,
  success: <CheckmarkCircle20Regular />,
  warning: <Warning20Regular />,
  error: <ErrorCircle20Regular />,
};

export function ToastStack() {
  const toasts = useAppStore((state) => state.toasts);
  const dismissToast = useAppStore((state) => state.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return undefined;
    const timers = toasts.map((toast) => window.setTimeout(() => dismissToast(toast.id), 6500));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [toasts, dismissToast]);

  return (
    <div className="toast-stack" role="status" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast toast--${toast.tone}`}
          role={toast.tone === 'error' ? 'alert' : undefined}
        >
          <span className="toast__icon" aria-hidden="true">
            {TOAST_ICON[toast.tone]}
          </span>
          <div className="toast__body">
            <div className="toast__title">{toast.title}</div>
            {toast.body ? <div className="toast__text">{toast.body}</div> : null}
          </div>
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <Dismiss20Regular />
          </button>
        </div>
      ))}
    </div>
  );
}

interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  hint?: string;
  run: () => void;
}

const LAYOUT_PRESETS = [
  { id: 'balanced', label: 'balanced', sizes: { catalog: 20, sheet: 56, timeline: 24 } },
  { id: 'wide', label: 'wide response', sizes: { catalog: 16, sheet: 68, timeline: 16 } },
  { id: 'focus', label: 'hide the timeline', sizes: { catalog: 22, sheet: 78, timeline: 0 } },
];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useDialogFocusReturn(open);
  const themePreference = useAppStore((state) => state.settings.theme);
  const readOnlyMode = useAppStore((state) => state.settings.readOnlyMode);
  const savedRequests = useLibraryStore((state) => state.savedRequests);
  const traces = useLibraryStore((state) => state.traces);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  // Focus the search field after the focus-return hook has recorded the opener. The
  // `autoFocus` attribute would move focus first, so the hook would capture the input.
  useEffect(() => {
    if (!open) return undefined;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (route: RouteId, label: string, hint?: string): PaletteCommand => ({
      id: `go-${route}`,
      label,
      group: 'Navigate',
      hint,
      run: () => navigate(route),
    });
    return [
      go('mcp', 'Open MCP Playground', 'Inspect tools and call them'),
      go('workiq', 'Open Work IQ Explorer', 'Ask, retrieve and discover Work IQ paths'),
      go('chat', 'Open Copilot Chat', 'Graph-hosted Copilot Chat API beta preview'),
      go('workiq-rest', 'Open Work IQ REST', 'Work IQ REST chat: conversations and SSE snapshots'),
      go(
        'protocol-contracts',
        'Open Protocol contracts',
        'Compare auth, request shapes and limits across seven API surfaces',
      ),
      go(
        'permissions',
        'Open Permission inspector',
        'Compare profile scopes with each surface and explain access errors',
      ),
      go(
        'privacy',
        'Open Privacy & data',
        'See local data counts, retention and the clear-data actions',
      ),
      go(
        'retrieval',
        'Open Retrieval Inspector',
        'Copilot Retrieval API (Graph): synthetic demo or live desktop',
      ),
      go('traces', 'Open Trace Inspector', 'Review client-observed timings'),
      go('collections', 'Open Collections', 'Saved MCP requests'),
      go('connections', 'Open Connections', 'Entra ID profiles and scopes'),
      go('settings', 'Open Settings', 'Theme, policy and local data'),
      go('roadmap', 'Open Capability map', 'What is implemented and what is planned'),
      {
        id: 'new-connection',
        label: 'New Microsoft 365 connection profile',
        group: 'Actions',
        run: () => navigate('connections', { focus: 'new' }),
      },
      {
        id: 'toggle-readonly',
        label: `${readOnlyMode ? 'Turn read-only mode off' : 'Turn read-only mode on'}`,
        group: 'Actions',
        hint: readOnlyMode
          ? 'Write calls will still require per-call approval'
          : 'Blocks write-like tools',
        run: async () => {
          const next = !useAppStore.getState().settings.readOnlyMode;
          if ((await requestReadOnly(next)) !== next) return;
          useAppStore.getState().addToast({
            tone: next ? 'success' : 'warning',
            title: next ? 'Read-only mode on' : 'Read-only mode off',
            body: next
              ? 'Write-like and unclassified tools are blocked.'
              : 'Write-like tools still require explicit approval for every single call.',
          });
        },
      },
      ...THEME_OPTIONS.map((option) => ({
        id: `theme-${option.id}`,
        label: `Use theme: ${option.label}`,
        group: 'Appearance',
        hint: themePreference === option.id ? 'Current' : undefined,
        run: () => useAppStore.getState().setTheme(option.id),
      })),
      ...LAYOUT_PRESETS.map((preset) => ({
        id: `layout-${preset.id}`,
        label: `Playground layout: ${preset.label}`,
        group: 'Appearance',
        run: () => useAppStore.getState().applyLayout('mcp-columns', preset.sizes),
      })),
      {
        id: 'reset-layouts',
        label: 'Reset panel layouts',
        group: 'Actions',
        hint: 'Restore the default split sizes',
        run: () => {
          const current = useAppStore.getState();
          current.resetLayouts();
          current.addToast({ tone: 'success', title: 'Panel layouts reset' });
        },
      },
      {
        id: 'docs-workiq-mcp',
        label: 'Open Work IQ MCP documentation',
        group: 'Documentation',
        hint: 'learn.microsoft.com',
        run: () =>
          openExternalUrl(
            'https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview',
          ),
      },
      {
        id: 'docs-mcp-spec',
        label: 'Open Model Context Protocol specification',
        group: 'Documentation',
        hint: 'modelcontextprotocol.io',
        run: () => openExternalUrl('https://modelcontextprotocol.io/specification/2026-07-28'),
      },
    ];
  }, [readOnlyMode, themePreference]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return commands;
    const matching = commands.filter((command) =>
      `${command.label} ${command.group} ${command.hint ?? ''}`.toLowerCase().includes(normalized),
    );
    const tools = session.saved?.connection?.tools ?? [];
    return [
      ...matching,
      ...searchLibrary(query, savedRequests, traces, tools).map((hit) => ({
        ...hit,
        run: () => navigate('mcp', hit.focus ? { focus: hit.focus } : undefined),
      })),
    ];
  }, [commands, query, savedRequests, traces]);

  const safeIndex =
    filtered.length === 0 ? -1 : Math.min(Math.max(activeIndex, 0), filtered.length - 1);

  const runCommand = (command: PaletteCommand | undefined) => {
    if (!command) return;
    onOpenChange(false);
    command.run();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length === 0 ? 0 : (Math.min(index, filtered.length - 1) + 1) % filtered.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length === 0
          ? 0
          : (Math.min(index, filtered.length - 1) - 1 + filtered.length) % filtered.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runCommand(filtered[safeIndex]);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ command: PaletteCommand; index: number }>>();
    filtered.forEach((command, index) => {
      const bucket = map.get(command.group) ?? [];
      bucket.push({ command, index });
      map.set(command.group, bucket);
    });
    return [...map.entries()];
  }, [filtered]);

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="command-surface" aria-label="Command palette">
        <DialogBody>
          <div className="command-input-row">
            <Search20Regular aria-hidden="true" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(_, data) => {
                setQuery(data.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search commands, saved requests and past calls…"
              aria-label="Search commands"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls="command-palette-results"
              aria-activedescendant={safeIndex >= 0 ? `command-option-${safeIndex}` : undefined}
              appearance="underline"
            />
            <kbd>Esc</kbd>
          </div>
          <div
            className="command-results"
            id="command-palette-results"
            role="listbox"
            aria-label="Commands"
          >
            {filtered.length === 0 ? (
              <div className="command-empty">
                No commands match “{query}”. Try “trace”, “connection” or “theme”.
              </div>
            ) : (
              grouped.map(([group, items], groupIndex) => (
                <div
                  className="command-group"
                  key={group}
                  role="group"
                  aria-labelledby={`command-group-${groupIndex}`}
                >
                  <div className="command-group__label" id={`command-group-${groupIndex}`}>
                    {group}
                  </div>
                  {items.map(({ command, index }) => (
                    <button
                      key={command.id}
                      id={`command-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === safeIndex}
                      className={`command-option${index === safeIndex ? ' command-option--active' : ''}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => runCommand(command)}
                    >
                      <span className="command-option__label">{command.label}</span>
                      {command.hint ? (
                        <span className="command-option__hint">{command.hint}</span>
                      ) : null}
                      <ChevronRight20Regular aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
          <div className="command-footer">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> move
            </span>
            <span>
              <kbd>Enter</kbd> run
            </span>
            <span>
              <kbd>Esc</kbd> close
            </span>
          </div>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
