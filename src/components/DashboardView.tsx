import { useEffect, useState } from 'react';
import { formatIndiaDate, formatIndiaTime } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { DashboardSummary, MemberSummary } from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';

interface DashboardViewProps {
  refreshKey: number;
  onOpenMember: (memberId: string) => void;
  onNewMember: () => void;
  onRecordPayment: (memberId?: string) => void;
  onGoToSection: (route: 'members' | 'payments' | 'attendance') => void;
  onDataMutated: () => void;
}

export function DashboardView({
  refreshKey,
  onOpenMember,
  onNewMember,
  onRecordPayment,
  onGoToSection,
  onDataMutated,
}: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [allMembers, setAllMembers] = useState<MemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [checkinMemberId, setCheckinMemberId] = useState('');
  const [checkinNote, setCheckinNote] = useState('');
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [checkinFeedback, setCheckinFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([gymService.getDashboardSummary(), gymService.listMembers()])
      .then(([dash, members]) => {
        if (cancelled) return;
        setSummary(dash);
        setAllMembers(members);
        if (!checkinMemberId && members.length > 0) {
          setCheckinMemberId(members[0].id);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ServiceError ? err.message : 'Could not load dashboard.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  async function handleQuickCheckin() {
    if (!checkinMemberId) return;
    setCheckinBusy(true);
    setCheckinFeedback(null);
    try {
      const record = await gymService.checkInMember(checkinMemberId, checkinNote);
      setCheckinNote('');
      setCheckinFeedback({
        type: 'success',
        text: `Checked in ${record.member_name} (${record.member_code}) at ${formatIndiaTime(record.checked_in_at)}.`,
      });
      onDataMutated();
    } catch (err) {
      setCheckinFeedback({
        type: 'error',
        text: err instanceof ServiceError ? err.message : 'Unable to mark attendance.',
      });
    } finally {
      setCheckinBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="loading-state" role="status">
        <p>Loading reception dashboard…</p>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="alert alert-error" role="alert">
        <span>{error ?? 'Dashboard data unavailable.'}</span>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Reception Dashboard</h1>
          <p className="page-subtitle">
            Operational overview for {formatIndiaDate(summary.today_ist)} (IST). Validity and
            payment dues are tracked independently.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onRecordPayment()}>
            + Record Payment
          </button>
          <button type="button" className="btn btn-primary" onClick={onNewMember}>
            + New Member
          </button>
        </div>
      </div>

      <section aria-label="Key metrics" className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Active Memberships</span>
          <span className="kpi-value tabular-nums">{summary.active_memberships}</span>
          <span className="kpi-meta">Out of {summary.total_members} registered members</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Expiring in 7 Days</span>
          <span className="kpi-value tabular-nums">{summary.expiring_within_7_days}</span>
          <span className="kpi-meta">{summary.expired_memberships} expired awaiting renewal</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Outstanding Dues</span>
          <span className="kpi-value tabular-nums">
            {formatInrFromPaise(summary.outstanding_dues_paise)}
          </span>
          <span className="kpi-meta">
            Across {summary.members_with_dues_count} member
            {summary.members_with_dues_count === 1 ? '' : 's'}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Today&apos;s Check-ins</span>
          <span className="kpi-value tabular-nums">{summary.today_checkins_count}</span>
          <span className="kpi-meta">Logged at reception desk today</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Manual Collections</span>
          <span className="kpi-value tabular-nums">
            {formatInrFromPaise(summary.today_collections_paise)}
          </span>
          <span className="kpi-meta tabular-nums">
            Month net: {formatInrFromPaise(summary.month_collections_paise)}
          </span>
        </div>
      </section>

      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-labelledby="quick-checkin-h">
        <div className="card-header">
          <h2 id="quick-checkin-h" className="card-title">
            Quick Reception Check-in
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onGoToSection('attendance')}
          >
            Open Attendance Desk
          </button>
        </div>

        {checkinFeedback ? (
          <div
            className={`alert ${checkinFeedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
            role={checkinFeedback.type === 'error' ? 'alert' : 'status'}
            style={{ marginBlockEnd: '0.875rem' }}
          >
            <span>{checkinFeedback.text}</span>
          </div>
        ) : null}

        <div className="toolbar" style={{ marginBlockEnd: 0 }}>
          <div className="field" style={{ flex: '2 1 240px' }}>
            <label htmlFor="dash-checkin-member" className="field-label">
              Select member
            </label>
            <select
              id="dash-checkin-member"
              className="field-select"
              value={checkinMemberId}
              onChange={(e) => setCheckinMemberId(e.target.value)}
            >
              {allMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.full_name} ({formatIndiaPhone(m.phone)})
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ flex: '1 1 180px' }}>
            <label htmlFor="dash-checkin-note" className="field-label">
              Desk note (optional)
            </label>
            <input
              id="dash-checkin-note"
              type="text"
              className="field-input"
              placeholder="e.g. Morning floor"
              value={checkinNote}
              onChange={(e) => setCheckinNote(e.target.value)}
            />
          </div>
          <div style={{ alignSelf: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkinBusy || !checkinMemberId}
              onClick={handleQuickCheckin}
            >
              {checkinBusy ? 'Checking in…' : 'Mark Check-in'}
            </button>
          </div>
        </div>
      </section>

      <div className="two-col-grid" style={{ marginBlockEnd: '1rem' }}>
        <section className="card" aria-labelledby="expiring-heading">
          <div className="card-header">
            <h2 id="expiring-heading" className="card-title">
              Expiring Soon &amp; Expired
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onGoToSection('members')}
            >
              All Members
            </button>
          </div>

          {summary.expiring_members.length === 0 ? (
            <div className="empty-state">
              <h3>No upcoming expiries</h3>
              <p>Every active member has more than 7 days left on their plan.</p>
            </div>
          ) : (
            <div
              className="table-wrapper"
              tabIndex={0}
              role="region"
              aria-labelledby="expiring-heading"
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Validity</th>
                    <th scope="col">End Date</th>
                    <th scope="col" className="num-col">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.expiring_members.map((m) => (
                    <tr key={m.id}>
                      <th scope="row">
                        <div>{m.full_name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                          {m.member_code} • {formatIndiaPhone(m.phone)}
                        </div>
                      </th>
                      <td data-label="Validity">
                        <ValidityStatusBadge
                          validity={m.validity}
                          daysRemaining={m.days_remaining}
                        />
                      </td>
                      <td data-label="End Date" className="tabular-nums">
                        {m.latest_membership ? formatIndiaDate(m.latest_membership.end_date) : '—'}
                      </td>
                      <td data-label="Action" className="num-col">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onOpenMember(m.id)}
                        >
                          View / Renew
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="dues-heading">
          <div className="card-header">
            <h2 id="dues-heading" className="card-title">
              Outstanding Dues (INR)
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onGoToSection('payments')}
            >
              Payment Ledger
            </button>
          </div>

          {summary.dues_members.length === 0 ? (
            <div className="empty-state">
              <h3>All balances settled</h3>
              <p>No members currently have pending membership dues.</p>
            </div>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="dues-heading">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Validity</th>
                    <th scope="col" className="num-col">
                      Balance Due
                    </th>
                    <th scope="col" className="num-col">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.dues_members.map((m) => (
                    <tr key={m.id}>
                      <th scope="row">
                        <div>{m.full_name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                          <PaymentStatusPill status={m.payment_status} />
                        </div>
                      </th>
                      <td data-label="Validity">
                        <ValidityStatusBadge
                          validity={m.validity}
                          daysRemaining={m.days_remaining}
                        />
                      </td>
                      <td data-label="Balance Due" className="num-col tabular-nums">
                        <strong>{formatInrFromPaise(m.outstanding_dues_paise)}</strong>
                      </td>
                      <td data-label="Action" className="num-col">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onRecordPayment(m.id)}
                        >
                          Collect ₹
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="recent-checkins-heading">
        <div className="card-header">
          <h2 id="recent-checkins-heading" className="card-title">
            Today&apos;s Check-ins ({summary.today_checkins_count})
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onGoToSection('attendance')}
          >
            View All Check-ins
          </button>
        </div>

        {summary.recent_checkins.length === 0 ? (
          <div className="empty-state">
            <h3>No check-ins logged today</h3>
            <p>Use Quick Reception Check-in above when a member arrives.</p>
          </div>
        ) : (
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-labelledby="recent-checkins-heading"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Time (IST)</th>
                  <th scope="col">Membership Status</th>
                  <th scope="col">Note</th>
                  <th scope="col" className="num-col">
                    Profile
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.recent_checkins.map((att) => (
                  <tr key={att.id}>
                    <th scope="row">
                      {att.member_name} ({att.member_code})
                    </th>
                    <td data-label="Time (IST)" className="tabular-nums">
                      {formatIndiaTime(att.checked_in_at)}
                    </td>
                    <td data-label="Membership Status">
                      <ValidityStatusBadge
                        validity={att.validity_at_view}
                        daysRemaining={att.days_remaining_at_view}
                      />
                    </td>
                    <td data-label="Note">{att.note || '—'}</td>
                    <td data-label="Profile" className="num-col">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onOpenMember(att.member_id)}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
