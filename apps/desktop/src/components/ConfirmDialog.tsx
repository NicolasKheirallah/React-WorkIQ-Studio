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
import { useDialogFocusReturn } from '@/components/useDialogFocusReturn';

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  destructive = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  destructive?: boolean;
}) {
  useDialogFocusReturn(open);

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="confirm-surface">
        <DialogBody>
          <DialogTitle>
            <span className="dialog-title-with-icon">
              {destructive ? <Warning20Regular aria-hidden="true" /> : null}
              {title}
            </span>
          </DialogTitle>
          <DialogContent>
            <p className="dialog-lede">{description}</p>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            <Button
              appearance="primary"
              onClick={() => {
                onOpenChange(false);
                void onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
