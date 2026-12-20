import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { newId } from '@workiq-studio/core';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import {
  compareWithDocumented,
  diffCatalogs,
  snapshotTools,
  type CatalogTool,
} from '@/lib/catalog';
import { DEMO_TOOLS } from '@/lib/demo';
import { inspectUntrusted } from '@/lib/untrusted';
import { formatDateTime } from '@/lib/format';
import { KEEP, useSnapshots } from './catalog-store';

const DOCUMENTED = 'documented';

function Names({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <code>{name}</code>
          </li>
        ))}
      </ul>
    </>
  );
}

export function CatalogDialog({
  open,
  onOpenChange,
  label,
  tools,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  tools: CatalogTool[];
}) {
  useDialogFocusReturn(open);
  const snapshots = useSnapshots((state) => state.snapshots);
  const [selectedId, setSelectedId] = useState('');
  const selected = snapshots.find((entry) => entry.id === selectedId) ?? snapshots[0];
  const documented = selectedId === DOCUMENTED || !selected;
  const current = snapshotTools(tools);
  const diff = documented
    ? compareWithDocumented(DEMO_TOOLS, current)
    : diffCatalogs(selected.tools, current);
  const flagged = tools.flatMap((tool) =>
    inspectUntrusted([tool.description, tool.inputSchema]).map(
      (finding) => `${tool.name}: ${finding.message}`,
    ),
  );

  const save = () => {
    const snapshot = {
      id: newId('catalog'),
      takenAt: new Date().toISOString(),
      label,
      tools: snapshotTools(tools),
    };
    useSnapshots.setState((state) => ({
      snapshots: [snapshot, ...state.snapshots].slice(0, KEEP),
    }));
    setSelectedId(snapshot.id);
  };

  const remove = () =>
    useSnapshots.setState((state) => ({
      snapshots: state.snapshots.filter((entry) => entry.id !== selected?.id),
    }));

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Tool catalog snapshots</DialogTitle>
          <DialogContent>
            <p>
              Save the connected server’s tool definitions, then compare them later or against
              another server. The newest {KEEP} are kept on this device.
            </p>
            <Button onClick={save} disabled={tools.length === 0}>
              Save snapshot of {tools.length} tools
            </Button>
            {flagged.length > 0 ? (
              <div className="untrusted-notice" role="note">
                <strong>Read these tool definitions before trusting them.</strong>
                <ul>
                  {flagged.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <label className="field-label" htmlFor="catalog-snapshot">
              Compare the current catalog with
            </label>
            <div className="env-row">
              <select
                id="catalog-snapshot"
                className="native-select"
                value={documented ? DOCUMENTED : selected.id}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {snapshots.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label} · {formatDateTime(entry.takenAt)}
                  </option>
                ))}
                <option value={DOCUMENTED}>Documented Work IQ tools (names and arguments)</option>
              </select>
              {documented ? null : (
                <Button appearance="subtle" onClick={remove}>
                  Delete snapshot
                </Button>
              )}
            </div>
            <div aria-live="polite">
              {diff.added.length + diff.removed.length + diff.changed.length === 0 ? (
                <p>No differences.</p>
              ) : (
                <>
                  <Names title="Added" names={diff.added} />
                  <Names title="Removed" names={diff.removed} />
                  <Names
                    title="Changed"
                    names={diff.changed.map((c) => `${c.name}: ${c.fields.join(', ')}`)}
                  />
                </>
              )}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
