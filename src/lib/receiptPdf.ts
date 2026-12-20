import { formatIndiaDate, formatIndiaDateTime } from './date.ts';
import { formatInrFromPaise } from './money.ts';
import { formatPaymentMethod } from './paymentMethod.ts';
import { formatPhoneDisplay } from './phone.ts';
import type { GymTenant, PaymentView } from '../types/domain';

export interface ReceiptRowData {
  label: string;
  value: string;
  mono?: boolean;
}

export interface ReceiptDocumentData {
  title: string;
  badgeText: string;
  isReversal: boolean;
  gymName: string;
  gymSubline: string;
  receiptNumber: string;
  dateLabel: string;
  rows: ReceiptRowData[];
  totalLabel: string;
  totalAmount: string;
  disclaimer: string;
}

/** Builds structured, UI-aligned receipt fields shared between Canvas PDF and print views. */
export function buildReceiptDocumentData(payment: PaymentView, gym: GymTenant): ReceiptDocumentData {
  const isReversal = payment.entry_type === 'reversal';
  const rows: ReceiptRowData[] = [
    { label: 'Member', value: `${payment.member_name} (${payment.member_code})` },
  ];

  if (payment.member_phone) {
    rows.push({
      label: 'Mobile',
      value: formatPhoneDisplay(payment.member_phone, payment.member_phone_country_code),
    });
  }

  rows.push(
    { label: 'Membership Plan', value: payment.plan_name ?? 'General account payment' },
    { label: 'Payment Mode', value: formatPaymentMethod(payment.method, 'long') },
    { label: 'Reference / UTR', value: payment.reference || '—', mono: true },
    { label: 'Recorded By', value: payment.recorded_by_name },
    { label: 'Recorded At (IST)', value: formatIndiaDateTime(payment.created_at) },
  );

  if (payment.notes) {
    rows.push({ label: 'Notes', value: payment.notes });
  }

  return {
    title: isReversal ? 'Audit Reversal Voucher' : 'Payment Receipt',
    badgeText: isReversal ? 'Audit Reversal' : 'Manual Receipt',
    isReversal,
    gymName: gym.name,
    gymSubline: `${gym.city} • ${formatPhoneDisplay(gym.phone, gym.phone_country_code)}`,
    receiptNumber: payment.receipt_number,
    dateLabel: formatIndiaDate(payment.payment_date),
    rows,
    totalLabel: isReversal ? 'Reversed Amount' : 'Amount Received',
    totalAmount: formatInrFromPaise(payment.amount_paise, { showDecimals: 'always' }),
    disclaimer:
      'Manual reception entry only — not payment gateway verified. Keep this receipt for desk reconciliation.',
  };
}

/**
 * Encodes a Baseline JPEG byte stream into a single-page A4 PDF 1.4 binary document.
 * Tracks exact UTF-8/binary byte offsets so xref entries stay valid in every viewer.
 */
