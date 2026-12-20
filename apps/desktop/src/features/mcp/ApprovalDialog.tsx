import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { Warning20Regular } from '@fluentui/react-icons';
import { JsonView } from '@/components/JsonView';
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';
import { redactValue } from '@workiq-studio/core';
import type { ToolWithPolicy } from '@/lib/ipc-types';
import { writePreview } from '@/lib/write-preview';

export function ApprovalDialog({
  open,
  onOpenChange,
  tool,
  args,
  live,
  onApprove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tool: ToolWithPolicy | null;
  args: Record<string, unknown> | null;
  /** A real server: the desktop app then asks once more in a system dialog. */
  live: boolean;
  onApprove: () => void;
}) {
  useDialogFocusReturn(open);
  if (!tool) return null;
  const writeLike = tool.access === 'write';
  const accessLabel =
    tool.access === 'write'
      ? 'write-like'
      : tool.access === 'unclassified'
        ? 'unclassified (treated as write-like)'
        : 'read-only';
  const reasons =
    tool.signals.length > 0 ? tool.signals.join(' ') : 'The conservative policy requires review.';

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="approval-surface" aria-describedby="approval-description">
        <DialogBody>
          <DialogTitle>
            <span className="dialog-title-with-icon">
              <Warning20Regular aria-hidden="true" />
              Approve this single tool call?
            </span>
          </DialogTitle>
          <DialogContent>
            <div className="approval-tool-row">
              <div>
                <div className="approval-tool-label">Tool</div>
                <code className="approval-tool-name">{tool.name}</code>
              </div>
              <span className={`policy-chip policy-chip--${writeLike ? 'write' : tool.access}`}>
                {accessLabel}
              </span>
            </div>
            <p id="approval-description" className="dialog-lede">
              {writeLike
                ? 'This tool can change or delete Microsoft 365 data. Review the exact arguments below. The operation will not be retried automatically, even if the response times out.'
                : 'This tool has no recognisable read-only signal, or its agent invocation can reach broader permissions. It is treated like a write until you explicitly approve it. Review the arguments before continuing.'}
            </p>
            {tool && args && writePreview(tool.name, args) ? (
              <p>
                <strong>{writePreview(tool.name, redactValue(args))}</strong> Your tenant’s policy
                may still refuse it.
              </p>
            ) : null}
            <div className="approval-reasons">
              <strong>Why it needs approval:</strong> {reasons}
            </div>
            <div className="approval-arguments">
              <div className="approval-arguments__label">Arguments for this invocation</div>
              <div className="approval-arguments__value">
                <JsonView
                  value={redactValue(args ?? {})}
                  label="Arguments to approve"
                  maxChars={18_000}
                />
              </div>
            </div>
            <div className="callout callout--warning">
              <span>
                Read-only mode must already be off. Approval applies to this one call only; Work IQ
                Studio never silently retries a write-like operation.
                {live ? ' A system dialog will ask you to confirm before anything is sent.' : ''}
              </span>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              onClick={() => {
                onOpenChange(false);
                onApprove();
              }}
            >
              Approve once and run
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
