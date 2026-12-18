import { useState } from 'react';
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
