import { useEffect, useState } from 'react';
import { addDaysToIsoDate, formatIndiaDate, formatIndiaTime, getTodayIstIso } from '../lib/date';
import { gymService, ServiceError } from '../services/serviceManager';
import type { AttendanceView, GymTenant, MemberSummary, UserRole } from '../types/domain';
import { ValidityStatusBadge } from './Badges';
import { IconAttendance, IconQrCode } from './Icons';
import { MemberQuickLookup } from './MemberQuickLookup';
import { QrPosterDialog } from './QrPosterDialog';

interface AttendanceViewProps {
  refreshKey: number;
  gym: GymTenant;
  userRole: UserRole;
  onOpenMember: (memberId: string) => void;
  onOpenQrScanner: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function AttendanceView({
  refreshKey,
  gym,
  userRole,
  onOpenMember,
  onOpenQrScanner,
  onNotify,
  onDataMutated,
}: AttendanceViewProps) {
  const todayIst = getTodayIstIso();
  const yesterdayIst = addDaysToIsoDate(todayIst, -1);
  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [markDate, setMarkDate] = useState(todayIst);
  const [records, setRecords] = useState<AttendanceView[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [unmarkingId, setUnmarkingId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(!hasLoaded);
    setError(null);
    Promise.all([gymService.listAttendance(selectedDate), gymService.listMembers()])
      .then(([attList, memList]) => {
        if (cancelled) return;
        setRecords(attList);
        setMembers(memList);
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
  }, [refreshKey, selectedDate]);

  function handleMarkDateChange(nextDate: string) {
    setMarkDate(nextDate);
    if (nextDate) {
      setSelectedDate(nextDate);
    }
  }

  function handleViewDateChange(nextDate: string) {
    setSelectedDate(nextDate);
    if (nextDate && nextDate <= todayIst) {
      setMarkDate(nextDate);
    }
  }

  async function handleInstantCheckin(member: MemberSummary) {
    setCheckinBusy(true);
    try {
      const targetDate = markDate || getTodayIstIso();
      const rec = await gymService.checkInMember(member.id, note, targetDate);
      setNote('');
      setSelectedDate(rec.checkin_date_ist);
      setMarkDate(rec.checkin_date_ist);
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

  async function handleUnmark(att: AttendanceView) {
    setUnmarkingId(att.id);
    try {
      await gymService.unmarkAttendance(att.id);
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance Desk</h1>
          <p className="page-subtitle">
            Mark once-per-day member attendance, display the reception QR poster for self check-in, and review daily logs (IST).
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setQrOpen(true)}
          >
            <IconQrCode />
            <span>Reception QR Code</span>
          </button>
        </div>
      </div>

      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-labelledby="att-form-h">
        <div className="card-header" style={{ marginBlockEnd: '0.75rem' }}>
          <h2 id="att-form-h" className="card-title">
            Mark Check-in (Today or Previous Days IST)
          </h2>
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
        </div>

        <div className="toolbar" style={{ marginBlockEnd: 0 }}>
          <MemberQuickLookup
            members={members}
            label="Member"
            placeholder={
              members.length === 0
                ? 'No members registered yet…'
                : 'Search name, code, or phone…'
            }
            actionLabel={markDate === todayIst ? 'Check in →' : `Mark ${formatIndiaDate(markDate)} →`}
            busy={checkinBusy}
            onSelectMember={handleInstantCheckin}
          />

          <div className="field" style={{ flex: '0 1 180px', maxInlineSize: '200px' }}>
            <label htmlFor="att-mark-date" className="field-label">
              Check-in date (IST)
            </label>
            <input
              id="att-mark-date"
              type="date"
              className="field-input"
              max={todayIst}
              value={markDate}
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

      <div className="card toolbar">
        <div className="field" style={{ maxInlineSize: '220px' }}>
          <label htmlFor="att-date" className="field-label">
            View date (IST)
          </label>
          <input
            id="att-date"
            type="date"
            className="field-input"
            max={todayIst}
            value={selectedDate}
            onChange={(e) => handleViewDateChange(e.target.value)}
          />
        </div>
        {selectedDate !== todayIst ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: 'flex-end' }}
            onClick={() => handleViewDateChange(todayIst)}
          >
            Jump to Today
          </button>
        ) : null}
        <div style={{ alignSelf: 'flex-end', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Showing <strong>{records.length}</strong> check-in{records.length === 1 ? '' : 's'} for{' '}
          {formatIndiaDate(selectedDate)}
        </div>
      </div>

      {loading ? (
        <div className="loading-state" role="status">
          <p>Loading attendance log…</p>
        </div>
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
          <p>Search a member above to log an arrival, or choose another date.</p>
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
                      {userRole === 'owner' ? (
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

      <QrPosterDialog
        open={qrOpen}
        gym={gym}
        onClose={() => setQrOpen(false)}
        onOpenScanner={onOpenQrScanner}
      />
    </div>
  );
}
