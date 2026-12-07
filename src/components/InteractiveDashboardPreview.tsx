import { useMemo, useState } from 'react';
import { formatInrFromPaise } from '../lib/money';
import type { DailyAttendancePoint } from '../types/domain';
import { AttendanceLineChart } from './DashboardCharts';
import {
  IconAttendance,
  IconBolt,
  IconCalendarClock,
  IconDashboard,
  IconDumbbell,
  IconMembers,
  IconPayments,
  IconPlus,
} from './Icons';

type PreviewTab = 'dashboard' | 'members' | 'attendance' | 'payments';
type DeskTab = 'checkins' | 'expiring' | 'dues';

interface PreviewMember {
  id: string;
  code: string;
  name: string;
  plan: string;
  status: 'active' | 'expiring' | 'due';
  meta: string;
  checkedInToday: boolean;
}

interface PreviewPayment {
  id: string;
  receipt: string;
  member: string;
  method: 'UPI' | 'Cash' | 'Card';
  amountPaise: number;
  time: string;
}

const INITIAL_14D_POINTS: DailyAttendancePoint[] = [
  { date: '2026-11-24', day_label: '24 Nov', full_label: 'Tue, 24 Nov', count: 68 },
  { date: '2026-11-25', day_label: '25 Nov', full_label: 'Wed, 25 Nov', count: 74 },
  { date: '2026-11-26', day_label: '26 Nov', full_label: 'Thu, 26 Nov', count: 71 },
  { date: '2026-11-27', day_label: '27 Nov', full_label: 'Fri, 27 Nov', count: 82 },
  { date: '2026-11-28', day_label: '28 Nov', full_label: 'Sat, 28 Nov', count: 79 },
  { date: '2026-11-29', day_label: '29 Nov', full_label: 'Sun, 29 Nov', count: 64 },
  { date: '2026-11-30', day_label: '30 Nov', full_label: 'Mon, 30 Nov', count: 58 },
  { date: '2026-12-01', day_label: '01 Dec', full_label: 'Tue, 01 Dec', count: 84 },
  { date: '2026-12-02', day_label: '02 Dec', full_label: 'Wed, 02 Dec', count: 88 },
  { date: '2026-12-03', day_label: '03 Dec', full_label: 'Thu, 03 Dec', count: 91 },
  { date: '2026-12-04', day_label: '04 Dec', full_label: 'Fri, 04 Dec', count: 86 },
  { date: '2026-12-05', day_label: '05 Dec', full_label: 'Sat, 05 Dec', count: 95 },
  { date: '2026-12-06', day_label: '06 Dec', full_label: 'Sun, 06 Dec', count: 78 },
  { date: '2026-12-07', day_label: 'Today', full_label: 'Mon, 07 Dec', count: 94 },
];

const INITIAL_MEMBERS: PreviewMember[] = [
  {
    id: 'm1',
    code: '#104',
    name: 'K. Sharma',
    plan: 'Pro Quarterly',
    status: 'active',
    meta: 'Checked in via QR · Just now',
    checkedInToday: true,
  },
  {
    id: 'm2',
    code: '#109',
    name: 'Aarav Mehta',
    plan: 'Pro Quarterly',
    status: 'expiring',
    meta: '2 days left',
    checkedInToday: false,
  },
  {
    id: 'm3',
    code: '#112',
    name: 'Neha Kapoor',
    plan: 'Monthly Access',
    status: 'expiring',
    meta: '4 days left',
    checkedInToday: true,
  },
  {
    id: 'm4',
    code: '#118',
    name: 'Rohan Verma',
    plan: 'Annual Founders',
    status: 'due',
    meta: '₹3,500 due',
    checkedInToday: false,
  },
];

const INITIAL_PAYMENTS: PreviewPayment[] = [
  {
    id: 'p1',
    receipt: 'REC-2412',
    member: 'K. Sharma',
    method: 'UPI',
    amountPaise: 350000,
    time: '08:15 AM',
  },
  {
    id: 'p2',
    receipt: 'REC-2411',
    member: 'Neha Kapoor',
    method: 'Card',
    amountPaise: 220000,
    time: 'Yesterday',
  },
  {
    id: 'p3',
    receipt: 'REC-2410',
    member: 'Vikram Joshi',
    method: 'Cash',
    amountPaise: 450000,
    time: '05 Dec',
  },
];