export function buildSinglePagePdfFromJpeg(
  jpegBytes: Uint8Array,
  pixelWidth: number,
  pixelHeight: number,
): Uint8Array<ArrayBuffer> {
  if (jpegBytes.length === 0) {
    throw new Error('Cannot build PDF from an empty JPEG stream.');
  }
  const safeW = Math.max(1, Math.round(pixelWidth));
  const safeH = Math.max(1, Math.round(pixelHeight));

  // A4 dimensions in PDF user-space points (72 pt/in)
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginPt = 28;
  const maxDrawW = pageWidth - marginPt * 2;
  const maxDrawH = pageHeight - marginPt * 2;
  const scale = Math.min(maxDrawW / safeW, maxDrawH / safeH);
  const drawW = Number((safeW * scale).toFixed(2));
  const drawH = Number((safeH * scale).toFixed(2));
  const offsetX = Number(((pageWidth - drawW) / 2).toFixed(2));
  const offsetY = Number((pageHeight - marginPt - drawH).toFixed(2));

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushAscii = (text: string) => {
    pushBytes(encoder.encode(text));
  };

  pushAscii('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const objOffsets: number[] = [];

  objOffsets[1] = offset;
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  objOffsets[2] = offset;
  pushAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  objOffsets[3] = offset;
  pushAscii(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
  );

  objOffsets[4] = offset;
  pushAscii(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${safeW} /Height ${safeH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
  );
  pushBytes(jpegBytes);
  pushAscii('\nendstream\nendobj\n');

  const contentStream = `q\n${drawW} 0 0 ${drawH} ${offsetX} ${offsetY} cm\n/Im0 Do\nQ\n`;
  objOffsets[5] = offset;
  pushAscii(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`);

  const xrefStart = offset;
  pushAscii('xref\n0 6\n0000000000 65535 f \n');
  for (let id = 1; id <= 5; id += 1) {
    pushAscii(`${String(objOffsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushAscii(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const buffer = new ArrayBuffer(offset);
  const merged = new Uint8Array(buffer);
  let cursor = 0;
  for (const chunk of chunks) {
    merged.set(chunk, cursor);
    cursor += chunk.length;
  }
  return merged;
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Canvas export did not return a valid image data URL.');
  }
  const binaryStr = window.atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadBrandLogoBestEffort(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 500);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = '/images/fitsync-logo.png';
  });
}

/** Draws the receipt onto a crisp white high-DPI 2D canvas and returns it. */
export function renderReceiptToCanvas(
  data: ReceiptDocumentData,
  logoImg: HTMLImageElement | null = null,
): HTMLCanvasElement {
  const canvasWidth = 1120;
  const outerPad = 48;
  const cardX = outerPad;
  const cardW = canvasWidth - outerPad * 2;
  const innerX = cardX + 48;
  const innerRight = cardX + cardW - 48;
  const innerW = innerRight - innerX;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('2D canvas rendering is not supported in this browser.');
  }

  mCtx.font = '600 24px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const rowLayout = data.rows.map((row) => {
    const maxValW = Math.round(innerW * 0.58);
    const wrapped = wrapCanvasText(mCtx, row.value, maxValW);
    const height = Math.max(60, 26 + wrapped.length * 32);
    return { row, wrapped, height };
  });

  mCtx.font = '500 21px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const disclaimerLines = wrapCanvasText(mCtx, data.disclaimer, innerW - 48);
  const disclaimerHeight = 36 + disclaimerLines.length * 29;
  const rowsHeight = rowLayout.reduce((sum, item) => sum + item.height, 0);

  const headerHeight = 166;
  const totalBlockHeight = 92;
  const footerBrandHeight = 56;
  const cardHeight = 48 + headerHeight + rowsHeight + 36 + totalBlockHeight + 32 + disclaimerHeight + footerBrandHeight + 36;
  const canvasHeight = Math.max(980, outerPad * 2 + cardHeight);

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context could not be initialized.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Outer receipt border frame
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardHeight, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  let cursorY = outerPad + 54;

  // Title eyebrow + Optional FIT SYNC brand mark
  if (logoImg) {
    ctx.drawImage(logoImg, 40, 340, 944, 440, innerX, cursorY - 12, 92, 43);
  }
  ctx.fillStyle = '#1152d4';
  ctx.font = '700 20px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'start';
  ctx.fillText(data.title.toUpperCase(), logoImg ? innerX + 108 : innerX, cursorY);

  // Gym Name + Subline
  cursorY += 36;
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 38px "Bricolage Grotesque", "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const gymLines = wrapCanvasText(ctx, data.gymName, innerW * 0.56);
  ctx.fillText(gymLines[0], innerX, cursorY);

  ctx.fillStyle = '#475569';
  ctx.font = '500 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.gymSubline, innerX, cursorY + 48);

  // Right header: badge, receipt number, date
  const badgeY = outerPad + 44;
  ctx.font = '700 20px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const badgePadX = 18;
  const badgeW = Math.ceil(ctx.measureText(data.badgeText).width + badgePadX * 2);
  drawRoundedRect(ctx, innerRight - badgeW, badgeY, badgeW, 38, 19);
  ctx.fillStyle = data.isReversal ? '#fee2e2' : '#dcfce7';
  ctx.fill();
  ctx.fillStyle = data.isReversal ? '#dc2626' : '#047857';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.badgeText, innerRight - badgeW / 2, badgeY + 19);

  ctx.textAlign = 'end';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 26px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(data.receiptNumber, innerRight, badgeY + 52);

  ctx.fillStyle = '#475569';
  ctx.font = '500 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.dateLabel, innerRight, badgeY + 86);

  cursorY = outerPad + 48 + headerHeight - 16;

  // Dashed divider
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(innerX, cursorY);
  ctx.lineTo(innerRight, cursorY);
  ctx.stroke();
  ctx.restore();

  cursorY += 22;

  // Structured data rows
  for (const item of rowLayout) {
    ctx.textAlign = 'start';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = '500 23px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(item.row.label, innerX, cursorY + 12);

    ctx.textAlign = 'end';
    ctx.fillStyle = '#0f172a';
    ctx.font = item.row.mono
      ? '600 23px "JetBrains Mono", Consolas, monospace'
      : '600 24px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    item.wrapped.forEach((line, idx) => {
      ctx.fillText(line, innerRight, cursorY + 12 + idx * 32);
    });

    cursorY += item.height;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(innerX, cursorY - 2);
    ctx.lineTo(innerRight, cursorY - 2);
    ctx.stroke();
  }

  cursorY += 28;

  // Highlighted INR total bar
  drawRoundedRect(ctx, innerX, cursorY, innerW, totalBlockHeight, 14);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'start';
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 30px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.totalLabel, innerX + 28, cursorY + totalBlockHeight / 2);

  ctx.textAlign = 'end';
  ctx.font = '800 36px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.totalAmount, innerRight - 28, cursorY + totalBlockHeight / 2);

  cursorY += totalBlockHeight + 28;

  // Disclaimer banner
  drawRoundedRect(ctx, innerX, cursorY, innerW, disclaimerHeight, 14);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fcd34d';
  ctx.stroke();

  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#78350f';
  ctx.font = '500 21px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  disclaimerLines.forEach((line, idx) => {
    ctx.fillText(line, innerX + 24, cursorY + 18 + idx * 29);
  });

  cursorY += disclaimerHeight + 28;
  ctx.fillStyle = '#64748b';
  ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('FIT SYNC · GYM OS Desk Reconciliation Receipt', innerX, cursorY);

  return canvas;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

