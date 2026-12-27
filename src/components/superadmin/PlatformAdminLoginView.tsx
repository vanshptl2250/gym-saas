import { useEffect, useId, useState, type FormEvent } from 'react';
import type { AdminBasePath } from '../../lib/adminRouter';
import { buildPlatformAdminPath } from '../../lib/adminRouter';
import { ServiceError } from '../../services/projections';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformAdminProfile } from '../../types/platform';
import { IconCheck } from '../Icons';
import { PasswordInput } from '../PasswordInput';
import { ThemeToggle } from '../ThemeToggle';

interface PlatformAdminLoginViewProps {
  basePath: AdminBasePath;
  initialMode?: 'signin' | 'forgot' | 'recovery';
  onSignedIn: (admin: PlatformAdminProfile) => void;
  onOpenForgotPassword?: () => void;
  onBackToSignIn?: () => void;
  onRecoveredPassword?: () => void;
}

function readAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const desc =
    searchParams.get('error_description') ?? hashParams.get('error_description') ?? null;
  return desc && desc.trim() ? desc.trim() : null;
}

export function PlatformAdminLoginView({
  basePath,
  initialMode = 'signin',
  onSignedIn,
  onOpenForgotPassword,
  onBackToSignIn,
  onRecoveredPassword,
}: PlatformAdminLoginViewProps) {
  const [mode, setMode] = useState<'signin' | 'forgot' | 'recovery'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState<{
    email?: boolean;
    password?: boolean;
    confirmPassword?: boolean;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => readAuthErrorFromUrl());
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const emailErrorId = useId();
  const passwordErrorId = useId();
  const confirmPasswordErrorId = useId();

  useEffect(() => {
    setMode(initialMode);
    setPasswordUpdated(false);
    setErrorMessage(readAuthErrorFromUrl());
    setInfoMessage(null);
    setTouched({});
    setLiveAnnouncement('');
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    void superAdminService.consumeRecoveryTokenHash().then((err) => {
      if (active && err) {
        setErrorMessage(err);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isConfigured = superAdminService.isConfigured();
  const cleanEmail = email.trim();
  const emailInvalid =
    Boolean(touched.email) && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail));
  const minPassLen = mode === 'recovery' ? 6 : 4;
  const passwordInvalid = Boolean(touched.password) && password.trim().length < minPassLen;
  const confirmInvalid =
    mode === 'recovery' &&
    Boolean(touched.confirmPassword) &&
    (!confirmPassword || confirmPassword !== password);

  async function handleSignInSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setErrorMessage(null);
    setInfoMessage(null);

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      document.getElementById('pa-login-email')?.focus();
      return;
    }
    if (password.trim().length < 4) {
      document.getElementById('pa-login-password')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const admin = await superAdminService.signInPlatformAdmin(cleanEmail, password);
      onSignedIn(admin);
    } catch (err) {
      const msg =
        err instanceof ServiceError
          ? err.message
          : 'Unable to sign in right now. Please try again.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ email: true });
    setErrorMessage(null);
    setInfoMessage(null);

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      document.getElementById('pa-forgot-email')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}${buildPlatformAdminPath('forgot-password', undefined, basePath)}`;
      await superAdminService.sendAdminPasswordReset(cleanEmail, redirectTo);
      setInfoMessage(
        `If an administrator account exists for ${cleanEmail.toLowerCase()}, a recovery email has been sent. Open the Reset Password link in your inbox to set a new password.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof ServiceError ? err.message : 'Unable to send recovery link.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecoverySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({ password: true, confirmPassword: true });
    setErrorMessage(null);
    setInfoMessage(null);

    if (password.trim().length < 6) {
      document.getElementById('pa-new-password')?.focus();
      return;
    }
    if (!confirmPassword || confirmPassword !== password) {
      document.getElementById('pa-confirm-password')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await superAdminService.updateRecoveredAdminPassword(password);
      superAdminService.clearRecoveryPending();
      setPassword('');
      setConfirmPassword('');
      setTouched({});
      setPasswordUpdated(true);
    } catch (err) {
      setErrorMessage(err instanceof ServiceError ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleBackToSignInClick() {
    superAdminService.clearRecoveryPending();
    if (onBackToSignIn) {
      onBackToSignIn();
    } else {
      setMode('signin');
    }
    setTouched({});
    setErrorMessage(null);
    setInfoMessage(null);
    setLiveAnnouncement('');
  }

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          <span className="auth-brand-link">
            <span className="brand-badge" aria-hidden="true">
              <img
                src="/images/fitsync-logo.png"
                alt=""
                fetchPriority="high"
                className="brand-logo-img"
              />
            </span>
            <span>GYM OS</span>
          </span>

          <div className="auth-topbar-actions">
            {mode !== 'signin' ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleBackToSignInClick}
              >
                ← Back to Sign in
              </button>
            ) : (
              <span className="auth-role-badge">Platform Admin</span>
            )}
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div aria-live="polite" className="visually-hidden">
          {liveAnnouncement}
        </div>

        <div className="auth-stage auth-stage-split">
          <div className="auth-split-card">
            <aside className="auth-visual-panel" aria-hidden="true">
              <img
                src="/images/hero-gym-banner.jpg"
                alt=""
                className="auth-visual-photo"
              />
              <div className="auth-visual-scrim" />
              <div className="auth-visual-content">
                <div className="auth-visual-brand">
                  <img src="/images/fitsync-logo.png" alt="" className="auth-visual-logo" />
                </div>
                <p className="auth-visual-headline">Platform operations console.</p>
              </div>
            </aside>

            <div className="auth-form-panel">
              <section className="auth-card auth-card-flat" aria-labelledby="pa-auth-heading">
                <div className="auth-card-head">
                  <h1 id="pa-auth-heading" className="auth-card-title">
                    {mode === 'forgot'
                      ? 'Reset admin password'
                      : mode === 'recovery'
                        ? 'Set new password'
                        : 'Admin sign in'}
                  </h1>
                  <p className="auth-card-subtitle">
                    {mode === 'forgot'
                      ? 'Enter your administrator email for a recovery link.'
                      : mode === 'recovery'
                        ? 'Choose a new password (minimum 6 characters).'
                        : 'Manage registered gyms, plans, and platform billing.'}
                  </p>
                </div>

            {!isConfigured ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <div>
                  <strong>Unable to connect right now.</strong> Verify service configuration before signing in.
                </div>
              </div>
            ) : null}

            {infoMessage ? (
              <div className="alert alert-success" role="status" style={{ marginBlockEnd: '1rem' }}>
                <IconCheck />
                <span>{infoMessage}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {passwordUpdated ? (
              <div className="form-stack">
                <div className="alert alert-success" role="status">
                  <IconCheck />
                  <span>Password updated. You can now open the admin console.</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary auth-submit-btn"
                  onClick={() => {
                    superAdminService.clearRecoveryPending();
                    if (onRecoveredPassword) {
                      onRecoveredPassword();
                    } else {
                      handleBackToSignInClick();
                    }
                  }}
                >
                  Open Console →
                </button>
              </div>
            ) : mode === 'signin' ? (
              <form className="form-stack" onSubmit={handleSignInSubmit} noValidate>
                <div className="field">
                  <label htmlFor="pa-login-email" className="field-label">
                    Email <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="pa-login-email"
                    name="email"
                    type="email"
                    className="field-input"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => {
                      const next = e.target.value;
                      setEmail(next);
                      if (emailInvalid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.trim())) {
                        setLiveAnnouncement('');
                      }
                    }}
                    onBlur={() => {
                      setTouched((t) => ({ ...t, email: true }));
                      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                        setLiveAnnouncement('Email: Enter a valid administrator email address.');
                      }
                    }}
                    aria-invalid={emailInvalid ? 'true' : 'false'}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                  />
                  {emailInvalid ? (
                    <div id={emailErrorId} className="field-error">
                      Error: Enter a valid administrator email address.
                    </div>
                  ) : null}
                </div>

                <div className="field">
                  <div className="auth-label-row">
                    <label htmlFor="pa-login-password" className="field-label">
                      Password <span aria-hidden="true">*</span>
                    </label>
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={() => {
                        if (onOpenForgotPassword) {
                          onOpenForgotPassword();
                        } else {
                          setMode('forgot');
                        }
                        setTouched({});
                        setErrorMessage(null);
                        setInfoMessage(null);
                        setLiveAnnouncement('');
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <PasswordInput
                    id="pa-login-password"
                    name="password"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => {
                      const next = e.target.value;
                      setPassword(next);
                      if (passwordInvalid && next.trim().length >= 4) {
                        setLiveAnnouncement('');
                      }
                    }}
                    onBlur={() => {
                      setTouched((t) => ({ ...t, password: true }));
                      if (password.trim().length < 4) {
                        setLiveAnnouncement('Password: Enter your account password.');
                      }
                    }}
                    aria-invalid={passwordInvalid ? 'true' : 'false'}
                    aria-describedby={passwordInvalid ? passwordErrorId : undefined}
                  />
                  {passwordInvalid ? (
                    <div id={passwordErrorId} className="field-error">
                      Error: Enter your account password.
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary auth-submit-btn"
                  disabled={submitting || !isConfigured}
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            ) : mode === 'forgot' ? (
              <form className="form-stack" onSubmit={handleForgotSubmit} noValidate>
                <div className="field">
                  <label htmlFor="pa-forgot-email" className="field-label">
                    Email <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="pa-forgot-email"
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
                    onChange={(e) => {
                      const next = e.target.value;
                      setEmail(next);
                      if (emailInvalid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.trim())) {
                        setLiveAnnouncement('');
                      }
                    }}
                    onBlur={() => {
                      setTouched((t) => ({ ...t, email: true }));
                      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                        setLiveAnnouncement('Email: Enter a valid administrator email address.');
                      }
                    }}
                    aria-invalid={emailInvalid ? 'true' : 'false'}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                  />
                  {emailInvalid ? (
                    <div id={emailErrorId} className="field-error">
                      Error: Enter a valid administrator email address.
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary auth-submit-btn"
                  disabled={submitting || !isConfigured}
                >
                  {submitting ? 'Sending link…' : 'Send Recovery Link'}
                </button>
              </form>
            ) : (
              <form className="form-stack" onSubmit={handleRecoverySubmit} noValidate>
                <div className="field">
                  <label htmlFor="pa-new-password" className="field-label">
                    New password <span aria-hidden="true">*</span>
                  </label>
                  <PasswordInput
                    id="pa-new-password"
                    name="password"
                    autoComplete="new-password"
                    enterKeyHint="next"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, password: true }))}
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
                  <label htmlFor="pa-confirm-password" className="field-label">
                    Confirm password <span aria-hidden="true">*</span>
                  </label>
                  <PasswordInput
                    id="pa-confirm-password"
                    name="confirm_password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, confirmPassword: true }))}
                    aria-invalid={confirmInvalid ? 'true' : 'false'}
                    aria-describedby={confirmInvalid ? confirmPasswordErrorId : undefined}
                  />
                  {confirmInvalid ? (
                    <div id={confirmPasswordErrorId} className="field-error">
                      Error: Passwords must match.
                    </div>
                  ) : null}
                </div>

                <button type="submit" className="btn btn-primary auth-submit-btn" disabled={submitting}>
                  {submitting ? 'Saving password…' : 'Save New Password'}
                </button>
              </form>
            )}
              </section>
            </div>
          </div>
        </div>
      </main>

      <footer className="auth-footer">
        <span>© {new Date().getFullYear()} GYM OS · Platform Admin</span>
      </footer>

      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
