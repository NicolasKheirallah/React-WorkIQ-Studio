import { useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { newId } from '@workiq-studio/core';
import { useLibraryStore, type SavedCall } from '@/app/library-store';

/** Save the current form of a screen under a name, and load it again. Loading never sends. */
export function SavedCalls({
  surface,
  current,
  onLoad,
}: {
  surface: SavedCall['surface'];
  current: () => Record<string, unknown>;
  onLoad: (data: Record<string, unknown>) => void;
}) {
  const all = useLibraryStore((state) => state.savedCalls);
  const saveCall = useLibraryStore((state) => state.saveCall);
  const deleteCall = useLibraryStore((state) => state.deleteCall);
  const [name, setName] = useState('');
  const calls = all.filter((call) => call.surface === surface);

  return (
    <details className="page-extra">
      <summary>Saved requests ({calls.length})</summary>
      <div className="env-row">
        <Input
          size="small"
          aria-label="Name for this request"
          placeholder="Name"
          value={name}
          onChange={(_, data) => setName(data.value.slice(0, 80))}
        />
        <Button
          size="small"
          disabled={!name.trim()}
          onClick={() => {
            void saveCall({
              id: newId('call'),
              surface,
              name: name.trim(),
              createdAt: new Date().toISOString(),
              data: current(),
            });
            setName('');
          }}
        >
          Save current
        </Button>
      </div>
      <ul>
        {calls.map((call) => (
          <li key={call.id} className="env-row">
            <span>{call.name}</span>
            <Button size="small" appearance="subtle" onClick={() => onLoad(call.data)}>
              Load
            </Button>
            <Button size="small" appearance="subtle" onClick={() => void deleteCall(call.id)}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
