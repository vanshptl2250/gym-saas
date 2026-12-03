import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatIndiaDate, getTodayIstIso, isValidIsoDate } from '../lib/date';
import { formatInrFromPaise, paiseToInputString, parseInrToPaise } from '../lib/money';
import { formatPhoneDisplay } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type {
  MemberSummary,
  MembershipWithFinancials,
  PaymentMethod,
  PaymentView,
} from '../types/domain';
import { ModalDialog } from './ModalDialog';

interface RecordPaymentDialogProps {
  open: boolean;
  preselectedMemberId?: string;
  onClose: () => void;
  onRecorded: (payment: PaymentView) => void;
}

export function RecordPaymentDialog({
  open,
  preselectedMemberId,
  onClose,
  onRecorded,
}: RecordPaymentDialogProps) {
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [memberId, setMemberId] = useState('');
  const [memberships, setMemberships] = useState<MembershipWithFinancials[]>([]);
  const [membershipId, setMembershipId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayIstIso());
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  const [touchedAmount, setTouchedAmount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountErrorId = useId();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setTouchedAmount(false);
    setPaymentDate(getTodayIstIso());
    setMethod('upi');
    setReference('');
    setNotes('');

    gymService
      .listMembers()
      .then((list) => {
        if (cancelled) return;
        setMembers(list);
        const initialId =
          preselectedMemberId && list.some((m) => m.id === preselectedMemberId)
            ? preselectedMemberId
            : list[0]?.id ?? '';
        setMemberId(initialId);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load members.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, preselectedMemberId]);

  useEffect(() => {
    if (!open || !memberId) {
      setMemberships([]);
      setMembershipId('');
      return;
    }
    let cancelled = false;
    gymService
      .getMemberDetail(memberId)
      .then((detail) => {
        if (cancelled) return;
        setMemberships(detail.memberships);
        const withDue = detail.memberships.find((m) => m.due_paise > 0) ?? detail.memberships[0];
        if (withDue) {
          setMembershipId(withDue.id);
          setAmountInput(
            withDue.due_paise > 0 ? paiseToInputString(withDue.due_paise) : '',
          );
        } else {
          setMembershipId('');
          setAmountInput('');
        }
      })
      .catch(() => {
        if (!cancelled) setMemberships([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, memberId]);

  const parsedAmount = parseInrToPaise(amountInput);
  const amountInvalid =
    touchedAmount && (!parsedAmount.ok || parsedAmount.paise <= 0);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouchedAmount(true);
    setError(null);

    if (!memberId) {
      setError('Select a member.');
      return;
    }
    if (!parsedAmount.ok) {
      setError(parsedAmount.error);
      document.getElementById('rp-amount')?.focus();
      return;
    }
    if (parsedAmount.paise <= 0) {
      setError('Payment amount must be greater than ₹0.');
      document.getElementById('rp-amount')?.focus();
      return;
    }
    if (!isValidIsoDate(paymentDate)) {
      setError('Enter a valid payment date.');
      return;
    }

    setSaving(true);
    try {
      const payment = await gymService.recordPayment({
        member_id: memberId,
        membership_id: membershipId || undefined,
        amount_paise: parsedAmount.paise,
        payment_date: paymentDate,
        method,
        reference,
        notes,
      });
      onRecorded(payment);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog open={open} title="Record Manual Payment (INR)" onClose={onClose} wide>
      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="alert alert-info">
          <span>
            Manual desk entry only — does not verify funds via a payment gateway. Financial entries
            are immutable; mistakes use auditable reversals.
          </span>
        </div>

        {error ? (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <div className="form-row">
          <div className="field">
            <label htmlFor="rp-member" className="field-label">
              Member <span aria-hidden="true">*</span>
            </label>
            <select
              id="rp-member"
              className="field-select"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.full_name} ({formatPhoneDisplay(m.phone, m.phone_country_code)})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="rp-membership" className="field-label">
              Apply toward membership
            </label>
            <select
              id="rp-membership"
              className="field-select"
              value={membershipId}
              onChange={(e) => {
                const nextId = e.target.value;
                setMembershipId(nextId);
                const found = memberships.find((ms) => ms.id === nextId);
                if (found && found.due_paise > 0) {
                  setAmountInput(paiseToInputString(found.due_paise));
                }
              }}
            >
              <option value="">General account credit (unlinked)</option>
              {memberships.map((ms) => (
                <option key={ms.id} value={ms.id}>
                  {ms.plan_name_snapshot} ({formatIndiaDate(ms.start_date)}–
                  {formatIndiaDate(ms.end_date)}) • Due: {formatInrFromPaise(ms.due_paise)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="rp-amount" className="field-label">
              Amount received (₹ INR) <span aria-hidden="true">*</span>
            </label>
            <input
              id="rp-amount"
              type="text"
              inputMode="decimal"
              className="field-input tabular-nums"
              required
              autoFocus
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              onBlur={() => setTouchedAmount(true)}
              aria-invalid={amountInvalid ? 'true' : 'false'}
              aria-describedby={amountInvalid ? amountErrorId : undefined}
            />
            {amountInvalid ? (
              <div id={amountErrorId} className="field-error">
                Error:{' '}
                {!parsedAmount.ok
                  ? parsedAmount.error
                  : 'Amount must be greater than ₹0.'}
              </div>
            ) : null}
          </div>

          <div className="field">
            <label htmlFor="rp-date" className="field-label">
              Payment date <span aria-hidden="true">*</span>
            </label>
            <input
              id="rp-date"
              type="date"
              className="field-input"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="rp-method" className="field-label">
              Payment mode <span aria-hidden="true">*</span>
            </label>
            <select
              id="rp-method"
              className="field-select"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card (POS)</option>
              <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="rp-ref" className="field-label">
              UTR / Transaction reference (optional)
            </label>
            <input
              id="rp-ref"
              type="text"
              className="field-input"
              placeholder="e.g. UPI-99887766"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="rp-notes" className="field-label">
            Notes (optional)
          </label>
          <input
            id="rp-notes"
            type="text"
            className="field-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || members.length === 0}>
            {saving
              ? 'Recording…'
              : parsedAmount.ok && parsedAmount.paise > 0
                ? `Record ${formatInrFromPaise(parsedAmount.paise)}`
                : 'Record Payment'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
