import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_COUNTRY_NAME,
  formatGymLocation,
  parseGymLocation,
} from '../lib/locations';
import {
  ASSIGNABLE_STAFF_ROLES,
  getRoleCapabilities,
} from '../lib/permissions';
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  normalizePhoneInput,
  sanitizeCountryCode,
} from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymTenant, StaffAssignableRole, UserProfile, UserRole } from '../types/domain';
import { LocationFields } from './LocationFields';
import { PasswordInput } from './PasswordInput';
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
  const [location, setLocation] = useState({
    country: DEFAULT_COUNTRY_NAME,
    state: '',
    city: '',
  });
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [recName, setRecName] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffAssignableRole>('receptionist');
  const [creatingRec, setCreatingRec] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    name: string;
    roleLabel: string;
  } | null>(null);
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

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
  const selectedRoleInfo =
    ASSIGNABLE_STAFF_ROLES.find((item) => item.role === staffRole) ?? ASSIGNABLE_STAFF_ROLES[0];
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

  async function handleCreateStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setRecError(null);
    setCreatedCredentials(null);

    if (recName.trim().length < 2) {
      setRecError('Enter staff full name (at least 2 characters).');
      return;
    }
    if (!recEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recEmail.trim())) {
      setRecError('Enter a valid email address for the staff login.');
      return;
    }
    if (recPassword.trim().length < 6) {
      setRecError('Password must be at least 6 characters.');
      return;
    }

    setCreatingRec(true);
    try {
      const profile = gymService.createStaffAccount
        ? await gymService.createStaffAccount({
            full_name: recName,
            email: recEmail,
            password: recPassword,
            role: staffRole,
          })
        : await gymService.createReceptionistAccount?.({
            full_name: recName,
            email: recEmail,
            password: recPassword,
          });
      if (profile) {
        const roleLabel = getRoleCapabilities(profile.role).label;
        setCreatedCredentials({ email: profile.email, name: profile.full_name, roleLabel });
        setRecName('');
        setRecEmail('');
        setRecPassword('');
        onNotify('success', `${roleLabel} login created for ${profile.email}.`);
        onDataMutated();
      }
    } catch (err) {
      setRecError(
        err instanceof ServiceError ? err.message : 'Unable to create staff account.',
      );
    } finally {
      setCreatingRec(false);
    }
  }

  async function handleRoleChange(member: UserProfile, nextRole: StaffAssignableRole) {
    if (nextRole === member.role) return;
    setUpdatingRoleId(member.auth_user_id);
    try {
      const updated = await gymService.updateStaffRole?.(member.auth_user_id, nextRole);
      if (updated) {
        onNotify(
          'success',
          `${updated.full_name} is now ${getRoleCapabilities(updated.role).label}.`,
        );
        onDataMutated();
      }
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Could not update staff role.');
    } finally {
      setUpdatingRoleId(null);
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
          <h1 className="page-title">Settings &amp; Staff Roles</h1>
          <p className="page-subtitle">
            Manage gym profile details and assign role-based logins for Reception, Trainers, and
            Managers.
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

        <section className="card" aria-labelledby="staff-roster-h">
          <h2 id="staff-roster-h" className="card-title" style={{ marginBlockEnd: '0.35rem' }}>
            Staff Roles &amp; Logins
          </h2>
          <p style={{ margin: '0 0 0.875rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Assign each staff member only the screens and actions their role requires.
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
              onSubmit={handleCreateStaff}
              noValidate
            >
              <strong style={{ fontSize: '0.9rem' }}>Create Staff Login</strong>

              {recError ? (
                <div className="alert alert-error" role="alert">
                  <span>{recError}</span>
                </div>
              ) : null}

              {createdCredentials ? (
                <div className="alert alert-success" role="status">
                  <span>
                    {createdCredentials.roleLabel} account ready for{' '}
                    <strong>{createdCredentials.name}</strong> (
                    <span className="mono">{createdCredentials.email}</span>). Share their email and
                    password to sign in at the Login screen.
                  </span>
                </div>
              ) : null}

              <div className="form-row">
                <div className="field">
                  <label htmlFor="rec-name" className="field-label">
                    Staff full name <span aria-hidden="true">*</span>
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
                  <label htmlFor="rec-role" className="field-label">
                    Role <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="rec-role"
                    className="field-select"
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as StaffAssignableRole)}
                  >
                    {ASSIGNABLE_STAFF_ROLES.map((item) => (
                      <option key={item.role} value={item.role}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--text-secondary)',
                  padding: '0.55rem 0.7rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <strong>{selectedRoleInfo.label} access:</strong> {selectedRoleInfo.summary}
              </div>

              <div className="form-row">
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

                <div className="field">
                  <label htmlFor="rec-pass" className="field-label">
                    Temporary password <span aria-hidden="true">*</span>
                  </label>
                  <span id="rec-pass-hint" className="field-hint">
                    Minimum 6 characters
                  </span>
                  <PasswordInput
                    id="rec-pass"
                    autoComplete="new-password"
                    minLength={6}
                    aria-describedby="rec-pass-hint"
                    required
                    value={recPassword}
                    onChange={(e) => setRecPassword(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={creatingRec}>
                  {creatingRec ? 'Creating login…' : `Create ${selectedRoleInfo.label} Login`}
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
                      {isOwner && s.role !== 'owner' ? (
                        <select
                          aria-label={`Role for ${s.full_name}`}
                          className="compact-select"
                          disabled={updatingRoleId === s.auth_user_id}
                          value={s.role}
                          onChange={(e) =>
                            handleRoleChange(s, e.target.value as StaffAssignableRole)
                          }
                        >
                          {ASSIGNABLE_STAFF_ROLES.map((item) => (
                            <option key={item.role} value={item.role}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="badge badge-info">
                          {getRoleCapabilities(s.role).label}
                        </span>
                      )}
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
