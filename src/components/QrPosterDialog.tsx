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

const DEFAULT_GYM_LOGO_SRC = '/images/fitsync-logo.png';

function resolvePosterLogoSrc(logoUrl: string | null | undefined): string {
  const trimmed = logoUrl?.trim();
  return trimmed ? trimmed : DEFAULT_GYM_LOGO_SRC;
}

function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const isExternal = /^https?:\/\//i.test(src) && !src.startsWith(window.location.origin);
    if (isExternal) {
      image.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 3500);
    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    image.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

async function generateBrandedQrDataUrl(
  checkinUrl: string,
  logoUrl: string | null | undefined,
): Promise<string> {
  const QRCode = await import('qrcode');
  const size = 560;
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, checkinUrl, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  const plainDataUrl = canvas.toDataURL('image/png');
  const preferredSrc = resolvePosterLogoSrc(logoUrl);
  let isDefaultLogo = preferredSrc === DEFAULT_GYM_LOGO_SRC;
  let logoImg = await loadImageForCanvas(preferredSrc);
  if (!logoImg && !isDefaultLogo) {
    isDefaultLogo = true;
    logoImg = await loadImageForCanvas(DEFAULT_GYM_LOGO_SRC);
  }
  if (!logoImg || logoImg.naturalWidth <= 0 || logoImg.naturalHeight <= 0) {
    return plainDataUrl;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return plainDataUrl;

  const badgeSize = Math.round(size * 0.21);
  const badgeX = Math.round((size - badgeSize) / 2);
  const badgeY = Math.round((size - badgeSize) / 2);
  const pad = Math.round(badgeSize * 0.14);

  // White rounded backing so QR remains cleanly scannable with high error correction
  ctx.fillStyle = '#ffffff';
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 18);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  const innerW = badgeSize - pad * 2;
  const innerH = badgeSize - pad * 2;
  const scale = Math.min(innerW / logoImg.naturalWidth, innerH / logoImg.naturalHeight);
  const drawW = logoImg.naturalWidth * scale;
  const drawH = logoImg.naturalHeight * scale;
  const drawX = Math.round(badgeX + (badgeSize - drawW) / 2);
  const drawY = Math.round(badgeY + (badgeSize - drawH) / 2);

  try {
    if (isDefaultLogo && 'filter' in ctx) {
      ctx.save();
      ctx.filter = 'brightness(0)';
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
    }
    return canvas.toDataURL('image/png');
  } catch {
    // CORS taint safety: always return a valid scannable QR data URL
    return plainDataUrl;
  }
}

async function waitForPrintImage(img: HTMLImageElement): Promise<void> {
  if (!img.complete) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      window.setTimeout(done, 2000);
    });
  }
  if (typeof img.decode === 'function') {
    await img.decode().catch(() => {});
  }
}

