import { Suspense, lazy, useEffect, useState } from 'react';
import { formatIndiaDate, formatIndiaTime, getIstGreeting, getTodayIstIso } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { resolveGymEntitlements } from '../lib/planFeatures';
import { buildMembershipReminderMessage, openWhatsAppChat } from '../lib/whatsapp';
import { patchDashboardSummaryWithAttendance } from '../services/projections';
import { gymService, ServiceError } from '../services/serviceManager';
import type {
  DashboardSummary,
  GymPlanLimits,
  MemberSummary,
  UserRole,
} from '../types/domain';
import { PaymentStatusPill, ValidityStatusBadge } from './Badges';
import { AttendanceLineChart, MembershipDonutChart } from './DashboardCharts';
import {
  IconAttendance,
  IconBolt,
  IconCalendarClock,
  IconCheck,
  IconMembers,
  IconPayments,
  IconPlans,
  IconPlus,
  IconWhatsApp,
} from './Icons';
import { MemberQuickLookup } from './MemberQuickLookup';
import { ModalDialog } from './ModalDialog';
import { PageLoader } from './PageLoader';

const loadWhatsAppBroadcastDialog = () => import('./WhatsAppBroadcastDialog');
const WhatsAppBroadcastDialog = lazy(() =>
  loadWhatsAppBroadcastDialog().then((m) => ({ default: m.WhatsAppBroadcastDialog })),
);

