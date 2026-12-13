import { useState, type ReactNode } from 'react';
import { Button } from './Button.js';
import { Input } from './Field.js';
import { Modal, ModalBody, ModalFooter } from './Modal.js';
import { IconTriangleAlert } from './icons.js';
import { useT } from '../../lib/i18n/index.js';

export interface ConfirmDialogProps {
  title: string;
  description?: ReactNode;
  /** Label of the confirm button ("Delete video"). */
  confirmLabel: string;
  cancelLabel?: string;
  /** May return a promise: the dialog stays open and blocks dismissal until it settles. */
  onConfirm: () => void | Promise<unknown>;
  onClose: () => void;
  /** Destructive actions get the danger button and a warning icon (default). */
  destructive?: boolean;
  /** Ask the user to type this text (e.g. the video title) before confirming. */
  confirmText?: string;
  /** External pending state, if the caller runs the request itself. */
  pending?: boolean;
}

/**
 * Confirmation for an irreversible action. Mount it conditionally. A rejected
 * `onConfirm` keeps the dialog open and shows the error message.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  destructive = true,
  confirmText,
  pending: pendingProp = false,
}: ConfirmDialogProps) {
  const { t } = useT();
  const [typed, setTyped] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const pending = pendingProp || running;
  const matches = !confirmText || typed.trim() === confirmText.trim();

  const confirm = async () => {
    if (!matches || pending) return;
    setError('');
    setRunning(true);
    try {
      await onConfirm();
      setRunning(false);
    } catch (err) {
      setRunning(false);
      setError(err instanceof Error && err.message ? err.message : t.common.somethingWentWrong);
    }
  };

  return (
    <Modal title={title} onClose={onClose} dismissible={!pending} size="sm" align="center" role="alertdialog" showHeader={false} description={description}>
      <form
        onSubmit={(e) => { e.preventDefault(); void confirm(); }}
      >
        <ModalBody className="pb-4">
          <div className="flex gap-3.5">
            {destructive && (
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-danger-subtle text-danger">
                <IconTriangleAlert size={18} />
              </span>
            )}
            <div className="min-w-0">
              <p aria-hidden="true" className="text-lg font-bold leading-6 tracking-[-0.035em] text-fg">{title}</p>
              {description && <div aria-hidden="true" className="mt-1.5 text-sm text-fg-muted">{description}</div>}
            </div>
          </div>
          {confirmText && (
            <Input
              wrapperClassName="mt-4"
              label={
                t.ui.typeToConfirm.split('{name}').flatMap((part, i) => (i === 0 ? [part] : [<strong key={i} className="font-mono font-semibold">{confirmText}</strong>, part]))
              }
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={pending}
              data-autofocus
            />
          )}
          {error && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending} data-autofocus={confirmText ? undefined : true}>
            {cancelLabel ?? t.common.cancel}
          </Button>
          <Button type="submit" variant={destructive ? 'danger' : 'primary'} loading={pending} disabled={!matches}>
            {confirmLabel}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
