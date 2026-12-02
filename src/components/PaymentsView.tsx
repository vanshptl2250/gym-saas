import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../lib/date';
import { formatInrFromPaise, sumPaise } from '../lib/money';
import { formatPaymentMethod } from '../lib/paymentMethod';
import { gymService, ServiceError } from '../services/serviceManager';
import type { PaymentMethod, PaymentView, UserRole } from '../types/domain';
import { LedgerEntryTypeBadge } from './Badges';
import { IconPayments, IconPlus, IconSearch } from './Icons';
import { ModalDialog } from './ModalDialog';

interface PaymentsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onRecordPayment: () => void;
  onOpenReceipt: (payment: PaymentView) => void;
  onOpenMember: (memberId: string) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

const MODE_PILLS: Array<{ id: PaymentMethod | 'all'; label: string }> = [
  { id: 'all', label: 'All modes' },
  { id: 'upi', label: 'UPI' },
  { id: 'cash', label: 'Cash' },
  { id: 'card', label: 'Card' },
  { id: 'bank_transfer', label: 'Bank Transfer' },
];

export function PaymentsView({
  refreshKey,
  userRole,
  onRecordPayment,
  onOpenReceipt,
  onOpenMember,
  onNotify,
  onDataMutated,
}: PaymentsViewProps) {
  const [allPayments, setAllPayments] = useState<PaymentView[]>([]);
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
    setLoading((prev) => prev && allPayments.length === 0);
    setError(null);
    gymService
      .listPayments()
      .then((list) => {
        if (!cancelled) setAllPayments(list);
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
  }, [refreshKey]);

  const payments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allPayments.filter((p) => {
      if (method !== 'all' && p.method !== method) return false;
      if (query) {
        const hay =
          `${p.receipt_number} ${p.member_name} ${p.member_code} ${p.reference} ${p.notes}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [allPayments, method, search]);

  const totals = useMemo(() => {
    const gross = sumPaise(
      payments.filter((p) => p.entry_type === 'payment').map((p) => p.amount_paise),
    );
    const reversed = sumPaise(
      payments.filter((p) => p.entry_type === 'reversal').map((p) => Math.abs(p.amount_paise)),
    );
    const net = sumPaise(payments.map((p) => p.amount_paise));
    return { gross, reversed, net };
  }, [payments]);

  async function handleConfirmReversal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reversingTarget) return;
    setReverseError(null);
    setReversingBusy(true);
    try {
      const rev = await gymService.reversePayment(reversingTarget.id, reverseReason);
      onNotify('info', `Audit reversal ${rev.receipt_number} posted.`);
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
            All entries are manual desk records (not gateway-verified). Ledger rows are immutable;
            owners can post auditable reversals.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-primary" onClick={onRecordPayment}>
            <IconPlus />
            <span>Record Manual Payment</span>
          </button>
        </div>
      </div>

      {!loading && !error ? (
        <section className="kpi-grid-4" aria-label="Filtered ledger totals">
          <div className="kpi-card kpi-card-accent">
            <span className="kpi-label">Filtered Entries</span>
            <span className="kpi-value tabular-nums">{payments.length}</span>
            <span className="kpi-meta">Matching current search &amp; mode</span>
          </div>
          <div className="kpi-card kpi-card-info">
            <span className="kpi-label">Manual Collections</span>
            <span className="kpi-value tabular-nums">{formatInrFromPaise(totals.gross)}</span>
            <span className="kpi-meta">Gross recorded receipts</span>
          </div>
          <div className="kpi-card kpi-card-warning">
            <span className="kpi-label">Audit Reversals</span>
            <span className="kpi-value tabular-nums">{formatInrFromPaise(totals.reversed)}</span>
            <span className="kpi-meta">Reversed correction entries</span>
          </div>
          <div className="kpi-card kpi-card-accent">
            <span className="kpi-label">Net Ledger Total</span>
            <span className="kpi-value tabular-nums">{formatInrFromPaise(totals.net)}</span>
            <span className="kpi-meta">Exact paise-summed balance</span>
          </div>
        </section>
      ) : null}

      <search>
        <form
          className="card form-stack"
          style={{ marginBlockEnd: '1rem', gap: '0.75rem' }}
          onSubmit={(e) => e.preventDefault()}
        >
          <div className="field">
            <label htmlFor="pay-search" className="visually-hidden">
              Search receipts or members
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span
                style={{
                  position: 'absolute',
                  insetInlineStart: '0.75rem',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              >
                <IconSearch />
              </span>
              <input
                id="pay-search"
                type="search"
                className="field-input"
                style={{ paddingInlineStart: '2.45rem' }}
                placeholder="Search receipt #, member, or UTR…"
                spellCheck={false}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="pill-row" role="group" aria-label="Filter by payment mode">
            {MODE_PILLS.map((pill) => (
              <button
                key={pill.id}
                type="button"
                className="filter-pill"
                aria-pressed={method === pill.id}
                onClick={() => setMethod(pill.id)}
              >
                {pill.label}
              </button>
            ))}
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
          <div className="empty-icon" aria-hidden="true">
            <IconPayments />
          </div>
          <h3>No payments match this filter</h3>
          <p>Record a new manual INR payment or clear your search/mode filters.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRecordPayment}>
            + Record Manual Payment
          </button>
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
                  <th scope="row" className="cell-nowrap">
                    <span className="mono">{p.receipt_number}</span>
                  </th>
                  <td data-label="Member">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ paddingInline: 0, minBlockSize: 'auto', textAlign: 'start' }}
                      onClick={() => onOpenMember(p.member_id)}
                    >
                      {p.member_name} ({p.member_code})
                    </button>
                  </td>
                  <td data-label="Date" className="tabular-nums cell-nowrap">
                    {formatIndiaDate(p.payment_date)}
                  </td>
                  <td data-label="Mode & Ref">
                    <span style={{ fontWeight: 600 }}>{formatPaymentMethod(p.method, 'short')}</span>
                    {p.reference ? ` • ${p.reference}` : ''}
                  </td>
                  <td data-label="Type">
                    <LedgerEntryTypeBadge entryType={p.entry_type} isReversed={p.is_reversed} />
                  </td>
                  <td data-label="Amount (INR)" className="num-col tabular-nums cell-nowrap">
                    <strong
                      style={{
                        color: p.amount_paise < 0 ? 'var(--danger)' : 'var(--text-primary)',
                      }}
                    >
                      {formatInrFromPaise(p.amount_paise, { showDecimals: 'always' })}
                    </strong>
                  </td>
                  <td data-label="Actions" className="num-col">
                    <div
                      style={{
                        display: 'inline-flex',
                        gap: '0.375rem',
                        flexWrap: 'wrap',
                        justifyContent: 'flex-end',
                      }}
                    >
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
