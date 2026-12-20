import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogSurface,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  Input,
  Menu,
  MenuDivider,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  OverlayDrawer,
  Switch,
  Tooltip,
} from '@fluentui/react-components';
import {
  Add20Regular,
  Bot20Filled,
  Bot20Regular,
  BrainCircuit20Filled,
  BrainCircuit20Regular,
  ChatSparkle20Filled,
  ChatSparkle20Regular,
  CheckmarkCircle20Regular,
  ChevronRight20Regular,
  ColumnTriple20Filled,
  ColumnTriple20Regular,
  CompassNorthwest20Filled,
  CompassNorthwest20Regular,
  Desktop20Regular,
  Dismiss20Regular,
  DocumentBulletList20Filled,
  DocumentBulletList20Regular,
  DocumentSearch20Filled,
  DocumentSearch20Regular,
  ErrorCircle20Regular,
  Folder20Filled,
  Folder20Regular,
  Globe20Filled,
  Globe20Regular,
  History20Filled,
  History20Regular,
  Home20Filled,
  Home20Regular,
  Info20Regular,
  Map20Filled,
  Map20Regular,
  Navigation20Regular,
  PanelLeftContract20Regular,
  PanelLeftExpand20Regular,
  PlugConnected20Filled,
  PlugConnected20Regular,
  Search20Regular,
  Settings20Filled,
  Settings20Regular,
  ShieldCheckmark20Filled,
  ShieldCheckmark20Regular,
  ShieldKeyhole20Filled,
  ShieldKeyhole20Regular,
  WeatherMoon20Regular,
  WeatherSunny20Regular,
  Warning20Regular,
  WindowDevTools20Filled,
  WindowDevTools20Regular,
} from '@fluentui/react-icons';
import { requestReadOnly } from '@/lib/read-only';
import { searchLibrary } from '@/lib/library-search';
import { activeSession, session } from '@/features/mcp/session-store';
import { shortcutLabel } from '@/lib/shortcuts';
import { QuickConnectDialog } from '@/features/connections/QuickConnectDialog';
import { useLibraryStore } from '@/app/library-store';
import { useAppStore, type ToastTone } from '@/app/store';
import { useAuthStore } from '@/app/auth-store';
import { navigate, ROUTE_META, routeHref, useRoute, type RouteId } from '@/app/routes';
import { isTauriRuntime, openExternalUrl } from '@/lib/ipc';
import { useSidebar } from '@/components/useSidebar';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import type { ThemePreference } from '@/theme';

export function LogoMark({ size = 30 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `${uid}-bg`;
  const wingLId = `${uid}-wl`;
  const wingCId = `${uid}-wc`;
  const wingRId = `${uid}-wr`;
  const sparkId = `${uid}-sp`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="logo-mark"
      focusable="false"
    >
      <defs>
        <linearGradient id={bgId} x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0D3B6E" />
          <stop offset="55%" stopColor="#0A284B" />
          <stop offset="100%" stopColor="#071B34" />
        </linearGradient>
        <linearGradient id={wingLId} x1="6" y1="9" x2="14" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2899F5" />
          <stop offset="100%" stopColor="#0F6CBD" />
        </linearGradient>
        <linearGradient id={wingCId} x1="12" y1="23" x2="20" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B7ED6" />
          <stop offset="100%" stopColor="#58C4FF" />
        </linearGradient>
        <linearGradient id={wingRId} x1="17" y1="23" x2="26" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#35B8FF" />
          <stop offset="100%" stopColor="#9CEBFF" />
        </linearGradient>
        <linearGradient id={sparkId} x1="21" y1="6" x2="26" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#B8F1FF" />
        </linearGradient>
      </defs>
      {/* Fluent squircle tile with subtle inner bevel */}
      <rect width="32" height="32" rx="8" fill={`url(#${bgId})`} />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="7.5"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
      />
      {/* Layered Fluent geometric ribbons forming a sculptural "W" */}
      {/* Back-left descending ribbon */}
      <path
        d="M6.4 10.6C6.1 9.8 6.7 9 7.6 9h2.2c.6 0 1.1.4 1.3 1l2.8 8.6-2.4 3.6c-.4.6-1.3.5-1.6-.2L6.4 10.6Z"
        fill={`url(#${wingLId})`}
      />
      {/* Center ascending-to-descending folded chevron */}
      <path
        d="M11.3 22.3c-.4.6-1.3.5-1.6-.2l3.8-9.5c.3-.7 1.3-.7 1.6 0l3.7 9.5c.3.7-.6 1-1.1.4L14.3 17l-3 5.3Z"
        fill={`url(#${wingCId})`}
        opacity="0.96"
      />
      {/* Soft depth shadow under front-right ribbon */}
      <path
        d="M16.9 21.8 20.6 11.4c.2-.6.8-1 1.4-1h2.1c.9 0 1.5.9 1.2 1.7l-4.2 10.4c-.4.9-1.6 1.1-2.2.4l-2-1.1Z"
        fill="#041224"
        opacity="0.32"
      />
      {/* Front-right ascending luminous ribbon */}
      <path
        d="M17.4 22.1 21.3 10c.2-.6.7-1 1.3-1h2.2c.9 0 1.5.8 1.2 1.6l-4.3 11.5c-.4 1-1.8 1.1-2.3.2l-2-0.2Z"
        fill={`url(#${wingRId})`}
      />
      {/* Crisp 4-point IQ spark accent */}
      <path
        d="M16 6.2c.25 1.35.95 2.05 2.3 2.3-1.35.25-2.05.95-2.3 2.3-.25-1.35-.95-2.05-2.3-2.3 1.35-.25 2.05-.95 2.3-2.3Z"
        fill={`url(#${sparkId})`}
      />
    </svg>
  );
}

interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  activeIcon: ReactNode;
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
    label: 'Overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: <Home20Regular />,
        activeIcon: <Home20Filled />,
        route: 'dashboard',
      },
    ],
  },
  {
    label: 'Workbenches',
    items: [
      {
        id: 'mcp',
        label: 'MCP Playground',
        icon: <WindowDevTools20Regular />,
        activeIcon: <WindowDevTools20Filled />,
        route: 'mcp',
      },
      {
        id: 'workiq-explorer',
        label: 'Work IQ Explorer',
        icon: <BrainCircuit20Regular />,
        activeIcon: <BrainCircuit20Filled />,
        route: 'workiq',
      },
      {
        id: 'retrieval-inspector',
        label: 'Retrieval Inspector',
        icon: <DocumentSearch20Regular />,
        activeIcon: <DocumentSearch20Filled />,
        route: 'retrieval',
      },
      {
        id: 'copilot-chat',
        label: 'Copilot Chat',
        icon: <ChatSparkle20Regular />,
        activeIcon: <ChatSparkle20Filled />,
        route: 'chat',
      },
      {
        id: 'graph-explorer',
        label: 'Graph Explorer',
        icon: <CompassNorthwest20Regular />,
        activeIcon: <CompassNorthwest20Filled />,
        route: 'graph',
      },
    ],
  },
  {
    label: 'Library & tenants',
    items: [
      {
        id: 'traces',
        label: 'Trace Inspector',
        icon: <History20Regular />,
        activeIcon: <History20Filled />,
        route: 'traces',
      },
      {
        id: 'collections',
        label: 'Collections',
        icon: <Folder20Regular />,
        activeIcon: <Folder20Filled />,
        route: 'collections',
      },
      {
        id: 'compare',
        label: 'Compare surfaces',
        icon: <ColumnTriple20Regular />,
        activeIcon: <ColumnTriple20Filled />,
        route: 'compare',
      },
      {
        id: 'connections',
        label: 'Connections',
        icon: <PlugConnected20Regular />,
        activeIcon: <PlugConnected20Filled />,
        route: 'connections',
      },
    ],
  },
];

const MORE_NAV_ITEMS: NavItem[] = [
  {
    id: 'workiq-rest',
    label: 'Work IQ REST',
    icon: <Globe20Regular />,
    activeIcon: <Globe20Filled />,
    route: 'workiq-rest',
  },
  {
    id: 'a2a',
    label: 'A2A Playground',
    icon: <Bot20Regular />,
    activeIcon: <Bot20Filled />,
    route: 'a2a',
  },
  {
    id: 'permissions',
    label: 'Permission inspector',
    icon: <ShieldKeyhole20Regular />,
    activeIcon: <ShieldKeyhole20Filled />,
    route: 'permissions',
  },
  {
    id: 'privacy',
    label: 'Privacy & data',
    icon: <ShieldCheckmark20Regular />,
    activeIcon: <ShieldCheckmark20Filled />,
    route: 'privacy',
  },
  {
    id: 'protocol-contracts',
    label: 'Protocol contracts',
    icon: <DocumentBulletList20Regular />,
    activeIcon: <DocumentBulletList20Filled />,
    route: 'protocol-contracts',
  },
  {
    id: 'roadmap',
    label: 'Capability map',
    icon: <Map20Regular />,
    activeIcon: <Map20Filled />,
    route: 'roadmap',
  },
];

