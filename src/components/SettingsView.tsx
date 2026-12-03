import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_COUNTRY_NAME,
  formatGymLocation,
  parseGymLocation,
} from '../lib/locations';
import { getRoleCapabilities } from '../lib/permissions';
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  normalizePhoneInput,
  sanitizeCountryCode,
} from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymTenant, UserProfile, UserRole } from '../types/domain';
import { IconShield } from './Icons';
import { LocationFields } from './LocationFields';
import { PhoneNumberField } from './PhoneNumberField';

interface SettingsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onOpenStaffManagement?: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function SettingsView({
  refreshKey,
  userRole,
  onOpenStaffManagement,
  onNotify,
  onDataMutated,
}: SettingsViewProps) {
  const [gym, setGym] = useState<GymTenant | null>(null);
  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [name, setName] = useState('');
  const [location, setLocation] = useState({
    country: DEFAULT_COUNTRY_NAME,
    state: '',
    city: '',
  });
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(!gym);
    gymService
      .getGymSettings()
      .then((res) => {
        if (cancelled) return;
        setGym(res.gym);
        setStaff(res.staff);
        setName(res.gym.name);
        setLocation(parseGymLocation(res.gym.city));
        setCountryCode(sanitizeCountryCode(res.gym.phone_country_code));
        setPhone(res.gym.phone);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load gym settings.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const isOwner = userRole === 'owner';
  const phoneCheck = normalizePhoneInput(phone, countryCode);
  const phoneError = phoneTouched && !phoneCheck.ok ? `Error: ${phoneCheck.error}` : null;

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPhoneTouched(true);
    setError(null);
    if (!phoneCheck.ok) {
      setError(phoneCheck.error);
      return;
    }
    setSaving(true);
    try {
      await gymService.updateGymSettings({
        name,
        city: formatGymLocation(location.city, location.state, location.country),
        phone: phoneCheck.digits10,
        phone_country_code: phoneCheck.countryCode,
        duplicate_checkin_rule: 'block_same_day',
      });
      onNotify('success', 'Gym profile updated.');
      onDataMutated();
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="loading-state" role="status">
        <p>Loading settings…</p>
      </div>
    );
  }

  const activeStaffCount = staff.filter((s) => s.active).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Gym Settings</h1>
          <p className="page-subtitle">
            Manage your gym branch profile, receipt contact information, and workspace configuration.
          </p>
        </div>
      </div>

      {!isOwner ? (
        <div className="alert alert-info" style={{ marginBlockEnd: '1rem' }}>
          <span>
            Only a Gym Owner / Admin can access or modify settings and staff accounts.
          </span>
        </div>
      ) : null}

      <div className="two-col-grid">
        <section className="card" aria-labelledby="gym-settings-h">
          <h2 id="gym-settings-h" className="card-title" style={{ marginBlockEnd: '0.875rem' }}>
            Gym Profile
          </h2>

          {error ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.875rem' }}>
              <span>{error}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSave} noValidate>
            <div className="field">
              <label htmlFor="set-name" className="field-label">
                Gym name
              </label>
              <input
                id="set-name"
                type="text"
                className="field-input"
                disabled={!isOwner}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <LocationFields
              idPrefix="set"
              country={location.country}
              state={location.state}
              city={location.city}
              disabled={!isOwner}
              onChange={setLocation}
            />

            <PhoneNumberField
              idPrefix="set"
              label="Desk phone"
              required
              countryCode={countryCode}
              phone={phone}
              disabled={!isOwner}
              error={phoneError}
              hint="Select country & enter 10 digits"
              onCountryCodeChange={setCountryCode}
              onPhoneChange={setPhone}
              onPhoneBlur={() => setPhoneTouched(true)}
            />

            <div className="form-row">
              <div className="field">
                <span className="field-label">Currency</span>
                <div className="field-input" style={{ background: 'var(--bg-subtle)' }}>
                  {gym?.currency ?? 'INR'} (₹)
                </div>
              </div>
              <div className="field">
                <span className="field-label">Timezone</span>
                <div className="field-input" style={{ background: 'var(--bg-subtle)' }}>
                  {gym?.timezone ?? 'Asia/Kolkata'} (IST)
                </div>
              </div>
            </div>

            {isOwner ? (
              <div>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Settings'}
                </button>
              </div>
            ) : null}
          </form>

          <div
            className="card"
            style={{ marginBlockStart: '1rem', background: 'var(--bg-subtle)' }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBlockEnd: '0.25rem' }}>
              Receipt Header Contact
            </div>
            <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {gym?.name} • {gym ? formatPhoneDisplay(gym.phone, gym.phone_country_code) : '—'}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="staff-shortcut-h">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBlockEnd: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                <IconShield />
              </span>
              <h2 id="staff-shortcut-h" className="card-title">
                Staff Management
              </h2>
            </div>
            <span className="badge badge-success">
              {activeStaffCount} active login{activeStaffCount === 1 ? '' : 's'}
            </span>
          </div>
          <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Create staff logins with permanent passwords, edit names or roles, send password resets,
            disable access, or remove team members in the dedicated Staff workspace.
          </p>

          <div className="form-stack" style={{ gap: '0.5rem', marginBlockEnd: '1rem' }}>
            {staff.slice(0, 5).map((member) => (
              <div
                key={member.auth_user_id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div style={{ minInlineSize: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{member.full_name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {member.email}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                  <span className="badge badge-info">{getRoleCapabilities(member.role).shortLabel}</span>
                  <span className={`badge ${member.active ? 'badge-success' : 'badge-neutral'}`}>
                    {member.active ? 'Active' : 'Disabled'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {onOpenStaffManagement ? (
            <button type="button" className="btn btn-primary" onClick={onOpenStaffManagement}>
              Open Staff Management →
            </button>
          ) : null}
        </section>
      </div>
    </div>
  );
}
