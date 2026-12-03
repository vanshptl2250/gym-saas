import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaTime } from '../lib/date';
import { gymService, ServiceError } from '../services/serviceManager';
import type { QrCheckinResult, QrGymInfo } from '../types/domain';
import { IconCheck, IconDumbbell } from './Icons';
import { ThemeToggle } from './ThemeToggle';

interface QrCheckinViewProps {
  gymId: string;
  onExitToDesk: () => void;
}

export function QrCheckinView({ gymId, onExitToDesk }: QrCheckinViewProps) {
  const [gymInfo, setGymInfo] = useState<QrGymInfo | null>(null);
  const [loadingGym, setLoadingGym] = useState(true);
  const [memberCode, setMemberCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QrCheckinResult | null>(null);

  useEffect(() => {
    document.title = gymInfo ? `${gymInfo.gym_name} | Check-in` : 'Member Check-in';
  }, [gymInfo]);

  useEffect(() => {
    let cancelled = false;
    setLoadingGym(true);
    gymService
      .getQrGymInfo?.(gymId)
      .then((info) => {
        if (!cancelled) setGymInfo(info);
      })
      .catch(() => {
        if (!cancelled) setGymInfo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingGym(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gymId]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!memberCode.trim()) {
      setError('Enter your Member ID.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await gymService.qrCheckInByMemberCode?.(gymId, memberCode);
      if (res) {
        setResult(res);
        setMemberCode('');
      }
    } catch (err) {
      setError(
        err instanceof ServiceError
          ? err.message
          : 'Check-in failed. Please ask reception.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="qr-minimal-shell">
      <main className="qr-minimal-main">
        <section className="qr-minimal-card" aria-labelledby="qr-minimal-heading">
          <div className="qr-minimal-brand">
            <span className="brand-badge qr-minimal-badge" aria-hidden="true">
              <IconDumbbell />
            </span>
            <h1 id="qr-minimal-heading" className="qr-minimal-gym">
              {loadingGym ? 'Gym Check-in' : gymInfo?.gym_name ?? 'Gym Check-in'}
            </h1>
            <p className="qr-minimal-sub">
              {gymInfo?.city ? `${gymInfo.city} • Daily Attendance` : 'Daily Attendance'}
            </p>
          </div>

          {result ? (
            <div className="qr-minimal-success" role="status">
              <div className="qr-minimal-check" aria-hidden="true">
                <IconCheck />
              </div>
              <div className="qr-minimal-status-title">
                {result.already_checked_in ? 'Already checked in' : 'Attendance marked'}
              </div>
              <div className="qr-minimal-member">
                {result.member_name}{' '}
                <span className="mono" style={{ opacity: 0.78 }}>
                  #{result.member_code}
                </span>
              </div>
              <div className="qr-minimal-time">{formatIndiaTime(result.checked_in_at)} IST</div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ inlineSize: '100%', marginBlockStart: '0.75rem' }}
                onClick={() => {
                  setResult(null);
                  setError(null);
                }}
              >
                Check In Another ID
              </button>
            </div>
          ) : (
            <form className="qr-minimal-form" onSubmit={handleSubmit} noValidate>
              {error ? (
                <div className="alert alert-error" role="alert">
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="field">
                <label htmlFor="qr-member-id" className="field-label" style={{ textAlign: 'center' }}>
                  Enter Member ID
                </label>
                <input
                  id="qr-member-id"
                  type="text"
                  className="field-input qr-minimal-input mono"
                  placeholder="e.g. 1"
                  autoComplete="off"
                  autoFocus
                  required
                  value={memberCode}
                  onChange={(e) => {
                    setMemberCode(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary qr-minimal-submit"
                disabled={submitting}
              >
                {submitting ? 'Marking…' : 'Mark Attendance'}
              </button>
            </form>
          )}

          <div className="qr-minimal-footer">
            <button type="button" className="qr-minimal-desk-link" onClick={onExitToDesk}>
              Staff Desk →
            </button>
          </div>
        </section>
      </main>
      <div className="theme-floating-bottom-left">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
