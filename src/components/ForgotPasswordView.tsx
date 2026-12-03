import { useId, useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../services/supabaseClient';
import { IconCheck, IconDumbbell } from './Icons';
import { ThemeToggle } from './ThemeToggle';

interface ForgotPasswordViewProps {
  onBackToLogin: () => void;
  onBackHome: () => void;
}

export function ForgotPasswordView({ onBackToLogin, onBackHome }: ForgotPasswordViewProps) {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const emailErrorId = useId();

  const cleanEmail = email.trim();
  const emailInvalid = touched && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    setErrorMessage(null);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      document.getElementById('forgot-email')?.focus();
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMessage('Supabase authentication is not configured for this environment.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      setSent(true);
    } catch {
      setErrorMessage('Unable to send password recovery email right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-main">
        <div className="auth-shell" style={{ maxInlineSize: '520px', gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <section className="auth-card" aria-labelledby="forgot-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBlockEnd: '1rem', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="brand-logo-btn" onClick={onBackHome}>
                <span className="brand-mark">
                  <span className="brand-badge brand-badge-lime" aria-hidden="true">
                    <IconDumbbell />
                  </span>
                  <span style={{ fontWeight: 800 }}>GYM OS</span>
                </span>
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToLogin}>
                ← Back to Sign in
              </button>
            </div>

            <h1 id="forgot-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
              Reset your password
            </h1>
            <p className="page-subtitle" style={{ marginBlockEnd: '1rem' }}>
              Enter your Gym Owner or Platform Admin email address to receive a recovery link. Note:
              gym desk staff can also have their password reset directly by their Gym Owner.
            </p>

            {errorMessage ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {sent ? (
              <div className="alert alert-success" role="status">
                <IconCheck />
                <span>
                  If an account exists for <strong>{cleanEmail}</strong>, a recovery email has been
                  dispatched. Check your inbox and spam folder.
                </span>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleSubmit} noValidate>
                <div className="field">
                  <label htmlFor="forgot-email" className="field-label">
                    Account email <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    className="field-input"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="owner@yourgym.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched(true)}
                    aria-invalid={emailInvalid ? 'true' : 'false'}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                  />
                  {emailInvalid ? (
                    <div id={emailErrorId} className="field-error">
                      Error: Enter a valid email address.
                    </div>
                  ) : null}
                </div>

                <button type="submit" className="btn btn-lime" disabled={submitting}>
                  {submitting ? 'Sending recovery link…' : 'Send Recovery Link'}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
