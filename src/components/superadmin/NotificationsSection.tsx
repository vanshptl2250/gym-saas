import { useState, type FormEvent } from 'react';
import { formatIndiaDate } from '../../lib/date';
import { formatPlatformLabel } from '../../lib/platformAnalytics';
import { superAdminService } from '../../services/superAdminService';
import type {
  NotificationAudience,
  NotificationCategory,
  PlatformGymRecord,
  PlatformNotification,
  SaasPlan,
} from '../../types/platform';

interface NotificationsSectionProps {
  gyms: PlatformGymRecord[];
  plans: SaasPlan[];
  notifications: PlatformNotification[];
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

export function NotificationsSection({
  gyms,
  plans,
  notifications,
  onNotify,
  onMutated,
}: NotificationsSectionProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('announcement');
  const [audienceType, setAudienceType] = useState<NotificationAudience>('all_gyms');
  const [selectedGymIds, setSelectedGymIds] = useState<string[]>([]);
  const [targetPlanId, setTargetPlanId] = useState(plans[0]?.id ?? '');
  const [sending, setSending] = useState(false);

  function toggleGym(id: string) {
    setSelectedGymIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (title.trim().length < 2 || body.trim().length < 2) {
      onNotify('error', 'Enter a notification title and message body.');
      return;
    }
    if (audienceType === 'selected_gyms' && selectedGymIds.length === 0) {
      onNotify('error', 'Select at least one target gym.');
      return;
    }

    setSending(true);
    try {
      await superAdminService.sendNotification({
        title: title.trim(),
        body: body.trim(),
        category,
        audienceType,
        targetGymIds: audienceType === 'selected_gyms' ? selectedGymIds : [],
        targetPlanId: audienceType === 'plan_tier' ? targetPlanId || null : null,
      });
      setTitle('');
      setBody('');
      setSelectedGymIds([]);
      onNotify('success', 'Platform announcement dispatched.');
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send notification.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="sa-two-col-grid">
      <section className="card" aria-labelledby="nt-compose-h">
        <h2 id="nt-compose-h" className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
          Send Platform Announcement
        </h2>
        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="field">
              <label htmlFor="nt-cat" className="field-label">Category</label>
              <select
                id="nt-cat"
                className="field-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationCategory)}
              >
                <option value="announcement">General Announcement</option>
                <option value="payment_alert">Payment Alert</option>
                <option value="renewal_reminder">Renewal Reminder</option>
                <option value="registration_alert">Registration Alert</option>
                <option value="maintenance">Maintenance Announcement</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="nt-aud" className="field-label">Audience</label>
              <select
                id="nt-aud"
                className="field-select"
                value={audienceType}
                onChange={(e) => setAudienceType(e.target.value as NotificationAudience)}
              >
                <option value="all_gyms">All Registered Gyms</option>
                <option value="plan_tier">Specific Subscription Plan</option>
                <option value="selected_gyms">Selected Gyms</option>
              </select>
            </div>
          </div>

          {audienceType === 'plan_tier' ? (
            <div className="field">
              <label htmlFor="nt-plan" className="field-label">Target subscription plan</label>
              <select
                id="nt-plan"
                className="field-select"
                value={targetPlanId}
                onChange={(e) => setTargetPlanId(e.target.value)}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {audienceType === 'selected_gyms' ? (
            <div className="field">
              <span className="field-label">Select target gyms ({selectedGymIds.length})</span>
              <div className="sa-checkbox-list">
                {gyms.map((g) => (
                  <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <input
                      type="checkbox"
                      checked={selectedGymIds.includes(g.id)}
                      onChange={() => toggleGym(g.id)}
                    />
                    <span>{g.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="nt-title" className="field-label">Title *</label>
            <input
              id="nt-title"
              type="text"
              className="field-input"
              placeholder="e.g. Scheduled Sunday maintenance window"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="nt-body" className="field-label">Message *</label>
            <textarea
              id="nt-body"
              rows={4}
              className="field-textarea"
              placeholder="Write the message gym owners will see…"
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={sending}>
            {sending ? 'Sending…' : 'Send Announcement'}
          </button>
        </form>
      </section>

      <section className="card" aria-labelledby="nt-history-h">
        <h2 id="nt-history-h" className="card-title" style={{ marginBlockEnd: '0.75rem' }}>
          Dispatched Announcements &amp; Alerts
        </h2>
        {notifications.length === 0 ? (
          <p className="sa-empty-text">No platform announcements sent yet.</p>
        ) : (
          <div className="sa-activity-list">
            {notifications.map((n) => (
              <div key={n.id} className="card" style={{ padding: '0.75rem 0.9rem', background: 'var(--bg-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <strong>{n.title}</strong>
                  <span className="lp-pill-blue">{formatPlatformLabel(n.category)}</span>
                </div>
                <p style={{ margin: '0.35rem 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  {n.body}
                </p>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Audience: {formatPlatformLabel(n.audience_type)} · {formatIndiaDate(n.created_at.slice(0, 10))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
