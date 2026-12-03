import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  normalizePhoneInput,
  sanitizeCountryCode,
} from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymTenant, UserProfile, UserRole } from '../types/domain';
import { PhoneNumberField } from './PhoneNumberField';

interface SettingsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function SettingsView({
  refreshKey,
  userRole,
  onNotify,
  onDataMutated,
}: SettingsViewProps) {
  const [gym, setGym] = useState<GymTenant | null>(null);
  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [recName, setRecName] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [creatingRec, setCreatingRec] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    name: string;
  } | null>(null);
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);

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
        setCity(res.gym.city);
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
        city,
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

  async function handleCreateReceptionist(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setRecError(null);
    setCreatedCredentials(null);

    if (recName.trim().length < 2) {
      setRecError('Enter receptionist full name (at least 2 characters).');
      return;
    }
    if (!recEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recEmail.trim())) {
      setRecError('Enter a valid email address for the receptionist login.');
      return;
    }
    if (recPassword.trim().length < 6) {
      setRecError('Password must be at least 6 characters.');
      return;
    }

    setCreatingRec(true);
    try {
      const profile = await gymService.createReceptionistAccount?.({
        full_name: recName,
        email: recEmail,
        password: recPassword,
      });
      if (profile) {
        setCreatedCredentials({ email: profile.email, name: profile.full_name });
        setRecName('');
        setRecEmail('');
        setRecPassword('');
        onNotify('success', `Receptionist login created for ${profile.email}.`);
        onDataMutated();
      }
    } catch (err) {
      setRecError(
        err instanceof ServiceError ? err.message : 'Unable to create receptionist account.',
      );
    } finally {
      setCreatingRec(false);
    }
  }

  async function handleToggleStaff(member: UserProfile) {
    setTogglingStaffId(member.auth_user_id);
    try {
      const updated = await gymService.toggleStaffActive?.(member.auth_user_id, !member.active);
      if (updated) {
        onNotify(
          'info',
          `${updated.full_name} is now ${updated.active ? 'Active' : 'Disabled'}.`,
        );
        onDataMutated();
      }
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Could not update staff access.');
    } finally {
      setTogglingStaffId(null);
    }
  }

  if (loading) {
    return (
      <div className="loading-state" role="status">
        <p>Loading settings…</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings &amp; Reception Login</h1>
          <p className="page-subtitle">
            Manage gym profile details and create restricted front-desk receptionist logins.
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

            <div className="field">
              <label htmlFor="set-city" className="field-label">
                City / locality
              </label>
              <input
                id="set-city"
                type="text"
                className="field-input"
                disabled={!isOwner}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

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

        <section className="card" aria-labelledby="staff-roster-h">
          <h2 id="staff-roster-h" className="card-title" style={{ marginBlockEnd: '0.35rem' }}>
            Staff &amp; Receptionist Login
          </h2>
          <p style={{ margin: '0 0 0.875rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Receptionist logins only see reception tasks (Dashboard desk, Members, and Attendance).
          </p>

          {isOwner ? (
            <form
              className="form-stack"
              style={{
                padding: '0.9rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                marginBlockEnd: '1rem',
              }}
              onSubmit={handleCreateReceptionist}
              noValidate
            >
              <strong style={{ fontSize: '0.9rem' }}>Create Receptionist Login</strong>

              {recError ? (
                <div className="alert alert-error" role="alert">
                  <span>{recError}</span>
                </div>
              ) : null}

              {createdCredentials ? (
                <div className="alert alert-success" role="status">
                  <span>
                    Receptionist account ready for <strong>{createdCredentials.name}</strong> (
                    <span className="mono">{createdCredentials.email}</span>). Share their email and
                    password to sign in at the Login screen.
                  </span>
                </div>
              ) : null}

              <div className="form-row">
                <div className="field">
                  <label htmlFor="rec-name" className="field-label">
                    Receptionist name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="rec-name"
                    type="text"
                    className="field-input"
                    placeholder="e.g. Priya Desk"
                    required
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="rec-email" className="field-label">
                    Login email <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="rec-email"
                    type="email"
                    className="field-input"
                    placeholder="desk@yourgym.com"
                    spellCheck={false}
                    required
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="rec-pass" className="field-label">
                  Temporary password <span aria-hidden="true">*</span>
                </label>
                <span id="rec-pass-hint" className="field-hint">
                  Minimum 6 characters
                </span>
                <input
                  id="rec-pass"
                  type="password"
                  className="field-input"
                  minLength={6}
                  aria-describedby="rec-pass-hint"
                  required
                  value={recPassword}
                  onChange={(e) => setRecPassword(e.target.value)}
                />
              </div>

              <div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={creatingRec}>
                  {creatingRec ? 'Creating login…' : 'Create Receptionist Login'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="staff-roster-h">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  {isOwner ? (
                    <th scope="col" className="num-col">
                      Access
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.auth_user_id}>
                    <th scope="row">{s.full_name}</th>
                    <td data-label="Email" style={{ overflowWrap: 'anywhere' }}>
                      {s.email}
                    </td>
                    <td data-label="Role">
                      <span className="badge badge-info">
                        {s.role === 'owner' ? 'Owner' : 'Receptionist'}
                      </span>
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${s.active ? 'badge-success' : 'badge-neutral'}`}>
                        <span className="badge-dot" aria-hidden="true" />
                        {s.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    {isOwner ? (
                      <td data-label="Access" className="num-col">
                        {s.role === 'owner' ? (
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Admin</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={togglingStaffId === s.auth_user_id}
                            onClick={() => handleToggleStaff(s)}
                          >
                            {togglingStaffId === s.auth_user_id
                              ? 'Updating…'
                              : s.active
                                ? 'Disable'
                                : 'Enable'}
                          </button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
