import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { gymService, ServiceError } from '../services/serviceManager';
import type { PaymentMethod, PaymentView, UserRole } from '../types/domain';
import { ModalDialog } from './ModalDialog';

interface PaymentsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onRecordPayment: () => void;
  onOpenReceipt: (payment: PaymentView) => void;
  onOpenMember: (memberId: string) => void;
  onDataMutated: () => void;
}

export function PaymentsView({
  refreshKey,
  userRole,
  onRecordPayment,
  onOpenReceipt,
  onOpenMember,
  onDataMutated,
}: PaymentsViewProps) {
  const [payments, setPayments] = useState<PaymentView[]>([]);
  const [method, setMethod] = useState<PaymentMethod | 'all'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reversingTarget, setReversingTarget] = useState<PaymentView | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [reversingBusy, setReversingBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    gymService
      .listPayments({ method, search })
      .then((list) => {
        if (!cancelled) setPayments(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load payments.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, method, search]);

  async function handleConfirmReversal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reversingTarget) return;
    setReverseError(null);
    setReversingBusy(true);
    try {
      await gymService.reversePayment(reversingTarget.id, reverseReason);
      setReversingTarget(null);
      setReverseReason('');
      onDataMutated();
    } catch (err) {
      setReverseError(
        err instanceof ServiceError ? err.message : 'Unable to reverse payment entry.',
      );
    } finally {
      setReversingBusy(false);
    }
  }

  const isOwner = userRole === 'owner';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Manual Payments &amp; Receipts</h1>
          <p className="page-subtitle">
            All entries are manual desk records (not gateway-verified). Financial rows cannot be
            deleted; owners can issue auditable reversals.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary" onClick={onRecordPayment}>
            + Record Manual Payment
          </button>
        </div>
      </div>

      <search>
        <form className="card toolbar" onSubmit={(e) => e.preventDefault()}>
          <div className="field toolbar-search">
            <label htmlFor="pay-search" className="field-label">
              Search receipts or members
            </label>
            <input
              id="pay-search"
              type="search"
              className="field-input"
              placeholder="Receipt #, member name, UTR…"
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="field" style={{ minInlineSize: '180px' }}>
            <label htmlFor="pay-method" className="field-label">
              Payment mode
            </label>
            <select
              id="pay-method"
              className="field-select"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod | 'all')}
            >
              <option value="all">All modes</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="card">Card (POS)</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
        </form>
      </search>

      {loading ? (
        <div className="loading-state" role="status">
          <p>Loading payment ledger…</p>
        </div>
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : payments.length === 0 ? (
        <div className="empty-state">
          <h3>No payments match this filter</h3>
          <p>Record a new manual payment or clear your search filter.</p>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Payment ledger">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Receipt</th>
                <th scope="col">Member</th>
                <th scope="col">Date</th>
                <th scope="col">Mode &amp; Ref</th>
                <th scope="col">Type</th>
                <th scope="col" className="num-col">
                  Amount (INR)
                </th>
                <th scope="col" className="num-col">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    <span className="mono">{p.receipt_number}</span>
                  </th>
                  <td data-label="Member">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ paddingInline: 0, minBlockSize: 'auto' }}
                      onClick={() => onOpenMember(p.member_id)}
                    >
                      {p.member_name} ({p.member_code})
                    </button>
                  </td>
                  <td data-label="Date" className="tabular-nums">
                    {formatIndiaDate(p.payment_date)}
                  </td>
                  <td data-label="Mode & Ref">
                    <span style={{ textTransform: 'uppercase', fontWeight: 600 }}>{p.method}</span>
                    {p.reference ? ` • ${p.reference}` : ''}
                  </td>
                  <td data-label="Type">
                    {p.entry_type === 'reversal' ? (
                      <span className="badge badge-danger">Audit Reversal</span>
                    ) : p.is_reversed ? (
                      <span className="badge badge-neutral">Reversed</span>
                    ) : (
                      <span className="badge badge-info">Manual Entry</span>
                    )}
                  </td>
                  <td data-label="Amount (INR)" className="num-col tabular-nums">
                    <strong
                      style={{
                        color: p.amount_paise < 0 ? 'var(--danger)' : 'var(--text-primary)',
                      }}
                    >
                      {formatInrFromPaise(p.amount_paise, { showDecimals: 'always' })}
                    </strong>
                  </td>
                  <td data-label="Actions" className="num-col">
                    <div style={{ display: 'inline-flex', gap: '0.375rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenReceipt(p)}
                      >
                        Receipt
                      </button>
                      {isOwner && p.entry_type === 'payment' && !p.is_reversed ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => {
                            setReversingTarget(p);
                            setReverseReason('');
                            setReverseError(null);
                          }}
                        >
                          Reverse
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog
        open={Boolean(reversingTarget)}
        title={
          reversingTarget
            ? `Reverse Payment ${reversingTarget.receipt_number}?`
            : 'Reverse Payment'
        }
        onClose={() => setReversingTarget(null)}
      >
        {reversingTarget ? (
          <form className="form-stack" onSubmit={handleConfirmReversal} noValidate>
            <p style={{ margin: 0 }}>
              This preserves <strong>{reversingTarget.receipt_number}</strong> (
              {formatInrFromPaise(reversingTarget.amount_paise, { showDecimals: 'always' })} from{' '}
              {reversingTarget.member_name}) and appends a negative audit reversal entry so
              financial history is never silently altered.
            </p>

            {reverseError ? (
              <div className="alert alert-error" role="alert">
                <span>{reverseError}</span>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="rev-reason" className="field-label">
                Audit reason <span aria-hidden="true">*</span>
              </label>
              <input
                id="rev-reason"
                type="text"
                className="field-input"
                required
                placeholder="e.g. Duplicate cash entry or UPI bounce"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                autoFocus
                onClick={() => setReversingTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-danger" disabled={reversingBusy}>
                {reversingBusy ? 'Posting Reversal…' : 'Confirm Audit Reversal'}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
