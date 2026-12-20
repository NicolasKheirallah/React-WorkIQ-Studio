import { useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Textarea,
} from '@fluentui/react-components';
import { sanitizeForExport, slugify } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import { downloadText } from '@/lib/download';
import { maskedSummary } from '@/lib/export-summary';
import type { TraceRecord } from '@/lib/trace';

/** Shows what an export holds before it leaves the app. Response bodies are left out by default. */
export function ExportReviewDialog({
  trace,
  onClose,
}: {
  trace: TraceRecord | null;
  onClose: () => void;
}) {
  useDialogFocusReturn(trace !== null);
  const redactEmails = useAppStore((state) => state.settings.redactEmails);
  const addToast = useAppStore((state) => state.addToast);
  const [includeBody, setIncludeBody] = useState(false);
  const [steps, setSteps] = useState('');
  if (!trace) return null;

  const { result: _result, ...response } = trace.response;
  const { value, masked } = sanitizeForExport(
    {
      ...trace,
      response: includeBody ? trace.response : { ...response, omitted: true },
      ...(steps.trim() ? { report: { steps: steps.trim(), userAgent: navigator.userAgent } } : {}),
    },
    { redactEmails },
  );

  const save = () => {
    downloadText(
      `workiq-trace-${slugify(trace.toolName ?? trace.operation)}-${trace.id.slice(-6)}.json`,
      JSON.stringify(value, null, 2),
    );
    addToast({ tone: 'success', title: 'Trace exported', body: maskedSummary(masked) });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(_, data) => (data.open ? undefined : onClose())}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Review export</DialogTitle>
          <DialogContent>
            <p>
              The file holds the request arguments, status, timings and policy.{' '}
              <strong>{masked}</strong> credential-shaped values are masked. Masking cannot recognise
              every secret or personal detail, so read the file before sharing it.
            </p>
            <Checkbox
              label="Include the response body"
              checked={includeBody}
              onChange={(_, data) => setIncludeBody(data.checked === true)}
            />
            <label className="field-label" htmlFor="export-steps">
              Steps to reproduce (optional, for a bug report)
            </label>
            <Textarea
              id="export-steps"
              value={steps}
              onChange={(_, data) => setSteps(data.value)}
              style={{ width: '100%' }}
            />
            <details>
              <summary>Preview the file</summary>
              <pre className="code-block">{JSON.stringify(value, null, 2).slice(0, 20_000)}</pre>
            </details>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={save}>
              Save file
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
