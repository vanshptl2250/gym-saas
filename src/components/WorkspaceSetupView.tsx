import { useState, type FormEvent } from 'react';
import { DEFAULT_COUNTRY_CODE, normalizePhoneInput } from '../lib/phone';
import type { WorkspaceSetupPrompt } from '../services/gymService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';
import { IconCheck, IconDumbbell } from './Icons';
import { PhoneNumberField } from './PhoneNumberField';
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
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneCheck = normalizePhoneInput(phone, countryCode);
  const phoneError = phoneTouched && !phoneCheck.ok ? `Error: ${phoneCheck.error}` : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPhoneTouched(true);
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
        phone_country_code: phoneCheck.countryCode,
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
      <main className="auth-main">
        <div className="auth-shell">
          <aside className="auth-hero" aria-label="Workspace defaults">
            <div>
              <div className="badge badge-success" style={{ marginBlockEnd: '1rem' }}>
                Account Verified
              </div>
              <h2 style={{ margin: 0, fontSize: '1.6rem', lineHeight: 1.2, fontWeight: 800 }}>
                Configure your isolated gym workspace.
              </h2>
              <ul className="auth-hero-list">
                <li>
                  <IconCheck />
                  <span>Private database workspace scoped solely to your gym branch.</span>
                </li>
                <li>
                  <IconCheck />
                  <span>Owner admin &amp; front-desk receptionist role separation built in.</span>
                </li>
                <li>
                  <IconCheck />
                  <span>Seeds 4 editable starter plans ready for member registration.</span>
                </li>
              </ul>
            </div>
            <div style={{ fontSize: '0.8125rem', opacity: 0.85 }}>
              Row Level Security isolates your gym records from all other tenants.
            </div>
          </aside>

          <section className="auth-card" aria-labelledby="ws-heading">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
                marginBlockEnd: '1rem',
              }}
            >
              <div className="brand-mark">
                <span className="brand-badge" aria-hidden="true">
                  <IconDumbbell />
                </span>
                <div>
                  <div style={{ fontSize: '1.125rem' }}>Gym OS</div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                    Workspace Setup
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <ThemeToggle compact />
                <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
                  Sign out
                </button>
              </div>
            </div>
            <h1 id="ws-heading" className="page-title" style={{ marginBlockEnd: '0.25rem' }}>
              Set Up Your Gym Workspace
            </h1>
            <p className="page-subtitle" style={{ marginBlockEnd: '1.25rem' }}>
              Enter your gym details to launch your workspace.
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
                  placeholder="e.g. Apex Strength Club"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                />
              </div>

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

              <PhoneNumberField
                idPrefix="ws"
                label="Desk phone"
                required
                countryCode={countryCode}
                phone={phone}
                error={phoneError}
                hint="Select country & enter 10 digits"
                onCountryCodeChange={setCountryCode}
                onPhoneChange={setPhone}
                onPhoneBlur={() => setPhoneTouched(true)}
              />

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
