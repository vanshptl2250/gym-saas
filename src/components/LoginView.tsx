import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { SchemaHealth, WorkspaceSetupPrompt } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';
import { PasswordInput } from './PasswordInput';
import { ThemeToggle } from './ThemeToggle';

interface LoginViewProps {
  initialTab?: 'signin' | 'signup';
  selectedPlanSlug?: string;
  onSwitchMode?: (mode: 'signin' | 'signup') => void;
  onBackHome?: () => void;
  onForgotPassword?: () => void;
  onSignedIn: (session: SessionContext) => void;
  onNeedsWorkspaceSetup: (prompt: WorkspaceSetupPrompt) => void;
}

export function LoginView({
  initialTab = 'signin',
  selectedPlanSlug,
  onSwitchMode,
  onBackHome,
  onForgotPassword,
  onSignedIn,
  onNeedsWorkspaceSetup,
}: LoginViewProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>(initialTab);
  const prevInitialTabRef = useRef<'signin' | 'signup'>(initialTab);

  useEffect(() => {
    if (prevInitialTabRef.current === initialTab) return;
    prevInitialTabRef.current = initialTab;
    setAuthTab(initialTab);
    setTouched({});
    setErrorMessage(null);
  }, [initialTab]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState<{
    fullName?: boolean;
    email?: boolean;
    password?: boolean;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [schemaHealth, setSchemaHealth] = useState<SchemaHealth>({ ready: true });
  const [checkingSchema, setCheckingSchema] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const fullNameErrorId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();
  const passwordHintId = useId();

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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const search = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const typeParam = (hash.get('type') || search.get('type') || '').toLowerCase();
      if (typeParam === 'recovery') return;

      const rawError = search.get('error') || hash.get('error');
      const rawDesc = search.get('error_description') || hash.get('error_description');
      if (!rawError && !rawDesc) return;

      if (rawError === 'access_denied') {
        setErrorMessage('Google sign-in was cancelled. You can try again anytime.');
      } else {
        setErrorMessage(rawDesc || 'Unable to sign in with Google. Please try again.');
      }

      const url = new URL(window.location.href);
      for (const key of ['error', 'error_code', 'error_description']) {
        url.searchParams.delete(key);
        hash.delete(key);
      }
      const nextHash = hash.toString();
      url.hash = nextHash ? `#${nextHash}` : '';
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore URL parsing errors.
    }
  }, []);

  const emailTrimmed = email.trim();
  const fullNameInvalid = Boolean(touched.fullName) && fullName.trim().length < 2;
  const emailInvalid =
    Boolean(touched.email) && (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed));
  const minPasswordLen = authTab === 'signup' ? 6 : 4;
  const passwordInvalid = Boolean(touched.password) && password.trim().length < minPasswordLen;

  function switchAuthMode(next: 'signin' | 'signup', options?: { preserveInfo?: boolean }) {
    setTouched({});
    setErrorMessage(null);
    if (!options?.preserveInfo) {
      setInfoMessage(null);
    }
    setLiveAnnouncement('');
    if (onSwitchMode) {
      onSwitchMode(next);
    } else {
      setAuthTab(next);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setInfoMessage(null);
    setGoogleSubmitting(true);
    try {
      if (!gymService.signInWithGoogle) {
        throw new ServiceError('UNAUTHORIZED', 'Google sign-in is unavailable.');
      }
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/desk` : undefined;
      await gymService.signInWithGoogle(redirectTo);
    } catch (err) {
      setGoogleSubmitting(false);
      setErrorMessage(
        err instanceof ServiceError
          ? err.message
          : 'Unable to start Google sign-in. Please try again.',
      );
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({
      fullName: authTab === 'signup',
      email: true,
      password: true,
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
            'Account created. Confirm the link in your inbox, then sign in to finish setup.',
          );
          switchAuthMode('signin', { preserveInfo: true });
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
            if (gymStatus === 'trial_expired') {
              await gymService.signOut();
              setErrorMessage(
                'Your free trial has ended and your account is deactivated. Purchase a plan or contact support to reactivate.',
              );
              return;
            }
            if (gymStatus === 'user_disabled') {
              await gymService.signOut();
              setErrorMessage('Your staff account has been disabled by your Gym Owner.');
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
      <header className="auth-topbar">
        <div className="auth-topbar-inner">
          {onBackHome ? (
            <a
              href="/"
              className="auth-brand-link"
              onClick={(e) => {
                e.preventDefault();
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
          ) : (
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
          )}

          {onBackHome ? (
            <div className="auth-topbar-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onBackHome}>
                ← Back to Home
              </button>
            </div>
          ) : null}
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
                src="/images/hero-gym-equipment.jpg"
                alt=""
                className="auth-visual-photo"
              />
              <div className="auth-visual-scrim" />
              <div className="auth-visual-content">
                <div className="auth-visual-brand">
                  <img src="/images/fitsync-logo.png" alt="" className="auth-visual-logo" />
                </div>
                <p className="auth-visual-headline">Run your floor without friction.</p>
              </div>
            </aside>

            <div className="auth-form-panel">
              <section className="auth-card auth-card-flat" aria-labelledby="auth-heading">
                <div className="auth-card-head">
                  <h1 id="auth-heading" className="auth-card-title">
                    {authTab === 'signup' ? 'Create your gym account' : 'Sign in to your gym'}
                  </h1>
                  <p className="auth-card-subtitle">
                    {authTab === 'signup'
                      ? 'Start with your owner login, then add your gym branch.'
                      : 'Enter your Gym Owner or staff credentials.'}
                  </p>
                </div>

            {selectedPlanSlug && authTab === 'signup' ? (
              <div className="auth-plan-chip">
                <span>Selected plan</span>
                <strong style={{ textTransform: 'capitalize' }}>{selectedPlanSlug}</strong>
              </div>
            ) : null}

            {!schemaHealth.ready ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <div>
                  <strong>Unable to connect right now. Please try again.</strong>
                  <div style={{ marginBlockStart: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={checkingSchema}
                      onClick={checkSchema}
                    >
                      {checkingSchema ? 'Checking…' : 'Retry'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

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
                    Full name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="login-fullname"
                    name="full_name"
                    type="text"
                    className="field-input"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={fullName}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFullName(next);
                      if (fullNameInvalid && next.trim().length >= 2) {
                        setLiveAnnouncement('');
                      }
                    }}
                    onBlur={() => {
                      setTouched((t) => ({ ...t, fullName: true }));
                      if (fullName.trim().length < 2) {
                        setLiveAnnouncement('Full name: Enter your full name (minimum 2 characters).');
                      }
                    }}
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
                  Email <span aria-hidden="true">*</span>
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
                  onChange={(e) => {
                    const next = e.target.value;
                    setEmail(next);
                    if (emailInvalid && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.trim())) {
                      setLiveAnnouncement('');
                    }
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, email: true }));
                    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
                      setLiveAnnouncement('Email: Enter a valid email address.');
                    }
                  }}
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
                <div className="auth-label-row">
                  <label htmlFor="login-password" className="field-label">
                    Password <span aria-hidden="true">*</span>
                  </label>
                  {authTab === 'signin' && onForgotPassword ? (
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={onForgotPassword}
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>

                {authTab === 'signup' ? (
                  <span id={passwordHintId} className="field-hint">
                    Minimum 6 characters.
                  </span>
                ) : null}

                <PasswordInput
                  id="login-password"
                  name="password"
                  autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint="done"
                  required
                  minLength={minPasswordLen}
                  value={password}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPassword(next);
                    if (passwordInvalid && next.trim().length >= minPasswordLen) {
                      setLiveAnnouncement('');
                    }
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, password: true }));
                    if (password.trim().length < minPasswordLen) {
                      setLiveAnnouncement(
                        `Password: Must be at least ${minPasswordLen} characters.`,
                      );
                    }
                  }}
                  aria-invalid={passwordInvalid ? 'true' : 'false'}
                  aria-describedby={
                    passwordInvalid
                      ? authTab === 'signup'
                        ? `${passwordHintId} ${passwordErrorId}`
                        : passwordErrorId
                      : authTab === 'signup'
                        ? passwordHintId
                        : undefined
                  }
                />
                {passwordInvalid ? (
                  <div id={passwordErrorId} className="field-error">
                    Error: Password must be at least {minPasswordLen} characters.
                  </div>
                ) : null}
              </div>

              <button
                type="submit"
                className="btn btn-primary auth-submit-btn"
                disabled={submitting || googleSubmitting || !schemaHealth.ready}
              >
                {submitting
                  ? authTab === 'signup'
                    ? 'Creating account…'
                    : 'Signing in…'
                  : authTab === 'signup'
                    ? 'Create account'
                    : 'Sign in'}
              </button>
            </form>

            <div className="auth-divider" role="separator" aria-label="Or continue with Google">
              <span>or</span>
            </div>

            <button
              type="button"
              className="auth-google-btn"
              onClick={handleGoogleSignIn}
              disabled={submitting || googleSubmitting || !schemaHealth.ready}
            >
              <svg
                className="auth-google-icon"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.61H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.01-3.11Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.61l4.01 3.11c.95-2.85 3.6-4.96 6.73-4.96Z"
                />
              </svg>
              <span>{googleSubmitting ? 'Redirecting to Google…' : 'Continue with Google'}</span>
            </button>
          </section>

              <div className="auth-switch-bar">
                {authTab === 'signin' ? (
                  <>
                    <span>New gym workspace?</span>
                    <button
                      type="button"
                      className="auth-switch-btn"
                      onClick={() => switchAuthMode('signup')}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    <span>Already have a workspace?</span>
                    <button
                      type="button"
                      className="auth-switch-btn"
                      onClick={() => switchAuthMode('signin')}
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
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
