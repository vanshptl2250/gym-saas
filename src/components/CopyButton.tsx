import { useEffect, useRef, useState } from 'react';
import { IconCheck, IconCopy } from './Icons';

interface CopyButtonProps {
  targetId: string;
  label: string;
  compactLabel?: string;
}

let lastAnnouncement = '';

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

async function copyElementText(targetId: string): Promise<boolean> {
  const target = document.getElementById(targetId);
  if (!target) return false;
  const text =
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
      ? target.value
      : target.innerText.trim();
  if (!text) return false;

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopyText(text);
  }
}

export function CopyButton({ targetId, label, compactLabel }: CopyButtonProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const btn = buttonRef.current;
    if (!btn) return;

    const handleCommand = (event: Event) => {
      const cmdEvent = event as Event & { command?: string; source?: Element | null };
      if (cmdEvent.command !== '--copy' || cmdEvent.source !== btn) return;
      void runCopy();
    };

    document.addEventListener('command', handleCommand, true);
    return () => {
      document.removeEventListener('command', handleCommand, true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [targetId]);

  async function runCopy() {
    const ok = await copyElementText(targetId);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    let nextMessage = ok ? 'Copied' : 'Copy failed';
    if (nextMessage === lastAnnouncement) {
      nextMessage += '\u00A0';
    }
    lastAnnouncement = nextMessage;

    setStatus('idle');
    requestAnimationFrame(() => {
      setStatus(ok ? 'copied' : 'failed');
      setStatusMessage(nextMessage);
    });

    timerRef.current = window.setTimeout(() => {
      setStatus('idle');
      setStatusMessage('');
      timerRef.current = null;
    }, 2000);
  }

  function handleClick() {
    if ('CommandEvent' in window && buttonRef.current?.hasAttribute('command')) {
      return;
    }
    void runCopy();
  }

  return (
    <span className="copy-wrap">
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-secondary btn-sm copy-button"
        {...({ command: '--copy', commandfor: targetId } as Record<string, string>)}
        aria-label={compactLabel ? undefined : label}
        data-copied={status === 'copied' ? '' : undefined}
        data-failed={status === 'failed' ? '' : undefined}
        onClick={handleClick}
      >
        {status === 'copied' ? (
          <IconCheck width="15" height="15" />
        ) : (
          <IconCopy width="15" height="15" />
        )}
        {compactLabel ? <span>{compactLabel}</span> : null}
      </button>
      <span
        className="copy-tip"
        role="status"
        data-visible={status !== 'idle' ? 'true' : 'false'}
      >
        {statusMessage}
      </span>
    </span>
  );
}
