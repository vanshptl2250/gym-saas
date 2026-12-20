import { useEffect, useState, type FormEvent } from 'react';
import {
  buildReceiptEmailDraft,
  isValidEmailAddress,
} from '../lib/receiptEmail';
import {
  buildReceiptDocumentData,
  downloadReceiptPdf,
  generateReceiptPdfAttachment,
  printReceiptInCleanFrame,
} from '../lib/receiptPdf';
import { getSupabaseClient } from '../services/supabaseClient';
import type { GymTenant, PaymentView } from '../types/domain';
import { IconDownload, IconPrinter } from './Icons';
import { ModalDialog } from './ModalDialog';

interface ReceiptDialogProps {
  payment: PaymentView | null;
  gym: GymTenant;
  onClose: () => void;
}

export function ReceiptDialog({ payment, gym, onClose }: ReceiptDialogProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
    gmailUrl?: string;
  } | null>(null);

  useEffect(() => {
    setPdfError(null);
    setEmailPanelOpen(false);
    setRecipientEmail(payment?.member_email ?? '');
    setSendingEmail(false);
    setEmailStatus(null);
  }, [payment?.id, payment?.member_email]);

  const docData = payment ? buildReceiptDocumentData(payment, gym) : null;

  async function handleDownloadPdf() {
    if (!payment) return;
    setPdfError(null);
    setDownloadingPdf(true);
    try {
      await downloadReceiptPdf(payment, gym);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate PDF receipt right now.');
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handlePrintReceipt() {
    if (!payment) return;
    setPdfError(null);
    const printedInFrame = printReceiptInCleanFrame(payment, gym);
    if (!printedInFrame) {
      window.print();
    }
  }

  async function handleSendEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payment || sendingEmail) return;
    const cleanEmail = recipientEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      setEmailStatus({ tone: 'error', text: 'Enter a valid member email address.' });
      return;
    }

    setSendingEmail(true);
    setEmailStatus(null);
    const draft = buildReceiptEmailDraft(payment, gym, cleanEmail);

    try {
      const sb = getSupabaseClient();
      if (!sb) {
        setEmailStatus({
          tone: 'error',
          text: 'Direct email sending requires the Supabase backend connection.',
        });
        return;
      }

      // Attach the actual generated PDF invoice to the direct server email.
      const attachment = await generateReceiptPdfAttachment(payment, gym).catch(() => null);
      const { data, error } = await sb.functions.invoke('send-receipt-email', {
        body: {
          to: cleanEmail,
          subject: draft.subject,
          html: draft.htmlBody,
          text: draft.textBody,
          gymName: gym.name,
          pdfBase64: attachment?.base64,
          pdfFilename: attachment?.filename,
        },
      });

      if (!error && data?.sent) {
        setEmailStatus({
          tone: 'success',
          text: attachment
            ? `Invoice PDF (${attachment.filename}) emailed directly to ${cleanEmail}.`
            : `Receipt ${payment.receipt_number} emailed directly to ${cleanEmail}.`,
        });
        return;
      }

      // Extract detailed server message when Edge Function returned HTTP 4xx/5xx JSON
      let detail = 'Direct email sending is not configured yet.';
      const maybeCtx = (error as { context?: Response } | null)?.context;
      if (maybeCtx && typeof maybeCtx.json === 'function') {
        const body = (await maybeCtx.json().catch(() => null)) as { error?: string } | null;
        if (body?.error) detail = body.error;
      } else if (error?.message) {
        detail = error.message;
      }

      setEmailStatus({
        tone: 'error',
        text: `${detail}`,
        gmailUrl: draft.gmailComposeUrl,
      });
    } catch (err) {
      setEmailStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to send invoice email right now.',
        gmailUrl: draft.gmailComposeUrl,
      });
    } finally {
      setSendingEmail(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(payment)}
      title={docData?.title ?? 'Payment Receipt'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!payment}
            onClick={() => {
              setEmailPanelOpen((prev) => !prev);
              setEmailStatus(null);
            }}
          >
            {emailPanelOpen ? 'Hide Email' : 'Email Receipt'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!payment || downloadingPdf}
            onClick={() => void handleDownloadPdf()}
          >
            <IconDownload />
            <span>{downloadingPdf ? 'Generating PDF…' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!payment}
            onClick={handlePrintReceipt}
          >
            <IconPrinter />
            <span>Print / Save PDF</span>
          </button>
        </>
      }
    >
      {docData ? (
        <div className="form-stack">
          {pdfError ? (
            <div className="alert alert-error no-print" role="alert">
              <span>{pdfError}</span>
            </div>
          ) : null}

          {emailPanelOpen ? (
            <form
              className="card no-print form-stack"
              style={{ padding: '0.85rem 1rem', background: 'var(--bg-subtle)', gap: '0.6rem' }}
              onSubmit={(e) => void handleSendEmail(e)}
              noValidate
            >
              <div className="field">
                <label htmlFor="receipt-email-to" className="field-label">
                  Send receipt to member email
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <input
                    id="receipt-email-to"
                    type="email"
                    className="field-input"
                    style={{ flex: '1 1 220px' }}
                    placeholder="member@example.com"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={recipientEmail}
                    onChange={(e) => {
                      setRecipientEmail(e.target.value);
                      if (emailStatus?.tone === 'error') setEmailStatus(null);
                    }}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={sendingEmail}>
                    {sendingEmail ? 'Sending…' : 'Send Email'}
                  </button>
                </div>
                {!payment?.member_email ? (
                  <span className="field-hint">
                    No email saved on this member profile yet — enter one above to send this receipt.
                  </span>
                ) : null}
              </div>
              {emailStatus ? (
                <div
                  className={`alert ${
                    emailStatus.tone === 'success'
                      ? 'alert-success'
                      : emailStatus.tone === 'error'
                        ? 'alert-error'
                        : 'alert-info'
                  }`}
                  role={emailStatus.tone === 'error' ? 'alert' : 'status'}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <span>{emailStatus.text}</span>
                    {emailStatus.gmailUrl ? (
                      <a
                        href={emailStatus.gmailUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                      >
                        Send Manually via Gmail Instead
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </form>
          ) : null}

          <div className="receipt-sheet receipt-print-area">
            <div className="receipt-head">
              <div>
                <div style={{ fontSize: '1.125rem', fontWeight: 800 }}>{docData.gymName}</div>
                <div style={{ fontSize: '0.84375rem', color: 'var(--text-secondary)' }}>
                  {docData.gymSubline}
                </div>
              </div>
              <div style={{ textAlign: 'end' }}>
                <span
                  className={`badge ${docData.isReversal ? 'badge-danger' : 'badge-success'}`}
                  style={{ marginBlockEnd: '0.25rem' }}
                >
                  {docData.badgeText}
                </span>
                <div className="mono" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                  {docData.receiptNumber}
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  {docData.dateLabel}
                </div>
              </div>
            </div>

            <dl className="receipt-rows">
              {docData.rows.map((row) => (
                <div key={row.label} className="receipt-row">
                  <dt>{row.label}</dt>
                  <dd
                    className={row.mono ? 'mono' : 'tabular-nums'}
                    style={row.label === 'Notes' ? { fontWeight: 400 } : undefined}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="receipt-total tabular-nums">
              <span>{docData.totalLabel}</span>
              <span>{docData.totalAmount}</span>
            </div>

            <div className="receipt-disclaimer">{docData.disclaimer}</div>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
