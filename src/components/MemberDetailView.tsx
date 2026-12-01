import { useEffect, useState } from 'react';
import { formatIndiaDate, formatIndiaDateTime } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MemberDetailResult } from '../services/gymService';
import type { Member, MemberSummary, PaymentView } from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';

interface MemberDetailViewProps {
  memberId: string;
  refreshKey: number;
  onBack: () => void;
  onEditMember: (member: Member) => void;
  onAssignOrRenew: (member: MemberSummary) => void;
  onRecordPayment: (memberId: string) => void;
  onOpenReceipt: (payment: PaymentView) => void;
  onDataMutated: () => void;
}

export function MemberDetailView({
  memberId,
  refreshKey,
  onBack,
  onEditMember,
  onAssignOrRenew,
  onRecordPayment,
  onOpenReceipt,
  onDataMutated,
}: MemberDetailViewProps) {
  const [detail, setDetail] = useState<MemberDetailResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinMsg, setCheckinMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [checkingIn, setCheckingIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    gymService
      .getMemberDetail(memberId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load member profile.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberId, refreshKey]);

  async function handleCheckin() {
    if (!detail) return;
    setCheckingIn(true);
    setCheckinMsg(null);
    try {
      const att = await gymService.checkInMember(detail.member.id);
      setCheckinMsg({
        type: 'success',
        text: `Checked in at ${formatIndiaDateTime(att.checked_in_at)}.`,
      });
      onDataMutated();
    } catch (err) {
      setCheckinMsg({
        type: 'error',
        text: err instanceof ServiceError ? err.message : 'Check-in failed.',
      });
    } finally {
      setCheckingIn(false);
    }
  }

  if (loading) {
    return (
      <div className="loading-state" role="status">
        <p>Loading member profile…</p>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="form-stack">
        <div>
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            ← Back to Members
          </button>
        </div>
        <div className="alert alert-error" role="alert">
          <span>{error ?? 'Member not found.'}</span>
        </div>
      </div>
    );
  }

  const { member, memberships, payments, attendance } = detail;

  return (
    <div>
      <div className="page-header">
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onBack}
            style={{ marginBlockEnd: '0.375rem', paddingInlineStart: 0 }}
          >
            ← Back to Members
          </button>
          <h1 className="page-title">
            {member.full_name}{' '}
            <span className="mono" style={{ fontSize: '0.9em', color: 'var(--text-secondary)' }}>
              ({member.member_code})
            </span>
          </h1>
          <p className="page-subtitle">
            {formatIndiaPhone(member.phone)}
            {member.email ? ` • ${member.email}` : ''} • Joined {formatIndiaDate(member.joined_at)}
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={checkingIn}
            onClick={handleCheckin}
          >
            {checkingIn ? 'Checking in…' : 'Mark Check-in'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onEditMember(member)}
          >
            Edit Details
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onRecordPayment(member.id)}
          >
            Record Payment
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onAssignOrRenew(member)}
          >
            {memberships.length > 0 ? 'Renew / Add Plan' : 'Assign Plan'}
          </button>
        </div>
      </div>

      {checkinMsg ? (
        <div
          className={`alert ${checkinMsg.type === 'success' ? 'alert-success' : 'alert-error'}`}
          role={checkinMsg.type === 'error' ? 'alert' : 'status'}
          style={{ marginBlockEnd: '1rem' }}
        >
          <span>{checkinMsg.text}</span>
        </div>
      ) : null}

      <div className="detail-grid">
        <aside className="form-stack">
          <section className="card" aria-label="Member status summary">
            <h2 className="card-title" style={{ marginBlockEnd: '0.875rem' }}>
              Standing &amp; Account
            </h2>
            <dl className="receipt-rows">
              <div className="receipt-row">
                <dt>Membership Validity</dt>
                <dd>
                  <ValidityStatusBadge
                    validity={member.validity}
                    daysRemaining={member.days_remaining}
                  />
                </dd>
              </div>
              <div className="receipt-row">
                <dt>Payment Status</dt>
                <dd>
                  <PaymentStatusPill status={member.payment_status} />
                </dd>
              </div>
              <div className="receipt-row">
                <dt>Outstanding Dues</dt>
                <dd className="tabular-nums">
                  {formatInrFromPaise(member.outstanding_dues_paise, { showDecimals: 'always' })}
                </dd>
              </div>
              <div className="receipt-row">
                <dt>Account Status</dt>
                <dd>{member.status === 'active' ? 'Active' : 'Inactive'}</dd>
              </div>
              <div className="receipt-row">
                <dt>Date of Birth</dt>
                <dd>{member.date_of_birth ? formatIndiaDate(member.date_of_birth) : '—'}</dd>
              </div>
              <div className="receipt-row">
                <dt>Last Check-in</dt>
                <dd>{member.last_checkin_at ? formatIndiaDateTime(member.last_checkin_at) : '—'}</dd>
              </div>
            </dl>
            {member.notes ? (
              <div style={{ marginBlockStart: '0.875rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                <strong>Notes:</strong> {member.notes}
              </div>
            ) : null}
          </section>
        </aside>

        <div className="form-stack">
          <section className="card" aria-labelledby="ms-history-h">
            <div className="card-header">
              <h2 id="ms-history-h" className="card-title">
                Membership History ({memberships.length})
              </h2>
            </div>

            {memberships.length === 0 ? (
              <div className="empty-state">
                <h3>No memberships assigned</h3>
                <p>Assign a membership plan to track validity and dues.</p>
              </div>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="ms-history-h">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Plan</th>
                      <th scope="col">Period</th>
                      <th scope="col">Validity</th>
                      <th scope="col" className="num-col">
                        Fee
                      </th>
                      <th scope="col" className="num-col">
                        Paid
                      </th>
                      <th scope="col" className="num-col">
                        Due
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberships.map((ms) => (
                      <tr key={ms.id}>
                        <th scope="row">{ms.plan_name_snapshot}</th>
                        <td data-label="Period" className="tabular-nums">
                          {formatIndiaDate(ms.start_date)} – {formatIndiaDate(ms.end_date)}
                        </td>
                        <td data-label="Validity">
                          <ValidityStatusBadge validity={ms.effective_validity} />
                        </td>
                        <td data-label="Fee" className="num-col tabular-nums">
                          {formatInrFromPaise(ms.plan_price_paise)}
                        </td>
                        <td data-label="Paid" className="num-col tabular-nums">
                          {formatInrFromPaise(ms.paid_paise)}
                        </td>
                        <td data-label="Due" className="num-col tabular-nums">
                          {ms.due_paise > 0 ? (
                            <strong style={{ color: 'var(--danger)' }}>
                              {formatInrFromPaise(ms.due_paise)}
                            </strong>
                          ) : (
                            '₹0'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="pay-history-h">
            <div className="card-header">
              <h2 id="pay-history-h" className="card-title">
                Payment &amp; Reversal History ({payments.length})
              </h2>
            </div>

            {payments.length === 0 ? (
              <div className="empty-state">
                <h3>No payments recorded</h3>
                <p>Record a manual UPI, cash, card, or bank transfer payment.</p>
              </div>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="pay-history-h">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Receipt</th>
                      <th scope="col">Date</th>
                      <th scope="col">Mode / Ref</th>
                      <th scope="col" className="num-col">
                        Amount (INR)
                      </th>
                      <th scope="col" className="num-col">
                        Receipt
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <th scope="row">
                          <span className="mono">{p.receipt_number}</span>
                          {p.entry_type === 'reversal' ? (
                            <div>
                              <span className="badge badge-danger">Reversal</span>
                            </div>
                          ) : p.is_reversed ? (
                            <div>
                              <span className="badge badge-neutral">Reversed</span>
                            </div>
                          ) : null}
                        </th>
                        <td data-label="Date" className="tabular-nums">
                          {formatIndiaDate(p.payment_date)}
                        </td>
                        <td data-label="Mode / Ref">
                          <span style={{ textTransform: 'uppercase' }}>{p.method}</span>
                          {p.reference ? ` • ${p.reference}` : ''}
                        </td>
                        <td data-label="Amount (INR)" className="num-col tabular-nums">
                          {formatInrFromPaise(p.amount_paise, { showDecimals: 'always' })}
                        </td>
                        <td data-label="Receipt" className="num-col">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onOpenReceipt(p)}
                          >
                            View / Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="att-history-h">
            <div className="card-header">
              <h2 id="att-history-h" className="card-title">
                Attendance History ({attendance.length})
              </h2>
            </div>

            {attendance.length === 0 ? (
              <div className="empty-state">
                <h3>No check-ins recorded yet</h3>
                <p>Use Mark Check-in above when the member arrives.</p>
              </div>
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="att-history-h">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Checked in (IST)</th>
                      <th scope="col">Recorded By</th>
                      <th scope="col">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a) => (
                      <tr key={a.id}>
                        <th scope="row" className="tabular-nums">
                          {formatIndiaDateTime(a.checked_in_at)}
                        </th>
                        <td data-label="Recorded By">{a.recorded_by_name}</td>
                        <td data-label="Note">{a.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
