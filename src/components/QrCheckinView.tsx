import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaTime } from '../lib/date';
import { syncDocumentFavicon } from '../lib/favicon';
import { normalizePhoneInput } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { QrCheckinResult, QrGymInfo, QrTrialVisitorResult } from '../types/domain';
import { IconCheck } from './Icons';
import { ThemeToggle } from './ThemeToggle';

interface QrCheckinViewProps {
  gymId: string;
}

export function QrCheckinView({ gymId }: QrCheckinViewProps) {
  const [gymInfo, setGymInfo] = useState<QrGymInfo | null>(null);
  const [loadingGym, setLoadingGym] = useState(true);
  const [mode, setMode] = useState<'member' | 'trial'>('member');

  const [memberCode, setMemberCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QrCheckinResult | null>(null);

  const [trialName, setTrialName] = useState('');
  const [trialPhone, setTrialPhone] = useState('');
  const [trialAddress, setTrialAddress] = useState('');
  const [trialNotes, setTrialNotes] = useState('');
  const [trialWebsite, setTrialWebsite] = useState('');
  const [trialResult, setTrialResult] = useState<QrTrialVisitorResult | null>(null);

  useEffect(() => {
    document.title = gymInfo ? `${gymInfo.gym_name} | Check-in` : 'Member Check-in';
    syncDocumentFavicon(gymInfo?.logo_url ?? null);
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

  function switchMode(next: 'member' | 'trial') {
    setMode(next);
    setError(null);
    setResult(null);
    setTrialResult(null);
  }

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

  async function handleTrialSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setTrialResult(null);

    // Silent honeypot anti-bot check (real users leave this visually hidden input empty).
    if (trialWebsite.trim().length > 0) {
      return;
    }

    if (trialName.trim().length < 2) {
      setError('Enter your full name (minimum 2 characters).');
      return;
    }
    const phoneCheck = normalizePhoneInput(trialPhone);
    if (!phoneCheck.ok) {
      setError(phoneCheck.error);
      return;
    }
    const phoneDigits = phoneCheck.digits10;
    if (trialAddress.trim().length < 2) {
      setError('Enter your address or locality.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await gymService.qrRegisterTrialVisitor?.(gymId, {
        full_name: trialName,
        phone: phoneDigits,
        address: trialAddress,
        notes: trialNotes,
      });
      if (res) {
        setTrialResult(res);
        setTrialName('');
        setTrialPhone('');
        setTrialAddress('');
        setTrialNotes('');
      }
    } catch (err) {
      setError(
        err instanceof ServiceError
          ? err.message
          : 'Could not record trial visit. Please ask reception.',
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
              <img
                src={gymInfo?.logo_url || '/images/fitsync-logo.png'}
                alt=""
                className={gymInfo?.logo_url ? 'brand-logo-img brand-logo-img-custom' : 'brand-logo-img'}
              />
            </span>
            <h1 id="qr-minimal-heading" className="qr-minimal-gym">
              {loadingGym ? 'Gym Check-in' : gymInfo?.gym_name ?? 'Gym Check-in'}
            </h1>
            <p className="qr-minimal-sub">
              {gymInfo?.city ? `${gymInfo.city} • Daily Attendance` : 'Daily Attendance'}
            </p>
          </div>

          {!loadingGym && !gymInfo ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockStart: '0.5rem' }}>
              <span>
                This check-in QR link is invalid or unavailable. Please scan the latest poster at reception.
              </span>
            </div>
          ) : !loadingGym && gymInfo && gymInfo.qr_enabled === false ? (
            <div className="alert alert-info" role="status" style={{ marginBlockStart: '0.5rem' }}>
              <span>
                <strong>QR Check-in Unavailable</strong>
                <br />
                QR attendance is available on Pro and Enterprise plans only. Please mark your attendance at the reception desk.
              </span>
            </div>
          ) : (
            <>
              <div
                className="pill-row"
                role="tablist"
                aria-label="Check-in mode"
                style={{ justifyContent: 'center', marginBlockEnd: '1rem' }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'member'}
                  className="filter-pill filter-pill-sm"
                  onClick={() => switchMode('member')}
                >
                  Member Check-in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'trial'}
                  className="filter-pill filter-pill-sm"
                  onClick={() => switchMode('trial')}
                >
                  Coming for a Trial?
                </button>
              </div>

          {mode === 'member' ? (
            result ? (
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
            )
          ) : trialResult ? (
            <div className="qr-minimal-success" role="status">
              <div className="qr-minimal-check" aria-hidden="true">
                <IconCheck />
              </div>
              <div className="qr-minimal-status-title">Walk-in Trial Recorded</div>
              <div className="qr-minimal-member">{trialResult.full_name}</div>
              <div className="qr-minimal-time">
                {formatIndiaTime(trialResult.visited_at)} IST • Reception notified
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ inlineSize: '100%', marginBlockStart: '0.75rem' }}
                onClick={() => {
                  setTrialResult(null);
                  setError(null);
                }}
              >
                Register Another Visitor
              </button>
            </div>
          ) : (
            <form className="qr-minimal-form" onSubmit={handleTrialSubmit} noValidate style={{ textAlign: 'start' }}>
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: '1px', height: '1px', overflow: 'hidden' }}>
                <label htmlFor="trial-website">Website</label>
                <input
                  id="trial-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={trialWebsite}
                  onChange={(e) => setTrialWebsite(e.target.value)}
                />
              </div>
              {error ? (
                <div className="alert alert-error" role="alert">
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="field">
                <label htmlFor="trial-name" className="field-label">
                  Full Name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="trial-name"
                  type="text"
                  className="field-input"
                  placeholder="e.g. Aarav Patel"
                  required
                  value={trialName}
                  onChange={(e) => {
                    setTrialName(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="trial-phone" className="field-label">
                  Phone Number <span aria-hidden="true">*</span>
                </label>
                <input
                  id="trial-phone"
                  type="tel"
                  inputMode="numeric"
                  className="field-input"
                  placeholder="10-digit mobile number"
                  required
                  value={trialPhone}
                  onChange={(e) => {
                    setTrialPhone(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="trial-address" className="field-label">
                  Address / Locality <span aria-hidden="true">*</span>
                </label>
                <input
                  id="trial-address"
                  type="text"
                  className="field-input"
                  placeholder="e.g. Vesu, Surat"
                  required
                  value={trialAddress}
                  onChange={(e) => {
                    setTrialAddress(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="trial-notes" className="field-label">
                  Fitness Goal / Notes (optional)
                </label>
                <input
                  id="trial-notes"
                  type="text"
                  className="field-input"
                  placeholder="e.g. Weight loss, strength training"
                  value={trialNotes}
                  onChange={(e) => setTrialNotes(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary qr-minimal-submit"
                disabled={submitting}
              >
                {submitting ? 'Recording…' : 'Submit Trial Visit'}
              </button>
            </form>
          )}
            </>
          )}
        </section>
      </main>
      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
