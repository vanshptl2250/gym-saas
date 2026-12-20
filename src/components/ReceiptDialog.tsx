import { useEffect, useState, type FormEvent } from 'react';
import {
  buildReceiptEmailDraft,
  isValidEmailAddress,
  openGmailCompose,
} from '../lib/receiptEmail';
import {
  buildReceiptDocumentData,
  downloadReceiptPdf,
  printReceiptInCleanFrame,
} from '../lib/receiptPdf';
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

    // Open Gmail synchronously inside the click/submit gesture so popup blockers allow it.
    const opened = openGmailCompose(draft.gmailComposeUrl);

    try {
      const filename = await downloadReceiptPdf(payment, gym);
      if (opened) {
        setEmailStatus({
          tone: 'success',
          text: `Downloaded ${filename} and opened Gmail for ${cleanEmail}. Attach the downloaded PDF in Gmail and click Send.`,
          gmailUrl: draft.gmailComposeUrl,
        });
      } else {
        setEmailStatus({
          tone: 'info',
          text: `Downloaded ${filename}. Your browser blocked the popup — click below to open Gmail for ${cleanEmail}, attach the PDF, and click Send.`,
          gmailUrl: draft.gmailComposeUrl,
        });
      }
    } catch {
      setEmailStatus({
        tone: 'info',
        text: opened
          ? `Gmail opened for ${cleanEmail}, but the PDF could not download automatically. Click Download PDF below and attach it in Gmail.`
          : `Click below to open Gmail for ${cleanEmail}, and use Download PDF below to attach the receipt.`,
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
      wide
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
                    {sendingEmail ? 'Preparing PDF…' : 'Open in Gmail + PDF'}
                  </button>
                </div>
                <span className="field-hint">
                  {payment?.member_email
                    ? 'Downloads the receipt PDF and opens Gmail with To, Subject, and summary ready.'
                    : 'No email saved on this member profile yet — enter one above to open Gmail and download the PDF.'}
                </span>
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
                        {emailStatus.tone === 'success' ? 'Open Gmail Again' : 'Open Gmail'}
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </form>
          ) : null}

          <div
            className={`receipt-sheet receipt-print-area invoice-sheet ${
              docData.isReversal ? 'invoice-reversal' : ''
            }`}
          >
            <div className="invoice-head">
              <div>
                <div className="invoice-gym-name">{docData.gymName}</div>
                <div className="invoice-gym-sub">{docData.gymSubline}</div>
              </div>
              <div className="invoice-head-right">
                <div className="invoice-eyebrow">{docData.title}</div>
                <span
                  className={`badge ${docData.isReversal ? 'badge-danger' : 'badge-success'}`}
                  style={{ marginBlockEnd: '0.25rem' }}
                >
                  {docData.badgeText}
                </span>
                <div className="mono invoice-rec-no">{docData.receiptNumber}</div>
                <div className="invoice-rec-date">Date: {docData.dateLabel}</div>
              </div>
            </div>

            <div className="invoice-meta-grid">
              <div className="invoice-meta-box">
                <div className="invoice-meta-heading">Bill To</div>
                <div className="invoice-member-name">{docData.memberName}</div>
                <div className="invoice-meta-row">
                  <span>Member ID</span>
                  <strong className="mono">{docData.memberCode}</strong>
                </div>
                {docData.memberPhone ? (
                  <div className="invoice-meta-row">
                    <span>Phone</span>
                    <strong>{docData.memberPhone}</strong>
                  </div>
                ) : null}
                {docData.memberEmail ? (
                  <div className="invoice-meta-row">
                    <span>Email</span>
                    <strong>{docData.memberEmail}</strong>
                  </div>
                ) : null}
              </div>

              <div className="invoice-meta-box">
                <div className="invoice-meta-heading">Payment Details</div>
                <div className="invoice-meta-row">
                  <span>Mode</span>
                  <strong>{docData.paymentMode}</strong>
                </div>
                <div className="invoice-meta-row">
                  <span>Reference / UTR</span>
                  <strong className="mono">{docData.reference}</strong>
                </div>
                <div className="invoice-meta-row">
                  <span>Recorded By</span>
                  <strong>{docData.recordedBy}</strong>
                </div>
                <div className="invoice-meta-row">
                  <span>Recorded (IST)</span>
                  <strong>{docData.recordedAt}</strong>
                </div>
              </div>
            </div>

            <div className="invoice-table-wrap">
              <table className="invoice-table">
                <thead>
                  <tr>
                    <th className="invoice-col-idx">#</th>
                    <th>Description</th>
                    <th>Mode</th>
                    <th className="invoice-col-num">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="invoice-col-idx">1</td>
                    <td>
                      <div className="invoice-item-title">{docData.planName}</div>
                      {docData.notes ? (
                        <div className="invoice-item-note">Note: {docData.notes}</div>
                      ) : null}
                    </td>
                    <td>{docData.paymentMode}</td>
                    <td className="invoice-col-num mono tabular-nums">{docData.totalAmount}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="invoice-totals-wrap">
              <table className="invoice-totals">
                <tbody>
                  <tr>
                    <td>Subtotal</td>
                    <td className="mono tabular-nums">{docData.totalAmount}</td>
                  </tr>
                  <tr className="invoice-grand-row">
                    <td>{docData.totalLabel}</td>
                    <td className="mono tabular-nums">{docData.totalAmount}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="invoice-foot-grid">
              <div className="receipt-disclaimer" style={{ marginBlockStart: 0 }}>
                {docData.disclaimer}
              </div>
              <div className="invoice-sig-box">
                <div className="invoice-sig-line">Authorized Signature</div>
                <div className="invoice-sig-sub">FIT SYNC · GYM OS Desk</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
