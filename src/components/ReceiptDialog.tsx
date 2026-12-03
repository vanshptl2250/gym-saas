import { formatIndiaDate, formatIndiaDateTime } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatPhoneDisplay } from '../lib/phone';
import { formatPaymentMethod } from '../lib/paymentMethod';
import type { GymTenant, PaymentView } from '../types/domain';
import { ModalDialog } from './ModalDialog';

interface ReceiptDialogProps {
  payment: PaymentView | null;
  gym: GymTenant;
  onClose: () => void;
}

export function ReceiptDialog({ payment, gym, onClose }: ReceiptDialogProps) {
  return (
    <ModalDialog
      open={Boolean(payment)}
      title={payment?.entry_type === 'reversal' ? 'Audit Reversal Voucher' : 'Payment Receipt'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            Print Receipt
          </button>
        </>
      }
    >
      {payment ? (
        <div className="receipt-sheet receipt-print-area">
          <div className="receipt-head">
            <div>
              <div style={{ fontSize: '1.125rem', fontWeight: 800 }}>{gym.name}</div>
              <div style={{ fontSize: '0.84375rem', color: 'var(--text-secondary)' }}>
                {gym.city} • {formatPhoneDisplay(gym.phone, gym.phone_country_code)}
              </div>
            </div>
            <div style={{ textAlign: 'end' }}>
              <span
                className={`badge ${payment.entry_type === 'reversal' ? 'badge-danger' : 'badge-success'}`}
                style={{ marginBlockEnd: '0.25rem' }}
              >
                {payment.entry_type === 'reversal' ? 'Audit Reversal' : 'Manual Receipt'}
              </span>
              <div className="mono" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                {payment.receipt_number}
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                {formatIndiaDate(payment.payment_date)}
              </div>
            </div>
          </div>

          <dl className="receipt-rows">
            <div className="receipt-row">
              <dt>Member</dt>
              <dd>
                {payment.member_name} ({payment.member_code})
              </dd>
            </div>
            {payment.member_phone ? (
              <div className="receipt-row">
                <dt>Mobile</dt>
                <dd className="tabular-nums">
                  {formatPhoneDisplay(payment.member_phone, payment.member_phone_country_code)}
                </dd>
              </div>
            ) : null}
            <div className="receipt-row">
              <dt>Membership Plan</dt>
              <dd>{payment.plan_name ?? 'General account payment'}</dd>
            </div>
            <div className="receipt-row">
              <dt>Payment Mode</dt>
              <dd>{formatPaymentMethod(payment.method, 'long')}</dd>
            </div>
            <div className="receipt-row">
              <dt>Reference / UTR</dt>
              <dd className="mono">{payment.reference || '—'}</dd>
            </div>
            <div className="receipt-row">
              <dt>Recorded By</dt>
              <dd>{payment.recorded_by_name}</dd>
            </div>
            <div className="receipt-row">
              <dt>Recorded At (IST)</dt>
              <dd className="tabular-nums">{formatIndiaDateTime(payment.created_at)}</dd>
            </div>
            {payment.notes ? (
              <div className="receipt-row">
                <dt>Notes</dt>
                <dd style={{ fontWeight: 400 }}>{payment.notes}</dd>
              </div>
            ) : null}
          </dl>

          <div className="receipt-total tabular-nums">
            <span>{payment.entry_type === 'reversal' ? 'Reversed Amount' : 'Amount Received'}</span>
            <span>{formatInrFromPaise(payment.amount_paise, { showDecimals: 'always' })}</span>
          </div>

          <div className="receipt-disclaimer">
            Manual reception entry only — not payment gateway verified. Keep this receipt for desk
            reconciliation.
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
