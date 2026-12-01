import { useEffect, useState, type FormEvent } from 'react';
import { formatIndiaPhone } from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { DuplicateCheckinRule, GymTenant, UserProfile, UserRole } from '../types/domain';

interface SettingsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onDataMutated: () => void;
}

export function SettingsView({ refreshKey, userRole, onDataMutated }: SettingsViewProps) {
  const [gym, setGym] = useState<GymTenant | null>(null);
  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [rule, setRule] = useState<DuplicateCheckinRule>('block_same_day');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    gymService
      .getGymSettings()
      .then((res) => {
        if (cancelled) return;
        setGym(res.gym);
        setStaff(res.staff);
        setName(res.gym.name);
        setCity(res.gym.city);
        setPhone(res.gym.phone);
        setRule(res.gym.duplicate_checkin_rule);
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

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      await gymService.updateGymSettings({
        name,
        city,
        phone,
        duplicate_checkin_rule: rule,
      });
      setSavedNotice('Gym settings updated.');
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings &amp; Staff Access</h1>
          <p className="page-subtitle">
            Single-branch MVP gym configuration, check-in rules, and staff roster.
          </p>
        </div>
      </div>

      {!isOwner ? (
        <div className="alert alert-info" style={{ marginBlockEnd: '1rem' }}>
          <span>
            Signed in as Receptionist. Only a Gym Owner / Admin can modify gym profile settings or
            check-in policies.
          </span>
        </div>
      ) : null}

      <div className="two-col-grid">
        <section className="card" aria-labelledby="gym-settings-h">
          <h2 id="gym-settings-h" className="card-title" style={{ marginBlockEnd: '0.875rem' }}>
            Gym Profile &amp; Rules
          </h2>

          {error ? (
            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.875rem' }}>
              <span>{error}</span>
            </div>
          ) : null}
          {savedNotice ? (
            <div className="alert alert-success" role="status" style={{ marginBlockEnd: '0.875rem' }}>
              <span>{savedNotice}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSave}>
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

            <div className="form-row">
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

              <div className="field">
                <label htmlFor="set-phone" className="field-label">
                  Desk phone
                </label>
                <input
                  id="set-phone"
                  type="tel"
                  className="field-input"
                  disabled={!isOwner}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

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

            <fieldset className="radio-group">
              <legend>Duplicate same-day check-in rule</legend>
              <label className="radio-option">
                <input
                  type="radio"
                  name="dup_rule"
                  value="block_same_day"
                  disabled={!isOwner}
                  checked={rule === 'block_same_day'}
                  onChange={() => setRule('block_same_day')}
                />
                <span>Block duplicate same-day check-in (default)</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="dup_rule"
                  value="allow_with_note"
                  disabled={!isOwner}
                  checked={rule === 'allow_with_note'}
                  onChange={() => setRule('allow_with_note')}
                />
                <span>Allow multiple check-ins per day</span>
              </label>
            </fieldset>

            {isOwner ? (
              <div>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Settings'}
                </button>
              </div>
            ) : null}
          </form>
        </section>

        <section className="card" aria-labelledby="staff-roster-h">
          <h2 id="staff-roster-h" className="card-title" style={{ marginBlockEnd: '0.5rem' }}>
            Staff Accounts (Demo Roster)
          </h2>
          <p style={{ margin: '0 0 0.875rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            Production staff invitations and Supabase Auth + RLS tenant mapping will be wired in
            the database &amp; auth slice.
          </p>

          <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="staff-roster-h">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.auth_user_id}>
                    <th scope="row">{s.full_name}</th>
                    <td data-label="Email">{s.email}</td>
                    <td data-label="Role">
                      <span className="badge badge-info">
                        {s.role === 'owner' ? 'Owner / Admin' : 'Receptionist'}
                      </span>
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${s.active ? 'badge-success' : 'badge-neutral'}`}>
                        {s.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            className="card"
            style={{ marginBlockStart: '1rem', background: 'var(--bg-subtle)' }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBlockEnd: '0.25rem' }}>
              Gym Desk Contact Preview
            </div>
            <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {gym?.name} • {gym ? formatIndiaPhone(gym.phone) : '—'}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
