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
  gymLogoUrl?: string | null;
  receiptNumber: string;
  dateLabel: string;
  memberName: string;
  memberCode: string;
  memberPhone?: string;
  memberEmail?: string;
  planName: string;
  paymentMode: string;
  reference: string;
  recordedBy: string;
  recordedAt: string;
  notes?: string;
  rows: ReceiptRowData[];
  totalLabel: string;
  totalAmount: string;
  disclaimer: string;
}

/** Builds structured, UI-aligned invoice/receipt fields shared across PDF, print HTML, and preview views. */
export function buildReceiptDocumentData(payment: PaymentView, gym: GymTenant): ReceiptDocumentData {
  const isReversal = payment.entry_type === 'reversal';
  const memberPhone = payment.member_phone
    ? formatPhoneDisplay(payment.member_phone, payment.member_phone_country_code)
    : undefined;
  const memberEmail = payment.member_email?.trim() || undefined;
  const planName = payment.plan_name ?? 'General account payment';
  const paymentMode = formatPaymentMethod(payment.method, 'long');
  const reference = payment.reference || '—';
  const recordedAt = formatIndiaDateTime(payment.created_at);
  const notes = payment.notes?.trim() || undefined;

  const rows: ReceiptRowData[] = [
    { label: 'Member', value: `${payment.member_name} (${payment.member_code})` },
  ];

  if (memberPhone) {
    rows.push({
      label: 'Mobile',
      value: memberPhone,
    });
  }

  if (memberEmail) {
    rows.push({
      label: 'Email',
      value: memberEmail,
    });
  }

  rows.push(
    { label: 'Membership Plan', value: planName },
    { label: 'Payment Mode', value: paymentMode },
    { label: 'Reference / UTR', value: reference, mono: true },
    { label: 'Recorded By', value: payment.recorded_by_name },
    { label: 'Recorded At (IST)', value: recordedAt },
  );

  if (notes) {
    rows.push({ label: 'Notes', value: notes });
  }

  return {
    title: isReversal ? 'Audit Reversal Voucher' : 'Payment Receipt',
    badgeText: isReversal ? 'Audit Reversal' : 'Manual Receipt',
    isReversal,
    gymName: gym.name,
    gymSubline: `${gym.city} • ${formatPhoneDisplay(gym.phone, gym.phone_country_code)}`,
    gymLogoUrl: gym.logo_url ?? null,
    receiptNumber: payment.receipt_number,
    dateLabel: formatIndiaDate(payment.payment_date),
    memberName: payment.member_name,
    memberCode: payment.member_code,
    memberPhone,
    memberEmail,
    planName,
    paymentMode,
    reference,
    recordedBy: payment.recorded_by_name,
    recordedAt,
    notes,
    rows,
    totalLabel: isReversal ? 'Reversed Amount' : 'Amount Received',
    totalAmount: formatInrFromPaise(payment.amount_paise, { showDecimals: 'always' }),
    disclaimer:
      'Manual reception entry only — not payment gateway verified. Keep this invoice for desk reconciliation.',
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

function loadSingleImage(src: string, crossOrigin: boolean, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = 'anonymous';
    }
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

async function loadBrandLogoBestEffort(
  customLogoUrl?: string | null,
): Promise<{ img: HTMLImageElement; isCustom: boolean } | null> {
  if (customLogoUrl) {
    const customImg = await loadSingleImage(customLogoUrl, true, 3000);
    if (customImg) {
      return { img: customImg, isCustom: true };
    }
  }
  const fallbackSrc =
    typeof window !== 'undefined'
      ? `${window.location.origin}/images/fitsync-logo.png`
      : '/images/fitsync-logo.png';
  const fallbackImg = await loadSingleImage(fallbackSrc, false, 2000);
  return fallbackImg ? { img: fallbackImg, isCustom: false } : null;
}

/** Draws a crisp A4 structured HTML-style table invoice onto a high-DPI 2D canvas. */
export function renderReceiptToCanvas(
  data: ReceiptDocumentData,
  logoImg: HTMLImageElement | null = null,
  isCustomLogo = false,
): HTMLCanvasElement {
  // Exact A4 proportions at ~150 DPI for crisp, sharp PDF rendering
  const canvasWidth = 1240;
  const canvasHeight = 1754;
  const padX = 72;
  const padTop = 64;
  const contentW = canvasWidth - padX * 2;
  const rightX = padX + contentW;

  const accentHex = data.isReversal ? '#dc2626' : '#09090b';
  const accentSoftHex = data.isReversal ? '#fef2f2' : '#f4f4f5';
  const badgeBg = data.isReversal ? '#fee2e2' : '#dcfce7';
  const badgeInk = data.isReversal ? '#b91c1c' : '#047857';

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context could not be initialized.');
  }

  // Page background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Outer A4 invoice frame border
  ctx.strokeStyle = '#d4d4d8';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, canvasWidth - 56, canvasHeight - 56);

  // Top color stripe
  ctx.fillStyle = accentHex;
  ctx.fillRect(28, 28, canvasWidth - 56, 12);

  let y = padTop + 26;

  // Header Left: Brand logo (custom Pro/Enterprise logo or full monochrome FitSync logo) + Gym Name + Subline
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const maxW = isCustomLogo ? 148 : 136;
    const maxH = isCustomLogo ? 60 : 56;
    const scale = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
    const drawW = Math.max(1, Math.round(logoImg.naturalWidth * scale));
    const drawH = Math.max(1, Math.round(logoImg.naturalHeight * scale));
    if (isCustomLogo) {
      ctx.drawImage(logoImg, padX, y, drawW, drawH);
    } else {
      ctx.save();
      ctx.filter = 'brightness(0)';
      ctx.drawImage(logoImg, padX, y, drawW, drawH);
      ctx.restore();
    }
    y += drawH + 14;
  }
  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#09090b';
  ctx.font = '800 38px "Bricolage Grotesque", "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const gymLines = wrapCanvasText(ctx, data.gymName, contentW * 0.56);
  ctx.fillText(gymLines[0], padX, y);
  const gymSubY = y + 48;
  ctx.fillStyle = '#52525b';
  ctx.font = '500 21px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.gymSubline, padX, gymSubY);

  // Header Right: Eyebrow title + Badge + Invoice # + Date
  const headerTopY = padTop + 26;
  ctx.textAlign = 'end';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accentHex;
  ctx.font = '800 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.title.toUpperCase(), rightX, headerTopY);

  ctx.font = '700 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const badgePadX = 18;
  const badgeW = Math.ceil(ctx.measureText(data.badgeText.toUpperCase()).width + badgePadX * 2);
  const badgeY = headerTopY + 32;
  drawRoundedRect(ctx, rightX - badgeW, badgeY, badgeW, 34, 17);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.fillStyle = badgeInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.badgeText.toUpperCase(), rightX - badgeW / 2, badgeY + 17);

  ctx.textAlign = 'end';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#09090b';
  ctx.font = '700 28px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(data.receiptNumber, rightX, badgeY + 48);

  ctx.fillStyle = '#52525b';
  ctx.font = '500 21px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`Date: ${data.dateLabel}`, rightX, badgeY + 86);

  // Horizontal rule below header
  y = Math.max(gymSubY + 52, badgeY + 132);
  ctx.strokeStyle = '#d4d4d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(rightX, y);
  ctx.stroke();

  y += 38;

  // Two-column structured metadata grid (Bill To | Payment Details)
  const colGap = 28;
  const colW = Math.floor((contentW - colGap) / 2);
  const leftBoxX = padX;
  const rightBoxX = padX + colW + colGap;

  const billToLines: Array<{ label: string; value: string }> = [
    { label: 'Member ID', value: data.memberCode },
    ...(data.memberPhone ? [{ label: 'Phone', value: data.memberPhone }] : []),
    ...(data.memberEmail ? [{ label: 'Email', value: data.memberEmail }] : []),
  ];
  const metaLines: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Payment Mode', value: data.paymentMode },
    { label: 'Reference / UTR', value: data.reference, mono: true },
    { label: 'Recorded By', value: data.recordedBy },
    { label: 'Recorded (IST)', value: data.recordedAt },
  ];

  const boxH = Math.max(
    182,
    88 + Math.max(billToLines.length + 1, metaLines.length) * 34,
  );

  // Left card: BILL TO
  drawRoundedRect(ctx, leftBoxX, y, colW, boxH, 12);
  ctx.fillStyle = '#f4f4f5';
  ctx.fill();
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accentHex;
  ctx.font = '800 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('BILL TO', leftBoxX + 24, y + 22);

  ctx.fillStyle = '#09090b';
  ctx.font = '800 24px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const nameLines = wrapCanvasText(ctx, data.memberName, colW - 48);
  ctx.fillText(nameLines[0], leftBoxX + 24, y + 50);

  let bY = y + 90;
  for (const item of billToLines) {
    ctx.fillStyle = '#71717a';
    ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`${item.label}:`, leftBoxX + 24, bY);
    ctx.fillStyle = '#09090b';
    ctx.font = '600 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    const valLines = wrapCanvasText(ctx, item.value, colW - 150);
    ctx.fillText(valLines[0], leftBoxX + 128, bY);
    bY += 32;
  }

  // Right card: PAYMENT DETAILS
  drawRoundedRect(ctx, rightBoxX, y, colW, boxH, 12);
  ctx.fillStyle = '#f4f4f5';
  ctx.fill();
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accentHex;
  ctx.font = '800 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('PAYMENT DETAILS', rightBoxX + 24, y + 22);

  let mY = y + 54;
  for (const item of metaLines) {
    ctx.textAlign = 'start';
    ctx.fillStyle = '#71717a';
    ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.fillText(item.label, rightBoxX + 24, mY);
    ctx.textAlign = 'end';
    ctx.fillStyle = '#09090b';
    ctx.font = item.mono
      ? '700 17px "JetBrains Mono", Consolas, monospace'
      : '600 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    const valLines = wrapCanvasText(ctx, item.value, colW - 185);
    ctx.fillText(valLines[0], rightBoxX + colW - 24, mY);
    mY += 34;
  }

  y += boxH + 46;

  // Structured Itemized Invoice Table
  const cIdxX = padX;
  const cIdxW = 74;
  const cDescX = cIdxX + cIdxW;
  const cDescW = contentW - cIdxW - 210 - 230;
  const cModeX = cDescX + cDescW;
  const cModeW = 210;
  const cAmtX = cModeX + cModeW;
  const cAmtW = 230;

  const tableHeaderH = 56;
  ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const descLines = wrapCanvasText(ctx, data.planName, cDescW - 36);
  ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const noteLines = data.notes ? wrapCanvasText(ctx, `Note: ${data.notes}`, cDescW - 36) : [];
  const itemRowH = Math.max(96, 40 + descLines.length * 30 + (noteLines.length ? 10 + noteLines.length * 25 : 0));

  // Table Header Bar
  ctx.fillStyle = '#09090b';
  ctx.fillRect(padX, y, contentW, tableHeaderH);

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('#', cIdxX + cIdxW / 2, y + tableHeaderH / 2);
  ctx.textAlign = 'start';
  ctx.fillText('DESCRIPTION', cDescX + 18, y + tableHeaderH / 2);
  ctx.fillText('MODE', cModeX + 16, y + tableHeaderH / 2);
  ctx.textAlign = 'end';
  ctx.fillText('AMOUNT (INR)', cAmtX + cAmtW - 22, y + tableHeaderH / 2);

  // Item Row
  const rowTopY = y + tableHeaderH;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(padX, rowTopY, contentW, itemRowH);

  // Table Border + Internal Vertical Dividers
  ctx.strokeStyle = '#d4d4d8';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, y, contentW, tableHeaderH + itemRowH);

  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 1.5;
  for (const vx of [cDescX, cModeX, cAmtX]) {
    ctx.beginPath();
    ctx.moveTo(vx, rowTopY);
    ctx.lineTo(vx, rowTopY + itemRowH);
    ctx.stroke();
  }

  // Row Content
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#52525b';
  ctx.font = '600 21px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('1', cIdxX + cIdxW / 2, rowTopY + 26);

  ctx.textAlign = 'start';
  ctx.fillStyle = '#09090b';
  ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  descLines.forEach((line, idx) => {
    ctx.fillText(line, cDescX + 18, rowTopY + 24 + idx * 30);
  });

  if (noteLines.length > 0) {
    const noteStartY = rowTopY + 32 + descLines.length * 30;
    ctx.fillStyle = '#71717a';
    ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, cDescX + 18, noteStartY + idx * 25);
    });
  }

  ctx.fillStyle = '#3f3f46';
  ctx.font = '600 20px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const modeLines = wrapCanvasText(ctx, data.paymentMode, cModeW - 28);
  ctx.fillText(modeLines[0], cModeX + 16, rowTopY + 26);

  ctx.textAlign = 'end';
  ctx.fillStyle = '#09090b';
  ctx.font = '700 23px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(data.totalAmount, cAmtX + cAmtW - 22, rowTopY + 26);

  y = rowTopY + itemRowH + 38;

  // Right-aligned Totals Box
  const totalsW = 460;
  const totalsX = rightX - totalsW;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'start';
  ctx.fillStyle = '#52525b';
  ctx.font = '500 20px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('Subtotal', totalsX + 20, y + 22);
  ctx.textAlign = 'end';
  ctx.fillStyle = '#09090b';
  ctx.font = '600 20px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(data.totalAmount, rightX - 20, y + 22);

  y += 50;

  ctx.fillStyle = accentSoftHex;
  ctx.fillRect(totalsX, y, totalsW, 74);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(totalsX, y);
  ctx.lineTo(rightX, y);
  ctx.stroke();

  ctx.strokeStyle = '#d4d4d8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(totalsX, y, totalsW, 74);

  ctx.textAlign = 'start';
  ctx.fillStyle = '#09090b';
  ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(data.totalLabel, totalsX + 20, y + 37);

  ctx.textAlign = 'end';
  ctx.fillStyle = accentHex;
  ctx.font = '800 28px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(data.totalAmount, rightX - 20, y + 37);

  // Bottom anchored section: Disclaimer left + Signature right
  ctx.font = '500 18px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const disclaimerW = contentW - 360;
  const disclaimerLines = wrapCanvasText(ctx, data.disclaimer, disclaimerW - 44);
  const disclaimerH = Math.max(92, 36 + disclaimerLines.length * 26);
  const footerBlockY = canvasHeight - 230;

  drawRoundedRect(ctx, padX, footerBlockY, disclaimerW, disclaimerH, 10);
  ctx.fillStyle = '#fefce8';
  ctx.fill();
  ctx.strokeStyle = '#fcd34d';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#78350f';
  ctx.font = '600 17px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  disclaimerLines.forEach((line, idx) => {
    ctx.fillText(line, padX + 22, footerBlockY + 20 + idx * 26);
  });

  // Signature block on right
  const sigW = 280;
  const sigX = rightX - sigW;
  const sigLineY = footerBlockY + 54;
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sigX, sigLineY);
  ctx.lineTo(rightX, sigLineY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#3f3f46';
  ctx.font = '700 17px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('Authorized Signature', sigX + sigW / 2, sigLineY + 12);
  ctx.fillStyle = '#71717a';
  ctx.font = '500 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('FIT SYNC · GYM OS Desk', sigX + sigW / 2, sigLineY + 36);

  // Micro footer line
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, canvasHeight - 96);
  ctx.lineTo(rightX, canvasHeight - 96);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#71717a';
  ctx.font = '500 17px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    `Computer-generated invoice • ${data.gymName} • ${data.receiptNumber}`,
    canvasWidth / 2,
    canvasHeight - 64,
  );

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
  const logoResult = await loadBrandLogoBestEffort(data.gymLogoUrl);
  const canvas = renderReceiptToCanvas(data, logoResult?.img ?? null, logoResult?.isCustom ?? false);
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
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #09090b;
      color-scheme: only light;
      font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      border: 1px solid #d4d4d8;
      border-top: 6px solid ${data.isReversal ? '#dc2626' : '#09090b'};
      background: #ffffff;
      padding: 28px 32px;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      padding-bottom: 18px;
      margin-bottom: 20px;
      border-bottom: 1px solid #d4d4d8;
    }
    .eyebrow {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: ${data.isReversal ? '#dc2626' : '#09090b'};
      margin-bottom: 6px;
    }
    .head-brand { display: flex; align-items: center; gap: 14px; }
    .head-logo { max-width: 72px; max-height: 52px; object-fit: contain; border-radius: 8px; flex-shrink: 0; }
    .head-logo[src*="fitsync-logo.png"] { filter: brightness(0); }
    .gym-name { font-size: 22px; font-weight: 800; color: #09090b; }
    .gym-sub { font-size: 13px; color: #52525b; margin-top: 4px; }
    .head-right { text-align: right; }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 6px;
    }
    .badge-ok { background: #dcfce7; color: #047857; }
    .badge-rev { background: #fee2e2; color: #b91c1c; }
    .rec-no { font-family: ui-monospace, Consolas, monospace; font-weight: 700; font-size: 16px; }
    .rec-date { font-size: 13px; color: #52525b; margin-top: 2px; }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 22px;
    }
    .meta-box {
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 14px 16px;
    }
    .meta-heading {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: ${data.isReversal ? '#dc2626' : '#09090b'};
      margin-bottom: 8px;
    }
    .member-name { font-size: 15px; font-weight: 800; margin-bottom: 6px; }
    .meta-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      font-size: 12px;
      padding: 2px 0;
    }
    .meta-label { color: #71717a; }
    .meta-val { color: #09090b; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    table.items {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #d4d4d8;
      margin-bottom: 18px;
    }
    table.items thead th {
      background: #09090b;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 10px 12px;
      text-align: left;
    }
    table.items thead th.num,
    table.items tbody td.num { text-align: right; }
    table.items thead th.idx,
    table.items tbody td.idx { text-align: center; width: 44px; }
    table.items tbody td {
      padding: 14px 12px;
      border-top: 1px solid #d4d4d8;
      border-left: 1px solid #e4e4e7;
      font-size: 13px;
      vertical-align: top;
    }
    table.items tbody td:first-child { border-left: 0; }
    .item-title { font-weight: 700; color: #09090b; }
    .item-note { font-size: 12px; color: #71717a; margin-top: 4px; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 32px; }
    table.totals { width: 280px; border-collapse: collapse; }
    table.totals td { padding: 8px 12px; font-size: 13px; }
    table.totals td:last-child { text-align: right; font-family: ui-monospace, Consolas, monospace; font-weight: 600; }
    table.totals tr.grand td {
      background: ${data.isReversal ? '#fef2f2' : '#f4f4f5'};
      border-top: 2px solid ${data.isReversal ? '#dc2626' : '#09090b'};
      border-bottom: 1px solid #d4d4d8;
      font-weight: 800;
      font-size: 15px;
      padding: 11px 12px;
    }
    table.totals tr.grand td:last-child { color: ${data.isReversal ? '#dc2626' : '#09090b'}; }
    .foot-grid {
      display: grid;
      grid-template-columns: 1fr 200px;
      gap: 24px;
      align-items: end;
      margin-top: 28px;
    }
    .disclaimer {
      padding: 10px 12px;
      border-radius: 6px;
      background: #fefce8;
      border: 1px solid #fcd34d;
      font-size: 11px;
      color: #78350f;
      line-height: 1.45;
    }
    .sig-box { text-align: center; padding-top: 32px; }
    .sig-line { border-top: 1px solid #52525b; padding-top: 6px; font-size: 11px; font-weight: 700; color: #3f3f46; }
    .sig-sub { font-size: 10px; color: #71717a; margin-top: 2px; }
    .micro-foot {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid #e4e4e7;
      text-align: center;
      font-size: 10px;
      color: #71717a;
    }
  `;
  doc.head.appendChild(style);

  const sheet = doc.createElement('div');
  sheet.className = 'sheet';

  const head = doc.createElement('div');
  head.className = 'head';

  const headLeft = doc.createElement('div');
  headLeft.className = 'head-brand';
  const defaultLogoUrl = `${window.location.origin}/images/fitsync-logo.png`;
  const logoSrc = data.gymLogoUrl || defaultLogoUrl;
  const logoEl = doc.createElement('img');
  logoEl.className = 'head-logo';
  logoEl.alt = `${data.gymName} logo`;
  if (/^https?:\/\//i.test(logoSrc) && !logoSrc.startsWith(window.location.origin)) {
    logoEl.crossOrigin = 'anonymous';
  }
  logoEl.addEventListener(
    'error',
    () => {
      if (logoEl.getAttribute('src') !== defaultLogoUrl) {
        logoEl.removeAttribute('crossorigin');
        logoEl.src = defaultLogoUrl;
      }
    },
    { once: true },
  );
  logoEl.src = logoSrc;
  headLeft.appendChild(logoEl);
  const logoToWait: HTMLImageElement | null = logoEl.complete ? null : logoEl;
  const headBrandText = doc.createElement('div');
  const gymNameEl = doc.createElement('div');
  gymNameEl.className = 'gym-name';
  gymNameEl.textContent = data.gymName;
  const gymSubEl = doc.createElement('div');
  gymSubEl.className = 'gym-sub';
  gymSubEl.textContent = data.gymSubline;
  headBrandText.append(gymNameEl, gymSubEl);
  headLeft.appendChild(headBrandText);

  const headRight = doc.createElement('div');
  headRight.className = 'head-right';
  const eyebrow = doc.createElement('div');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = data.title;
  const badge = doc.createElement('span');
  badge.className = `badge ${data.isReversal ? 'badge-rev' : 'badge-ok'}`;
  badge.textContent = data.badgeText;
  const recNo = doc.createElement('div');
  recNo.className = 'rec-no';
  recNo.textContent = data.receiptNumber;
  const recDate = doc.createElement('div');
  recDate.className = 'rec-date';
  recDate.textContent = `Date: ${data.dateLabel}`;
  headRight.append(eyebrow, badge, recNo, recDate);
  head.append(headLeft, headRight);

  const makeMetaRow = (label: string, value: string, mono = false) => {
    const row = doc.createElement('div');
    row.className = 'meta-row';
    const lbl = doc.createElement('span');
    lbl.className = 'meta-label';
    lbl.textContent = label;
    const val = doc.createElement('span');
    val.className = mono ? 'meta-val mono' : 'meta-val';
    val.textContent = value;
    row.append(lbl, val);
    return row;
  };

  const metaGrid = doc.createElement('div');
  metaGrid.className = 'meta-grid';

  const billBox = doc.createElement('div');
  billBox.className = 'meta-box';
  const billHeading = doc.createElement('div');
  billHeading.className = 'meta-heading';
  billHeading.textContent = 'Bill To';
  const memberNameEl = doc.createElement('div');
  memberNameEl.className = 'member-name';
  memberNameEl.textContent = data.memberName;
  billBox.append(billHeading, memberNameEl, makeMetaRow('Member ID', data.memberCode));
  if (data.memberPhone) billBox.appendChild(makeMetaRow('Phone', data.memberPhone));
  if (data.memberEmail) billBox.appendChild(makeMetaRow('Email', data.memberEmail));

  const payBox = doc.createElement('div');
  payBox.className = 'meta-box';
  const payHeading = doc.createElement('div');
  payHeading.className = 'meta-heading';
  payHeading.textContent = 'Payment Details';
  payBox.append(
    payHeading,
    makeMetaRow('Payment Mode', data.paymentMode),
    makeMetaRow('Reference / UTR', data.reference, true),
    makeMetaRow('Recorded By', data.recordedBy),
    makeMetaRow('Recorded (IST)', data.recordedAt),
  );
  metaGrid.append(billBox, payBox);

  const table = doc.createElement('table');
  table.className = 'items';
  const thead = doc.createElement('thead');
  const htr = doc.createElement('tr');
  for (const [text, cls] of [
    ['#', 'idx'],
    ['Description', ''],
    ['Mode', ''],
    ['Amount (INR)', 'num'],
  ]) {
    const th = doc.createElement('th');
    if (cls) th.className = cls;
    th.textContent = text;
    htr.appendChild(th);
  }
  thead.appendChild(htr);

  const tbody = doc.createElement('tbody');
  const btr = doc.createElement('tr');
  const tdIdx = doc.createElement('td');
  tdIdx.className = 'idx';
  tdIdx.textContent = '1';
  const tdDesc = doc.createElement('td');
  const itemTitle = doc.createElement('div');
  itemTitle.className = 'item-title';
  itemTitle.textContent = data.planName;
  tdDesc.appendChild(itemTitle);
  if (data.notes) {
    const itemNote = doc.createElement('div');
    itemNote.className = 'item-note';
    itemNote.textContent = `Note: ${data.notes}`;
    tdDesc.appendChild(itemNote);
  }
  const tdMode = doc.createElement('td');
  tdMode.textContent = data.paymentMode;
  const tdAmt = doc.createElement('td');
  tdAmt.className = 'num mono';
  tdAmt.textContent = data.totalAmount;
  btr.append(tdIdx, tdDesc, tdMode, tdAmt);
  tbody.appendChild(btr);
  table.append(thead, tbody);

  const totalsWrap = doc.createElement('div');
  totalsWrap.className = 'totals-wrap';
  const totalsTable = doc.createElement('table');
  totalsTable.className = 'totals';
  const subTr = doc.createElement('tr');
  const subL = doc.createElement('td');
  subL.textContent = 'Subtotal';
  const subV = doc.createElement('td');
  subV.textContent = data.totalAmount;
  subTr.append(subL, subV);
  const grandTr = doc.createElement('tr');
  grandTr.className = 'grand';
  const grandL = doc.createElement('td');
  grandL.textContent = data.totalLabel;
  const grandV = doc.createElement('td');
  grandV.textContent = data.totalAmount;
  grandTr.append(grandL, grandV);
  totalsTable.append(subTr, grandTr);
  totalsWrap.appendChild(totalsTable);

  const footGrid = doc.createElement('div');
  footGrid.className = 'foot-grid';
  const disclaimerEl = doc.createElement('div');
  disclaimerEl.className = 'disclaimer';
  disclaimerEl.textContent = data.disclaimer;
  const sigBox = doc.createElement('div');
  sigBox.className = 'sig-box';
  const sigLine = doc.createElement('div');
  sigLine.className = 'sig-line';
  sigLine.textContent = 'Authorized Signature';
  const sigSub = doc.createElement('div');
  sigSub.className = 'sig-sub';
  sigSub.textContent = 'FIT SYNC · GYM OS Desk';
  sigBox.append(sigLine, sigSub);
  footGrid.append(disclaimerEl, sigBox);

  const microFoot = doc.createElement('div');
  microFoot.className = 'micro-foot';
  microFoot.textContent = `Computer-generated invoice • ${data.gymName} • ${data.receiptNumber}`;

  sheet.append(head, metaGrid, table, totalsWrap, footGrid, microFoot);
  doc.body.appendChild(sheet);

  win.addEventListener('afterprint', cleanup, { once: true });
  const triggerPrint = () => {
    try {
      win.focus();
      win.print();
    } catch {
      cleanup();
    }
  };
  if (logoToWait) {
    let printed = false;
    const once = () => {
      if (printed) return;
      printed = true;
      window.clearTimeout(waitTimer);
      triggerPrint();
    };
    const waitTimer = window.setTimeout(once, 2500);
    logoToWait.addEventListener('load', once, { once: true });
    logoToWait.addEventListener('error', () => {
      if (logoToWait.getAttribute('src') === defaultLogoUrl) {
        once();
      }
    });
    return true;
  }
  try {
    win.focus();
    win.print();
    return true;
  } catch {
    cleanup();
    return false;
  }
}
