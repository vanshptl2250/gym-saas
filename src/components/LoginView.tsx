import { useEffect, useId, useState, type FormEvent } from 'react';
import type { SchemaHealth, WorkspaceSetupPrompt } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';
import { IconCheck, IconShield } from './Icons';
import { PasswordInput } from './PasswordInput';
import { ThemeToggle } from './ThemeToggle';

interface LoginViewProps {
  initialTab?: 'signin' | 'signup';
  selectedPlanSlug?: string;
  onBackHome?: () => void;
  onForgotPassword?: () => void;
  onSignedIn: (session: SessionContext) => void;
  onNeedsWorkspaceSetup: (prompt: WorkspaceSetupPrompt) => void;
}

export function LoginView({
  initialTab = 'signin',
  selectedPlanSlug,
  onBackHome,
  onForgotPassword,
  onSignedIn,
  onNeedsWorkspaceSetup,
}: LoginViewProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>(initialTab);

  useEffect(() => {
    setAuthTab(initialTab);
  }, [initialTab]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState<{
    fullName?: boolean;
    email?: boolean;
    password?: boolean;
    confirmPassword?: boolean;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [schemaHealth, setSchemaHealth] = useState<SchemaHealth>({ ready: true });
  const [checkingSchema, setCheckingSchema] = useState(false);

  const fullNameErrorId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();
  const passwordHintId = useId();
  const confirmPasswordErrorId = useId();
  const confirmPasswordHintId = useId();

  async function checkSchema() {
    setCheckingSchema(true);
    try {
      const health = await (gymService.getSchemaStatus?.() ?? Promise.resolve({ ready: true }));
      setSchemaHealth(health);
    } finally {
      setCheckingSchema(false);
    }
  }

  useEffect(() => {
    checkSchema();
  }, []);

  const emailTrimmed = email.trim();
  const fullNameInvalid = Boolean(touched.fullName) && fullName.trim().length < 2;
  const emailInvalid =
    Boolean(touched.email) && (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed));
  const minPasswordLen = authTab === 'signup' ? 6 : 4;
  const passwordInvalid = Boolean(touched.password) && password.trim().length < minPasswordLen;
  const confirmPasswordInvalid =
    authTab === 'signup' &&
    Boolean(touched.confirmPassword) &&
    (!confirmPassword || confirmPassword !== password);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({
      fullName: authTab === 'signup',
      email: true,
      password: true,
      confirmPassword: authTab === 'signup',
    });
    setErrorMessage(null);
    setInfoMessage(null);

    if (authTab === 'signup' && fullName.trim().length < 2) {
      document.getElementById('login-fullname')?.focus();
      return;
    }
    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      document.getElementById('login-email')?.focus();
      return;
    }
    if (password.trim().length < minPasswordLen) {
      document.getElementById('login-password')?.focus();
      return;
    }
    if (authTab === 'signup' && (!confirmPassword || confirmPassword !== password)) {
      document.getElementById('login-confirm-password')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      if (authTab === 'signup') {
        const res = await gymService.signUpOwner?.({
          full_name: fullName,
          email: emailTrimmed,
          password,
        });
        if (!res) return;
        if (res.needsEmailConfirmation) {
          setInfoMessage(
            'Account created. Check your inbox to confirm your email address, then sign in here to set up your gym workspace.',
          );
          setAuthTab('signin');
          return;
        }
        if (res.session) {
          onSignedIn(res.session);
          return;
        }
        if (res.needsWorkspaceSetup) {
          onNeedsWorkspaceSetup({ email: emailTrimmed, suggestedName: fullName.trim() });
          return;
        }
      } else {
        try {
          const session = await gymService.signInWithCredentials(emailTrimmed, password);
          onSignedIn(session);
        } catch (err) {
          if (err instanceof ServiceError && err.code === 'NOT_FOUND') {
            const gymStatus = (await gymService.getMyGymAccessStatus?.()) ?? 'active';
            if (gymStatus === 'suspended') {
              await gymService.signOut();
              setErrorMessage(
                'This gym workspace is currently suspended. Contact GYM OS support to restore access.',
              );
              return;
            }
            if (gymStatus === 'user_disabled') {
              await gymService.signOut();
              setErrorMessage(
                'Your staff account has been disabled by your Gym Owner.',
              );
              return;
            }
            const pending = await gymService.getPendingWorkspaceSetup?.();
            if (pending) {
              onNeedsWorkspaceSetup(pending);
              return;
            }
          }
          throw err;
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ServiceError ? err.message : 'Unable to complete request. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-main">
        <div className="auth-shell">
          <aside className="auth-hero" aria-label="Gym OS overview">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBlockEnd: '1.75rem' }}>
                <span
                  className="brand-badge"
                  style={{ boxShadow: 'none', border: '1px solid rgba(255,255,255,0.12)' }}
                  aria-hidden="true"
                >
                  <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
                </span>
                <div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>GYM OS</div>
                  <div style={{ fontSize: '0.78rem', color: 'rgba(243,244,246,0.68)' }}>
                    Reception &amp; INR Ledger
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
                Dependable desk software built for daily gym check-ins.
              </h2>

              <ul className="auth-hero-list">
                <li>
                  <IconCheck />
                  <span>
                    <strong>Exact INR paise ledger:</strong> Zero floating-point rounding drift,
                    manual receipts, and auditable reversals.
                  </span>
                </li>
                <li>
                  <IconCheck />
                  <span>
                    <strong>Separate validity &amp; dues:</strong> Track active plans with pending
                    dues or expired paid plans cleanly.
                  </span>
                </li>
                <li>
                  <IconCheck />
                  <span>
                    <strong>Fast morning desk check-in:</strong> Search by name, code, or mobile
                    digits with once-per-day attendance protection &amp; previous-day logging.
                  </span>
                </li>
                <li>
                  <IconShield />
                  <span>
                    <strong>Isolated tenant security:</strong> Enforced by database Row Level
                    Security &amp; staff role permissions.
                  </span>
                </li>
              </ul>
            </div>

            <div style={{ fontSize: '0.8125rem', opacity: 0.8, paddingBlockStart: '1.25rem', borderBlockStart: '1px solid rgba(255,255,255,0.18)' }}>
              Built for Indian fitness studios • INR (₹) • IST (Asia/Kolkata)
            </div>
          </aside>

          <section className="auth-card" aria-labelledby="auth-heading">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBlockEnd: '1rem', flexWrap: 'wrap' }}>
              <div className="brand-mark">
                <span className="brand-badge" aria-hidden="true">
                  <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
                </span>
                <div>
                  <div style={{ fontSize: '1.125rem' }}>GYM OS</div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                    Run Your Gym Better
                  </div>
                </div>
              </div>
              {onBackHome ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onBackHome}>
                  ← Back to Home
                </button>
              ) : null}
            </div>

            {selectedPlanSlug && authTab === 'signup' ? (
              <div className="alert alert-info" style={{ marginBlockEnd: '0.85rem' }}>
                <span>
                  Registering with selected plan tier: <strong style={{ textTransform: 'capitalize' }}>{selectedPlanSlug}</strong>
                </span>
              </div>
            ) : null}

            {!schemaHealth.ready ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <div>
                  <strong>Live database configuration required:</strong> {schemaHealth.reason}
                  <div style={{ marginBlockStart: '0.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={checkingSchema}
                      onClick={checkSchema}
                    >
                      {checkingSchema ? 'Checking…' : 'Re-check Connection'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <h1 id="auth-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
              {authTab === 'signup' ? 'Create owner account' : 'Sign in to your gym'}
            </h1>
            <p className="page-subtitle" style={{ marginBlockEnd: '0.875rem' }}>
              {authTab === 'signup'
                ? 'Register a Gym Owner account to create your workspace.'
                : 'Sign in with your Gym Owner or Receptionist email and password.'}
            </p>

            <div className="tablist" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={authTab === 'signin'}
                onClick={() => {
                  setAuthTab('signin');
                  setConfirmPassword('');
                  setTouched({});
                  setErrorMessage(null);
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={authTab === 'signup'}
                onClick={() => {
                  setAuthTab('signup');
                  setConfirmPassword('');
                  setTouched({});
                  setErrorMessage(null);
                }}
              >
                Register New Gym Owner
              </button>
            </div>

            {infoMessage ? (
              <div className="alert alert-success" role="status" style={{ marginBlockEnd: '1rem' }}>
                <span>{infoMessage}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <form className="form-stack" onSubmit={handleSubmit} noValidate>
              {authTab === 'signup' ? (
                <div className="field">
                  <label htmlFor="login-fullname" className="field-label">
                    Owner full name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="login-fullname"
                    name="full_name"
                    type="text"
                    className="field-input"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
                    aria-invalid={fullNameInvalid ? 'true' : 'false'}
                    aria-describedby={fullNameInvalid ? fullNameErrorId : undefined}
                  />
                  {fullNameInvalid ? (
                    <div id={fullNameErrorId} className="field-error">
                      Error: Enter your full name (minimum 2 characters).
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="field">
                <label htmlFor="login-email" className="field-label">
                  Staff email <span aria-hidden="true">*</span>
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  className="field-input"
                  autoComplete="username"
                  spellCheck={false}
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
                    Error: Enter a valid email address.
                  </div>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="login-password" className="field-label">
                  Password <span aria-hidden="true">*</span>
                </label>
                <span id={passwordHintId} className="field-hint">
                  {authTab === 'signup' ? 'Minimum 6 characters.' : 'Enter your account password.'}
                </span>
                <PasswordInput
                  id="login-password"
                  name="password"
                  autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint={authTab === 'signup' ? 'next' : 'done'}
                  required
                  minLength={minPasswordLen}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  aria-invalid={passwordInvalid ? 'true' : 'false'}
                  aria-describedby={
                    passwordInvalid ? `${passwordHintId} ${passwordErrorId}` : passwordHintId
                  }
                />
                {passwordInvalid ? (
                  <div id={passwordErrorId} className="field-error">
                    Error: Password must be at least {minPasswordLen} characters.
                  </div>
                ) : null}
              </div>

              {authTab === 'signup' ? (
                <div className="field">
                  <label htmlFor="login-confirm-password" className="field-label">
                    Confirm password <span aria-hidden="true">*</span>
                  </label>
                  <span id={confirmPasswordHintId} className="field-hint">
                    Re-enter your password.
                  </span>
                  <PasswordInput
                    id="login-confirm-password"
                    name="confirm_password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    required
                    minLength={minPasswordLen}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, confirmPassword: true }))}
                    aria-invalid={confirmPasswordInvalid ? 'true' : 'false'}
                    aria-describedby={
                      confirmPasswordInvalid
                        ? `${confirmPasswordHintId} ${confirmPasswordErrorId}`
                        : confirmPasswordHintId
                    }
                  />
                  {confirmPasswordInvalid ? (
                    <div id={confirmPasswordErrorId} className="field-error">
                      {confirmPassword
                        ? 'Error: Passwords do not match. Re-enter the same password.'
                        : 'Error: Confirm your password.'}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {authTab === 'signin' && onForgotPassword ? (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBlockStart: '-0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={onForgotPassword}
                  >
                    Forgot password?
                  </button>
                </div>
              ) : null}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !schemaHealth.ready}
              >
                {submitting
                  ? authTab === 'signup'
                    ? 'Creating account…'
                    : 'Signing in…'
                  : authTab === 'signup'
                    ? 'Create Account'
                    : 'Sign in'}
              </button>
            </form>
          </section>
        </div>
      </main>
      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