/** Generates a single-page receipt PDF in memory as bytes, filename, and base64 for email attachments. */
export async function generateReceiptPdfAttachment(
  payment: PaymentView,
  gym: GymTenant,
): Promise<{ pdfBytes: Uint8Array<ArrayBuffer>; filename: string; base64: string }> {
  const data = buildReceiptDocumentData(payment, gym);
  const logoImg = await loadBrandLogoBestEffort();
  const canvas = renderReceiptToCanvas(data, logoImg);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const jpegBytes = decodeDataUrlToBytes(jpegDataUrl);
  const pdfBytes = buildSinglePagePdfFromJpeg(jpegBytes, canvas.width, canvas.height);

  const safeCode = data.receiptNumber.replace(/[^a-zA-Z0-9_-]+/g, '-');
  const filename = `Receipt-${safeCode}.pdf`;
  return { pdfBytes, filename, base64: bytesToBase64(pdfBytes) };
}

/** Generates and triggers a clean browser file download for a valid single-page PDF receipt. */
export async function downloadReceiptPdf(payment: PaymentView, gym: GymTenant): Promise<string> {
  const { pdfBytes, filename } = await generateReceiptPdfAttachment(payment, gym);
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 10_000);

  return filename;
}

/**
 * Prints the receipt inside an isolated light-themed offscreen iframe so open <dialog>
 * top-layer promotion, backdrops, or dark-mode tokens cannot blank out print/PDF output.
 */
