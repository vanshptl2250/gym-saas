import { useId, useState, type FormEvent } from 'react';
import { normalizeIndiaPhone } from '../lib/phone';
import type { WorkspaceSetupPrompt } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';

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
      <div
        className="demo-banner"
        style={{ background: '#ecfdf5', borderColor: '#6ee7b7', color: '#065f46' }}
        role="status"
      >
        <span>
          Signed in as <strong>{prompt.email}</strong>. Create your isolated gym tenant to begin.
        </span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="ws-heading">
          <h1 id="ws-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
            Set Up Your Gym Workspace
          </h1>
          <p className="page-subtitle" style={{ marginBlockEnd: '1.25rem' }}>
            Creates your single-branch INR gym tenant and starter membership plans in Supabase.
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
      </main>
    </div>
  );
}
