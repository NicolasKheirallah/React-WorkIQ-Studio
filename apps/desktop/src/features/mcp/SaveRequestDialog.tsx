import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Textarea,
} from '@fluentui/react-components';
import { newId, redactValue } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import { useLibraryStore } from '@/app/library-store';
import type { SavedRequest } from '@/lib/ipc-types';
import type { ActiveConnection } from './mcp-types';

export function SaveRequestDialog({
  open,
  onOpenChange,
  connection,
  toolName,
  argumentsValue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connection: ActiveConnection;
  toolName: string;
  argumentsValue: Record<string, unknown>;
}) {
  useDialogFocusReturn(open);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);
  const addToast = useAppStore((state) => state.addToast);
  const saveRequest = useLibraryStore((state) => state.saveRequest);

  useEffect(() => {
    if (open) {
      setName(toolName);
      setNotes('');
      setError(null);
    }
  }, [open, toolName]);

  // Focus the name field only after the opener has been captured (and after
  // Fluent's own focus setup) in its own task rather than via React's synchronous
  // autoFocus during commit.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('save-request-name')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give this saved request a name.');
      return;
    }
    if (trimmed.length > 90) {
      setError('Keep the name under 90 characters.');
      return;
    }
    const request: SavedRequest = {
      id: newId('request'),
      name: trimmed,
      createdAt: new Date().toISOString(),
      toolName,
      transportKind: connection.kind,
      ...(connection.endpoint ? { endpoint: connection.endpoint } : {}),
      ...(connection.command ? { command: connection.command } : {}),
      ...(connection.args ? { args: [...connection.args] } : {}),
      arguments: redactValue(argumentsValue, { redactEmails }) as Record<string, unknown>,
      ...(notes.trim() ? { notes: notes.trim().slice(0, 500) } : {}),
    };
    await saveRequest(request);
    addToast({
      tone: 'success',
      title: 'Request saved to Collections',
      body: `“${trimmed}” is stored locally with credential-shaped fields redacted. OAuth tokens are never included.`,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="save-request-surface">
        <DialogBody>
          <DialogTitle>Save request to Collections</DialogTitle>
          <DialogContent>
            <p className="dialog-lede">
              Save the tool name, arguments and transport hint. Access tokens, refresh tokens and
              other credential-shaped fields are never exported or stored here.
            </p>
            <div className="form-field">
              <label className="field-label" htmlFor="save-request-name">
                Name
              </label>
              <Input
                id="save-request-name"
                value={name}
                onChange={(_, data) => setName(data.value)}
                maxLength={90}
              />
            </div>
            <div className="form-field">
              <label className="field-label" htmlFor="save-request-notes">
                Notes (optional)
              </label>
              <Textarea
                id="save-request-notes"
                value={notes}
                onChange={(_, data) => setNotes(data.value)}
                maxLength={500}
                rows={3}
                placeholder="What is this request for?"
              />
            </div>
            <div className="fact-row">
              <span>Tool</span>
              <code>{toolName}</code>
            </div>
            <div className="fact-row">
              <span>Transport</span>
              <code>
                {connection.kind === 'demo'
                  ? 'synthetic demo (replay is illustrative)'
                  : connection.kind}
              </code>
            </div>
            {error && <div className="inline-error">{error}</div>}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={() => void submit()}>
              Save request
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
