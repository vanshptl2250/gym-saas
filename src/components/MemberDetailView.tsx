import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { getIstMonthKey } from '../lib/calendar';
import {
  formatIndiaDate,
  formatIndiaDateTime,
  formatIndiaTime,
  getTodayIstIso,
} from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { formatPaymentMethod } from '../lib/paymentMethod';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { resolveGymEntitlements } from '../lib/planFeatures';
import { buildMembershipReminderMessage, openWhatsAppChat } from '../lib/whatsapp';
import type { MemberDetailResult } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type {
  AttendanceView,
  GymPlanLimits,
  Member,
  MemberSummary,
  PaymentView,
  UserRole,
} from '../types/domain';
import { AttendanceCalendarBoard } from './AttendanceCalendarBoard';
import { LedgerEntryTypeBadge, PaymentStatusPill, ValidityStatusBadge } from './Badges';
import { CopyButton } from './CopyButton';
import { IconAttendance, IconPayments, IconPlans, IconWhatsApp } from './Icons';
import { PageLoader } from './PageLoader';

interface MemberDetailViewProps {
  memberId: string;
  userRole: UserRole;
  gymName?: string;
  refreshKey: number;
  onBack: () => void;
  onEditMember: (member: Member) => void;
  onAssignOrRenew: (member: MemberSummary) => void;
  onRecordPayment: (memberId: string) => void;
  onOpenReceipt: (payment: PaymentView) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function MemberDetailView({
  memberId,
  userRole,
  gymName = 'GYM OS',
  refreshKey,
  onBack,
  onEditMember,
  onAssignOrRenew,
  onRecordPayment,
  onOpenReceipt,
  onNotify,
  onDataMutated,
}: MemberDetailViewProps) {
  const todayIst = getTodayIstIso();
  const caps = getRoleCapabilities(userRole);
  const [detail, setDetail] = useState<MemberDetailResult | null>(null);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [togglingDate, setTogglingDate] = useState<string | null>(null);
  const [unmarkingId, setUnmarkingId] = useState<string | null>(null);
  const [attDate, setAttDate] = useState(todayIst);
  const [attNote, setAttNote] = useState('');
  const [calendarMonth, setCalendarMonth] = useState(() => getIstMonthKey(todayIst));
  const [activeTab, setActiveTab] = useState<'memberships' | 'payments' | 'attendance'>('memberships');
  const memberCodeElId = useId();

  useEffect(() => {
    if (!caps.viewFinancials && activeTab === 'payments') {
      setActiveTab('memberships');
    }
  }, [caps.viewFinancials, activeTab]);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceView>();
    for (const att of detail?.attendance ?? []) {
      map.set(att.checkin_date_ist, att);
    }
    return map;
  }, [detail]);

  const monthPresentCount = useMemo(() => {
    let count = 0;
    for (const att of detail?.attendance ?? []) {
      if (att.checkin_date_ist.startsWith(calendarMonth)) {
        count += 1;
      }
    }
    return count;
  }, [detail, calendarMonth]);

  useEffect(() => {
    let cancelled = false;
    const isDifferentMember = !detail || detail.member.id !== memberId;
    if (isDifferentMember) {
      setLoading(true);
    }
    setError(null);
    Promise.all([
      gymService.getMemberDetail(memberId),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([res, limits]) => {
        if (!cancelled) {
          setDetail(res);
          setPlanLimits(limits);
        }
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

  async function handleCheckin(targetDate?: string, noteText = '') {
    if (!detail) return;
    setCheckingIn(true);
    try {
      const att = await gymService.checkInMember(detail.member.id, noteText, targetDate);
      if (targetDate) {
        setAttNote('');
      }
      setDetail((prev) => {
        if (!prev) return prev;
        const nextAttendance = [att, ...prev.attendance.filter((a) => a.id !== att.id)].sort(
          (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
        );
        return {
          ...prev,
          member: {
            ...prev.member,
            last_checkin_at: nextAttendance[0]?.checked_in_at ?? null,
          },
          attendance: nextAttendance,
        };
      });
      onNotify(
        'success',
        `Marked ${detail.member.full_name} present on ${formatIndiaDate(att.checkin_date_ist)} at ${formatIndiaTime(att.checked_in_at)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  }

  function handleBackdatedSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void handleCheckin(attDate || todayIst, attNote);
  }

  async function handleOwnerUnmark(att: AttendanceView) {
    setUnmarkingId(att.id);
    try {
      await gymService.unmarkAttendance(att.id);
      setDetail((prev) => {
        if (!prev) return prev;
        const nextAttendance = prev.attendance.filter((a) => a.id !== att.id);
        return {
          ...prev,
          member: {
            ...prev.member,
            last_checkin_at: nextAttendance[0]?.checked_in_at ?? null,
          },
          attendance: nextAttendance,
        };
      });
      onNotify(
        'info',
        `Unmarked ${detail?.member.full_name ?? 'member'}'s attendance for ${formatIndiaDate(att.checkin_date_ist)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Unable to unmark attendance.');
    } finally {
      setUnmarkingId(null);
    }
  }

  async function handleOwnerToggleDate(dateIso: string, existingRecord?: AttendanceView) {
    if (!detail) return;
    setTogglingDate(dateIso);
    try {
      if (existingRecord) {
        await gymService.unmarkAttendance(existingRecord.id);
        setDetail((prev) => {
          if (!prev) return prev;
          const nextAttendance = prev.attendance.filter((a) => a.id !== existingRecord.id);
          return {
            ...prev,
            member: {
              ...prev.member,
              last_checkin_at: nextAttendance[0]?.checked_in_at ?? null,
            },
            attendance: nextAttendance,
          };
        });
        onNotify(
          'info',
          `Unmarked ${detail.member.full_name} on ${formatIndiaDate(dateIso)}.`,
        );
      } else {
        const att = await gymService.checkInMember(detail.member.id, 'Owner attendance entry', dateIso);
        setDetail((prev) => {
          if (!prev) return prev;
          const nextAttendance = [att, ...prev.attendance.filter((a) => a.id !== att.id)].sort(
            (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
          );
          return {
            ...prev,
            member: {
              ...prev.member,
              last_checkin_at: nextAttendance[0]?.checked_in_at ?? null,
            },
            attendance: nextAttendance,
          };
        });
        onNotify(
          'success',
          `Marked ${detail.member.full_name} present on ${formatIndiaDate(att.checkin_date_ist)}.`,
        );
      }
      onDataMutated();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ServiceError ? err.message : 'Could not update date attendance.',
      );
    } finally {
      setTogglingDate(null);
    }
  }

  if (loading) {
    return <PageLoader label="Loading member profile…" />;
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
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={onBack}
        style={{ marginBlockEnd: '0.5rem', paddingInlineStart: 0 }}
      >
        ← Back to Members
      </button>

      {/* Member Hero Card */}
      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-label="Member summary">
        <div className="page-header" style={{ marginBlockEnd: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', minInlineSize: 0 }}>
            <span className="avatar-circle avatar-circle-lg" aria-hidden="true">
              {getInitials(member.full_name)}
            </span>
            <div style={{ minInlineSize: 0 }}>
              <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <span>{member.full_name}</span>
                <span
                  id={memberCodeElId}
                  className="mono"
                  style={{
                    fontSize: '0.68em',
                    padding: '0.15rem 0.55rem',
                    borderRadius: '999px',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                    border: '1px solid var(--accent-border)',
                  }}
                >
                  {member.member_code}
                </span>
                <CopyButton
                  targetId={memberCodeElId}
                  label={`Copy Attendance ID ${member.member_code}`}
                  compactLabel="Copy ID"
                />
              </h1>
              <p className="page-subtitle" style={{ marginBlockStart: '0.2rem' }}>
                {caps.manageMembers ? (
                  <>
                    {formatPhoneDisplay(member.phone, member.phone_country_code)}
                    {member.email ? ` • ${member.email}` : ''} •{' '}
                  </>
                ) : null}
                Joined {formatIndiaDate(member.joined_at)}
              </p>
            </div>
          </div>

          <div className="header-actions">
            {caps.manageMembers ? (
              (() => {
                const waLocked = !resolveGymEntitlements(planLimits).whatsappBroadcast;
                return (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={waLocked}
                title={
                  waLocked
                    ? 'WhatsApp reminders require Enterprise plan'
                    : undefined
                }
                onClick={() => {
                  const msg = buildMembershipReminderMessage({
                    memberName: member.full_name,
                    gymName,
                    planName: member.latest_membership?.plan_name_snapshot,
                    validity: member.validity,
                    daysRemaining: member.days_remaining,
                    endDate: member.latest_membership?.end_date,
                    duesPaise: member.outstanding_dues_paise,
                  });
                  if (!openWhatsAppChat(member.phone, member.phone_country_code, msg)) {
                    onNotify('error', 'Member phone number is missing or invalid.');
                  }
                }}
              >
                <IconWhatsApp />
                <span>
                  {waLocked
                    ? 'WhatsApp (Enterprise Only)'
                    : member.validity === 'expired' || member.validity === 'expiring_soon'
                      ? 'Send Expiry WhatsApp'
                      : 'WhatsApp'}
                </span>
              </button>
                );
              })()
            ) : null}
            {caps.markTodayAttendance ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={checkingIn || member.status !== 'active'}
                onClick={() => handleCheckin()}
              >
                {checkingIn ? 'Checking in…' : 'Mark Check-in'}
              </button>
            ) : null}
            {caps.manageMembers ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onEditMember(member)}
              >
                Edit Details
              </button>
            ) : null}
            {caps.recordPayments ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onRecordPayment(member.id)}
              >
                Record Payment
              </button>
            ) : null}
            {caps.assignPlans ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onAssignOrRenew(member)}
              >
                {memberships.length > 0 ? 'Renew / Add Plan' : 'Assign Plan'}
              </button>
            ) : null}
          </div>
        </div>

        {member.status === 'inactive' ? (
          <div className="alert alert-error" role="status" style={{ marginBlockEnd: '1rem' }}>
            <span>
              <strong>Inactive Account:</strong>{' '}
              {member.validity === 'expired'
                ? 'Membership has expired, so this account is inactive and blocked from QR check-in until renewed.'
                : caps.assignPlans
                  ? 'Account is currently inactive. Assign or renew a membership plan to reactivate.'
                  : 'Account is currently inactive. Ask reception or a manager to assign a membership plan.'}
            </span>
            {caps.assignPlans ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onAssignOrRenew(member)}
              >
                {memberships.length > 0 ? 'Renew Plan Now' : 'Assign Plan Now'}
              </button>
            ) : null}
          </div>
        ) : null}

        <div
          className={caps.viewFinancials ? 'kpi-grid-4' : 'kpi-grid-3'}
          style={{ marginBlockEnd: 0 }}
        >
          <div className="kpi-card kpi-card-accent">
            <span className="kpi-label">Membership Validity</span>
            <div style={{ marginBlockStart: '0.15rem' }}>
              <ValidityStatusBadge
                validity={member.validity}
                daysRemaining={member.days_remaining}
              />
            </div>
            <span className="kpi-meta">
              {member.latest_membership
                ? `${member.latest_membership.plan_name_snapshot} (until ${formatIndiaDate(member.latest_membership.end_date)})`
                : 'No plan assigned yet'}
            </span>
          </div>

          {caps.viewFinancials ? (
            <div className={`kpi-card ${member.outstanding_dues_paise > 0 ? 'kpi-card-danger' : 'kpi-card-accent'}`}>
              <span className="kpi-label">Outstanding Dues</span>
              <span className="kpi-value tabular-nums">
                {formatInrFromPaise(member.outstanding_dues_paise)}
              </span>
              <div>
                <PaymentStatusPill status={member.payment_status} />
              </div>
            </div>
          ) : null}

          <div className="kpi-card kpi-card-info">
            <span className="kpi-label">Last Check-in</span>
            <span style={{ fontWeight: 700, fontSize: '0.98rem' }}>
              {member.last_checkin_at ? formatIndiaDateTime(member.last_checkin_at) : 'Never'}
            </span>
            <span className="kpi-meta">{attendance.length} total visit(s)</span>
          </div>

          <div className="kpi-card">
            <span className="kpi-label">Account &amp; Notes</span>
            <span style={{ fontWeight: 700, fontSize: '0.98rem' }}>
              {member.status === 'active' ? 'Active Account' : 'Inactive Account'}
            </span>
            <span className="kpi-meta">{member.notes || 'No reception notes'}</span>
          </div>
        </div>
      </section>

      {/* Tabbed Member History */}
      <section className="card" aria-label="Member records">
        <div className="tablist" role="tablist" aria-label="Member history sections">
          <button
            type="button"
            id="tab-ms"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === 'memberships'}
            onClick={() => setActiveTab('memberships')}
          >
            Memberships ({memberships.length})
          </button>
          {caps.viewFinancials ? (
            <button
              type="button"
              id="tab-pay"
              role="tab"
              className="tab-btn"
              aria-selected={activeTab === 'payments'}
              onClick={() => setActiveTab('payments')}
            >
              Payments ({payments.length})
            </button>
          ) : null}
          <button
            type="button"
            id="tab-att"
            role="tab"
            className="tab-btn"
            aria-selected={activeTab === 'attendance'}
            onClick={() => setActiveTab('attendance')}
          >
            Attendance ({attendance.length})
          </button>
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-ms"
          hidden={activeTab !== 'memberships'}
        >
          {memberships.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <IconPlans />
              </div>
              <h3>No memberships assigned</h3>
              <p>
                {caps.assignPlans
                  ? 'Assign a plan to start tracking membership validity.'
                  : 'No plan has been assigned yet.'}
              </p>
              {caps.assignPlans ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onAssignOrRenew(member)}
                >
                  Assign Plan
                </button>
              ) : null}
            </div>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Membership history">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Plan</th>
                    <th scope="col">Period</th>
                    <th scope="col">Validity</th>
                    {caps.viewFinancials ? (
                      <>
                        <th scope="col" className="num-col">
                          Fee
                        </th>
                        <th scope="col" className="num-col">
                          Paid
                        </th>
                        <th scope="col" className="num-col">
                          Due
                        </th>
                      </>
                    ) : null}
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
                      {caps.viewFinancials ? (
                        <>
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
                        </>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {caps.viewFinancials ? (
          <div
            role="tabpanel"
            aria-labelledby="tab-pay"
            hidden={activeTab !== 'payments'}
          >
          {payments.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <IconPayments />
              </div>
              <h3>No payments recorded</h3>
              <p>Record a UPI, cash, card, or bank transfer payment.</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onRecordPayment(member.id)}
              >
                Record Payment
              </button>
            </div>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Payment history">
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
                      <th scope="row" className="cell-nowrap">
                        <span className="mono">{p.receipt_number}</span>
                        {p.entry_type === 'reversal' || p.is_reversed ? (
                          <div style={{ marginBlockStart: '0.2rem' }}>
                            <LedgerEntryTypeBadge entryType={p.entry_type} isReversed={p.is_reversed} />
                          </div>
                        ) : null}
                      </th>
                      <td data-label="Date" className="tabular-nums cell-nowrap">
                        {formatIndiaDate(p.payment_date)}
                      </td>
                      <td data-label="Mode / Ref">
                        <span style={{ fontWeight: 600 }}>{formatPaymentMethod(p.method, 'short')}</span>
                        {p.reference ? ` • ${p.reference}` : ''}
                      </td>
                      <td data-label="Amount (INR)" className="num-col tabular-nums cell-nowrap">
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
          </div>
        ) : null}

        <div
          role="tabpanel"
          aria-labelledby="tab-att"
          hidden={activeTab !== 'attendance'}
        >
          <div style={{ marginBlockEnd: '0.85rem' }}>
            <AttendanceCalendarBoard
              monthKey={calendarMonth}
              todayIst={todayIst}
              title="Monthly Attendance Calendar"
              subtitle={
                caps.backfillAttendance
                  ? 'Click any date in any month to mark Present or unmark attendance.'
                  : 'Green dates show recorded check-ins.'
              }
              summaryPill={`${monthPresentCount} day${monthPresentCount === 1 ? '' : 's'} present`}
              selectedDate={caps.backfillAttendance ? null : attDate}
              onChangeMonth={setCalendarMonth}
              onJumpToday={() => {
                setAttDate(todayIst);
              }}
              onSelectDate={(dateIso) => {
                if (caps.backfillAttendance) {
                  void handleOwnerToggleDate(dateIso, attendanceByDate.get(dateIso));
                } else {
                  setAttDate(todayIst);
                }
              }}
              renderDayMeta={(dateIso, isFuture) => {
                if (isFuture) {
                  return {
                    badgeText: '—',
                    intensity: 'none',
                    ariaStatus: 'Future date',
                    pressed: false,
                  };
                }
                const existing = attendanceByDate.get(dateIso);
                const busy = togglingDate === dateIso;
                if (existing) {
                  return {
                    badgeText: caps.backfillAttendance ? '✓ Unmark' : '✓ Present',
                    isMarked: true,
                    intensity: 'high',
                    busy,
                    pressed: true,
                    ariaStatus:
                      caps.backfillAttendance
                        ? `Present at ${formatIndiaTime(existing.checked_in_at)}, click to unmark`
                        : `Present at ${formatIndiaTime(existing.checked_in_at)}`,
                  };
                }
                return {
                  badgeText: caps.backfillAttendance ? '+ Mark' : '—',
                  isMarked: false,
                  intensity: 'none',
                  busy,
                  pressed: false,
                  ariaStatus: caps.backfillAttendance ? 'Not marked, click to mark present' : 'Not marked',
                };
              }}
              legend={[
                { tone: 'marked', label: 'Present' },
                { tone: 'today', label: 'Today (IST)' },
              ]}
            />
          </div>

          <form
            className="toolbar"
            style={{
              padding: '0.75rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
            }}
            onSubmit={handleBackdatedSubmit}
          >
            <div className="field" style={{ flex: '0 1 180px' }}>
              <label htmlFor="member-att-date" className="field-label">
                {caps.backfillAttendance ? 'Date (Today or previous IST)' : 'Date (Today IST)'}
              </label>
              <input
                id="member-att-date"
                type="date"
                className="field-input"
                max={todayIst}
                min={caps.backfillAttendance ? undefined : todayIst}
                value={caps.backfillAttendance ? attDate : todayIst}
                onChange={(e) => {
                  if (!caps.backfillAttendance) return;
                  const next = e.target.value;
                  setAttDate(next);
                  if (next) setCalendarMonth(getIstMonthKey(next));
                }}
              />
            </div>
            <div className="field" style={{ flex: '1 1 180px' }}>
              <label htmlFor="member-att-note" className="field-label">
                Note (optional)
              </label>
              <input
                id="member-att-note"
                type="text"
                className="field-input"
                placeholder="e.g. Morning check-in"
                value={attNote}
                onChange={(e) => setAttNote(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ alignSelf: 'flex-end' }}
              disabled={
                checkingIn ||
                !attDate ||
                (member.status !== 'active' && (!caps.backfillAttendance || attDate >= todayIst))
              }
            >
              {checkingIn ? 'Saving…' : 'Mark Attendance'}
            </button>
          </form>

          {attendance.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <IconAttendance />
              </div>
              <h3>No check-ins recorded yet</h3>
              <p>Use Mark Check-in above when the member arrives at reception.</p>
            </div>
          ) : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Attendance history">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Checked in (IST)</th>
                    <th scope="col">Recorded By</th>
                    <th scope="col">Note</th>
                    {caps.backfillAttendance ? (
                      <th scope="col" className="num-col">
                        Action
                      </th>
                    ) : null}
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
                      {caps.backfillAttendance ? (
                        <td data-label="Action" className="num-col">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ color: 'var(--danger)' }}
                            disabled={unmarkingId === a.id}
                            onClick={() => handleOwnerUnmark(a)}
                          >
                            {unmarkingId === a.id ? 'Removing…' : 'Unmark'}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
