import { useEffect, useMemo, useState } from 'react';
import { getIstMonthKey } from '../lib/calendar';
import { formatIndiaDate, formatIndiaTime, getTodayIstIso, addDaysToIsoDate } from '../lib/date';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import { openWhatsAppChat } from '../lib/whatsapp';
import { patchMemberSummariesWithAttendance } from '../services/projections';
import { gymService, ServiceError } from '../services/serviceManager';
import type {
  AttendanceView as AttendanceRecordView,
  GymPlanLimits,
  GymTenant,
  MemberSummary,
  TrialVisitor,
  UserRole,
} from '../types/domain';
import { AttendanceCalendarBoard } from './AttendanceCalendarBoard';
import { ValidityStatusBadge } from './Badges';
import { IconAttendance, IconQrCode, IconWhatsApp } from './Icons';
import { MemberQuickLookup } from './MemberQuickLookup';
import { PageLoader } from './PageLoader';
import { QrPosterDialog } from './QrPosterDialog';

interface AttendanceViewProps {
  refreshKey: number;
  gym: GymTenant;
  userRole: UserRole;
  onOpenMember: (memberId: string) => void;
  onOpenQrScanner: () => void;
  onOpenUpgrade?: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function AttendanceView({
  refreshKey,
  gym,
  userRole,
  onOpenMember,
  onOpenQrScanner,
  onOpenUpgrade,
  onNotify,
  onDataMutated,
}: AttendanceViewProps) {
  const todayIst = getTodayIstIso();
  const yesterdayIst = addDaysToIsoDate(todayIst, -1);
  const caps = getRoleCapabilities(userRole);
  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [markDate, setMarkDate] = useState(todayIst);
  const [calendarMonth, setCalendarMonth] = useState(() => getIstMonthKey(todayIst));
  const [allRecords, setAllRecords] = useState<AttendanceRecordView[]>([]);
  const [trialVisitors, setTrialVisitors] = useState<TrialVisitor[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [unmarkingId, setUnmarkingId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);

  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    if (!caps.viewQrPoster) return;
    const warmQr = () => {
      void import('qrcode');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmQr, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warmQr, 600);
    return () => window.clearTimeout(timer);
  }, [caps.viewQrPoster]);

