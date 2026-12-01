import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaDate, formatIndiaTime, getTodayIstIso } from '../lib/date';
import { formatIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { AttendanceView, MemberSummary } from '../types/domain';
import { ValidityStatusBadge } from './Badges';

interface AttendanceViewProps {
  refreshKey: number;
  onOpenMember: (memberId: string) => void;
  onDataMutated: () => void;
}

export function AttendanceView({
  refreshKey,
  onOpenMember,
  onDataMutated,
}: AttendanceViewProps) {
  const [selectedDate, setSelectedDate] = useState(getTodayIstIso());
  const [records, setRecords] = useState<AttendanceView[]>([]);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([gymService.listAttendance(selectedDate), gymService.listMembers()])
      .then(([attList, memList]) => {
        if (cancelled) return;
        setRecords(attList);
        setMembers(memList);
        if (!selectedMemberId && memList.length > 0) {
          setSelectedMemberId(memList[0].id);
        }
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

  async function handleCheckin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedMemberId) return;
    setCheckinBusy(true);
    setFeedback(null);
    try {
      const rec = await gymService.checkInMember(selectedMemberId, note);
      setNote('');
      setSelectedDate(getTodayIstIso());
      setFeedback({
        type: 'success',
        text: `Checked in ${rec.member_name} (${rec.member_code}) at ${formatIndiaTime(rec.checked_in_at)}.`,
      });
      onDataMutated();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ServiceError ? err.message : 'Unable to mark check-in.',
      });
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
            Record reception check-ins and inspect daily attendance logs (IST).
          </p>
        </div>
      </div>

      <section className="card" style={{ marginBlockEnd: '1rem' }} aria-labelledby="att-form-h">
        <h2 id="att-form-h" className="card-title" style={{ marginBlockEnd: '0.875rem' }}>
          Mark Check-in (Today IST)
        </h2>

        {feedback ? (
          <div
            className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
            role={feedback.type === 'error' ? 'alert' : 'status'}
            style={{ marginBlockEnd: '0.875rem' }}
          >
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <form className="toolbar" style={{ marginBlockEnd: 0 }} onSubmit={handleCheckin}>
          <div className="field" style={{ flex: '2 1 240px' }}>
            <label htmlFor="att-member" className="field-label">
              Member
            </label>
            <select
              id="att-member"
              className="field-select"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.member_code} — {m.full_name} ({formatIndiaPhone(m.phone)})
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ flex: '1 1 180px' }}>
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

          <div style={{ alignSelf: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={checkinBusy}>
              {checkinBusy ? 'Recording…' : 'Mark Check-in'}
            </button>
          </div>
        </form>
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
          <h3>No check-ins on {formatIndiaDate(selectedDate)}</h3>
          <p>Mark a member check-in above or select another date.</p>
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
