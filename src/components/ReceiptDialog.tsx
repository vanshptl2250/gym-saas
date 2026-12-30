import { useEffect, useId, useState, type FormEvent } from 'react';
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
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymTenant, PaymentView } from '../types/domain';
import { CopyButton } from './CopyButton';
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
  const [logoFailed, setLogoFailed] = useState(false);

  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{
    tone: 'error' | 'info';
    text: string;
    gmailUrl?: string;
    pdfUrl?: string;
  } | null>(null);
  const pdfLinkTargetId = useId();

  useEffect(() => {
    setPdfError(null);
    setLogoFailed(false);
    setEmailPanelOpen(false);
    setRecipientEmail(payment?.member_email ?? '');
    setSendingEmail(false);
    setEmailStatus(null);
  }, [payment?.id, payment?.member_email, gym.logo_url]);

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

    // Pre-open a blank tab synchronously inside the click gesture so popup blockers allow Gmail
    // once the receipt PDF link finishes uploading.
    let popup: Window | null = null;
    try {
      popup = window.open('', '_blank');
      if (popup) {
        popup.document.title = 'Preparing Gmail receipt…';
        popup.document.body.innerHTML =
          '<div style="font-family:system-ui,-apple-system,sans-serif;min-height:90vh;display:grid;place-items:center;color:#09090b;">' +
          '<p style="font-size:15px;font-weight:600;">Generating PDF receipt link and opening Gmail…</p></div>';
      }
    } catch {
      popup = null;
    }

    try {
      const { pdfBytes } = await generateReceiptPdfAttachment(payment, gym);
      const pdfUrl = await gymService.uploadReceiptPdfAndGetLink?.(
        {
          paymentId: payment.id,
          memberCode: payment.member_code,
          receiptNumber: payment.receipt_number,
        },
        pdfBytes,
      );
      if (!pdfUrl) {
        throw new Error('Unable to generate receipt PDF link right now.');
      }

      const draft = buildReceiptEmailDraft(payment, gym, cleanEmail, pdfUrl);

      if (popup && !popup.closed) {
        popup.opener = null;
        popup.location.replace(draft.gmailComposeUrl);
        setEmailStatus({
          tone: 'info',
          text: `Gmail opened for ${cleanEmail} with the PDF receipt link attached — just click Send.`,
          pdfUrl,
        });
      } else {
        setEmailStatus({
          tone: 'info',
          text: `PDF receipt link ready for ${cleanEmail}. Your browser blocked the popup — click below to open Gmail and hit Send.`,
          gmailUrl: draft.gmailComposeUrl,
          pdfUrl,
        });
      }
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      setEmailStatus({
        tone: 'error',
        text:
          err instanceof ServiceError || err instanceof Error
            ? err.message
            : 'Unable to prepare PDF receipt link right now.',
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
                    {sendingEmail ? 'Generating link…' : 'Open in Gmail'}
                  </button>
                </div>
                <span className="field-hint">
                  {payment?.member_email
                    ? 'Generates a direct PDF receipt link and opens Gmail with To, Subject, summary, and the link ready — just click Send.'
                    : 'No email saved on this member profile yet — enter one above to open Gmail with the direct PDF receipt link.'}
                </span>
              </div>
              {emailStatus ? (
                <div
                  className={`alert ${emailStatus.tone === 'error' ? 'alert-error' : 'alert-info'}`}
                  role={emailStatus.tone === 'error' ? 'alert' : 'status'}
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.55rem' }}
                >
                  <span>{emailStatus.text}</span>
                  {emailStatus.gmailUrl || emailStatus.pdfUrl ? (
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {emailStatus.gmailUrl ? (
                        <a
                          href={emailStatus.gmailUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                        >
                          Open Gmail
                        </a>
                      ) : null}
                      {emailStatus.pdfUrl ? (
                        <>
                          <a
                            href={emailStatus.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                          >
                            Preview PDF Link
                          </a>
                          <span id={pdfLinkTargetId} className="visually-hidden">
                            {emailStatus.pdfUrl}
                          </span>
                          <CopyButton targetId={pdfLinkTargetId} label="Copy PDF Link" />
                        </>
                      ) : null}
                    </div>
                  ) : null}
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
              <div className="invoice-head-brand">
                <img
                  src={!logoFailed && docData.gymLogoUrl ? docData.gymLogoUrl : '/images/fitsync-logo.png'}
                  alt={`${docData.gymName} logo`}
                  className={!logoFailed && docData.gymLogoUrl ? 'invoice-logo-custom' : 'invoice-logo-default'}
                  onError={() => {
                    if (!logoFailed && docData.gymLogoUrl) {
                      setLogoFailed(true);
                    }
                  }}
                />
                <div>
                  <div className="invoice-gym-name">{docData.gymName}</div>
                  <div className="invoice-gym-sub">{docData.gymSubline}</div>
                </div>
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
