import { useEffect, useRef } from 'react';
import { IconClose } from './Icons';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface ToastRegionProps {
  toasts: ToastMessage[];
  suppressed: boolean;
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, suppressed, onDismiss }: ToastRegionProps) {
  const pausedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((t) =>
      window.setTimeout(() => {
        if (!pausedRef.current.has(t.id)) {
          onDismiss(t.id);
        }
      }, 4500),
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [toasts, onDismiss]);

  const latest = toasts.at(-1);

  return (
    <>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {!suppressed && latest ? latest.text : ''}
      </div>

      {!suppressed && toasts.length > 0 ? (
        <div className="toast-region no-print" role="region" aria-label="Notifications">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`toast-item ${
                toast.tone === 'error'
                  ? 'toast-item-error'
                  : toast.tone === 'success'
                    ? 'toast-item-success'
                    : ''
              }`}
              onFocus={() => pausedRef.current.add(toast.id)}
              onBlur={() => pausedRef.current.delete(toast.id)}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                className="toast-close"
                aria-label="Dismiss notification"
                onClick={() => onDismiss(toast.id)}
              >
                <IconClose />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
