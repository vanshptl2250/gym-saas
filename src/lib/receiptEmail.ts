import type { GymTenant, PaymentView } from '../types/domain';
import { buildReceiptDocumentData } from './receiptPdf.ts';

export interface ReceiptEmailDraft {
  subject: string;
  textBody: string;
  htmlBody: string;
  mailtoUrl: string;
  gmailComposeUrl: string;
}

function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  return (
    `https://mail.google.com/mail/?view=cm&fs=1` +
    `&to=${encodeURIComponent(to)}` +
    `&su=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(body)}`
  );
}

export function openGmailCompose(gmailComposeUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const popup = window.open(gmailComposeUrl, '_blank', 'noopener,noreferrer');
  return Boolean(popup);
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
  receiptPdfUrl?: string | null,
): ReceiptEmailDraft {
  const data = buildReceiptDocumentData(payment, gym);
  const subject = `${data.title} ${data.receiptNumber} — ${data.gymName}`;
  const cleanPdfUrl = receiptPdfUrl?.trim() ?? '';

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
    ...(cleanPdfUrl
      ? ['', 'View / Download Receipt PDF:', cleanPdfUrl]
      : []),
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
          <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">${escapeHtml(row.label)}</td>
          <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:600;text-align:right;${row.mono ? 'font-family:ui-monospace,Consolas,monospace;' : ''}">${escapeHtml(row.value)}</td>
        </tr>`,
    )
    .join('');

  const htmlBody = `
  <div style="font-family:'Segoe UI',system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;color:#09090b;">
    <div style="border-bottom:1px dashed #d4d4d8;padding-bottom:14px;margin-bottom:14px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#09090b;">${escapeHtml(data.title)}</div>
      <div style="font-size:20px;font-weight:800;margin-top:4px;">${escapeHtml(data.gymName)}</div>
      <div style="font-size:13px;color:#52525b;margin-top:2px;">${escapeHtml(data.gymSubline)}</div>
    </div>
    <p style="font-size:14px;color:#3f3f46;margin:0 0 12px;">
      Hello <strong>${escapeHtml(payment.member_name)}</strong>, ${data.isReversal ? 'an audit reversal voucher has been issued for your account.' : 'thank you for your payment. Here is your receipt:'}
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Receipt Number</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:700;text-align:right;font-family:ui-monospace,Consolas,monospace;">${escapeHtml(data.receiptNumber)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Date</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(data.dateLabel)}</td>
      </tr>
      ${rowsHtml}
    </table>
    <div style="display:flex;justify-content:space-between;background:#f4f4f5;border:1px solid #d4d4d8;border-radius:10px;padding:12px 14px;font-size:17px;font-weight:800;">
      <span>${escapeHtml(data.totalLabel)}</span>
      <span>${escapeHtml(data.totalAmount)}</span>
    </div>
    ${
      cleanPdfUrl
        ? `<p style="margin:14px 0 0;text-align:center;">
      <a href="${escapeHtml(cleanPdfUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#09090b;color:#fafafa;text-decoration:none;font-size:13px;font-weight:700;">View / Download Receipt PDF</a>
    </p>`
        : ''
    }
    <p style="margin:14px 0 0;padding:10px 12px;border-radius:8px;background:#fef3c7;border:1px solid #fcd34d;font-size:12px;color:#78350f;">
      ${escapeHtml(data.disclaimer)}
    </p>
  </div>`.trim();

  const cleanRecipient = recipientEmail.trim();
  const mailtoUrl = `mailto:${encodeURIComponent(cleanRecipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;
  const gmailComposeUrl = buildGmailComposeUrl(cleanRecipient, subject, textBody);

  return {
    subject,
    textBody,
    htmlBody,
    mailtoUrl,
    gmailComposeUrl,
  };
}

export interface RenewalEmailInput {
  memberName: string;
  memberEmail: string;
  gymName: string;
  gymCity: string;
  gymPhone: string;
  planName: string;
  startDateLabel: string;
  endDateLabel: string;
  isRenewal: boolean;
  paidAmountLabel?: string;
}

export function buildRenewalEmailDraft(input: RenewalEmailInput): ReceiptEmailDraft {
  const actionLabel = input.isRenewal ? 'Membership Renewed' : 'Membership Activated';
  const subject = `${actionLabel} — ${input.planName} | ${input.gymName}`;

  const textLines = [
    `Hello ${input.memberName},`,
    '',
    input.isRenewal
      ? `Your membership at ${input.gymName} has been renewed! Here are your updated plan details:`
      : `Welcome to ${input.gymName}! Your membership is now active. Here are your plan details:`,
    '',
    `Plan: ${input.planName}`,
    `Start Date: ${input.startDateLabel}`,
    `Valid Until: ${input.endDateLabel}`,
    ...(input.paidAmountLabel ? [`Amount Recorded: ${input.paidAmountLabel}`] : []),
    '',
    `Thank you for training with us!`,
    '',
    `— ${input.gymName}`,
    `${input.gymCity} • ${input.gymPhone}`,
  ];
  const textBody = textLines.join('\n');

  const paidRow = input.paidAmountLabel
    ? `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Amount Recorded</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:700;text-align:right;">${escapeHtml(input.paidAmountLabel)}</td>
      </tr>`
    : '';

  const htmlBody = `
  <div style="font-family:'Segoe UI',system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;color:#09090b;">
    <div style="border-bottom:1px dashed #d4d4d8;padding-bottom:14px;margin-bottom:14px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#09090b;">${escapeHtml(actionLabel)}</div>
      <div style="font-size:20px;font-weight:800;margin-top:4px;">${escapeHtml(input.gymName)}</div>
      <div style="font-size:13px;color:#52525b;margin-top:2px;">${escapeHtml(input.gymCity)} • ${escapeHtml(input.gymPhone)}</div>
    </div>
    <p style="font-size:14px;color:#3f3f46;margin:0 0 12px;">
      Hello <strong>${escapeHtml(input.memberName)}</strong>, ${
        input.isRenewal
          ? 'your membership has been renewed. Here are your updated plan details:'
          : 'your membership is now active. Here are your plan details:'
      }
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Plan</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:700;text-align:right;">${escapeHtml(input.planName)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Start Date</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(input.startDateLabel)}</td>
      </tr>
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#52525b;font-size:14px;">Valid Until</td>
        <td style="padding:8px 0;border-bottom:1px solid #e4e4e7;color:#09090b;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(input.endDateLabel)}</td>
      </tr>
      ${paidRow}
    </table>
    <p style="margin:12px 0 0;font-size:13px;color:#52525b;">
      Thank you for training with <strong>${escapeHtml(input.gymName)}</strong>!
    </p>
  </div>`.trim();

  const cleanRecipient = input.memberEmail.trim();
  const mailtoUrl = `mailto:${encodeURIComponent(cleanRecipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textBody)}`;
  const gmailComposeUrl = buildGmailComposeUrl(cleanRecipient, subject, textBody);

  return {
    subject,
    textBody,
    htmlBody,
    mailtoUrl,
    gmailComposeUrl,
  };
}
