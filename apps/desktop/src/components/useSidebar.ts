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
 * (rail below 1440px). Phone-width windows always use the compact bar.
 */
export function useSidebar() {
  const preference = useAppStore((state) => state.settings.sidebarCollapsed);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const narrow = useMediaQuery('(max-width: 1439px)');
  const phone = useMediaQuery('(max-width: 760px)');
  const collapsed = phone || (preference ?? narrow);
  const toggle = useCallback(
    () => updateSettings({ sidebarCollapsed: !collapsed }),
    [collapsed, updateSettings],
  );
  return { collapsed, toggle };
}
