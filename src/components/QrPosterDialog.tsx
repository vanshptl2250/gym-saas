import { useEffect, useId, useState } from 'react';
import { buildReceptionQrCheckinUrl } from '../lib/qrUrl';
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

  const { url: checkinUrl, redirectedFromPreviewOrLocal } = buildReceptionQrCheckinUrl(
    window.location.href,
    gym.id,
    import.meta.env.VITE_PUBLIC_APP_URL,
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQrDataUrl(null);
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
      title={`Reception QR Code — ${gym.name}`}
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
            {gym.city} • Dedicated Gym QR ({gym.id.slice(0, 8)}…)
          </p>

          <div className="qr-code-frame">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Dedicated reception attendance QR code for ${gym.name}`}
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
              <span className="mono">1</span>).
            </li>
            <li>Tap <strong>Mark My Attendance</strong> — instant once-per-day confirmation.</li>
          </ol>
        </div>

        <div className="card no-print" style={{ background: 'var(--bg-subtle)', padding: '0.75rem 0.9rem' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBlockEnd: '0.35rem' }}>
            Dedicated Public Check-in Link for {gym.name}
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
              label={`Copy check-in URL for ${gym.name}`}
              compactLabel="Copy link"
            />
          </div>
          {redirectedFromPreviewOrLocal ? (
            <p style={{ margin: '0.4rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Targets your public production URL so members scanning on mobile go straight to Member ID check-in without Vercel or staff login.
            </p>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  );
}
