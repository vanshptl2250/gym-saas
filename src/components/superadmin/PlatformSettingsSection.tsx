import { useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformSettings } from '../../types/platform';

interface PlatformSettingsSectionProps {
  settings: PlatformSettings;
  isSuperAdmin: boolean;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

export function PlatformSettingsSection({
  settings,
  isSuperAdmin,
  onNotify,
  onMutated,
}: PlatformSettingsSectionProps) {
  const [platformName, setPlatformName] = useState(settings.platform_name);
  const [supportEmail, setSupportEmail] = useState(settings.support_email);
  const [currency, setCurrency] = useState(settings.currency);
  const [timezone, setTimezone] = useState(settings.timezone);

  const [trialDays, setTrialDays] = useState(String(settings.default_trial_days));
  const [graceDays, setGraceDays] = useState(String(settings.grace_period_days));
  const [autoRenew, setAutoRenew] = useState(settings.auto_renew_enabled);

  const [strongPass, setStrongPass] = useState(settings.enforce_strong_passwords);
  const [sessionMins, setSessionMins] = useState(String(settings.session_timeout_minutes));
  const [require2fa, setRequire2fa] = useState(settings.require_admin_2fa);

  const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenance_mode);
  const [platformStatus, setPlatformStatus] = useState(settings.platform_status);
  const appVersion = settings.app_version;

  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const parsedTrialDays = Number(trialDays.trim());
    const parsedGraceDays = Number(graceDays.trim());
    const parsedSessionMins = Number(sessionMins.trim());
    if (trialDays.trim() === '' || !Number.isFinite(parsedTrialDays) || parsedTrialDays < 0) {
      onNotify('error', 'Default trial days must be 0 or greater.');
      return;
    }
    if (graceDays.trim() === '' || !Number.isFinite(parsedGraceDays) || parsedGraceDays < 0) {
      onNotify('error', 'Grace period days must be 0 or greater.');
      return;
    }
    if (sessionMins.trim() === '' || !Number.isFinite(parsedSessionMins) || parsedSessionMins < 15) {
      onNotify('error', 'Session timeout must be at least 15 minutes.');
      return;
    }
    setSaving(true);
    try {
      await superAdminService.updateSettings({
        platform_name: platformName.trim(),
        support_email: supportEmail.trim().toLowerCase(),
        currency: currency.trim() || 'INR',
        timezone: timezone.trim() || 'Asia/Kolkata',
        default_trial_days: Math.floor(parsedTrialDays),
        grace_period_days: Math.floor(parsedGraceDays),
        auto_renew_enabled: autoRenew,
        enforce_strong_passwords: strongPass,
        session_timeout_minutes: Math.floor(parsedSessionMins),
        require_admin_2fa: require2fa,
        maintenance_mode: maintenanceMode,
        platform_status: platformStatus,
        app_version: appVersion.trim() || '1.0.0',
      });
      onNotify('success', 'Platform configuration saved and logged.');
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="sa-stack" onSubmit={handleSave}>
      <div className="sa-two-col-grid">
        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            General Branding
          </h2>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="ps-name" className="field-label">Platform name</label>
              <input
                id="ps-name"
                type="text"
                className="field-input"
                disabled={!isSuperAdmin}
                value={platformName}
                onChange={(e) => setPlatformName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ps-email" className="field-label">Support email</label>
              <input
                id="ps-email"
                type="email"
                className="field-input"
                disabled={!isSuperAdmin}
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
              />
            </div>
            <div className="form-row">
              <div className="field">
                <label htmlFor="ps-cur" className="field-label">Currency</label>
                <input
                  id="ps-cur"
                  type="text"
                  className="field-input"
                  disabled={!isSuperAdmin}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ps-tz" className="field-label">Timezone</label>
                <input
                  id="ps-tz"
                  type="text"
                  className="field-input"
                  disabled={!isSuperAdmin}
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            Subscription Rules
          </h2>
          <div className="form-stack">
            <div className="form-row">
              <div className="field">
                <label htmlFor="ps-trial" className="field-label">Default trial duration (days)</label>
                <input
                  id="ps-trial"
                  type="number"
                  min="0"
                  max="90"
                  className="field-input"
                  disabled={!isSuperAdmin}
                  value={trialDays}
                  onChange={(e) => setTrialDays(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ps-grace" className="field-label">Grace period (days)</label>
                <input
                  id="ps-grace"
                  type="number"
                  min="0"
                  max="60"
                  className="field-input"
                  disabled={!isSuperAdmin}
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                />
              </div>
            </div>
            <label className="sa-toggle-row">
              <div className="sa-toggle-row-text">
                <strong>Automatic renewals</strong>
                <span>Track active plan renewals automatically</span>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="cobalt-switch"
                disabled={!isSuperAdmin}
                checked={autoRenew}
                onChange={(e) => setAutoRenew(e.target.checked)}
              />
            </label>
          </div>
        </section>
      </div>

      <div className="sa-two-col-grid">
        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            Security
          </h2>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="ps-sess" className="field-label">Session timeout (minutes)</label>
              <input
                id="ps-sess"
                type="number"
                min="15"
                className="field-input"
                disabled={!isSuperAdmin}
                value={sessionMins}
                onChange={(e) => setSessionMins(e.target.value)}
              />
            </div>
            <label className="sa-toggle-row">
              <div className="sa-toggle-row-text">
                <strong>Strong staff passwords</strong>
                <span>Require stronger passwords across staff logins</span>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="cobalt-switch"
                disabled={!isSuperAdmin}
                checked={strongPass}
                onChange={(e) => setStrongPass(e.target.checked)}
              />
            </label>
            <label className="sa-toggle-row">
              <div className="sa-toggle-row-text">
                <strong>Admin two-factor check</strong>
                <span>Require verification for admin logins</span>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="cobalt-switch"
                disabled={!isSuperAdmin}
                checked={require2fa}
                onChange={(e) => setRequire2fa(e.target.checked)}
              />
            </label>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
            Platform Status
          </h2>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="ps-status" className="field-label">Service status</label>
              <select
                id="ps-status"
                className="field-select"
                disabled={!isSuperAdmin}
                value={platformStatus}
                onChange={(e) =>
                  setPlatformStatus(
                    e.target.value as 'operational' | 'degraded' | 'maintenance',
                  )
                }
              >
                <option value="operational">Operational</option>
                <option value="degraded">Degraded Performance</option>
                <option value="maintenance">Scheduled Maintenance</option>
              </select>
            </div>
            <label className="sa-toggle-row">
              <div className="sa-toggle-row-text">
                <strong>Maintenance mode</strong>
                <span>Pause public changes during maintenance</span>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="cobalt-switch"
                disabled={!isSuperAdmin}
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
              />
            </label>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Last updated {formatIndiaDate(settings.updated_at.slice(0, 10))}
            </div>
          </div>
        </section>
      </div>

      {isSuperAdmin ? (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
            {saving ? 'Saving Settings…' : 'Save Platform Settings'}
          </button>
        </div>
      ) : null}
    </form>
  );
}
