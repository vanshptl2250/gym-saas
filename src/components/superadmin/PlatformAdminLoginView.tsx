import { useEffect, useId, useState, type FormEvent } from 'react';
import type { AdminBasePath } from '../../lib/adminRouter';
import { buildPlatformAdminPath } from '../../lib/adminRouter';
import { ServiceError } from '../../services/projections';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformAdminProfile } from '../../types/platform';
import { IconCheck, IconShield } from '../Icons';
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

  const emailErrorId = useId();
  const passwordErrorId = useId();
  const confirmPasswordErrorId = useId();

  useEffect(() => {
    setMode(initialMode);
    setPasswordUpdated(false);
    setErrorMessage(readAuthErrorFromUrl());
    setInfoMessage(null);
    setTouched({});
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
          : 'Unable to sign in to Platform Admin right now.';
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
        `If an administrator account exists for ${cleanEmail.toLowerCase()}, a recovery email has been dispatched. Open the Reset Password link in your inbox to set a new password.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof ServiceError ? err.message : 'Unable to dispatch recovery link.');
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
  }

  return (
    <div className="auth-page">
      <main className="auth-main">
        <div className="auth-shell">
          <aside className="auth-hero" aria-label="Platform Admin overview">
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginBlockEnd: '1.75rem',
                }}
              >
                <span
                  className="brand-badge"
                  style={{ background: 'rgba(255,255,255,0.12)', boxShadow: 'none', border: '1px solid rgba(255,255,255,0.14)' }}
                  aria-hidden="true"
                >
                  <IconShield />
                </span>
                <div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>GYM OS</div>
                  <div style={{ fontSize: '0.78rem', color: 'rgba(243,244,246,0.68)' }}>
                    Platform Control Center
                  </div>
                </div>
              </div>

              <h2
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(1.45rem, 1.2rem + 0.8vw, 1.9rem)',
                  lineHeight: 1.15,
                  letterSpacing: '-0.025em',
                  fontWeight: 700,
                }}
              >
                Operate every tenant workspace from one central console.
              </h2>

              <ul className="auth-hero-list">
                <li>
                  <IconCheck />
                  <span>
                    <strong>Multi-tenant oversight:</strong> Onboard studios, manage account
                    status, and monitor live member counts cleanly.
                  </span>
                </li>
                <li>
                  <IconCheck />
                  <span>
                    <strong>Plans &amp; revenue ledger:</strong> Configure SaaS tiers, trial
                    periods, MRR metrics, and invoice exports.
                  </span>
                </li>
                <li>
                  <IconCheck />
                  <span>
                    <strong>Role-scoped operator access:</strong> Strict separation between Super
                    Admins, Platform Staff, and tenant gyms.
                  </span>
                </li>
                <li>
                  <IconShield />
                  <span>
                    <strong>Append-only audit trail:</strong> Protected logs tracking tenant
                    actions, plan changes, and security updates.
                  </span>
                </li>
              </ul>
            </div>

            <div
              style={{
                fontSize: '0.8125rem',
                opacity: 0.82,
                paddingBlockStart: '1.25rem',
                borderBlockStart: '1px solid rgba(255,255,255,0.18)',
              }}
            >
              Isolated Platform Operator Portal • INR (₹) • IST (Asia/Kolkata)
            </div>
          </aside>

          <section className="auth-card" aria-labelledby="pa-auth-heading">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
                marginBlockEnd: '1.1rem',
              }}
            >
              <div className="brand-mark">
                <span className="brand-badge" aria-hidden="true">
                  <IconShield />
                </span>
                <div>
                  <div style={{ fontSize: '1.125rem' }}>GYM OS</div>
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--text-secondary)',
                      fontWeight: 500,
                    }}
                  >
                    Platform Admin
                  </div>
                </div>
              </div>
              <span className="mono lp-admin-tag">PRIVATE OPERATOR</span>
            </div>

            {!isConfigured ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <div>
                  <strong>Supabase environment missing:</strong> Configure{' '}
                  <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                  <code>.env.local</code> or your deployment environment.
                </div>
              </div>
            ) : null}

            <h1 id="pa-auth-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
              {mode === 'forgot'
                ? 'Reset Admin Password'
                : mode === 'recovery'
                  ? 'Set New Admin Password'
                  : 'Platform Admin Sign In'}
            </h1>
            <p className="page-subtitle" style={{ marginBlockEnd: '1.1rem' }}>
              {mode === 'forgot'
                ? 'Receive a password recovery link back to this dedicated Platform Admin portal.'
                : mode === 'recovery'
                  ? 'Enter a new password (minimum 6 characters) for your administrator account.'
                  : 'Sign in with an authorized Super Admin or Platform Staff account to manage tenants, plans, billing, and system settings.'}
            </p>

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
                  <span>Password updated successfully. You can now open the Control Center.</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    superAdminService.clearRecoveryPending();
                    if (onRecoveredPassword) {
                      onRecoveredPassword();
                    } else {
                      handleBackToSignInClick();
                    }
                  }}
                >
                  Continue to Control Center →
                </button>
              </div>
            ) : mode === 'signin' ? (
              <form className="form-stack" onSubmit={handleSignInSubmit} noValidate>
                <div className="field">
                  <label htmlFor="pa-login-email" className="field-label">
                    Administrator email <span aria-hidden="true">*</span>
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
                    placeholder="admin@yourplatform.com"
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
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
                  <label htmlFor="pa-login-password" className="field-label">
                    Password <span aria-hidden="true">*</span>
                  </label>
                  <PasswordInput
                    id="pa-login-password"
                    name="password"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    minLength={4}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                    aria-invalid={passwordInvalid ? 'true' : 'false'}
                    aria-describedby={passwordInvalid ? passwordErrorId : undefined}
                  />
                  {passwordInvalid ? (
                    <div id={passwordErrorId} className="field-error">
                      Error: Enter your account password.
                    </div>
                  ) : null}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBlockStart: '-0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      if (onOpenForgotPassword) {
                        onOpenForgotPassword();
                      } else {
                        setMode('forgot');
                      }
                      setTouched({});
                      setErrorMessage(null);
                      setInfoMessage(null);
                    }}
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !isConfigured}
                >
                  {submitting ? 'Verifying administrator…' : 'Sign In to Control Center'}
                </button>
              </form>
            ) : mode === 'forgot' ? (
              <form className="form-stack" onSubmit={handleForgotSubmit} noValidate>
                <div className="field">
                  <label htmlFor="pa-forgot-email" className="field-label">
                    Administrator email <span aria-hidden="true">*</span>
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
                    placeholder="admin@yourplatform.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={emailInvalid ? 'true' : 'false'}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                  />
                  {emailInvalid ? (
                    <div id={emailErrorId} className="field-error">
                      Error: Enter a valid administrator email address.
                    </div>
                  ) : null}
                </div>

                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary" disabled={submitting || !isConfigured}>
                    {submitting ? 'Sending link…' : 'Send Recovery Link'}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleBackToSignInClick}>
                    ← Back to Sign in
                  </button>
                </div>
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

                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Saving password…' : 'Save New Password'}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleBackToSignInClick}>
                    ← Back to Sign in
                  </button>
                </div>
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
