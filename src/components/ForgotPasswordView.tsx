import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  clearUserRecoveryPending,
  consumeUserRecoveryTokenHash,
  getSupabaseClient,
} from '../services/supabaseClient';
import { IconCheck } from './Icons';
import { PasswordInput } from './PasswordInput';
import { ThemeToggle } from './ThemeToggle';

interface ForgotPasswordViewProps {
  initialMode?: 'request' | 'recovery';
  onBackToLogin: () => void;
  onBackHome: () => void;
  onContinueAfterReset?: () => void;
}

function readRecoveryErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const desc =
    searchParams.get('error_description') ?? hashParams.get('error_description') ?? null;
  return desc && desc.trim() ? desc.trim() : null;
}

export function ForgotPasswordView({
  initialMode = 'request',
  onBackToLogin,
  onBackHome,
  onContinueAfterReset,
}: ForgotPasswordViewProps) {
  const [mode, setMode] = useState<'request' | 'recovery'>(initialMode);
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState<{
    email?: boolean;
    newPassword?: boolean;
    confirmPassword?: boolean;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => readRecoveryErrorFromUrl());

  const emailErrorId = useId();
  const passwordErrorId = useId();
  const confirmErrorId = useId();

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    void consumeUserRecoveryTokenHash().then((err) => {
      if (active && err) {
        setErrorMessage(err);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const cleanEmail = email.trim();
  const emailInvalid =
    Boolean(touched.email) && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));
  const passwordInvalid = Boolean(touched.newPassword) && newPassword.trim().length < 6;
  const confirmInvalid =
    mode === 'recovery' &&
    Boolean(touched.confirmPassword) &&
    (!confirmPassword || confirmPassword !== newPassword);

  async function handleRequestSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ email: true });
    setErrorMessage(null);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      document.getElementById('forgot-email')?.focus();
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMessage('Password recovery is unavailable right now. Please contact support.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/forgot-password`,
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

  async function handleUpdatePasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ newPassword: true, confirmPassword: true });
    setErrorMessage(null);

    if (newPassword.trim().length < 6) {
      document.getElementById('forgot-new-password')?.focus();
      return;
    }
    if (!confirmPassword || confirmPassword !== newPassword) {
      document.getElementById('forgot-confirm-password')?.focus();
      return;
    }

    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMessage('Password recovery is unavailable right now. Please contact support.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await sb.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      clearUserRecoveryPending();
      setNewPassword('');
      setConfirmPassword('');
      setTouched({});
      setUpdated(true);
    } catch {
      setErrorMessage('Unable to update your password right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          <a
            href="/"
            className="auth-brand-link"
            onClick={(e) => {
              e.preventDefault();
              clearUserRecoveryPending();
              onBackHome();
            }}
          >
            <span className="brand-badge" aria-hidden="true">
              <img
                src="/images/fitsync-logo.png"
                alt=""
                fetchPriority="high"
                className="brand-logo-img"
              />
            </span>
            <span>GYM OS</span>
          </a>

          <div className="auth-topbar-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                clearUserRecoveryPending();
                onBackToLogin();
              }}
            >
              ← Back to Sign in
            </button>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-stage auth-stage-split">
          <div className="auth-split-card">
            <aside className="auth-visual-panel" aria-hidden="true">
              <img
                src="/images/hero-gym-equipment.jpg"
                alt=""
                className="auth-visual-photo"
              />
              <div className="auth-visual-scrim" />
              <div className="auth-visual-content">
                <div className="auth-visual-brand">
                  <img src="/images/fitsync-logo.png" alt="" className="auth-visual-logo" />
                </div>
                <p className="auth-visual-headline">Back on the floor in seconds.</p>
              </div>
            </aside>

            <div className="auth-form-panel">
              <section className="auth-card auth-card-flat" aria-labelledby="forgot-heading">
                <div className="auth-card-head">
                  <h1 id="forgot-heading" className="auth-card-title">
                    {mode === 'recovery' ? 'Set a new password' : 'Reset password'}
                  </h1>
                  <p className="auth-card-subtitle">
                    {mode === 'recovery'
                      ? 'Choose a new password (minimum 6 characters).'
                      : 'Enter your email and we will send a recovery link.'}
                  </p>
                </div>

            {errorMessage ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {updated ? (
              <div className="form-stack">
                <div className="alert alert-success" role="status">
                  <IconCheck />
                  <span>Password updated successfully. You can now open your workspace.</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary auth-submit-btn"
                  onClick={() => {
                    clearUserRecoveryPending();
                    if (onContinueAfterReset) {
                      onContinueAfterReset();
                    } else {
                      onBackToLogin();
                    }
                  }}
                >
                  Continue to Workspace →
                </button>
              </div>
            ) : mode === 'recovery' ? (
              <form className="form-stack" onSubmit={handleUpdatePasswordSubmit} noValidate>
                <div className="field">
                  <label htmlFor="forgot-new-password" className="field-label">
                    New password <span aria-hidden="true">*</span>
                  </label>
                  <PasswordInput
                    id="forgot-new-password"
                    name="password"
                    autoComplete="new-password"
                    enterKeyHint="next"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, newPassword: true }))}
                    aria-invalid={passwordInvalid ? 'true' : 'false'}
                    aria-describedby={passwordInvalid ? passwordErrorId : undefined}
                  />
                  {passwordInvalid ? (
                    <div id={passwordErrorId} className="field-error">
                      Error: Password must be at least 6 characters.
                    </div>
                  ) : null}
                </div>

                <div className="field">
                  <label htmlFor="forgot-confirm-password" className="field-label">
                    Confirm password <span aria-hidden="true">*</span>
                  </label>
                  <PasswordInput
                    id="forgot-confirm-password"
                    name="confirm_password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, confirmPassword: true }))}
                    aria-invalid={confirmInvalid ? 'true' : 'false'}
                    aria-describedby={confirmInvalid ? confirmErrorId : undefined}
                  />
                  {confirmInvalid ? (
                    <div id={confirmErrorId} className="field-error">
                      Error: Passwords must match.
                    </div>
                  ) : null}
                </div>

                <button type="submit" className="btn btn-primary auth-submit-btn" disabled={submitting}>
                  {submitting ? 'Updating password…' : 'Save New Password'}
                </button>
              </form>
            ) : sent ? (
              <div className="form-stack">
                <div className="alert alert-success" role="status">
                  <IconCheck />
                  <span>
                    If an account exists for <strong>{cleanEmail}</strong>, a recovery email has been
                    dispatched. Open the Reset Password link in your inbox to set a new password.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary auth-submit-btn"
                  onClick={() => {
                    setSent(false);
                    setErrorMessage(null);
                    setTouched({});
                  }}
                >
                  Use a different email or resend
                </button>
              </div>
            ) : (
              <form className="form-stack" onSubmit={handleRequestSubmit} noValidate>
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
                    enterKeyHint="done"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={emailInvalid ? 'true' : 'false'}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                  />
                  {emailInvalid ? (
                    <div id={emailErrorId} className="field-error">
                      Error: Enter a valid email address.
                    </div>
                  ) : null}
                </div>

                <button type="submit" className="btn btn-primary auth-submit-btn" disabled={submitting}>
                  {submitting ? 'Sending recovery link…' : 'Send Recovery Link'}
                </button>
              </form>
            )}
              </section>
            </div>
          </div>
        </div>
      </main>

      <footer className="auth-footer">
        <span>© {new Date().getFullYear()} GYM OS</span>
      </footer>

      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