interface DashboardViewProps {
  refreshKey: number;
  userRole: UserRole;
  gymId?: string;
  gymName?: string;
  quickMembers: MemberSummary[];
  onOpenMember: (memberId: string) => void;
  onNewMember: () => void;
  onRenewMember: (member: MemberSummary) => void;
  onRecordPayment: (memberId?: string) => void;
  onGoToSection: (route: 'members' | 'payments' | 'attendance') => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

const AVATAR_TONES = ['av-blue', 'av-green', 'av-purple', 'av-amber'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DashboardView({
  refreshKey,
  userRole,
  gymId = 'default',
  gymName = 'GYM OS',
  quickMembers,
  onOpenMember,
  onNewMember,
  onRenewMember,
  onRecordPayment,
  onGoToSection,
  onNotify,
  onDataMutated,
}: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [fallbackMembers, setFallbackMembers] = useState<MemberSummary[]>([]);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const todayIst = getTodayIstIso();
  const caps = getRoleCapabilities(userRole);
  const [chartRange, setChartRange] = useState<'7d' | '14d'>('7d');
  const [deskTab, setDeskTab] = useState<'checkins' | 'expiring' | 'dues'>('checkins');
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [checkinDate, setCheckinDate] = useState(todayIst);
  const [checkinNote, setCheckinNote] = useState('');
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const allMembers = quickMembers.length > 0 ? quickMembers : fallbackMembers;
  const whatsappLocked = !resolveGymEntitlements(planLimits).whatsappBroadcast;
  const liveMemberCount = summary?.total_members ?? allMembers.length;
  const maxMembers = planLimits?.max_members ?? null;
  const memberLimitReached = maxMembers !== null && liveMemberCount >= maxMembers;
  const memberLimitTitle = memberLimitReached
    ? `Member limit reached (${liveMemberCount} / ${maxMembers} on ${planLimits?.plan_name ?? 'your current'} plan). Upgrade your plan to add more members.`
    : undefined;

  useEffect(() => {
    if (!caps.viewFinancials && deskTab === 'dues') {
      setDeskTab('checkins');
    }
    if (!caps.manageMembers && deskTab === 'expiring') {
      setDeskTab('checkins');
    }
  }, [caps.viewFinancials, caps.manageMembers, deskTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading((prev) => prev && !summary);
    setError(null);
    Promise.all([
      gymService.getDashboardSummary(),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([dash, limits]) => {
        if (!cancelled) {
          setSummary(dash);
          setPlanLimits(limits);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Could not load dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (checkinModalOpen && allMembers.length === 0) {
      gymService
        .listMembers()
        .then((list) => setFallbackMembers(list))
        .catch(() => setFallbackMembers([]));
    }
  }, [checkinModalOpen, allMembers.length]);

  useEffect(() => {
    if (!caps.manageMembers) return;
    const warm = () => {
      void loadWhatsAppBroadcastDialog();
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warm, 600);
    return () => window.clearTimeout(timer);
  }, [caps.manageMembers]);

  function openCheckinModal() {
    setCheckinDate(getTodayIstIso());
    setCheckinNote('');
    setCheckinError(null);
    setCheckinModalOpen(true);
  }

  async function handleInstantCheckin(member: MemberSummary) {
    setCheckinBusy(true);
    setCheckinError(null);
    try {
      const targetDate = checkinDate || getTodayIstIso();
      const record = await gymService.checkInMember(member.id, checkinNote, targetDate);
      setSummary((prev) =>
        prev ? patchDashboardSummaryWithAttendance(prev, record, { isNew: true }) : prev,
      );
      setCheckinNote('');
      setCheckinError(null);
      setCheckinModalOpen(false);
      onNotify(
        'success',
        `Marked ${record.member_name} (${record.member_code}) present on ${formatIndiaDate(record.checkin_date_ist)} at ${formatIndiaTime(record.checked_in_at)}.`,
      );
      onDataMutated();
    } catch (err) {
      setCheckinError(
        err instanceof ServiceError ? err.message : 'Unable to mark attendance.',
      );
    } finally {
      setCheckinBusy(false);
    }
  }

  if (loading && !summary) {
    return <PageLoader label="Loading dashboard…" />;
  }

  if (error || !summary) {
    return (
      <div className="alert alert-error" role="alert">
        <span>{error ?? 'Dashboard data unavailable.'}</span>
      </div>
    );
  }

  const seriesPoints =
    chartRange === '7d'
      ? summary.attendance_series_14d.slice(-7)
      : summary.attendance_series_14d;

  return (
    <div className="dash-stack">
      {/* Minimal Greeting Header + Balanced 4-Card KPI Row */}
      <section className="dash-hero-wrap" aria-label="Gym overview and key metrics">
        <div className="dash-minimal-header">
          <div>
            <h1 className="dash-hero-title">{getIstGreeting()}</h1>
            <p className="dash-hero-sub">
              {formatIndiaDate(summary.today_ist)} • {caps.deskSubtitle}
            </p>
          </div>
          <div className="header-actions">
            {caps.manageMembers ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={memberLimitReached}
                title={memberLimitTitle}
                onClick={onNewMember}
              >
                <IconPlus />
                <span>{memberLimitReached ? 'Limit Reached' : 'Add Member'}</span>
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={openCheckinModal}>
              <IconAttendance />
              <span>Check In</span>
            </button>
          </div>
        </div>

        <div className="dash-kpi-deck dash-kpi-deck-minimal">
          <button
            type="button"
            className="kpi-float-card"
            onClick={() => onGoToSection('members')}
          >
            <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
              <IconMembers />
            </span>
            <div className="kpi-float-body">
              <span className="kpi-float-label">Total Members</span>
              <div className="kpi-float-row">
                <strong className="kpi-float-value tabular-nums">{summary.total_members}</strong>
                <span className="kpi-float-delta delta-positive">
                  {summary.active_memberships} active
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            className="kpi-float-card"
            onClick={() => onGoToSection('attendance')}
          >
            <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
              <IconAttendance />
            </span>
            <div className="kpi-float-body">
              <span className="kpi-float-label">Today&apos;s Attendance</span>
              <div className="kpi-float-row">
                <strong className="kpi-float-value tabular-nums">
                  {summary.today_checkins_count}
                </strong>
                <span className="kpi-float-delta delta-positive">Checked in</span>
              </div>
            </div>
          </button>

          {caps.viewFinancials ? (
            <button
              type="button"
              className="kpi-float-card"
              onClick={() => onGoToSection('payments')}
            >
              <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
                <IconPayments />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Monthly Revenue</span>
                <div className="kpi-float-row">
                  <strong className="kpi-float-value tabular-nums">
                    {formatInrFromPaise(summary.month_collections_paise)}
                  </strong>
                  <span className="kpi-float-delta delta-neutral tabular-nums">
                    Collected today: {formatInrFromPaise(summary.today_collections_paise)}
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              className="kpi-float-card"
              onClick={() => onGoToSection('members')}
            >
              <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
                <IconPlans />
              </span>
              <div className="kpi-float-body">
                <span className="kpi-float-label">Active Plans</span>
                <div className="kpi-float-row">
                  <strong className="kpi-float-value tabular-nums">
                    {summary.active_memberships}
                  </strong>
                  <span className="kpi-float-delta delta-neutral">Valid memberships</span>
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            className="kpi-float-card"
            onClick={() => onGoToSection('members')}
          >
            <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
              <IconCalendarClock />
            </span>
            <div className="kpi-float-body">
              <span className="kpi-float-label">
                {caps.manageMembers ? 'Expiring Soon' : 'Expired Accounts'}
              </span>
              <div className="kpi-float-row">
                <strong className="kpi-float-value tabular-nums">
                  {caps.manageMembers ? summary.expiring_within_7_days : summary.expired_memberships}
                </strong>
                <span className="kpi-float-delta delta-warn">
                  {caps.manageMembers
                    ? `${summary.expired_memberships} expired`
                    : `${summary.expiring_within_7_days} expiring`}
                </span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Row 2: Balanced 2-Column Attendance Overview + Quick Actions */}
      <section className="dash-mid-grid" aria-label="Attendance overview and quick actions">
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                <IconAttendance />
              </span>
              <h2 className="card-title">Attendance Overview</h2>
            </div>
            <label htmlFor="dash-chart-range" className="visually-hidden">
              Select chart date range
            </label>
            <select
              id="dash-chart-range"
              className="compact-select"
              value={chartRange}
              onChange={(e) => setChartRange(e.target.value as '7d' | '14d')}
            >
              <option value="7d">Last 7 Days</option>
              <option value="14d">Last 14 Days</option>
            </select>
          </div>
          <AttendanceLineChart points={seriesPoints} />
        </div>

        <div className="card card-quick-actions" aria-labelledby="quick-actions-h">
          <div className="card-header" style={{ marginBlockEnd: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                <IconBolt />
              </span>
              <h2 id="quick-actions-h" className="card-title">
                Quick Actions
              </h2>
            </div>
          </div>

          <div className="quick-actions-stack">
            {caps.manageMembers ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={memberLimitReached}
                title={memberLimitTitle}
                onClick={onNewMember}
              >
                <IconPlus />
                <span>{memberLimitReached ? 'Limit Reached' : 'Add New Member'}</span>
              </button>
            ) : null}
            <button
              type="button"
              className={caps.manageMembers ? 'btn btn-quick-white' : 'btn btn-primary'}
              onClick={openCheckinModal}
            >
              <IconAttendance />
              <span>Mark Attendance</span>
            </button>
            {caps.recordPayments ? (
              <button
                type="button"
                className="btn btn-quick-white"
                onClick={() => onRecordPayment()}
              >
                <IconPayments />
                <span>Collect Payment</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-quick-white"
                onClick={() => onGoToSection('attendance')}
              >
                <IconAttendance />
                <span>Attendance Desk</span>
              </button>
            )}
            {caps.manageMembers ? (
              <button
                type="button"
                className="btn btn-quick-white"
                disabled={whatsappLocked}
                title={
                  whatsappLocked
                    ? 'WhatsApp Broadcast is available on Pro and Enterprise plans only'
                    : undefined
                }
                onMouseEnter={() => {
                  if (!whatsappLocked) void loadWhatsAppBroadcastDialog();
                }}
                onFocus={() => {
                  if (!whatsappLocked) void loadWhatsAppBroadcastDialog();
                }}
                onClick={() => setBroadcastOpen(true)}
              >
                <IconWhatsApp />
                <span>{whatsappLocked ? 'WhatsApp (Pro Only)' : 'WhatsApp Broadcast'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-quick-white"
                onClick={() => onGoToSection('members')}
              >
                <IconMembers />
                <span>Member Directory</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Row 3: Desk Activity Queues + Membership Status */}
      <section className="dash-bottom-grid" aria-label="Desk queues and membership distribution">
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                <IconMembers />
              </span>
              <h2 className="card-title">
                {deskTab === 'checkins'
                  ? "Today's Check-ins"
                  : deskTab === 'expiring'
                    ? 'Expiring Soon & Expired'
                    : 'Outstanding Dues'}
              </h2>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div className="segmented-pills" role="group" aria-label="Filter dashboard desk list">
                <button
                  type="button"
                  className="filter-pill filter-pill-sm"
                  aria-pressed={deskTab === 'checkins'}
                  onClick={() => setDeskTab('checkins')}
                >
                  Check-ins ({summary.today_checkins_count})
                </button>
                {caps.manageMembers ? (
                  <button
                    type="button"
                    className="filter-pill filter-pill-sm"
                    aria-pressed={deskTab === 'expiring'}
                    onClick={() => setDeskTab('expiring')}
                  >
                    Renewals ({summary.expiring_members.length})
                  </button>
                ) : null}
                {caps.viewFinancials ? (
                  <button
                    type="button"
                    className="filter-pill filter-pill-sm"
                    aria-pressed={deskTab === 'dues'}
                    onClick={() => setDeskTab('dues')}
                  >
                    Dues ({summary.members_with_dues_count})
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  onGoToSection(
                    deskTab === 'checkins'
                      ? 'attendance'
                      : deskTab === 'dues' && caps.viewFinancials
                        ? 'payments'
                        : 'members',
                  )
                }
              >
                View All →
              </button>
            </div>
          </div>

          {deskTab === 'checkins' ? (
            summary.recent_checkins.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon" aria-hidden="true">
                  <IconAttendance />
                </div>
                <h3>No check-ins yet today</h3>
                <p>Mark attendance when the first member arrives at reception.</p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={openCheckinModal}
                >
                  Mark Check-in
                </button>
              </div>
            ) : (
              <ul className="activity-list" aria-label="Recent check-ins">
                {summary.recent_checkins.slice(0, 6).map((c, idx) => (
                  <li key={c.id} className="activity-row">
                    <div className="activity-person">
                      <span
                        className={`avatar-circle ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                        aria-hidden="true"
                      >
                        {getInitials(c.member_name)}
                      </span>
                      <div style={{ minInlineSize: 0 }}>
                        <button
                          type="button"
                          className="queue-member-link"
                          onClick={() => onOpenMember(c.member_id)}
                        >
                          {c.member_name}
                        </button>
                        <div className="queue-item-sub truncate-line">
                          <span className="mono">{c.member_code}</span>
                          {c.note ? ` • ${c.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="activity-meta">
                      <ValidityStatusBadge
                        validity={c.validity_at_view}
                        daysRemaining={c.days_remaining_at_view}
                      />
                      <span className="activity-time tabular-nums">
                        {formatIndiaTime(c.checked_in_at)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {deskTab === 'expiring' ? (
            summary.expiring_members.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon" aria-hidden="true">
                  <IconCheck />
                </div>
                <h3>No upcoming expiries</h3>
                <p>All active members currently have more than 7 days remaining.</p>
              </div>
            ) : (
              <ul className="activity-list" aria-label="Members expiring soon or expired">
                {summary.expiring_members.map((m, idx) => (
                  <li key={m.id} className="activity-row">
                    <div className="activity-person">
                      <span
                        className={`avatar-circle ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                        aria-hidden="true"
                      >
                        {getInitials(m.full_name)}
                      </span>
                      <div style={{ minInlineSize: 0 }}>
                        <button
                          type="button"
                          className="queue-member-link"
                          onClick={() => onOpenMember(m.id)}
                        >
                          {m.full_name}
                        </button>
                        <div className="queue-item-sub">
                          <span className="mono">{m.member_code}</span> •{' '}
                          {formatPhoneDisplay(m.phone, m.phone_country_code)}
                          {m.latest_membership
                            ? ` • Ends ${formatIndiaDate(m.latest_membership.end_date)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <div className="activity-meta">
                      <ValidityStatusBadge
                        validity={m.validity}
                        daysRemaining={m.days_remaining}
                      />
                      {caps.manageMembers ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={whatsappLocked}
                          title={
                            whatsappLocked
                              ? 'WhatsApp reminders require Pro or Enterprise plan'
                              : 'Send expiry reminder on WhatsApp'
                          }
                          aria-label={
                            whatsappLocked
                              ? `WhatsApp reminders locked on ${planLimits?.plan_name ?? 'Basic'} plan`
                              : `Send expiry reminder on WhatsApp to ${m.full_name}`
                          }
                          onClick={() => {
                            const msg = buildMembershipReminderMessage({
                              memberName: m.full_name,
                              gymName,
                              planName: m.latest_membership?.plan_name_snapshot,
                              validity: m.validity,
                              daysRemaining: m.days_remaining,
                              endDate: m.latest_membership?.end_date,
                              duesPaise: m.outstanding_dues_paise,
                            });
                            if (!openWhatsAppChat(m.phone, m.phone_country_code, msg)) {
                              onNotify('error', `Invalid phone number for ${m.full_name}.`);
                            }
                          }}
                        >
                          <IconWhatsApp />
                        </button>
                      ) : null}
                      {caps.assignPlans ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onRenewMember(m)}
                        >
                          Renew
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onOpenMember(m.id)}
                        >
                          Open
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {caps.viewFinancials && deskTab === 'dues' ? (
            summary.dues_members.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon" aria-hidden="true">
                  <IconPayments />
                </div>
                <h3>All balances settled</h3>
                <p>No members currently have unpaid or partial membership dues.</p>
              </div>
            ) : (
              <ul className="activity-list" aria-label="Members with outstanding dues">
                {summary.dues_members.map((m, idx) => (
                  <li key={m.id} className="activity-row">
                    <div className="activity-person">
                      <span
                        className={`avatar-circle ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                        aria-hidden="true"
                      >
                        {getInitials(m.full_name)}
                      </span>
                      <div style={{ minInlineSize: 0 }}>
                        <button
                          type="button"
                          className="queue-member-link"
                          onClick={() => onOpenMember(m.id)}
                        >
                          {m.full_name}
                        </button>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.15rem' }}>
                          <PaymentStatusPill status={m.payment_status} />
                          <ValidityStatusBadge
                            validity={m.validity}
                            daysRemaining={m.days_remaining}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="activity-meta">
                      <strong className="tabular-nums" style={{ color: 'var(--danger)' }}>
                        {formatInrFromPaise(m.outstanding_dues_paise)}
                      </strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onRecordPayment(m.id)}
                      >
                        Collect ₹
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Membership Status</h2>
            {caps.viewFinancials ? (
              <span className="badge badge-neutral tabular-nums">
                {formatInrFromPaise(summary.outstanding_dues_paise)} dues
              </span>
            ) : null}
          </div>
          <MembershipDonutChart
            breakdown={summary.membership_breakdown}
            totalMembers={summary.total_members}
          />
        </div>
      </section>

      {/* Instant Check-in Modal */}
      <ModalDialog
        open={checkinModalOpen}
        title="Mark Member Attendance"
        onClose={() => setCheckinModalOpen(false)}
        footer={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setCheckinModalOpen(false)}
          >
            Close
          </button>
        }
      >
        <div className="form-stack">
          {checkinError ? (
            <div className="alert alert-error" role="alert">
              <span>{checkinError}</span>
            </div>
          ) : null}
          <MemberQuickLookup
            members={allMembers}
            label="Member to check in"
            placeholder={
              allMembers.length === 0
                ? 'Loading members…'
                : caps.manageMembers
                  ? 'Search name, ID, or phone…'
                  : 'Search name or member ID…'
            }
            actionLabel={checkinDate === todayIst ? 'Check in →' : `Mark ${formatIndiaDate(checkinDate)} →`}
            busy={checkinBusy}
            showFinancials={caps.viewFinancials}
            showPhone={caps.manageMembers}
            onSelectMember={handleInstantCheckin}
          />
          <div className="form-row">
            <div className="field">
              <label htmlFor="modal-checkin-date" className="field-label">
                Attendance date (IST)
              </label>
              <input
                id="modal-checkin-date"
                type="date"
                className="field-input"
                max={todayIst}
                min={caps.backfillAttendance ? undefined : todayIst}
                value={checkinDate}
                onChange={(e) => {
                  setCheckinDate(e.target.value);
                  setCheckinError(null);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="modal-checkin-note" className="field-label">
                Note (optional)
              </label>
              <input
                id="modal-checkin-note"
                type="text"
                className="field-input"
                placeholder="e.g. Morning batch"
                value={checkinNote}
                onChange={(e) => setCheckinNote(e.target.value)}
              />
            </div>
          </div>
        </div>
      </ModalDialog>

      {broadcastOpen && caps.manageMembers && !whatsappLocked ? (
        <Suspense fallback={null}>
          <WhatsAppBroadcastDialog
            open={broadcastOpen}
            gymId={gymId}
            gymName={gymName}
            members={allMembers}
            onClose={() => setBroadcastOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
