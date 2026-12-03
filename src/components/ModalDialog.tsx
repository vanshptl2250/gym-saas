import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconClose } from './Icons';

interface ModalDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  xl?: boolean;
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
  allowLightDismiss = true,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !allowLightDismiss) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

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
      pressedOutsideRef.current = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [allowLightDismiss]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      className={`modal-dialog${xl ? ' modal-xl' : wide ? ' modal-wide' : ''}`}
      aria-labelledby={titleId}
      {...(allowLightDismiss ? ({ closedby: 'any' } as Record<string, string>) : {})}
    >
      <div className="modal-header no-print">
        <h1 id={titleId} className="modal-title">
          {title}
        </h1>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => dialogRef.current?.close()}
          aria-label={`Close ${title}`}
        >
          <IconClose />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer ? <div className="modal-footer no-print">{footer}</div> : null}
    </dialog>
  );
}
