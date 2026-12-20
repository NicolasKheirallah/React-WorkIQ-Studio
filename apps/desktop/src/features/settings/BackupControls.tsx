import { useRef } from 'react';
import { Button } from '@fluentui/react-components';
import { useLibraryStore } from '@/app/library-store';
import { useAppStore } from '@/app/store';
import { buildBackup, readBackup } from '@/lib/backup';
import { downloadText } from '@/lib/download';

export function BackupControls() {
  const input = useRef<HTMLInputElement>(null);
  const addToast = useAppStore((state) => state.addToast);

  const backup = () => {
    const { profiles, settings } = useAppStore.getState();
    downloadText(
      `workiq-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
      buildBackup({
        profiles,
        requests: useLibraryStore.getState().savedRequests,
        environments: settings.environments,
      }),
    );
  };

  const restore = async (file: File) => {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('The file is larger than 5 MB.');
      const data = readBackup(await file.text());
      // Entries with the same ID are replaced; nothing else is removed.
      data.profiles.forEach((profile) => useAppStore.getState().upsertProfile(profile));
      for (const request of data.requests) await useLibraryStore.getState().saveRequest(request);
      const { settings, updateSettings } = useAppStore.getState();
      const kept = settings.environments.filter(
        (entry) => !data.environments.some((next) => next.id === entry.id),
      );
      updateSettings({ environments: [...kept, ...data.environments] });
      addToast({
        tone: 'success',
        title: 'Backup restored',
        body: `${data.profiles.length} profiles, ${data.requests.length} requests, ${data.environments.length} environments.`,
      });
    } catch (error) {
      addToast({
        tone: 'error',
        title: 'Could not restore the backup',
        body: error instanceof Error ? error.message : 'The file could not be read.',
      });
    }
  };

  return (
    <div className="env-row">
      <Button onClick={backup}>Back up profiles, requests and environments</Button>
      <Button appearance="subtle" onClick={() => input.current?.click()}>
        Restore from file
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Restore a backup file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void restore(file);
        }}
      />
    </div>
  );
}