const SETTINGS_NAV_ITEM: NavItem = {
  id: 'settings',
  label: 'Settings',
  icon: <Settings20Regular />,
  activeIcon: <Settings20Filled />,
  route: 'settings',
};

const PLANNED_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) =>
  group.items.filter((item) => item.planned),
);

function NavLink({
  item,
  active,
  profileCount,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  profileCount: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const tooltipText = item.planned
    ? `${item.label} — planned. View capability map.`
    : `${item.label}${item.id === 'connections' && profileCount > 0 ? ` (${profileCount} saved)` : ''}`;
  const body = (
    <>
      <span className="nav-item__icon" aria-hidden="true">
        {active ? item.activeIcon : item.icon}
      </span>
      <span className="nav-item__label">{item.label}</span>
    </>
  );
  const control = item.route ? (
    <a
      className={`nav-item${active ? ' nav-item--active' : ''}`}
      href={routeHref(item.route)}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      onClick={onNavigate}
    >
      {body}
      {item.route === 'connections' && profileCount > 0 ? (
        <span className="nav-item__count" aria-label={`${profileCount} saved connections`}>
          {profileCount}
        </span>
      ) : null}
    </a>
  ) : (
    <button
      type="button"
      className="nav-item nav-item--planned"
      onClick={() => {
        navigate('roadmap', { focus: item.focus });
        onNavigate?.();
      }}
      aria-label={collapsed ? item.label : undefined}
    >
      {body}
    </button>
  );

  if (!collapsed) return control;
  return (
    <Tooltip content={tooltipText} positioning="after" relationship="inaccessible">
      {control}
    </Tooltip>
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
  const { collapsed, toggle, isPhone } = useSidebar();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toggleLabel = collapsed ? 'Expand menu' : 'Collapse menu';

  useEffect(() => {
    if (!isPhone && mobileNavOpen) setMobileNavOpen(false);
  }, [isPhone, mobileNavOpen]);

  const renderNavGroups = (inDrawer: boolean) => (
    <>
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
                collapsed={inDrawer ? false : collapsed}
                onNavigate={inDrawer ? () => setMobileNavOpen(false) : undefined}
              />
            ))}
          </div>
        );
      })}
      <details
        className="nav-group nav-planned"
        open={MORE_NAV_ITEMS.some((item) => item.route === location.route) || undefined}
      >
        <summary className="nav-planned__summary">
          <ChevronRight20Regular className="nav-planned__chevron" aria-hidden="true" />
          <span>More & reference</span>
          <span className="nav-planned__count">{MORE_NAV_ITEMS.length}</span>
        </summary>
        {MORE_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.id}
            item={item}
            active={location.route === item.route}
            profileCount={profileCount}
            collapsed={inDrawer ? false : collapsed}
            onNavigate={inDrawer ? () => setMobileNavOpen(false) : undefined}
          />
        ))}
      </details>
      {PLANNED_ITEMS.length > 0 ? (
        <details className="nav-group nav-planned">
          <summary className="nav-planned__summary">
            <ChevronRight20Regular className="nav-planned__chevron" aria-hidden="true" />
            <span>Planned</span>
            <span className="nav-planned__count">{PLANNED_ITEMS.length}</span>
          </summary>
          {PLANNED_ITEMS.map((item) => (
            <NavLink
              key={item.id}
              item={item}
              active={false}
              profileCount={profileCount}
              collapsed={inDrawer ? false : collapsed}
              onNavigate={inDrawer ? () => setMobileNavOpen(false) : undefined}
            />
          ))}
        </details>
      ) : null}
      <div className="nav-pinned">
        <NavLink
          item={SETTINGS_NAV_ITEM}
          active={location.route === 'settings'}
          profileCount={profileCount}
          collapsed={inDrawer ? false : collapsed}
          onNavigate={inDrawer ? () => setMobileNavOpen(false) : undefined}
        />
      </div>
    </>
  );

  if (isPhone) {
    return (
      <aside className="sidebar sidebar--mobile">
        <div className="sidebar-header">
          <button
            type="button"
            className="icon-button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
          >
            <Navigation20Regular aria-hidden="true" />
          </button>
          <a className="brand" href="#/dashboard" aria-labelledby="brand-wordmark">
            <LogoMark size={26} />
            <span className="brand-copy" id="brand-wordmark">
              <span className="brand-name">Work IQ Studio</span>
              <span className="brand-edition">Local workbench · v0.1</span>
            </span>
          </a>
        </div>
        <div className="sidebar-footer">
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
        <OverlayDrawer
          open={mobileNavOpen}
          onOpenChange={(_, data) => setMobileNavOpen(data.open)}
          position="start"
          size="small"
          className="mobile-nav-drawer"
        >
          <DrawerHeader>
            <DrawerHeaderTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Close navigation menu"
                  icon={<Dismiss20Regular />}
                  onClick={() => setMobileNavOpen(false)}
                />
              }
            >
              <span className="brand">
                <LogoMark size={24} />
                <span className="brand-name">Work IQ Studio</span>
              </span>
            </DrawerHeaderTitle>
          </DrawerHeader>
          <DrawerBody className="mobile-nav-drawer__body">
            <nav className="nav-scroll nav-scroll--drawer" aria-label="Primary navigation">
              {renderNavGroups(true)}
            </nav>
            <div className="sidebar-footnote sidebar-footnote--drawer">
              <span>
                <strong>Local-first.</strong> No telemetry. Requests leave this machine only when
                you send them.
              </span>
            </div>
          </DrawerBody>
        </OverlayDrawer>
      </aside>
    );
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <a className="brand" href="#/dashboard" aria-labelledby="brand-wordmark">
          <LogoMark size={30} />
          <span className="brand-copy" id="brand-wordmark">
            <span className="brand-name">Work IQ Studio</span>
            <span className="brand-edition">Local workbench · v0.1</span>
          </span>
        </a>
        <Tooltip
          content={`${toggleLabel} (${shortcutLabel(shortcuts.sidebar)})`}
          positioning="after"
          relationship="inaccessible"
        >
          <button
            type="button"
            className="sidebar-toggle"
            onClick={toggle}
            aria-label={toggleLabel}
          >
            {collapsed ? (
              <PanelLeftExpand20Regular aria-hidden="true" />
            ) : (
              <PanelLeftContract20Regular aria-hidden="true" />
            )}
          </button>
        </Tooltip>
      </div>

      <nav ref={navRef} className="nav-scroll" aria-label="Primary navigation">
        {renderNavGroups(false)}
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

