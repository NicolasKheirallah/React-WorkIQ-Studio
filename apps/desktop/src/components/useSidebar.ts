import { useCallback, useSyncExternalStore } from 'react';
import { useAppStore } from '@/app/store';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/**
 * The left menu is either full or an icon rail. Until the user chooses, window width decides
 * (rail below 1200px so 1280px laptops open with readable labels). Phone-width windows use
 * a Fluent OverlayDrawer triggered from a single compact header bar.
 */
export function useSidebar() {
  const preference = useAppStore((state) => state.settings.sidebarCollapsed);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const narrow = useMediaQuery('(max-width: 1199px)');
  const isPhone = useMediaQuery('(max-width: 760px)');
  const collapsed = isPhone || (preference ?? narrow);
  const toggle = useCallback(
    () => updateSettings({ sidebarCollapsed: !collapsed }),
    [collapsed, updateSettings],
  );
  return { collapsed, toggle, isPhone };
}
