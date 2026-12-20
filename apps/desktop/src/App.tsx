import { lazy, Suspense, useEffect, useState, type MouseEvent } from 'react';
import { FluentProvider } from '@fluentui/react-components';
import { syncReadOnlyFromBackend } from '@/lib/read-only';
import { useAppStore } from '@/app/store';
import { useAuthStore } from '@/app/auth-store';
import { useLibraryStore } from '@/app/library-store';
import { ROUTE_META, useRoute } from '@/app/routes';
import { CommandPalette, Sidebar, ToastStack, Topbar } from '@/components/Chrome';
import { useSidebar } from '@/components/useSidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useCrashCapture } from '@/components/useCrashCapture';
import { McpPlayground } from '@/features/mcp/McpPlayground';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { darkTheme, lightTheme, resolveTheme } from '@/theme';
import { OfflineNotice } from '@/components/OfflineNotice';

const DARK_MEDIA = '(prefers-color-scheme: dark)';

const RetrievalPage = lazy(() =>
  import('@/features/retrieval/RetrievalPage').then((module) => ({
    default: module.RetrievalPage,
  })),
);
const WorkIQExplorer = lazy(() =>
  import('@/features/workiq/WorkIQExplorer').then((module) => ({
    default: module.WorkIQExplorer,
  })),
);
const CopilotChatPage = lazy(() =>
  import('@/features/chat/CopilotChatPage').then((module) => ({
    default: module.CopilotChatPage,
  })),
);
const WorkIqRestPage = lazy(() =>
  import('@/features/workiq-rest/WorkIqRestPage').then((module) => ({
    default: module.WorkIqRestPage,
  })),
);
const TracesPage = lazy(() =>
  import('@/features/traces/TracesPage').then((module) => ({ default: module.TracesPage })),
);
const CollectionsPage = lazy(() =>
  import('@/features/collections/CollectionsPage').then((module) => ({
    default: module.CollectionsPage,
  })),
);
const ConnectionsPage = lazy(() =>
  import('@/features/connections/ConnectionsPage').then((module) => ({
    default: module.ConnectionsPage,
  })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const GraphPage = lazy(() =>
  import('@/features/graph/GraphPage').then((module) => ({ default: module.GraphPage })),
);
const A2aPage = lazy(() =>
  import('@/features/a2a/A2aPage').then((module) => ({ default: module.A2aPage })),
);
const ComparePage = lazy(() =>
  import('@/features/compare/ComparePage').then((module) => ({ default: module.ComparePage })),
);
const ProtocolComparePage = lazy(() =>
  import('@/features/compare/ProtocolComparePage').then((module) => ({
    default: module.ProtocolComparePage,
  })),
);
const AccessInspectorPage = lazy(() =>
  import('@/features/access/AccessInspectorPage').then((module) => ({
    default: module.AccessInspectorPage,
  })),
);
const PrivacyCenterPage = lazy(() =>
  import('@/features/privacy/PrivacyCenterPage').then((module) => ({
    default: module.PrivacyCenterPage,
  })),
);
const RoadmapPage = lazy(() =>
  import('@/features/roadmap/RoadmapPage').then((module) => ({ default: module.RoadmapPage })),
);

function pageFor(route: ReturnType<typeof useRoute>['route']) {
  switch (route) {
    case 'dashboard':
      return <DashboardPage />;
    case 'mcp':
      return <McpPlayground />;
    case 'workiq':
      return <WorkIQExplorer />;
    case 'chat':
      return <CopilotChatPage />;
    case 'workiq-rest':
      return <WorkIqRestPage />;
    case 'retrieval':
      return <RetrievalPage />;
    case 'graph':
      return <GraphPage />;
    case 'a2a':
      return <A2aPage />;
    case 'compare':
      return <ComparePage />;
    case 'protocol-contracts':
      return <ProtocolComparePage />;
    case 'permissions':
      return <AccessInspectorPage />;
    case 'privacy':
      return <PrivacyCenterPage />;
    case 'traces':
      return <TracesPage />;
    case 'collections':
      return <CollectionsPage />;
    case 'connections':
      return <ConnectionsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'roadmap':
      return <RoadmapPage />;
  }
}

function RouteLoading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      <div className="route-loading__bar route-loading__bar--short" />
      <div className="route-loading__bar route-loading__bar--title" />
      <div className="route-loading__bar route-loading__bar--line" />
      <span className="visually-hidden">Loading workspace</span>
    </div>
  );
}

export default function App() {
  const themePreference = useAppStore((state) => state.settings.theme);
  const density = useAppStore((state) => state.settings.density);
  const storageError = useLibraryStore((state) => state.storageError);
  const dismissStorageError = useLibraryStore((state) => state.dismissStorageError);
  const route = useRoute();
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(DARK_MEDIA).matches,
  );
  const [commandOpen, setCommandOpen] = useState(false);
  const [routeAnnouncement, setRouteAnnouncement] = useState('');
  const { collapsed, toggle } = useSidebar();
  useCrashCapture();

  useEffect(() => {
    void useLibraryStore.getState().hydrate();
    void syncReadOnlyFromBackend();
    void useAuthStore.getState().checkAllProfiles(useAppStore.getState().profiles);
  }, []);

  useEffect(() => {
    const query = window.matchMedia(DARK_MEDIA);
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const actualTheme = resolveTheme(themePreference, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = actualTheme;
    document.documentElement.style.colorScheme = actualTheme;
    document.title = `${ROUTE_META[route.route].label} · Work IQ Studio`;
  }, [actualTheme, route.route]);

  useEffect(() => {
    // SPA navigation does not reload the document; announce the new page to assistive tech.
    setRouteAnnouncement(`${ROUTE_META[route.route].label} page loaded`);
  }, [route.route]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { shortcuts } = useAppStore.getState().settings;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === shortcuts.palette) {
        event.preventDefault();
        setCommandOpen(true);
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === shortcuts.sidebar
      ) {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  const skipToWorkspace = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const main = document.getElementById('main-content');
    if (main) {
      main.focus({ preventScroll: true });
      main.scrollIntoView({ block: 'start' });
    }
  };

  return (
    <FluentProvider
      theme={actualTheme === 'dark' ? darkTheme : lightTheme}
      style={{ height: '100%' }}
    >
      <div
        className={`app-shell${collapsed ? ' app-shell--rail' : ''}`}
        data-theme={actualTheme}
        data-density={density}
      >
        <div
          className="visually-hidden"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-route-announcer
        >
          {routeAnnouncement}
        </div>
        <button type="button" className="skip-link" onClick={skipToWorkspace}>
          Skip to workspace
        </button>
        <Sidebar onOpenCommand={() => setCommandOpen(true)} />
        <div className="content-shell">
          <Topbar onOpenCommand={() => setCommandOpen(true)} />
          {storageError ? (
            <div className="storage-warning" role="alert">
              <span>
                <strong>Local storage warning.</strong> {storageError}
              </span>
              <button
                type="button"
                className="storage-warning__dismiss"
                onClick={dismissStorageError}
              >
                Dismiss
              </button>
            </div>
          ) : null}
          <main className="main-area" id="main-content" tabIndex={-1}>
            <OfflineNotice />
            <ErrorBoundary key={route.route}>
              <Suspense fallback={<RouteLoading />}>{pageFor(route.route)}</Suspense>
            </ErrorBoundary>
          </main>
        </div>
        <ToastStack />
        <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      </div>
    </FluentProvider>
  );
}