export function InteractiveDashboardPreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('dashboard');
  const [chartRange, setChartRange] = useState<'7d' | '14d'>('7d');
  const [deskTab, setDeskTab] = useState<DeskTab>('checkins');
  const [memberQuery, setMemberQuery] = useState('');

  const [members, setMembers] = useState<PreviewMember[]>(INITIAL_MEMBERS);
  const [payments, setPayments] = useState<PreviewPayment[]>(INITIAL_PAYMENTS);
  const [points, setPoints] = useState<DailyAttendancePoint[]>(INITIAL_14D_POINTS);
  const [revenuePaise, setRevenuePaise] = useState(41250000);
  const [todayCheckins, setTodayCheckins] = useState(94);
  const [feedback, setFeedback] = useState<string | null>(null);

  const visiblePoints = useMemo(
    () => (chartRange === '7d' ? points.slice(-7) : points),
    [points, chartRange],
  );

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      `${m.name} ${m.code} ${m.plan}`.toLowerCase().includes(q),
    );
  }, [members, memberQuery]);

  const checkedInMembers = useMemo(
    () => members.filter((m) => m.checkedInToday),
    [members],
  );
  const expiringMembers = useMemo(
    () => members.filter((m) => m.status === 'expiring'),
    [members],
  );
  const dueMembers = useMemo(
    () => members.filter((m) => m.status === 'due'),
    [members],
  );

  function showBriefFeedback(msg: string) {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  }

  function handleQuickCheckin(memberId?: string) {
    const target =
      (memberId ? members.find((m) => m.id === memberId) : undefined) ??
      members.find((m) => !m.checkedInToday) ??
      members[0];
    if (!target) return;

    setTodayCheckins((c) => c + 1);
    setPoints((prev) =>
      prev.map((pt, idx) =>
        idx === prev.length - 1 ? { ...pt, count: pt.count + 1 } : pt,
      ),
    );
    setMembers((prev) =>
      prev.map((m) =>
        m.id === target.id
          ? { ...m, checkedInToday: true, meta: 'Checked in at Desk · Just now' }
          : m,
      ),
    );
    showBriefFeedback(`Checked in ${target.name} (${target.code})`);
  }

  function handleQuickCollect(memberName = 'Rohan Verma', amountPaise = 350000) {
    const nextNum = 2412 + payments.length - 2;
    const newPayment: PreviewPayment = {
      id: `p_${Date.now()}`,
      receipt: `REC-${nextNum}`,
      member: memberName,
      method: 'UPI',
      amountPaise,
      time: 'Just now',
    };
    setPayments((prev) => [newPayment, ...prev]);
    setRevenuePaise((r) => r + amountPaise);
    setMembers((prev) =>
      prev.map((m) =>
        m.name === memberName
          ? { ...m, status: 'active', meta: 'Paid UPI · Just now' }
          : m,
      ),
    );
    showBriefFeedback(`Collected ${formatInrFromPaise(amountPaise)} from ${memberName}`);
  }

  return (
    <div
      className="lp-preview-card lp-dash-preview"
      aria-label="Interactive GYM OS dashboard preview"
    >
      {/* Top Window Chrome */}
      <div className="lp-preview-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minInlineSize: 0 }}>
          <span className="lp-window-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="lp-preview-title">GYM OS · Studio Command Center</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          {feedback ? <span className="lp-pill-ok">{feedback}</span> : null}
          <span className="lp-sample-tag">Interactive UI</span>
        </div>
      </div>

      {/* App Shell Layout: Mini Sidebar + Main Workspace */}
      <div className="lp-dash-shell">
        <nav className="lp-dash-nav" aria-label="Dashboard preview navigation">
          <div className="lp-dash-brand">
            <span className="lp-dash-brand-icon" aria-hidden="true">
              <IconDumbbell />
            </span>
            <span>IronPulse</span>
          </div>
          <button
            type="button"
            className={`lp-dash-nav-btn${activeTab === 'dashboard' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <IconDashboard />
            <span>Overview</span>
          </button>
          <button
            type="button"
            className={`lp-dash-nav-btn${activeTab === 'members' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('members')}
          >
            <IconMembers />
            <span>Members</span>
          </button>
          <button
            type="button"
            className={`lp-dash-nav-btn${activeTab === 'attendance' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('attendance')}
          >
            <IconAttendance />
            <span>Attendance</span>
          </button>
          <button
            type="button"
            className={`lp-dash-nav-btn${activeTab === 'payments' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('payments')}
          >
            <IconPayments />
            <span>Payments</span>
          </button>
        </nav>

        <div className="lp-dash-main">
          {activeTab === 'dashboard' ? (
            <>
              {/* Row 1: 4 KPI Float Cards matching DashboardView */}
              <div className="lp-dash-kpis">
                <button
                  type="button"
                  className="lp-dash-kpi"
                  onClick={() => setActiveTab('members')}
                >
                  <span className="kpi-icon-tile kpi-tile-blue" aria-hidden="true">
                    <IconMembers />
                  </span>
                  <div className="lp-dash-kpi-body">
                    <span>Active Members</span>
                    <strong className="tabular-nums">248</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="lp-dash-kpi"
                  onClick={() => setActiveTab('attendance')}
                >
                  <span className="kpi-icon-tile kpi-tile-green" aria-hidden="true">
                    <IconAttendance />
                  </span>
                  <div className="lp-dash-kpi-body">
                    <span>Today&apos;s Check-ins</span>
                    <strong className="tabular-nums">{todayCheckins}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="lp-dash-kpi"
                  onClick={() => setActiveTab('payments')}
                >
                  <span className="kpi-icon-tile kpi-tile-purple" aria-hidden="true">
                    <IconPayments />
                  </span>
                  <div className="lp-dash-kpi-body">
                    <span>Monthly Revenue</span>
                    <strong className="tabular-nums">{formatInrFromPaise(revenuePaise)}</strong>
                  </div>
                </button>

                <button
                  type="button"
                  className="lp-dash-kpi"
                  onClick={() => setDeskTab('expiring')}
                >
                  <span className="kpi-icon-tile kpi-tile-orange" aria-hidden="true">
                    <IconCalendarClock />
                  </span>
                  <div className="lp-dash-kpi-body">
                    <span>Expiring (7d)</span>
                    <strong className="tabular-nums">{expiringMembers.length}</strong>
                  </div>
                </button>
              </div>

              {/* Row 2: Attendance Overview Chart + Quick Actions */}
              <div className="lp-dash-mid">
                <div className="lp-preview-subcard">
                  <div className="lp-dash-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                        <IconAttendance />
                      </span>
                      <span className="lp-subcard-title" style={{ margin: 0 }}>
                        Attendance Overview
                      </span>
                    </div>
                    <select
                      aria-label="Preview chart date range"
                      className="compact-select"
                      value={chartRange}
                      onChange={(e) => setChartRange(e.target.value as '7d' | '14d')}
                    >
                      <option value="7d">Last 7 Days</option>
                      <option value="14d">Last 14 Days</option>
                    </select>
                  </div>
                  <div className="lp-dash-chart-wrap">
                    <AttendanceLineChart points={visiblePoints} />
                  </div>
                </div>

                <div className="lp-preview-subcard lp-dash-quick">
                  <div className="lp-dash-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                        <IconBolt />
                      </span>
                      <span className="lp-subcard-title" style={{ margin: 0 }}>
                        Quick Actions
                      </span>
                    </div>
                  </div>
                  <div className="lp-dash-action-stack">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleQuickCheckin()}
                    >
                      <IconPlus />
                      <span>Mark Check-in</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleQuickCollect()}
                    >
                      <IconPayments />
                      <span>Collect ₹3,500</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setActiveTab('members')}
                    >
                      <IconMembers />
                      <span>Browse Directory</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 3: Desk Activity Queue Tabs */}
              <div className="lp-preview-subcard">
                <div className="lp-dash-card-head" style={{ marginBlockEnd: '0.5rem' }}>
                  <div className="lp-dash-tabs" role="tablist" aria-label="Desk activity queues">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={deskTab === 'checkins'}
                      className={`lp-dash-tab${deskTab === 'checkins' ? ' is-active' : ''}`}
                      onClick={() => setDeskTab('checkins')}
                    >
                      Check-ins ({checkedInMembers.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={deskTab === 'expiring'}
                      className={`lp-dash-tab${deskTab === 'expiring' ? ' is-active' : ''}`}
                      onClick={() => setDeskTab('expiring')}
                    >
                      Expiring ({expiringMembers.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={deskTab === 'dues'}
                      className={`lp-dash-tab${deskTab === 'dues' ? ' is-active' : ''}`}
                      onClick={() => setDeskTab('dues')}
                    >
                      Dues ({dueMembers.length})
                    </button>
                  </div>
                </div>

                <ul className="lp-preview-list">
                  {(deskTab === 'checkins'
                    ? checkedInMembers
                    : deskTab === 'expiring'
                      ? expiringMembers
                      : dueMembers
                  ).map((m) => (
                    <li key={m.id}>
                      <span>
                        <strong>{m.code}</strong> {m.name} · {m.plan}
                      </span>
                      {deskTab === 'dues' ? (
                        <button
                          type="button"
                          className="lp-pill-lime"
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => handleQuickCollect(m.name, 350000)}
                        >
                          Collect ₹3,500
                        </button>
                      ) : (
                        <span className={deskTab === 'expiring' ? 'lp-pill-warn' : 'lp-pill-ok'}>
                          {m.meta}
                        </span>
                      )}
                    </li>
                  ))}
                  {deskTab === 'dues' && dueMembers.length === 0 ? (
                    <li>
                      <span>All member dues settled!</span>
                      <span className="lp-pill-ok">Clear</span>
                    </li>
                  ) : null}
                </ul>
              </div>
            </>
          ) : null}

          {activeTab === 'members' ? (
            <div className="lp-preview-subcard">
              <div className="lp-dash-card-head" style={{ marginBlockEnd: '0.6rem' }}>
                <span className="lp-subcard-title" style={{ margin: 0 }}>
                  Member Directory ({filteredMembers.length})
                </span>
                <input
                  type="search"
                  className="field-input"
                  style={{ maxInlineSize: '200px', minBlockSize: '32px', padding: '0.25rem 0.6rem', fontSize: '0.8rem' }}
                  placeholder="Search member…"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                />
              </div>
              <ul className="lp-preview-list">
                {filteredMembers.map((m) => (
                  <li key={m.id}>
                    <span>
                      <strong>{m.code}</strong> {m.name} · {m.plan}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ paddingBlock: '0.2rem', paddingInline: '0.55rem', fontSize: '0.75rem' }}
                      onClick={() => handleQuickCheckin(m.id)}
                    >
                      {m.checkedInToday ? 'Check in +' : 'Check in'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {activeTab === 'attendance' ? (
            <div className="lp-preview-subcard">
              <div className="lp-dash-card-head" style={{ marginBlockEnd: '0.6rem' }}>
                <span className="lp-subcard-title" style={{ margin: 0 }}>
                  Today&apos;s Check-ins ({todayCheckins})
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ paddingBlock: '0.22rem', paddingInline: '0.6rem', fontSize: '0.75rem' }}
                  onClick={() => handleQuickCheckin()}
                >
                  + Desk Check-in
                </button>
              </div>
              <ul className="lp-preview-list">
                {checkedInMembers.map((m) => (
                  <li key={m.id}>
                    <span>
                      <strong>{m.code}</strong> {m.name}
                    </span>
                    <span className="lp-pill-ok">{m.meta}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {activeTab === 'payments' ? (
            <div className="lp-preview-subcard">
              <div className="lp-dash-card-head" style={{ marginBlockEnd: '0.6rem' }}>
                <span className="lp-subcard-title" style={{ margin: 0 }}>
                  INR Ledger · {formatInrFromPaise(revenuePaise)}
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ paddingBlock: '0.22rem', paddingInline: '0.6rem', fontSize: '0.75rem' }}
                  onClick={() => handleQuickCollect()}
                >
                  + Record ₹3,500
                </button>
              </div>
              <ul className="lp-preview-list">
                {payments.slice(0, 4).map((p) => (
                  <li key={p.id}>
                    <span>
                      <strong>{p.receipt}</strong> · {p.member} ({p.method})
                    </span>
                    <span className="lp-pill-lime">
                      {formatInrFromPaise(p.amountPaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
