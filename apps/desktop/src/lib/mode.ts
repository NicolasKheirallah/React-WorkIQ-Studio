import { isTauriRuntime } from '@/lib/ipc';
import type { PlaygroundMode } from '@/components/ModeSegmentedControl';

/**
 * Desktop sessions default to live mode so pages never drop users into mock data unexpectedly.
 * Browser preview cannot execute native Entra ID / desktop IPC requests, so it falls back to demo.
 */
export function defaultPlaygroundMode(): PlaygroundMode {
  return isTauriRuntime() ? 'live' : 'demo';
}
