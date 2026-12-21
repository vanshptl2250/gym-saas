import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_COUNTRY_NAME,
  formatGymLocation,
  getDialCodeForCountry,
} from '../lib/locations';
import { DEFAULT_COUNTRY_CODE, normalizePhoneInput } from '../lib/phone';
import type { WorkspaceSetupPrompt } from '../services/gymService';
import { publicCatalogService } from '../services/publicCatalogService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { SessionContext } from '../types/domain';
import { LocationFields } from './LocationFields';
import { PhoneNumberField } from './PhoneNumberField';
import { ThemeToggle } from './ThemeToggle';

interface WorkspaceSetupViewProps {
  prompt: WorkspaceSetupPrompt;
  selectedPlanSlug?: string;
  onCompleted: (session: SessionContext) => void;
  onSignOut: () => Promise<void>;
}

export function WorkspaceSetupView({
  prompt,
  selectedPlanSlug,
  onCompleted,
  onSignOut,
}: WorkspaceSetupViewProps) {
  const [ownerName, setOwnerName] = useState(prompt.suggestedName);
  const [gymName, setGymName] = useState('');
  const [location, setLocation] = useState({
    country: DEFAULT_COUNTRY_NAME,
    state: '',
    city: '',
  });
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planBlockedReason, setPlanBlockedReason] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    publicCatalogService
      .getPublicCatalog()
      .then(({ catalog }) => {
        if (cancelled) return;
        const globalTrialEnabled = catalog.branding?.trial_enabled !== false;
        const defaultTrialDays = catalog.branding?.default_trial_days ?? 14;
        if (!globalTrialEnabled) {
          setPlanBlockedReason(
            `The ${defaultTrialDays}-day free trial is currently disabled. Free trial registration and account activation are unavailable right now — please contact support or choose a paid plan.`,
          );
          return;
        }
        const activePlans = catalog.plans.filter((p) => p.active);
        const requestedSlug = selectedPlanSlug?.trim().toLowerCase();
        if (requestedSlug) {
          const matched = activePlans.find((p) => p.slug.toLowerCase() === requestedSlug);
          if (!matched) {
            setPlanBlockedReason(
              'The selected plan is currently inactive. Choose an active plan on the pricing page or contact support.',
            );
            return;
          }
          setPlanBlockedReason(null);
          return;
        }
        setPlanBlockedReason(null);
      })
      .catch(() => {
        // Backend RPC also enforces active plan checks.
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPlanSlug]);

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

    if (planBlockedReason) {
      setError(planBlockedReason);
      return;
    }

    setSaving(true);
    try {
      const session = await gymService.createGymWorkspace?.({
        gym_name: gymName,
        city: formatGymLocation(location.city, location.state, location.country),
        phone: phoneCheck.digits10,
        phone_country_code: phoneCheck.countryCode,
        owner_name: ownerName,
        plan_slug: selectedPlanSlug,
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
            <button type="button" className="btn btn-ghost btn-sm" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-stage auth-stage-wide">
          <section className="auth-card" aria-labelledby="ws-heading">
            <div className="auth-card-head">
              <h1 id="ws-heading" className="auth-card-title">
                Gym workspace details
              </h1>
              <p className="auth-card-subtitle">
                Add your club name, location, and reception number to open the desk.
              </p>
            </div>

            {planBlockedReason ? (
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <span>{planBlockedReason}</span>
              </div>
            ) : error ? (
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

              <LocationFields
                idPrefix="ws"
                country={location.country}
                state={location.state}
                city={location.city}
                onChange={(next) => {
                  if (
                    next.country !== location.country &&
                    !phone.trim() &&
                    countryCode === getDialCodeForCountry(location.country)
                  ) {
                    setCountryCode(getDialCodeForCountry(next.country));
                  }
                  setLocation(next);
                }}
              />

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

              <button
                type="submit"
                className="btn btn-primary auth-submit-btn"
                disabled={saving || Boolean(planBlockedReason)}
              >
                {saving ? 'Creating workspace…' : 'Create Gym Workspace'}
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
