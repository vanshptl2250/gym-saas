import { useEffect, useId, useState } from 'react';
import type { GymTenant } from '../types/domain';
import { CopyButton } from './CopyButton';
import { ModalDialog } from './ModalDialog';

interface QrPosterDialogProps {
  open: boolean;
  gym: GymTenant;
  onClose: () => void;
  onOpenScanner: () => void;
}

export function QrPosterDialog({
  open,
  gym,
  onClose,
  onOpenScanner,
}: QrPosterDialogProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const urlCodeId = useId();

  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('checkin', gym.id);
  const checkinUrl = url.toString();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQrError(null);

    import('qrcode')
      .then((QRCode) =>
        QRCode.toDataURL(checkinUrl, {
          width: 280,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        }),
      )
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError('Could not generate reception QR graphic.');
      });

    return () => {
      cancelled = true;
    };
  }, [open, checkinUrl]);

  return (
    <ModalDialog
      open={open}
      title="Gym Reception Attendance QR Code"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary no-print" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-secondary no-print"
            onClick={() => {
              onClose();
              onOpenScanner();
            }}
          >
            Open Check-in Scanner Screen
          </button>
          <button
            type="button"
            className="btn btn-primary no-print"
            onClick={() => window.print()}
          >
            Print QR Standee
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="receipt-print-area qr-poster-card">
          <div style={{ fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#1366f1' }}>
            Scan &amp; Check In
          </div>
          <h2 style={{ margin: '0.2rem 0 0', fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
            {gym.name}
          </h2>
          <p style={{ margin: '0.25rem 0 0.85rem', fontSize: '0.875rem', color: '#475569' }}>
            {gym.city} • Daily Member Reception Attendance (IST)
          </p>

          <div className="qr-code-frame">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Reception attendance QR code for ${gym.name}`}
                width={220}
                height={220}
              />
            ) : qrError ? (
              <p style={{ color: '#dc2626', fontSize: '0.85rem', margin: '2rem 1rem' }}>{qrError}</p>
            ) : (
              <p style={{ color: '#475569', fontSize: '0.85rem', margin: '2rem 1rem' }}>
                Generating QR…
              </p>
            )}
          </div>

          <ol
            style={{
              textAlign: 'start',
              margin: '0.9rem auto 0',
              maxInlineSize: '34ch',
              paddingInlineStart: '1.25rem',
              fontSize: '0.875rem',
              color: '#334155',
              lineHeight: 1.55,
            }}
          >
            <li>Open your phone camera and scan this QR code at reception.</li>
            <li>
              Enter your unique <strong>Member ID</strong> provided at registration (e.g.{' '}
              <span className="mono">IV-1001</span>).
            </li>
            <li>Tap <strong>Mark My Attendance</strong> — instant once-per-day confirmation.</li>
          </ol>
        </div>

        <div className="card no-print" style={{ background: 'var(--bg-subtle)', padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBlockEnd: '0.35rem' }}>
            Direct Reception Check-in Link
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <code
              id={urlCodeId}
              className="mono"
              style={{ fontSize: '0.78rem', wordBreak: 'break-all', flex: '1 1 200px' }}
            >
              {checkinUrl}
            </code>
            <CopyButton
              targetId={urlCodeId}
              label="Copy reception check-in URL"
              compactLabel="Copy link"
            />
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
