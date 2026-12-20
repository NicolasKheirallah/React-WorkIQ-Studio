import { useEffect } from 'react';
import { useAppStore } from '@/app/store';
import { captureCrash } from '@/lib/crash-reports';

/** Opt-in capture for uncaught window errors. Reports stay local and are always redacted. */
export function useCrashCapture(): void {
  const enabled = useAppStore((state) => state.settings.localCrashReports);
  useEffect(() => {
    if (!enabled) return;
    const onError = (event: ErrorEvent) => {
      const error = event.error instanceof Error ? event.error : new Error(event.message);
      void captureCrash('window-error', error, error.stack).catch(() => undefined);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const error =
        reason instanceof Error ? reason : new Error(String(reason ?? 'Unhandled rejection'));
      void captureCrash('unhandled-rejection', error, error.stack).catch(() => undefined);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [enabled]);
}
