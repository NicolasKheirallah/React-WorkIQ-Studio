import { useLayoutEffect, useRef } from 'react';

/**
 * Fluent's Dialog restores focus for trigger-based dialogs, but this app opens dialogs
 * from external state and from command shortcuts. Remember the opener before Fluent
 * moves focus into the surface, then put it back after the dialog has unmounted its trap.
 */
export function useDialogFocusReturn(open: boolean) {
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useLayoutEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        const active = document.activeElement;
        openerRef.current =
          active instanceof HTMLElement && active !== document.body ? active : null;
      }
      wasOpenRef.current = true;
      return;
    }

    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;

    const opener = openerRef.current;
    if (!opener) return;

    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        if (!cancelled && opener.isConnected) opener.focus({ preventScroll: true });
      }, 0);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [open]);
}