export function printReceiptInCleanFrame(payment: PaymentView, gym: GymTenant): boolean {
  if (typeof document === 'undefined') return false;
  const data = buildReceiptDocumentData(payment, gym);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.position = 'fixed';
  iframe.style.inset = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.opacity = '0';
  iframe.style.border = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.clearTimeout(fallbackTimer);
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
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
  doc.title = `${data.receiptNumber} — ${data.gymName}`;

  const style = doc.createElement('style');
  style.textContent = `
    @page { size: auto; margin: 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      color-scheme: only light;
      font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
    .sheet {
      max-width: 680px;
      margin: 0 auto;
      padding: 24px;
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      background: #ffffff;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 16px;
      margin-bottom: 14px;
      border-bottom: 1px dashed #94a3b8;
    }
    .eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #1152d4;
      margin-bottom: 4px;
    }
    .gym-name { font-size: 20px; font-weight: 800; color: #0f172a; }
    .gym-sub { font-size: 13px; color: #475569; margin-top: 2px; }
    .head-right { text-align: right; }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .badge-ok { background: #dcfce7; color: #047857; }
    .badge-rev { background: #fee2e2; color: #dc2626; }
    .rec-no { font-family: ui-monospace, Consolas, monospace; font-weight: 700; font-size: 14px; }
    .rec-date { font-size: 13px; color: #475569; }
    dl { margin: 0; display: grid; gap: 6px; }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 6px 0;
      border-bottom: 1px solid #f1f5f9;
      font-size: 14px;
    }
    dt { color: #475569; }
    dd { margin: 0; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .total {
      margin-top: 14px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 18px;
      font-weight: 800;
    }
    .disclaimer {
      margin-top: 14px;
      padding: 10px 12px;
      border-radius: 8px;
      background: #fef3c7;
      border: 1px solid #fcd34d;
      font-size: 12px;
      color: #78350f;
    }
  `;
  doc.head.appendChild(style);

  const sheet = doc.createElement('div');
  sheet.className = 'sheet';

  const head = doc.createElement('div');
  head.className = 'head';

  const headLeft = doc.createElement('div');
  const eyebrow = doc.createElement('div');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = data.title;
  const gymNameEl = doc.createElement('div');
  gymNameEl.className = 'gym-name';
  gymNameEl.textContent = data.gymName;
  const gymSubEl = doc.createElement('div');
  gymSubEl.className = 'gym-sub';
  gymSubEl.textContent = data.gymSubline;
  headLeft.append(eyebrow, gymNameEl, gymSubEl);

  const headRight = doc.createElement('div');
  headRight.className = 'head-right';
  const badge = doc.createElement('span');
  badge.className = `badge ${data.isReversal ? 'badge-rev' : 'badge-ok'}`;
  badge.textContent = data.badgeText;
  const recNo = doc.createElement('div');
  recNo.className = 'rec-no';
  recNo.textContent = data.receiptNumber;
  const recDate = doc.createElement('div');
  recDate.className = 'rec-date';
  recDate.textContent = data.dateLabel;
  headRight.append(badge, recNo, recDate);

  head.append(headLeft, headRight);

  const dl = doc.createElement('dl');
  for (const row of data.rows) {
    const rowEl = doc.createElement('div');
    rowEl.className = 'row';
    const dt = doc.createElement('dt');
    dt.textContent = row.label;
    const dd = doc.createElement('dd');
    if (row.mono) dd.className = 'mono';
    dd.textContent = row.value;
    rowEl.append(dt, dd);
    dl.appendChild(rowEl);
  }

  const totalEl = doc.createElement('div');
  totalEl.className = 'total';
  const totalLbl = doc.createElement('span');
  totalLbl.textContent = data.totalLabel;
  const totalAmt = doc.createElement('span');
  totalAmt.textContent = data.totalAmount;
  totalEl.append(totalLbl, totalAmt);

  const disclaimerEl = doc.createElement('div');
  disclaimerEl.className = 'disclaimer';
  disclaimerEl.textContent = data.disclaimer;

  sheet.append(head, dl, totalEl, disclaimerEl);
  doc.body.appendChild(sheet);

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