/** Always-accessible tenant selector and quick sign-in entry point in the top bar. */
function TenantControl({
  mountNode,
  onAddTenant,
}: {
  mountNode: HTMLElement | null;
  onAddTenant: () => void;
}) {
  const profiles = useAppStore((state) => state.profiles);
  const activeProfileId = useAppStore((state) => state.settings.activeProfileId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const statuses = useAuthStore((state) => state.statuses);
  const signingInId = useAuthStore((state) => state.signingInId);
  const checkProfile = useAuthStore((state) => state.checkProfile);
  const signInProfile = useAuthStore((state) => state.signInProfile);
  const signOutProfile = useAuthStore((state) => state.signOutProfile);
  const isDesktop = isTauriRuntime();

  const activeProfile =
    profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0] ?? null;
  const activeStatus = activeProfile ? statuses[activeProfile.id] : undefined;

  useEffect(() => {
    if (!isDesktop || !activeProfile || statuses[activeProfile.id]) return;
    void checkProfile(activeProfile);
  }, [isDesktop, activeProfile, statuses, checkProfile]);

  if (profiles.length === 0) {
    return (
      <Button
        size="small"
        appearance="primary"
        icon={<Add20Regular />}
        className="topbar__connect-btn"
        onClick={onAddTenant}
      >
        Add tenant
      </Button>
    );
  }

  const dotClass =
    activeStatus?.state === 'authenticated'
      ? 'topbar__auth-dot topbar__auth-dot--ok'
      : activeStatus?.state === 'error'
        ? 'topbar__auth-dot topbar__auth-dot--err'
        : 'topbar__auth-dot';

  return (
    <Menu
      positioning="below-end"
      mountNode={mountNode ?? undefined}
      checkedValues={{ profile: [activeProfile?.id ?? ''] }}
      onCheckedValueChange={(_, data) => {
        const next = data.checkedItems[0];
        if (next) updateSettings({ activeProfileId: next });
      }}
    >
      <MenuTrigger disableButtonEnhancement>
        <Button
          size="small"
          appearance="subtle"
          className="topbar__tenant-btn"
          aria-label={`Active tenant: ${activeProfile?.name ?? 'None'}. Switch or add tenant.`}
        >
          <span className={dotClass} aria-hidden="true" />
          <span className="topbar__tenant-label">{activeProfile?.name ?? 'Select tenant'}</span>
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {profiles.map((profile) => (
            <MenuItemRadio key={profile.id} name="profile" value={profile.id}>
              {profile.name}
            </MenuItemRadio>
          ))}
          <MenuDivider />
          {activeProfile && isDesktop ? (
            activeStatus?.state === 'authenticated' ? (
              <MenuItem onClick={() => void signOutProfile(activeProfile.id)}>
                Sign out ({activeStatus.account?.displayName ?? activeProfile.tenant})
              </MenuItem>
            ) : (
              <MenuItem
                disabled={signingInId !== null}
                onClick={() => void signInProfile(activeProfile)}
              >
                {signingInId === activeProfile.id
                  ? 'Signing in…'
                  : `Sign in (${activeProfile.name})`}
              </MenuItem>
            )
          ) : null}
          <MenuItem icon={<Add20Regular />} onClick={onAddTenant}>
            Add tenant & sign in…
          </MenuItem>
          <MenuItem icon={<PlugConnected20Regular />} onClick={() => navigate('connections')}>
            Manage connections
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export function Topbar({ onOpenCommand }: { onOpenCommand: () => void }) {
  const shortcuts = useAppStore((state) => state.settings.shortcuts);
  const location = useRoute();
  const meta = ROUTE_META[location.route];
  const connected = useSyncExternalStore(activeSession.subscribe, activeSession.get);
  const [headerNode, setHeaderNode] = useState<HTMLElement | null>(null);
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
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
        <span className="topbar__eyebrow">{meta.label}</span>
        <span className={`runtime-pill${isDesktop ? ' runtime-pill--desktop' : ''}`}>
          {isDesktop ? 'Desktop' : 'Browser preview'}
        </span>
        {connected ? (
          <a
            className="surface-status surface-status--link"
            href={routeHref('mcp')}
            title={connected.synthetic ? 'Offline demo active' : `Connected: ${connected.label}`}
          >
            {connected.synthetic ? 'Offline demo' : connected.label}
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
        <TenantControl mountNode={headerNode} onAddTenant={() => setQuickConnectOpen(true)} />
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
            <Tooltip content={`Theme: ${themeLabel(theme)}`} relationship="inaccessible">
              <button
                type="button"
                className="icon-button"
                aria-label={`Theme: ${themeLabel(theme)}. Change theme.`}
              >
                {themeIcon(theme)}
              </button>
            </Tooltip>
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
      <QuickConnectDialog open={quickConnectOpen} onOpenChange={setQuickConnectOpen} />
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
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (toasts.length === 0 || paused) return undefined;
    const timers = toasts.map((toast) => window.setTimeout(() => dismissToast(toast.id), 6500));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [toasts, dismissToast, paused]);

  return (
    <div
      className="toast-stack"
      role="status"
      aria-live="polite"
      aria-atomic="false"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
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
      go('dashboard', 'Open Dashboard', 'Workspace overview, active tenant and quick launch'),
      go('mcp', 'Open MCP Playground', 'Inspect tools and call them'),
      go('workiq', 'Open Work IQ Explorer', 'Ask, retrieve and discover Work IQ paths'),
      go('workiq-rest', 'Open Work IQ REST', 'Work IQ REST chat: conversations and SSE snapshots'),
      go('a2a', 'Open A2A Playground', 'Send tasks to an A2A agent and watch events'),
      go(
        'retrieval',
        'Open Retrieval Inspector',
        'Copilot Retrieval API (Graph): synthetic demo or live desktop',
      ),
      go('chat', 'Open Copilot Chat', 'Graph-hosted Copilot Chat API beta preview'),
      go('graph', 'Open Graph Explorer', 'Microsoft Graph v1.0 and beta request builder'),
      go('compare', 'Open Compare surfaces', 'Run one question across multiple APIs'),
      go('traces', 'Open Trace Inspector', 'Review client-observed timings'),
      go('collections', 'Open Collections', 'Saved MCP requests'),
      go('connections', 'Open Connections', 'Entra ID profiles and scopes'),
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
        'protocol-contracts',
        'Open Protocol contracts',
        'Compare auth, request shapes and limits across seven API surfaces',
      ),
      go('roadmap', 'Open Capability map', 'What is implemented and what is planned'),
      go('settings', 'Open Settings', 'Theme, policy and local data'),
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