  useEffect(() => {
    let cancelled = false;
    setLoading(!hasLoaded);
    setError(null);
    Promise.all([
      gymService.listAttendance(),
      gymService.listMembers(),
      gymService.listTrialVisitors?.().catch(() => []) ?? Promise.resolve([]),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([attList, memList, trialList, limits]) => {
        if (cancelled) return;
        setAllRecords(attList);
        setMembers(memList);
        setTrialVisitors(trialList);
        setPlanLimits(limits);
        setHasLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load attendance.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecordView[]>();
    for (const rec of allRecords) {
      const bucket = map.get(rec.checkin_date_ist);
      if (bucket) {
        bucket.push(rec);
      } else {
        map.set(rec.checkin_date_ist, [rec]);
      }
    }
    return map;
  }, [allRecords]);

  const records = recordsByDate.get(selectedDate) ?? [];
  const dayTrialVisitors = useMemo(
    () => trialVisitors.filter((v) => v.visit_date_ist === selectedDate),
    [trialVisitors, selectedDate],
  );

  const { monthCheckins, activeDaysInMonth } = useMemo(() => {
    let total = 0;
    const days = new Set<string>();
    for (const rec of allRecords) {
      if (rec.checkin_date_ist.startsWith(calendarMonth)) {
        total += 1;
        days.add(rec.checkin_date_ist);
      }
    }
    return { monthCheckins: total, activeDaysInMonth: days.size };
  }, [allRecords, calendarMonth]);

  function handleSelectDateSync(nextDate: string) {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setCalendarMonth(getIstMonthKey(nextDate));
    if (caps.backfillAttendance && nextDate <= todayIst) {
      setMarkDate(nextDate);
    }
  }

  function handleMarkDateChange(nextDate: string) {
    if (!caps.backfillAttendance && nextDate !== todayIst) {
      return;
    }
    setMarkDate(nextDate);
    if (nextDate) {
      setSelectedDate(nextDate);
      setCalendarMonth(getIstMonthKey(nextDate));
    }
  }

  async function handleInstantCheckin(member: MemberSummary) {
    setCheckinBusy(true);
    try {
      const targetDate = markDate || getTodayIstIso();
      const rec = await gymService.checkInMember(member.id, note, targetDate);
      setNote('');
      setAllRecords((prev) =>
        [rec, ...prev.filter((r) => r.id !== rec.id)].sort(
          (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
        ),
      );
      setMembers((prev) =>
        patchMemberSummariesWithAttendance(prev, member.id, rec.checked_in_at),
      );
      handleSelectDateSync(rec.checkin_date_ist);
      onNotify(
        'success',
        `Marked ${rec.member_name} (${rec.member_code}) present on ${formatIndiaDate(rec.checkin_date_ist)} at ${formatIndiaTime(rec.checked_in_at)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Unable to mark check-in.');
    } finally {
      setCheckinBusy(false);
    }
  }

  async function handleUnmark(att: AttendanceRecordView) {
    setUnmarkingId(att.id);
    try {
      await gymService.unmarkAttendance(att.id);
      setAllRecords((prev) => prev.filter((r) => r.id !== att.id));
      onNotify(
        'info',
        `Unmarked ${att.member_name}'s attendance for ${formatIndiaDate(att.checkin_date_ist)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ServiceError ? err.message : 'Unable to unmark attendance.',
      );
    } finally {
      setUnmarkingId(null);
    }
  }

  const qrLocked = Boolean(planLimits && planLimits.qr_attendance_enabled === false);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance</h1>
        </div>
        {caps.viewQrPoster ? (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={qrLocked}
              title={
                qrLocked
                  ? 'QR attendance is available on Pro and Enterprise plans only'
                  : undefined
              }
              onClick={() => setQrOpen(true)}
            >
              <IconQrCode />
              <span>{qrLocked ? 'QR Code (Pro Only)' : 'Reception QR Code'}</span>
            </button>
          </div>
        ) : null}
      </div>

      {qrLocked && caps.viewQrPoster ? (
        <div
          className="alert alert-info"
          role="status"
          style={{
            marginBlockEnd: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span>
            QR attendance is locked on your <strong>{planLimits?.plan_name ?? 'Basic'}</strong> plan. Upgrade to{' '}
            <strong>Pro</strong> or <strong>Enterprise</strong> to unlock doorway QR check-in. Manual desk check-in remains available below.
          </span>
          {onOpenUpgrade ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenUpgrade}>
              Upgrade Plan →
            </button>
          ) : null}
        </div>
      ) : null}

      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-labelledby="att-form-h">
        <div className="card-header" style={{ marginBlockEnd: '0.75rem' }}>
          <h2 id="att-form-h" className="card-title">
            Quick Check-in
          </h2>
          {caps.backfillAttendance ? (
            <div className="pill-row" role="group" aria-label="Quick attendance date presets">
              <button
                type="button"
                className="filter-pill filter-pill-sm"
                aria-pressed={markDate === todayIst}
                onClick={() => handleMarkDateChange(todayIst)}
              >
                Today
              </button>
              <button
                type="button"
                className="filter-pill filter-pill-sm"
                aria-pressed={markDate === yesterdayIst}
                onClick={() => handleMarkDateChange(yesterdayIst)}
              >
                Yesterday
              </button>
            </div>
          ) : null}
        </div>

        <div className="toolbar" style={{ marginBlockEnd: 0 }}>
          <MemberQuickLookup
            members={members}
            label="Member"
            placeholder={
              members.length === 0
                ? 'No members registered yet…'
                : caps.manageMembers
                  ? 'Search name, ID, or phone…'
                  : 'Search name or member ID…'
            }
            actionLabel={markDate === todayIst ? 'Check in →' : `Mark ${formatIndiaDate(markDate)} →`}
            busy={checkinBusy}
            showFinancials={caps.viewFinancials}
            showPhone={caps.manageMembers}
            onSelectMember={handleInstantCheckin}
          />

          <div className="field" style={{ flex: '1 1 160px', minInlineSize: 0 }}>
            <label htmlFor="att-mark-date" className="field-label">
              Date
            </label>
            <input
              id="att-mark-date"
              type="date"
              className="field-input"
              max={todayIst}
              min={caps.backfillAttendance ? undefined : todayIst}
              value={caps.backfillAttendance ? markDate : todayIst}
              onChange={(e) => handleMarkDateChange(e.target.value)}
            />
          </div>

          <div className="field" style={{ flex: '1 1 180px', maxInlineSize: '240px' }}>
            <label htmlFor="att-note" className="field-label">
              Note (optional)
            </label>
            <input
              id="att-note"
              type="text"
              className="field-input"
              placeholder="e.g. Evening batch"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      </section>

      <div style={{ marginBlockEnd: '1rem' }}>
        <AttendanceCalendarBoard
          monthKey={calendarMonth}
          todayIst={todayIst}
          title="Dynamic Attendance Calendar Board"
          subtitle="Click any day on the calendar to inspect its check-in list and set the check-in date above."
          summaryPill={`${monthCheckins} check-in${monthCheckins === 1 ? '' : 's'} • ${activeDaysInMonth} active day${activeDaysInMonth === 1 ? '' : 's'}`}
          selectedDate={selectedDate}
          onChangeMonth={setCalendarMonth}
          onJumpToday={() => handleSelectDateSync(todayIst)}
          onSelectDate={handleSelectDateSync}
          renderDayMeta={(dateIso, isFuture) => {
            if (isFuture) {
              return {
                badgeText: '—',
                intensity: 'none',
                ariaStatus: 'Future date',
                pressed: false,
              };
            }
            const dayCount = recordsByDate.get(dateIso)?.length ?? 0;
            const intensity =
              dayCount === 0
                ? 'none'
                : dayCount <= 2
                  ? 'low'
                  : dayCount <= 5
                    ? 'mid'
                    : 'high';
            const selected = selectedDate === dateIso;
            return {
              badgeText: dayCount === 0 ? '0' : `${dayCount} in`,
              isMarked: dayCount > 0,
              intensity,
              pressed: selected,
              ariaStatus: `${dayCount} check-in${dayCount === 1 ? '' : 's'}${selected ? ', selected' : ''}`,
            };
          }}
          legend={[
            { tone: 'selected', label: 'Selected Day' },
            { tone: 'marked', label: 'Has Check-ins' },
            { tone: 'today', label: 'Today (IST)' },
          ]}
        />
      </div>

      <div className="card toolbar">
        <div className="field" style={{ maxInlineSize: '220px' }}>
          <label htmlFor="att-date" className="field-label">
            Selected day log (IST)
          </label>
          <input
            id="att-date"
            type="date"
            className="field-input"
            max={todayIst}
            value={selectedDate}
            onChange={(e) => handleSelectDateSync(e.target.value)}
          />
        </div>
        {selectedDate !== todayIst ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: 'flex-end' }}
            onClick={() => handleSelectDateSync(todayIst)}
          >
            Jump to Today
          </button>
        ) : null}
        <div style={{ alignSelf: 'flex-end', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Showing <strong>{records.length}</strong> check-in{records.length === 1 ? '' : 's'} for{' '}
          <strong>{formatIndiaDate(selectedDate)}</strong>
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading attendance…" />
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : records.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" aria-hidden="true">
            <IconAttendance />
          </div>
          <h3>No check-ins on {formatIndiaDate(selectedDate)}</h3>
          <p>Search a member above to mark attendance on {formatIndiaDate(selectedDate)}, or pick another day on the calendar.</p>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Daily attendance list">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Time (IST)</th>
                <th scope="col">Current Validity</th>
                <th scope="col">Recorded By</th>
                <th scope="col">Note</th>
                <th scope="col" className="num-col">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <div>{r.member_name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      <span className="mono">{r.member_code}</span>
                    </div>
                  </th>
                  <td data-label="Time (IST)" className="tabular-nums">
                    {formatIndiaTime(r.checked_in_at)}
                  </td>
                  <td data-label="Current Validity">
                    <ValidityStatusBadge
                      validity={r.validity_at_view}
                      daysRemaining={r.days_remaining_at_view}
                    />
                  </td>
                  <td data-label="Recorded By">{r.recorded_by_name}</td>
                  <td data-label="Note">{r.note || '—'}</td>
                  <td data-label="Actions" className="num-col">
                    <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {caps.backfillAttendance ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ color: 'var(--danger)' }}
                          disabled={unmarkingId === r.id}
                          onClick={() => handleUnmark(r)}
                        >
                          {unmarkingId === r.id ? 'Removing…' : 'Unmark'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenMember(r.member_id)}
                      >
                        Open
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dayTrialVisitors.length > 0 ? (
        <section className="card" style={{ marginBlockStart: '1rem' }} aria-label="Walk-in trial visitors">
          <div className="card-header">
            <h2 className="card-title">
              Walk-in Trial Visitors ({dayTrialVisitors.length})
            </h2>
            <span className="badge badge-info">QR Trial Check-ins • {formatIndiaDate(selectedDate)}</span>
          </div>
          <div className="table-wrapper" tabIndex={0}>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Visitor Name</th>
                  {caps.manageMembers ? <th scope="col">Phone</th> : null}
                  <th scope="col">Address</th>
                  <th scope="col">Goal / Notes</th>
                  <th scope="col">Time (IST)</th>
                  {caps.manageMembers ? (
                    <th scope="col" className="num-col">Follow up</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {dayTrialVisitors.map((v) => (
                  <tr key={v.id}>
                    <th scope="row">{v.full_name}</th>
                    {caps.manageMembers ? (
                      <td data-label="Phone" className="tabular-nums cell-nowrap">
                        {formatPhoneDisplay(v.phone, '+91')}
                      </td>
                    ) : null}
                    <td data-label="Address">{v.address || '—'}</td>
                    <td data-label="Goal / Notes">{v.notes || '—'}</td>
                    <td data-label="Time (IST)" className="tabular-nums cell-nowrap">
                      {formatIndiaTime(v.visited_at)}
                    </td>
                    {caps.manageMembers ? (
                      <td data-label="Follow up" className="num-col">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            const msg =
                              `Hi ${v.full_name},\n\n` +
                              `Thank you for visiting *${gym.name}* for a trial workout today! ` +
                              `Feel free to reach out if you have any questions or would like to explore our membership plans.`;
                            if (!openWhatsAppChat(v.phone, '+91', msg)) {
                              onNotify('error', `Invalid phone number for ${v.full_name}.`);
                            }
                          }}
                        >
                          <IconWhatsApp />
                          <span>WhatsApp</span>
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <QrPosterDialog
        open={qrOpen && !qrLocked}
        gym={gym}
        onClose={() => setQrOpen(false)}
        onOpenScanner={onOpenQrScanner}
      />
    </div>
  );
}
