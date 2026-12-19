import { useAppStore } from '@/app/store';
import { desktop, isTauriRuntime, toApiError } from './ipc';

/**
 * On the desktop, Rust owns read-only mode and the store only mirrors it. Leaving read-only needs a
 * system confirmation, so the value in effect can differ from the one requested.
 * The browser demo has no backend and no real tools, so the store is enough there.
 */
/** Returns the mode in effect afterwards. */
export async function requestReadOnly(enabled: boolean): Promise<boolean> {
  const { setReadOnlyMode, addToast } = useAppStore.getState();
  if (!isTauriRuntime()) {
    setReadOnlyMode(enabled);
    return enabled;
  }
  try {
    const effective = await desktop.policySetReadOnly(enabled);
    setReadOnlyMode(effective);
    return effective;
  } catch (caught) {
    addToast({
      tone: 'warning',
      title: 'Read-only mode was not changed',
      body: toApiError(caught).message,
    });
    return useAppStore.getState().settings.readOnlyMode;
  }
}

/** Replaces any persisted value with what the backend will actually enforce. */
export async function syncReadOnlyFromBackend(): Promise<void> {
  if (!isTauriRuntime()) return;
  const enforced = await desktop.policyGetReadOnly().catch(() => true);
  useAppStore.getState().setReadOnlyMode(enforced);
}
