import { useId, useState, type FormEvent } from 'react';
import { normalizeIndiaPhone } from '../lib/phone';
import type { WorkspaceSetupPrompt } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';
import { IconCheck, IconDumbbell } from './Icons';
import { ThemeToggle } from './ThemeToggle';

interface WorkspaceSetupViewProps {
  prompt: WorkspaceSetupPrompt;
  onCompleted: (session: SessionContext) => void;
  onSignOut: () => Promise<void>;
}

export function WorkspaceSetupView({
  prompt,
  onCompleted,
  onSignOut,
}: WorkspaceSetupViewProps) {
  const [ownerName, setOwnerName] = useState(prompt.suggestedName);
  const [gymName, setGymName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const phoneErrorId = useId();

  const phoneCheck = normalizeIndiaPhone(phone);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (ownerName.trim().length < 2) {
      setError('Enter owner full name (at least 2 characters).');
      return;
    }
    if (gymName.trim().length < 2) {
      setError('Enter your gym name (at least 2 characters).');
      return;
    }
    if (!phoneCheck.ok) {
      setError(phoneCheck.error);
      return;
    }

    setSaving(true);
    try {
      const session = await gymService.createGymWorkspace?.({
        gym_name: gymName,
        city,
        phone: phoneCheck.digits10,
        owner_name: ownerName,
      });
      if (session) {
        onCompleted(session);
      }
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to initialize gym workspace.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="status-strip status-strip-live" role="status">
        <span>
          Signed in as <strong>{prompt.email}</strong> • Step 2 of 2: Gym Workspace Setup
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <ThemeToggle compact />
          <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>

      <main className="auth-main">
        <div className="auth-shell">
          <aside className="auth-hero" aria-label="Workspace defaults">
            <div>
              <div className="badge badge-success" style={{ marginBlockEnd: '1rem' }}>
                Step 1 Complete • Account Verified
              </div>
              <h2 style={{ margin: 0, fontSize: '1.6rem', lineHeight: 1.2, fontWeight: 800 }}>
                Configure your isolated gym tenant.
              </h2>
              <ul className="auth-hero-list">
                <li>
                  <IconCheck />
                  <span>Currency defaulted to INR (₹) with exact integer paise storage.</span>
                </li>
                <li>
                  <IconCheck />
                  <span>Timezone defaulted to IST (Asia/Kolkata) for attendance &amp; expiry.</span>
                </li>
                <li>
                  <IconCheck />
                  <span>Seeds 4 editable starter plans (Monthly, Quarterly, Half-Yearly, Annual).</span>
                </li>
              </ul>
            </div>
            <div style={{ fontSize: '0.8125rem', opacity: 0.85 }}>
              Row Level Security isolates your gym records from all other tenants.
            </div>
          </aside>

          <section className="auth-card" aria-labelledby="ws-heading">
            <div className="brand-mark" style={{ marginBlockEnd: '1rem' }}>
              <span className="brand-badge" aria-hidden="true">
                <IconDumbbell />
              </span>
              <div>
                <div style={{ fontSize: '1.125rem' }}>Gym OS</div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  Workspace Provisioning
                </div>
              </div>
            </div>
            <h1 id="ws-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
              Set Up Your Gym Workspace
            </h1>
            <p className="page-subtitle" style={{ marginBlockEnd: '1.25rem' }}>
              Enter your branch details to launch your reception desk.
            </p>

            {error ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{error}</span>
              </div>
            ) : null}

            <form className="form-stack" onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label htmlFor="ws-owner" className="field-label">
                  Owner full name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="ws-owner"
                  type="text"
                  className="field-input"
                  required
                  autoFocus
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="ws-gym" className="field-label">
                  Gym name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="ws-gym"
                  type="text"
                  className="field-input"
                  placeholder="e.g. IronVault Fitness — Indiranagar"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                />
              </div>

              <div className="form-row">
                <div className="field">
                  <label htmlFor="ws-city" className="field-label">
                    City / locality
                  </label>
                  <input
                    id="ws-city"
                    type="text"
                    className="field-input"
                    placeholder="e.g. Bengaluru"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="ws-phone" className="field-label">
                    Desk mobile (India) <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="ws-phone"
                    type="tel"
                    inputMode="tel"
                    className="field-input"
                    placeholder="10-digit mobile"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    aria-describedby={phone && !phoneCheck.ok ? phoneErrorId : undefined}
                  />
                  {phone && !phoneCheck.ok ? (
                    <div id={phoneErrorId} className="field-error">
                      Error: {phoneCheck.error}
                    </div>
                  ) : null}
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Creating workspace…' : 'Create Gym Workspace'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
