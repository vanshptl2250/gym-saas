import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import { closeTopLayerDialog } from '../lib/topLayer';
import { IconClose } from './Icons';

interface ModalDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  xl?: boolean;
  compact?: boolean;
  hideHeader?: boolean;
  ariaLabelledBy?: string;
  allowLightDismiss?: boolean;
}

export function ModalDialog({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
  xl = false,
  compact = false,
  hideHeader = false,
  ariaLabelledBy,
  allowLightDismiss = true,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  const requestClose = useCallback(() => {
    void closeTopLayerDialog(dialogRef.current);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.removeAttribute('data-closing');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.removeAttribute('data-closing');
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.removeAttribute('data-closing');
      dialog.returnValue = '';
      onClose();
    };

    const handleCancel = (event: Event) => {
      if (!event.cancelable) return;
      event.preventDefault();
      requestClose();
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [onClose, requestClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !allowLightDismiss) return;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutsideRef.current = e.target === dialog && isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && e.target === dialog && isOutside(e)) {
        requestClose();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [allowLightDismiss, requestClose]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className={`modal-dialog${xl ? ' modal-xl' : wide ? ' modal-wide' : compact ? ' modal-compact' : ''}${hideHeader ? ' modal-headerless' : ''}`}
      aria-labelledby={ariaLabelledBy ?? titleId}
    >
      {!hideHeader ? (
        <div className="modal-header no-print">
          <h1 id={titleId} className="modal-title">
            {title}
          </h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={requestClose}
            aria-label={`Close ${title}`}
          >
            <IconClose />
          </button>
        </div>
      ) : null}
      <div className="modal-body">{children}</div>
      {footer ? <div className="modal-footer no-print">{footer}</div> : null}
    </dialog>
  );
}
