import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatInrFromPaise, parseInrToPaise } from '../lib/money';
import { getRoleCapabilities } from '../lib/permissions';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MembershipPlan, UserRole } from '../types/domain';
import { IconPlans, IconPlus } from './Icons';
import { ModalDialog } from './ModalDialog';

interface PlansViewProps {
  refreshKey: number;
  userRole: UserRole;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onDataMutated: () => void;
}

export function PlansView({ refreshKey, userRole, onNotify, onDataMutated }: PlansViewProps) {
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmTogglePlan, setConfirmTogglePlan] = useState<MembershipPlan | null>(null);
  const [toggling, setToggling] = useState(false);

  const [name, setName] = useState('');
  const [durationDays, setDurationDays] = useState('30');
  const [priceInput, setPriceInput] = useState('2500');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const priceErrorId = useId();

  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(!hasLoaded);
    gymService
      .listPlans()
      .then((res) => {
        if (!cancelled) {
          setPlans(res);
          setHasLoaded(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load plans.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const canManagePlans = getRoleCapabilities(userRole).managePlans;
  const parsedPrice = parseInrToPaise(priceInput);

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const days = Number.parseInt(durationDays, 10);
    if (name.trim().length < 2) {
      setFormError('Enter a plan name (minimum 2 characters).');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 1825) {
      setFormError('Duration must be between 1 and 1825 days.');
      return;
    }
    if (!parsedPrice.ok) {
      setFormError(parsedPrice.error);
      return;
    }

    setSaving(true);
    try {
      const created = await gymService.createPlan({
        name,
        duration_days: days,
        price_paise: parsedPrice.paise,
        description,
      });
      setName('');
      setDurationDays('30');
      setPriceInput('2500');
      setDescription('');
      setCreateOpen(false);
      onNotify('success', `Created plan "${created.name}".`);
      onDataMutated();
    } catch (err) {
      setFormError(err instanceof ServiceError ? err.message : 'Could not create plan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmToggle() {
    if (!confirmTogglePlan) return;
    setToggling(true);
    try {
      const updated = await gymService.togglePlanActive(confirmTogglePlan.id);
      onNotify(
        'success',
        `${updated.name} is now ${updated.active ? 'active' : 'archived'}.`,
      );
      setConfirmTogglePlan(null);
      onDataMutated();
    } catch (err) {
      onNotify('error', err instanceof ServiceError ? err.message : 'Unable to update plan.');
    } finally {
      setToggling(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Membership Plans</h1>
          <p className="page-subtitle">
            Fixed-duration plans in INR. Expiry is calculated inclusively from start date +
            duration days.
          </p>
        </div>
        <div className="header-actions">
          {canManagePlans ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <IconPlus />
              <span>New Plan</span>
            </button>
          ) : (
            <span className="badge badge-neutral">Owner or Manager access required to edit plans</span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="loading-state" role="status">
          <p>Loading membership plans…</p>
        </div>
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      ) : plans.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" aria-hidden="true">
            <IconPlans />
          </div>
          <h3>No membership plans configured</h3>
          <p>Create your first monthly or quarterly INR plan to assign to members.</p>
          {canManagePlans ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              + Create Plan
            </button>
          ) : null}
        </div>
      ) : (
        <div className="plans-grid">
          {plans.map((p) => (
            <article
              key={p.id}
              className={`plan-card${p.active ? '' : ' plan-card-archived'}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <h2 className="card-title" style={{ fontSize: '1.05rem' }}>
                  {p.name}
                </h2>
                <span className={`badge ${p.active ? 'badge-success' : 'badge-neutral'}`}>
                  <span className="badge-dot" aria-hidden="true" />
                  {p.active ? 'Active' : 'Archived'}
                </span>
              </div>

              <div>
                <div className="kpi-value tabular-nums">
                  {formatInrFromPaise(p.price_paise)}
                </div>
                <div className="kpi-meta tabular-nums">
                  {p.duration_days} calendar days
                  {p.duration_days > 30
                    ? ` • ~${formatInrFromPaise(Math.round((p.price_paise * 30) / p.duration_days))} / 30d`
                    : ''}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', flex: 1 }}>
                {p.description || 'Standard gym floor membership.'}
              </p>

              {canManagePlans ? (
                <div style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setConfirmTogglePlan(p)}
                  >
                    {p.active ? 'Archive Plan' : 'Reactivate Plan'}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      <ModalDialog
        open={createOpen}
        title="Create Membership Plan"
        onClose={() => setCreateOpen(false)}
      >
        <form className="form-stack" onSubmit={handleCreate} noValidate>
          {formError ? (
            <div className="alert alert-error" role="alert">
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="pl-name" className="field-label">
              Plan name <span aria-hidden="true">*</span>
            </label>
            <input
              id="pl-name"
              type="text"
              className="field-input"
              required
              autoFocus
              placeholder="e.g. Monthly Student Pass"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="pl-days" className="field-label">
                Duration (days) <span aria-hidden="true">*</span>
              </label>
              <input
                id="pl-days"
                type="text"
                inputMode="numeric"
                className="field-input tabular-nums"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pl-price" className="field-label">
                Price (₹ INR) <span aria-hidden="true">*</span>
              </label>
              <input
                id="pl-price"
                type="text"
                inputMode="decimal"
                className="field-input tabular-nums"
                required
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                aria-invalid={!parsedPrice.ok ? 'true' : 'false'}
                aria-describedby={!parsedPrice.ok ? priceErrorId : undefined}
              />
              {!parsedPrice.ok ? (
                <div id={priceErrorId} className="field-error">
                  Error: {parsedPrice.error}
                </div>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label htmlFor="pl-desc" className="field-label">
              Description (optional)
            </label>
            <textarea
              id="pl-desc"
              className="field-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating…' : 'Create Plan'}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(confirmTogglePlan)}
        title={
          confirmTogglePlan?.active
            ? `Archive "${confirmTogglePlan.name}"?`
            : `Reactivate "${confirmTogglePlan?.name ?? ''}"?`
        }
        onClose={() => setConfirmTogglePlan(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              autoFocus
              onClick={() => setConfirmTogglePlan(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={confirmTogglePlan?.active ? 'btn btn-danger' : 'btn btn-primary'}
              disabled={toggling}
              onClick={handleConfirmToggle}
            >
              {toggling
                ? 'Updating…'
                : confirmTogglePlan?.active
                  ? 'Archive Plan'
                  : 'Reactivate Plan'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          {confirmTogglePlan?.active
            ? 'Archived plans remain intact on existing member memberships but cannot be assigned to new renewals.'
            : 'Reactivating this plan makes it available again for new member assignments and renewals.'}
        </p>
      </ModalDialog>
    </div>
  );
}
