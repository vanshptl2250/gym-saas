import type { GymTenant, PaymentView } from '../types/domain';
import { buildReceiptDocumentData } from './receiptPdf.ts';

export interface ReceiptEmailDraft {
  subject: string;
  textBody: string;
  htmlBody: string;
  mailtoUrl: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isValidEmailAddress(email: string): boolean {
  const clean = email.trim();
  return Boolean(clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean));
}

export function buildReceiptEmailDraft(
  payment: PaymentView,
  gym: GymTenant,
  recipientEmail: string,
): ReceiptEmailDraft {
  const data = buildReceiptDocumentData(payment, gym);
  const subject = `${data.title} ${data.receiptNumber} — ${data.gymName}`;

  const textLines = [
    `Hello ${payment.member_name},`,
    '',
    data.isReversal
      ? `An audit reversal voucher has been issued for your account at ${data.gymName}.`
      : `Thank you for your payment to ${data.gymName}. Here is your receipt summary:`,
    '',
    `Receipt Number: ${data.receiptNumber}`,
    `Date: ${data.dateLabel}`,
    ...data.rows.map((row) => `${row.label}: ${row.value}`),
    '',
    `${data.totalLabel}: ${data.totalAmount}`,
    '',
    data.disclaimer,
    '',
    `— ${data.gymName}`,
    data.gymSubline,
  ];
  const textBody = textLines.join('\n');

  const rowsHtml = data.rows
    .map(
      (row) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#475569;font-size:14px;">${escapeHtml(row.label)}</td>
          <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#0f172a;font-size:14px;font-weight:600;text-align:right;${row.mono ? 'font-family:ui-monospace,Consolas,monospace;' : ''}">${escapeHtml(row.value)}</td>
        </tr>`,
    )
    .join('');

  const htmlBody = `
  <div style="font-family:'Segoe UI',system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">
    <div style="border-bottom:1px dashed #94a3b8;padding-bottom:14px;margin-bottom:14px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1d4ed8;">${escapeHtml(data.title)}</div>
      <div style="font-size:20px;font-weight:800;margin-top:4px;">${escapeHtml(data.gymName)}</div>
      <div style="font-size:13px;color:#475569;margin-top:2px;">${escapeHtml(data.gymSubline)}</div>
    </div>
    <p style="font-size:14px;color:#334155;margin:0 0 12px;">
      Hello <strong>${escapeHtml(payment.member_name)}</strong>, ${data.isReversal ? 'an audit reversal voucher has been issued for your account.' : 'thank you for your payment. Here is your receipt:'}
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#475569;font-size:14px;">Receipt Number</td>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#0f172a;font-size:14px;font-weight:700;text-align:right;font-family:ui-monospace,Consolas,monospace;">${escapeHtml(data.receiptNumber)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#475569;font-size:14px;">Date</td>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;color:#0f172a;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(data.dateLabel)}</td>
      </tr>
      ${rowsHtml}
    </table>
    <div style="display:flex;justify-content:space-between;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:12px 14px;font-size:17px;font-weight:800;">
      <span>${escapeHtml(data.totalLabel)}</span>
      <span>${escapeHtml(data.totalAmount)}</span>
    </div>
    <p style="margin:14px 0 0;padding:10px 12px;border-radius:8px;background:#fef3c7;border:1px solid #fcd34d;font-size:12px;color:#78350f;">
      ${escapeHtml(data.disclaimer)}
    </p>
  </div>`.trim();

  const cleanRecipient = recipientEmail.trim();
  const mailtoUrl = `mailto:${encodeURIComponent(cleanRecipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;

  return {
    subject,
    textBody,
    htmlBody,
    mailtoUrl,
  };
}
