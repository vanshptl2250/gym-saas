import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaDate, formatIndiaTime } from '../lib/date';
import { gymService, ServiceError } from '../services/serviceManager';
import type { QrCheckinResult, QrGymInfo } from '../types/domain';
import { IconCheck, IconDumbbell, IconQrCode } from './Icons';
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
    document.title = gymInfo ? `QR Check-in | ${gymInfo.gym_name}` : 'Reception QR Check-in | Gym OS';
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
      setError('Enter your Member ID provided at registration (for example IV-1001).');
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
          : 'Could not mark QR attendance. Please check with reception.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-main">
        <section className="auth-card" style={{ maxInlineSize: '30rem', inlineSize: '100%' }} aria-labelledby="qr-heading">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBlockEnd: '1rem' }}>
            <div className="brand-mark">
              <span className="brand-badge" aria-hidden="true">
                <IconDumbbell />
              </span>
              <div>
                <div style={{ fontSize: '1.08rem', fontWeight: 800 }}>
                  {loadingGym ? 'Gym OS Reception' : gymInfo?.gym_name ?? 'Gym OS Reception'}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  {gymInfo?.city ? `${gymInfo.city} • QR Self Check-in` : 'Reception QR Check-in'}
                </div>
              </div>
            </div>
            <ThemeToggle compact />
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.28rem 0.65rem',
              borderRadius: '999px',
              background: 'var(--accent-soft)',
              color: 'var(--accent-text)',
              fontSize: '0.78rem',
              fontWeight: 700,
              marginBlockEnd: '0.75rem',
            }}
          >
            <IconQrCode width="15" height="15" />
            <span>Member Self Attendance</span>
          </div>

          <h1 id="qr-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
            Enter Your Member ID
          </h1>
          <p className="page-subtitle" style={{ marginBlockEnd: '1.15rem' }}>
            Enter the unique ID provided when your member profile was added (for example{' '}
            <span className="mono">IV-1001</span> or <span className="mono">1001</span>) to mark
            today&apos;s attendance.
          </p>

          {error ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
              <span>{error}</span>
            </div>
          ) : null}

          {result ? (
            <div
              className={`alert ${result.already_checked_in ? 'alert-info' : 'alert-success'}`}
              role="status"
              style={{ marginBlockEnd: '1rem' }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
                <span style={{ marginBlockStart: '0.1rem' }} aria-hidden="true">
                  <IconCheck />
                </span>
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {result.already_checked_in
                      ? `Already checked in today — ${result.member_name} (${result.member_code})`
                      : `Attendance marked! Welcome, ${result.member_name} (${result.member_code})`}
                  </div>
                  <div style={{ fontSize: '0.84rem', marginBlockStart: '0.2rem' }}>
                    {result.gym_name} • {formatIndiaDate(result.checkin_date_ist)} at{' '}
                    {formatIndiaTime(result.checked_in_at)} IST
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="qr-member-id" className="field-label">
                Member ID <span aria-hidden="true">*</span>
              </label>
              <span id="qr-member-hint" className="field-hint">
                Provided at reception when your account was created (e.g. IV-1001)
              </span>
              <input
                id="qr-member-id"
                type="text"
                className="field-input mono"
                style={{ fontSize: '1.15rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}
                placeholder="IV-1001"
                autoComplete="off"
                autoFocus
                required
                aria-describedby="qr-member-hint"
                value={memberCode}
                onChange={(e) => {
                  setMemberCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ inlineSize: '100%' }}
              disabled={submitting}
            >
              {submitting ? 'Marking attendance…' : 'Mark My Attendance'}
            </button>
          </form>

          <div
            style={{
              marginBlockStart: '1.15rem',
              paddingBlockStart: '0.9rem',
              borderBlockStart: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              fontSize: '0.825rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span>Once-per-day active member check-in</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onExitToDesk}>
              Staff / Desk View →
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
