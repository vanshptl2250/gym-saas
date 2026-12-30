import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  DEFAULT_COUNTRY_NAME,
  formatGymLocation,
  parseGymLocation,
} from '../lib/locations';
import { getRoleCapabilities } from '../lib/permissions';
import {
  DEFAULT_COUNTRY_CODE,
  normalizePhoneInput,
  sanitizeCountryCode,
} from '../lib/phone';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymPlanLimits, GymTenant, UserProfile, UserRole } from '../types/domain';
import { IconShield } from './Icons';
import { LocationFields } from './LocationFields';
import { PageLoader } from './PageLoader';
import { PhoneNumberField } from './PhoneNumberField';

interface SettingsViewProps {
  refreshKey: number;
  userRole: UserRole;
  onOpenStaffManagement?: () => void;
  onOpenUpgrade?: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onGymUpdated?: (gym: GymTenant) => void;
  onDataMutated: () => void;
}

export function SettingsView({
  refreshKey,
  userRole,
  onOpenStaffManagement,
  onOpenUpgrade,
  onNotify,
  onGymUpdated,
  onDataMutated,
}: SettingsViewProps) {
  const [gym, setGym] = useState<GymTenant | null>(null);
  const [staff, setStaff] = useState<UserProfile[]>([]);
  const [planLimits, setPlanLimits] = useState<GymPlanLimits | null>(null);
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
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(!gym);
    Promise.all([
      gymService.getGymSettings(),
      gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
    ])
      .then(([res, limits]) => {
        if (cancelled) return;
        setGym(res.gym);
        setStaff(res.staff);
        setPlanLimits(limits);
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
  const customLogoLocked = Boolean(planLimits && planLimits.custom_logo_enabled === false);
  const phoneCheck = normalizePhoneInput(phone, countryCode);
  const phoneError = phoneTouched && !phoneCheck.ok ? `Error: ${phoneCheck.error}` : null;

  async function handleLogoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Logo image must be 2 MB or smaller.');
      return;
    }
    setUploadingLogo(true);
    try {
      const updated = await gymService.uploadGymLogo?.(file);
      if (updated) {
        setGym(updated);
        onGymUpdated?.(updated);
        onNotify('success', 'Gym logo updated across desk, invoices, QR check-in, and browser tab.');
        onDataMutated();
      }
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to upload gym logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleRemoveLogo() {
    setError(null);
    setRemovingLogo(true);
    try {
      const updated = await gymService.removeGymLogo?.();
      if (updated) {
        setGym(updated);
        onGymUpdated?.(updated);
        onNotify('success', 'Custom logo removed. Using default logo.');
        onDataMutated();
      }
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to remove gym logo.');
    } finally {
      setRemovingLogo(false);
    }
  }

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
      const updated = await gymService.updateGymSettings({
        name,
        city: formatGymLocation(location.city, location.state, location.country),
        phone: phoneCheck.digits10,
        phone_country_code: phoneCheck.countryCode,
        duplicate_checkin_rule: 'block_same_day',
      });
      if (updated) {
        setGym(updated);
        onGymUpdated?.(updated);
      }
      onNotify('success', 'Gym profile updated.');
      onDataMutated();
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading settings…" />;
  }

  const activeStaffCount = staff.filter((s) => s.active).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
        </div>
      </div>

      {!isOwner ? (
        <div className="alert alert-info" style={{ marginBlockEnd: '1rem' }}>
          <span>
            Only a Gym Owner can edit settings and staff accounts.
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
            <div className="gym-logo-uploader">
              <div className="gym-logo-preview-box">
                <img
                  src={gym?.logo_url || '/images/fitsync-logo.png'}
                  alt={gym ? `${gym.name} logo` : 'Gym logo'}
                  className={gym?.logo_url ? 'gym-logo-preview-custom' : 'gym-logo-preview-default'}
                />
              </div>
              <div className="gym-logo-meta">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBlockEnd: '0.15rem' }}>
                  <span className="field-label" style={{ margin: 0 }}>
                    Gym Logo
                  </span>
                  {customLogoLocked ? (
                    <span className="badge badge-warning">Pro / Enterprise Only</span>
                  ) : null}
                </div>
                <p className="field-hint" style={{ margin: '0 0 0.55rem' }}>
                  {customLogoLocked
                    ? `Custom gym logo is locked on your ${planLimits?.plan_name ?? 'Basic'} plan. Upgrade to Pro or Enterprise to upload your own logo.`
                    : 'PNG, JPG, or WebP · Max 2 MB. Shown in desk header, PDF invoices, QR poster, and check-in page.'}
                </p>
                {isOwner ? (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="visually-hidden"
                      aria-label="Upload gym logo image"
                      disabled={customLogoLocked}
                      onChange={(e) => void handleLogoSelected(e)}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={uploadingLogo || removingLogo || customLogoLocked}
                      title={
                        customLogoLocked
                          ? 'Custom gym logo is available on Pro and Enterprise plans only'
                          : undefined
                      }
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {customLogoLocked
                        ? 'Upload Logo (Pro Only)'
                        : uploadingLogo
                          ? 'Uploading…'
                          : gym?.logo_url
                            ? 'Change Logo'
                            : 'Upload Logo'}
                    </button>
                    {customLogoLocked && onOpenUpgrade ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={onOpenUpgrade}
                      >
                        Upgrade Plan →
                      </button>
                    ) : null}
                    {gym?.logo_url ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={uploadingLogo || removingLogo}
                        onClick={() => void handleRemoveLogo()}
                      >
                        {removingLogo ? 'Removing…' : 'Remove'}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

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

            {isOwner ? (
              <div>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Settings'}
                </button>
              </div>
            ) : null}
          </form>
        </section>

        <section className="card" aria-labelledby="staff-shortcut-h">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBlockEnd: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ color: 'var(--accent)' }} aria-hidden="true">
                <IconShield />
              </span>
              <h2 id="staff-shortcut-h" className="card-title">
                Staff Access
              </h2>
            </div>
            <span className="badge badge-success">
              {activeStaffCount} active
            </span>
          </div>
          <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Manage manager, receptionist, and trainer logins in Staff.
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