async function printQrStandeeInCleanFrame(gym: GymTenant, qrDataUrl: string | null): Promise<boolean> {
  if (typeof document === 'undefined' || !qrDataUrl) return false;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  // Use a real offscreen box (not 0x0 / opacity:0) so Chromium paints the QR image for print preview
  iframe.style.cssText =
    'position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0;pointer-events:none;background:#fff;';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.clearTimeout(fallbackTimer);
    iframe.remove();
  };
  const fallbackTimer = window.setTimeout(cleanup, 60_000);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    cleanup();
    return false;
  }

  doc.open();
  doc.write('<!doctype html><html lang="en"><head><meta charset="utf-8" /></head><body></body></html>');
  doc.close();
  doc.title = `${gym.name} — Reception QR Standee`;

  const style = doc.createElement('style');
  style.textContent = `
    @page { size: auto; margin: 16mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; background: #fff; color: #0f172a;
      color-scheme: only light;
      font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif;
      print-color-adjust: exact; -webkit-print-color-adjust: exact;
    }
    .standee {
      max-width: 420px; margin: 24px auto; padding: 32px 28px;
      border: 1.5px solid #cbd5e1; border-radius: 18px; text-align: center;
      background: #fff;
    }
    .standee-logo {
      display: block; max-width: 112px; max-height: 64px; margin: 0 auto 12px;
      object-fit: contain; border-radius: 10px;
    }
    .standee-logo.is-default { filter: brightness(0); }
    .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #09090b; }
    h1 { margin: 8px 0 4px; font-size: 24px; font-weight: 800; color: #0f172a; }
    .sub { margin: 0 0 20px; font-size: 13px; color: #475569; }
    .qr-box { display: inline-flex; align-items: center; justify-content: center; padding: 14px; border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; }
    .qr-box img { display: block; width: 240px; height: 240px; }
    ol { text-align: left; margin: 20px auto 0; max-width: 32ch; padding-left: 20px; font-size: 13px; line-height: 1.6; color: #334155; }
  `;
  doc.head.appendChild(style);

  const standee = doc.createElement('div');
  standee.className = 'standee';
  const waitPromises: Promise<void>[] = [];
  const logoSrc = resolvePosterLogoSrc(gym.logo_url);
  const logoEl = doc.createElement('img');
  logoEl.className = logoSrc === DEFAULT_GYM_LOGO_SRC ? 'standee-logo is-default' : 'standee-logo';
  logoEl.alt = `${gym.name} logo`;
  if (/^https?:\/\//i.test(logoSrc) && !logoSrc.startsWith(window.location.origin)) {
    logoEl.crossOrigin = 'anonymous';
  }
  logoEl.addEventListener(
    'error',
    () => {
      if (logoEl.getAttribute('src') !== DEFAULT_GYM_LOGO_SRC) {
        logoEl.removeAttribute('crossorigin');
        logoEl.classList.add('is-default');
        logoEl.src = DEFAULT_GYM_LOGO_SRC;
      }
    },
    { once: true },
  );
  logoEl.src = logoSrc;
  standee.appendChild(logoEl);
  waitPromises.push(waitForPrintImage(logoEl));
  const eyebrow = doc.createElement('div');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'Scan & Check In';
  const h1 = doc.createElement('h1');
  h1.textContent = gym.name;
  const sub = doc.createElement('p');
  sub.className = 'sub';
  sub.textContent = `${gym.city} • Dedicated Gym QR (${gym.id.slice(0, 8)}…)`;
  const qrBox = doc.createElement('div');
  qrBox.className = 'qr-box';
  const img = doc.createElement('img');
  img.alt = `QR code for ${gym.name}`;
  img.width = 240;
  img.height = 240;
  img.src = qrDataUrl;
  qrBox.appendChild(img);
  const ol = doc.createElement('ol');
  for (const text of [
    'Open your phone camera and scan this QR code at reception.',
    'Enter your unique Member ID provided at registration.',
    'Tap Mark Attendance — instant once-per-day confirmation.',
  ]) {
    const li = doc.createElement('li');
    li.textContent = text;
    ol.appendChild(li);
  }
  standee.append(eyebrow, h1, sub, qrBox, ol);
  doc.body.appendChild(standee);

  waitPromises.push(waitForPrintImage(img));
  await Promise.all(waitPromises);
  await new Promise<void>((resolve) => {
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
  });

  win.addEventListener('afterprint', cleanup, { once: true });
  try {
    win.focus();
    win.print();
    return true;
  } catch {
    cleanup();
    return false;
  }
}

export function QrPosterDialog({
  open,
  gym,
  onClose,
  onOpenScanner,
}: QrPosterDialogProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [posterLogoSrc, setPosterLogoSrc] = useState(() => resolvePosterLogoSrc(gym.logo_url));
  const urlCodeId = useId();

  useEffect(() => {
    setPosterLogoSrc(resolvePosterLogoSrc(gym.logo_url));
  }, [gym.logo_url]);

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

    generateBrandedQrDataUrl(checkinUrl, gym.logo_url)
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError('Could not generate reception QR graphic.');
      });

    return () => {
      cancelled = true;
    };
  }, [open, checkinUrl, gym.logo_url]);

  async function handlePrintStandee() {
    if (!qrDataUrl || printing) return;
    setPrinting(true);
    try {
      const printed = await printQrStandeeInCleanFrame(gym, qrDataUrl);
      if (!printed) {
        window.print();
      }
    } finally {
      setPrinting(false);
    }
  }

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
            disabled={!qrDataUrl || printing}
            onClick={() => void handlePrintStandee()}
          >
            {printing ? 'Preparing Print…' : 'Print QR Standee'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="receipt-print-area qr-poster-card">
          <img
            src={posterLogoSrc}
            alt={`${gym.name} logo`}
            className="qr-poster-logo"
            onError={() => {
              if (posterLogoSrc !== DEFAULT_GYM_LOGO_SRC) {
                setPosterLogoSrc(DEFAULT_GYM_LOGO_SRC);
              }
            }}
          />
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
            <li>Tap <strong>Mark Attendance</strong> — instant once-per-day confirmation.</li>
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
