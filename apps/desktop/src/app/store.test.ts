import { describe, expect, it } from 'vitest';
import { useAppStore } from './store';

describe('settings saved before this version', () => {
  it('keeps their values and gains the new fields', async () => {
    localStorage.setItem(
      'workiq-studio.app.v1',
      JSON.stringify({ state: { profiles: [], settings: { theme: 'dark' } }, version: 1 }),
    );
    await useAppStore.persist.rehydrate();

    expect(useAppStore.getState().settings).toMatchObject({
      theme: 'dark',
      environments: [],
      activeEnvironmentId: null,
      checklistDismissed: false,
      localCrashReports: false,
    });
  });
});
