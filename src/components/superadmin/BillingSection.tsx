import { useMemo, useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { formatInrFromPaise, parseInrToPaise } from '../../lib/money';
import { computeSaasOverviewKpis, formatPlatformLabel, serializeTransactionsCsv } from '../../lib/platformAnalytics';
import { superAdminService } from '../../services/superAdminService';
import type {
  BillingCycle,
  PlatformGymRecord,
  PlatformTransaction,
  PlatformTransactionStatus,
  SaasPlan,
  SuperAdminSnapshot,
} from '../../types/platform';
import {
  IconCalendarClock,
  IconCheck,
  IconDownload,
  IconPayments,
  IconPlus,
  IconReports,
  IconSearch,
} from '../Icons';
import { ModalDialog } from '../ModalDialog';

interface BillingSectionProps {
  snapshot: SuperAdminSnapshot;
  gyms: PlatformGymRecord[];
  plans: SaasPlan[];
  transactions: PlatformTransaction[];
  isSuperAdmin: boolean;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

export function BillingSection({
  snapshot,
  gyms,
  plans,
  transactions,
  isSuperAdmin,
  onNotify,
  onMutated,
}: BillingSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PlatformTransactionStatus>('all');
  const [recordOpen, setRecordOpen] = useState(false);
  const [gymId, setGymId] = useState(gyms[0]?.id ?? '');
  const [planId, setPlanId] = useState(plans[1]?.id ?? plans[0]?.id ?? '');
  const [amountInr, setAmountInr] = useState('1499');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [method, setMethod] = useState('manual_upi');
  const [txStatus, setTxStatus] = useState<PlatformTransactionStatus>('pending');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [invoiceTarget, setInvoiceTarget] = useState<PlatformTransaction | null>(null);

  const kpis = computeSaasOverviewKpis(snapshot);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (q) {
        const hay = `${tx.transaction_ref} ${tx.invoice_number} ${tx.gym_name} ${tx.plan_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, statusFilter]);

  function handleExportCsv() {
    const csv = serializeTransactionsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gym-os-billing-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('info', `Exported ${filtered.length} billing rows to CSV.`);
  }

  async function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (!gymId) {
      setErrorMsg('Select a gym workspace.');
      return;
    }
    const parsedAmount = parseInrToPaise(amountInr || '0');
    if (!parsedAmount.ok) {
      setErrorMsg(parsedAmount.error);
      return;
    }
    setSaving(true);
    try {
      await superAdminService.recordTransaction({
        gymId,
        planId: planId || null,
        amountPaise: parsedAmount.paise,
        billingCycle: cycle,
        paymentMethod: method,
        status: txStatus,
        notes: notes.trim(),
      });
      setRecordOpen(false);
      setNotes('');
      onNotify('success', 'Billing payment recorded.');
      onMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record billing transaction.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(txId: string, nextStatus: PlatformTransactionStatus) {
    try {
      await superAdminService.updateTransactionStatus(txId, nextStatus);
      onNotify('info', `Transaction updated to ${nextStatus}.`);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  return (
    <div className="sa-stack">
      <div className="sa-kpi-grid-4">
        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
            <IconPayments />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Total Revenue</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {formatInrFromPaise(kpis.totalRevenuePaise)}
              </strong>
              <span className="kpi-float-delta delta-neutral">Collected</span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
            <IconReports />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Monthly (MRR)</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {formatInrFromPaise(kpis.mrrPaise)}
              </strong>
              <span className="kpi-float-delta delta-neutral tabular-nums">
                {formatInrFromPaise(kpis.arrPaise)} ARR
              </span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
            <IconCheck />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Succeeded</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">{kpis.succeededCount}</strong>
              <span className="kpi-float-delta delta-positive">Paid entries</span>
            </div>
          </div>
        </div>

        <div className="kpi-float-card" style={{ cursor: 'default' }}>
          <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
            <IconCalendarClock />
          </span>
          <div className="kpi-float-body">
            <span className="kpi-float-label">Pending / Refunds</span>
            <div className="kpi-float-row">
              <strong className="kpi-float-value tabular-nums">
                {kpis.pendingCount} / {kpis.refundedCount}
              </strong>
              <span className="kpi-float-delta delta-warn">{kpis.failedCount} failed</span>
            </div>
          </div>
        </div>
      </div>

      <div className="sa-section-bar">
        <search>
          <form className="sa-filters-row" onSubmit={(e) => e.preventDefault()}>
            <div style={{ position: 'relative', minInlineSize: 'min(100%, 230px)' }}>
              <span className="sa-search-icon" aria-hidden="true">
                <IconSearch />
              </span>
              <input
                type="search"
                className="field-input sa-global-search-input"
                placeholder="Search transaction, invoice, gym…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              aria-label="Filter transaction status"
              className="field-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PlatformTransactionStatus)}
            >
              <option value="all">All statuses</option>
              <option value="succeeded">Succeeded</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </form>
        </search>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            <IconDownload /> <span>Export CSV</span>
          </button>
          {isSuperAdmin ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={gyms.length === 0}
              onClick={() => {
                setGymId(gyms[0]?.id ?? '');
                setErrorMsg(null);
                setRecordOpen(true);
              }}
            >
              <IconPlus /> <span>Record Billing Entry</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="table-wrapper" tabIndex={0} role="region" aria-label="Platform transactions table">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Transaction ID</th>
              <th scope="col">Gym</th>
              <th scope="col" className="num-col">Amount</th>
              <th scope="col">Date</th>
              <th scope="col">Payment Method</th>
              <th scope="col">Status</th>
              <th scope="col" className="num-col">Invoice</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem' }}>
                  No billing transactions match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((tx) => (
                <tr key={tx.id}>
                  <th scope="row" className="mono">
                    {tx.transaction_ref}
                  </th>
                  <td data-label="Gym">
                    <strong>{tx.gym_name}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{tx.plan_name}</div>
                  </td>
                  <td data-label="Amount" className="num-col tabular-nums">
                    {formatInrFromPaise(tx.amount_paise)}
                  </td>
                  <td data-label="Date">{formatIndiaDate(tx.paid_at.slice(0, 10))}</td>
                  <td data-label="Method" style={{ fontSize: '0.84rem' }}>
                    {formatPlatformLabel(tx.payment_method)}
                  </td>
                  <td data-label="Status">
                    {isSuperAdmin ? (
                      <select
                        aria-label={`Status for ${tx.transaction_ref}`}
                        className="compact-select"
                        value={tx.status}
                        onChange={(e) =>
                          void handleStatusChange(tx.id, e.target.value as PlatformTransactionStatus)
                        }
                      >
                        <option value="succeeded">Succeeded</option>
                        <option value="pending">Pending</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    ) : (
                      <span className="badge badge-info">{formatPlatformLabel(tx.status)}</span>
                    )}
                  </td>
                  <td data-label="Invoice" className="num-col">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mono"
                      onClick={() => setInvoiceTarget(tx)}
                    >
                      {tx.invoice_number}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Record Billing Transaction Dialog */}
      <ModalDialog
        open={recordOpen}
        title="Record Manual Billing Transaction"
        wide
        onClose={() => !saving && setRecordOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRecordOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="sa-tx-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Recording…' : 'Save Entry'}
            </button>
          </>
        }
      >
        <form id="sa-tx-form" className="form-stack" onSubmit={handleCreateSubmit}>
          {errorMsg ? (
            <div className="alert alert-error" role="alert">
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="tx-gym" className="field-label">Gym *</label>
              <select
                id="tx-gym"
                className="field-select"
                value={gymId}
                onChange={(e) => setGymId(e.target.value)}
              >
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="tx-plan" className="field-label">Plan</label>
              <select
                id="tx-plan"
                className="field-select"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="tx-amt" className="field-label">Amount (INR) *</label>
              <input
                id="tx-amt"
                type="number"
                min="0"
                className="field-input"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="tx-cycle" className="field-label">Billing cycle</label>
              <select
                id="tx-cycle"
                className="field-select"
                value={cycle}
                onChange={(e) => setCycle(e.target.value as BillingCycle)}
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="tx-method" className="field-label">Method</label>
              <select
                id="tx-method"
                className="field-select"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="manual_upi">Manual UPI Transfer</option>
                <option value="bank_transfer">Bank Transfer / NEFT</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="tx-status" className="field-label">Status</label>
              <select
                id="tx-status"
                className="field-select"
                value={txStatus}
                onChange={(e) => setTxStatus(e.target.value as PlatformTransactionStatus)}
              >
                <option value="pending">Pending Verification</option>
                <option value="succeeded">Succeeded (Manual Entry)</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="tx-notes" className="field-label">Reference / Notes</label>
            <input
              id="tx-notes"
              type="text"
              className="field-input"
              placeholder="UTR number or invoice remark"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
      </ModalDialog>

      {/* Invoice Modal */}
      <ModalDialog
        open={Boolean(invoiceTarget)}
        title={invoiceTarget ? `Invoice ${invoiceTarget.invoice_number}` : 'Invoice'}
        onClose={() => setInvoiceTarget(null)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setInvoiceTarget(null)}>
            Close
          </button>
        }
      >
        {invoiceTarget ? (
          <dl className="sa-dl">
            <div>
              <dt>Invoice No.</dt>
              <dd className="mono">{invoiceTarget.invoice_number}</dd>
            </div>
            <div>
              <dt>Transaction Ref</dt>
              <dd className="mono">{invoiceTarget.transaction_ref}</dd>
            </div>
            <div>
              <dt>Billed Workspace</dt>
              <dd>{invoiceTarget.gym_name}</dd>
            </div>
            <div>
              <dt>Subscription Plan</dt>
              <dd>{invoiceTarget.plan_name} ({invoiceTarget.billing_cycle})</dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd className="tabular-nums">{formatInrFromPaise(invoiceTarget.amount_paise)}</dd>
            </div>
            <div>
              <dt>Entry Type</dt>
              <dd>{invoiceTarget.is_gateway_verified ? 'Online Payment' : 'Manual Entry'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{formatPlatformLabel(invoiceTarget.status)}</dd>
            </div>
          </dl>
        ) : null}
      </ModalDialog>
    </div>
  );
}
