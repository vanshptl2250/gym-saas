import { useId, useState, type FormEvent } from 'react';
import type { SessionContext, UserRole } from '../types/domain';
import { gymService, ServiceError } from '../services/demoService';

interface LoginViewProps {
  onSignedIn: (session: SessionContext) => void;
}

export function LoginView({ onSignedIn }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const emailErrorId = useId();
  const passwordErrorId = useId();
  const passwordHintId = useId();

  const emailTrimmed = email.trim();
  const emailInvalid =
    Boolean(touched.email) && (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed));
  const passwordInvalid = Boolean(touched.password) && password.trim().length < 4;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({ email: true, password: true });
    setErrorMessage(null);

    if (!emailTrimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      document.getElementById('login-email')?.focus();
      return;
    }
    if (password.trim().length < 4) {
      document.getElementById('login-password')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const session = await gymService.signInWithCredentials(emailTrimmed, password);
      onSignedIn(session);
    } catch (err) {
      setErrorMessage(
        err instanceof ServiceError ? err.message : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoRole(role: UserRole) {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const session = await gymService.signInDemoRole(role);
      onSignedIn(session);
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
      <div className="demo-banner" role="status">
        <span>
          <span className="demo-banner-strong">DEMO PROTOTYPE:</span> Local browser demo mode. No
          Supabase backend configured yet — data is not persisted on a server or multi-tenant
          isolated in production.
        </span>
      </div>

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

          <h1 id="auth-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
            Sign in to your gym
          </h1>
          <p className="page-subtitle" style={{ marginBlockEnd: '1.25rem' }}>
            Manage members, plans, manual INR collections, and daily check-ins.
          </p>

          {errorMessage ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="login-email" className="field-label">
                Staff email <span aria-hidden="true">*</span>
              </label>
              <span id="login-email-hint" className="field-hint">
                Demo: owner@ironvault.demo or desk@ironvault.demo
              </span>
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
                aria-describedby={emailInvalid ? `login-email-hint ${emailErrorId}` : 'login-email-hint'}
              />
              {emailInvalid ? (
                <div id={emailErrorId} className="field-error">
                  Error: Enter a valid staff email address (e.g. owner@ironvault.demo).
                </div>
              ) : null}
            </div>

            <div className="field">
              <label htmlFor="login-password" className="field-label">
                Password <span aria-hidden="true">*</span>
              </label>
              <span id={passwordHintId} className="field-hint">
                Demo password: <span className="mono">demo1234</span>
              </span>
              <div className="password-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="field-input"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  minLength={4}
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
                  Error: Enter your staff password (minimum 4 characters).
                </div>
              ) : null}
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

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
        </section>
      </main>
    </div>
  );
}
