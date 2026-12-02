import { useEffect, useState } from 'react';
import { formatIndiaDate, formatIndiaTime, getTodayIstIso } from '../lib/date';
import { gymService, ServiceError } from '../services/serviceManager';
import type { AttendanceView, MemberSummary } from '../types/domain';
import { ValidityStatusBadge } from './Badges';
import { IconAttendance } from './Icons';
import { MemberQuickLookup } from './MemberQuickLookup';

interface AttendanceViewProps {
  refreshKey: number;
  onOpenMember: (memberId: string) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function AttendanceView({
  refreshKey,
  onOpenMember,
  onNotify,
  onDataMutated,
}: AttendanceViewProps) {
  const todayIst = getTodayIstIso();
  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [records, setRecords] = useState<AttendanceView[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);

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

  async function handleInstantCheckin(member: MemberSummary) {
    setCheckinBusy(true);
    try {
      const rec = await gymService.checkInMember(member.id, note);
      setNote('');
      setSelectedDate(getTodayIstIso());
      onNotify(
        'success',
        `Checked in ${rec.member_name} (${rec.member_code}) at ${formatIndiaTime(rec.checked_in_at)}.`,
      );
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Unable to mark check-in.');
    } finally {
      setCheckinBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance Desk</h1>
          <p className="page-subtitle">
            Search any member to log arrival at reception and review daily check-in history (IST).
          </p>
        </div>
      </div>

      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-labelledby="att-form-h">
        <h2 id="att-form-h" className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
          Mark Check-in (Today IST)
        </h2>

        <div className="toolbar" style={{ marginBlockEnd: 0 }}>
          <MemberQuickLookup
            members={members}
            label="Member"
            placeholder={
              members.length === 0
                ? 'No members registered yet…'
                : 'Search name, code, or phone…'
            }
            actionLabel="Check in →"
            busy={checkinBusy}
            onSelectMember={handleInstantCheckin}
          />

          <div className="field" style={{ flex: '1 1 180px', maxInlineSize: '260px' }}>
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
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
        </div>
        {selectedDate !== todayIst ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: 'flex-end' }}
            onClick={() => setSelectedDate(todayIst)}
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
                  Profile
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
                  <td data-label="Profile" className="num-col">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenMember(r.member_id)}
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
    </div>
  );
}
