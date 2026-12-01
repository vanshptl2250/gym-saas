import { useEffect, useId, useState, type FormEvent } from 'react';
import type { SchemaHealth, WorkspaceSetupPrompt } from '../services/gymService';
import {
  getBackendMode,
  gymService,
  ServiceError,
  setBackendMode,
  type BackendMode,
} from '../services/serviceManager';
import { configuredSupabaseUrl, isSupabaseConfigured } from '../services/supabaseClient';
import type { SessionContext, UserRole } from '../types/domain';

interface LoginViewProps {
  onSignedIn: (session: SessionContext) => void;
  onNeedsWorkspaceSetup: (prompt: WorkspaceSetupPrompt) => void;
}

export function LoginView({ onSignedIn, onNeedsWorkspaceSetup }: LoginViewProps) {
  const [mode, setMode] = useState<BackendMode>(getBackendMode());
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{
    fullName?: boolean;
    email?: boolean;
    password?: boolean;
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

  async function checkSchema() {
    if (getBackendMode() !== 'supabase') {
      setSchemaHealth({ ready: true });
      return;
    }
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
  }, [mode]);

  function switchMode(nextMode: BackendMode) {
    setBackendMode(nextMode);
    setMode(nextMode);
    setAuthTab('signin');
    setErrorMessage(null);
    setInfoMessage(null);
  }

  const emailTrimmed = email.trim();
  const fullNameInvalid = Boolean(touched.fullName) && fullName.trim().length < 2;
  const emailInvalid =
    Boolean(touched.email) && (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed));
  const minPasswordLen = mode === 'supabase' && authTab === 'signup' ? 6 : 4;
  const passwordInvalid = Boolean(touched.password) && password.trim().length < minPasswordLen;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({ fullName: authTab === 'signup', email: true, password: true });
    setErrorMessage(null);
    setInfoMessage(null);

    if (mode === 'supabase' && authTab === 'signup' && fullName.trim().length < 2) {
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
      if (mode === 'supabase' && authTab === 'signup') {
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
          if (
            err instanceof ServiceError &&
            err.code === 'NOT_FOUND' &&
            mode === 'supabase'
          ) {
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

  async function handleDemoRole(role: UserRole) {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      if (mode !== 'demo') {
        switchMode('demo');
      }
      const session = await gymService.signInDemoRole?.(role);
      if (session) {
        onSignedIn(session);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ServiceError ? err.message : 'Unable to launch demo workspace.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      {mode === 'demo' ? (
        <div className="demo-banner" role="status">
          <span>
            <span className="demo-banner-strong">DEMO PROTOTYPE MODE:</span> Running on local
            browser storage. Switch to Supabase mode for real Auth &amp; multi-tenant PostgreSQL
            RLS.
          </span>
          {isSupabaseConfigured ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => switchMode('supabase')}
            >
              Use Live Supabase Backend
            </button>
          ) : null}
        </div>
      ) : (
        <div
          className="demo-banner"
          style={{ background: '#ecfdf5', borderColor: '#6ee7b7', color: '#065f46' }}
          role="status"
        >
          <span>
            <strong>SUPABASE MODE:</strong> Connected to{' '}
            <span className="mono">{configuredSupabaseUrl}</span>
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => switchMode('demo')}
          >
            Preview Demo Mode
          </button>
        </div>
      )}

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-heading">
          <div className="brand-mark" style={{ marginBlockEnd: '1rem' }}>
            <span className="brand-badge" aria-hidden="true">
              G
            </span>
            <div>
              <div style={{ fontSize: '1.125rem' }}>Gym OS</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Reception &amp; Membership Desk (India)
              </div>
            </div>
          </div>

          {mode === 'supabase' && !schemaHealth.ready ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
              <div>
                <strong>Database migration required:</strong> {schemaHealth.reason}
                <div style={{ marginBlockStart: '0.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={checkingSchema}
                    onClick={checkSchema}
                  >
                    {checkingSchema ? 'Checking…' : 'Re-check Schema'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => switchMode('demo')}
                  >
                    Open Local Demo Instead
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <h1 id="auth-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
            {mode === 'supabase' && authTab === 'signup'
              ? 'Create owner account'
              : 'Sign in to your gym'}
          </h1>
          <p className="page-subtitle" style={{ marginBlockEnd: '1rem' }}>
            {mode === 'supabase'
              ? 'Authenticated via Supabase Auth with PostgreSQL Row Level Security.'
              : 'Local demo workspace with sample IronVault Fitness records.'}
          </p>

          {mode === 'supabase' ? (
            <div style={{ display: 'flex', gap: '0.5rem', marginBlockEnd: '1rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'signin' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setAuthTab('signin');
                  setErrorMessage(null);
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'signup' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setAuthTab('signup');
                  setErrorMessage(null);
                }}
              >
                Register New Gym Owner
              </button>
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
            {mode === 'supabase' && authTab === 'signup' ? (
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
              {mode === 'demo' ? (
                <span id="login-email-hint" className="field-hint">
                  Demo: owner@ironvault.demo or desk@ironvault.demo
                </span>
              ) : null}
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
                aria-describedby={
                  emailInvalid
                    ? mode === 'demo'
                      ? `login-email-hint ${emailErrorId}`
                      : emailErrorId
                    : mode === 'demo'
                      ? 'login-email-hint'
                      : undefined
                }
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
                {mode === 'demo' ? (
                  <>
                    Demo password: <span className="mono">demo1234</span>
                  </>
                ) : authTab === 'signup' ? (
                  'Minimum 6 characters.'
                ) : (
                  'Enter your Supabase Auth password.'
                )}
              </span>
              <div className="password-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="field-input"
                  autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint="done"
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
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {passwordInvalid ? (
                <div id={passwordErrorId} className="field-error">
                  Error: Password must be at least {minPasswordLen} characters.
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || (mode === 'supabase' && !schemaHealth.ready)}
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

          {mode === 'demo' ? (
            <>
              <hr
                style={{
                  border: 0,
                  borderBlockStart: '1px solid var(--border-subtle)',
                  marginBlock: '1.25rem',
                }}
              />
              <div className="form-stack" style={{ gap: '0.625rem' }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 700 }}>
                  Quick local demo access (no backend)
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => handleDemoRole('owner')}
                >
                  Enter Demo as Gym Owner / Admin
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => handleDemoRole('receptionist')}
                >
                  Enter Demo as Receptionist
                </button>
              </div>
            </>
          ) : null}
        </section>
      </main>
    </div>
  );
}
