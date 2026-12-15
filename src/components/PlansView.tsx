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

  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [editName, setEditName] = useState('');
  const [editDurationDays, setEditDurationDays] = useState('30');
  const [editPriceInput, setEditPriceInput] = useState('0');
  const [editDescription, setEditDescription] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const editPriceErrorId = useId();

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
  const parsedEditPrice = parseInrToPaise(editPriceInput);

  function openEditModal(plan: MembershipPlan) {
    setEditingPlan(plan);
    setEditName(plan.name);
    setEditDurationDays(String(plan.duration_days));
    setEditPriceInput(
      plan.price_paise % 100 === 0
        ? String(plan.price_paise / 100)
        : (plan.price_paise / 100).toFixed(2),
    );
    setEditDescription(plan.description ?? '');
    setEditActive(plan.active);
    setEditError(null);
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPlan) return;
    setEditError(null);

    const days = Number.parseInt(editDurationDays, 10);
    if (editName.trim().length < 2) {
      setEditError('Enter a plan name (minimum 2 characters).');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 1825) {
      setEditError('Duration must be between 1 and 1825 days.');
      return;
    }
    if (!parsedEditPrice.ok) {
      setEditError(parsedEditPrice.error);
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await gymService.updatePlan(editingPlan.id, {
        name: editName,
        duration_days: days,
        price_paise: parsedEditPrice.paise,
        description: editDescription,
        active: editActive,
      });
      setPlans((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingPlan(null);
      onNotify('success', `Updated plan "${updated.name}".`);
      onDataMutated();
    } catch (err) {
      setEditError(err instanceof ServiceError ? err.message : 'Could not update plan.');
    } finally {
      setSavingEdit(false);
    }
  }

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
                <div style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openEditModal(p)}
                  >
                    Edit
                  </button>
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

      <ModalDialog
        open={Boolean(editingPlan)}
        title={editingPlan ? `Edit Plan · ${editingPlan.name}` : 'Edit Membership Plan'}
        onClose={() => !savingEdit && setEditingPlan(null)}
        allowLightDismiss={!savingEdit}
      >
        <form className="form-stack" onSubmit={handleEditSubmit} noValidate>
          {editError ? (
            <div className="alert alert-error" role="alert">
              <span>{editError}</span>
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="edit-pl-name" className="field-label">
              Plan name <span aria-hidden="true">*</span>
            </label>
            <input
              id="edit-pl-name"
              type="text"
              className="field-input"
              required
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="edit-pl-duration" className="field-label">
                Duration (calendar days) <span aria-hidden="true">*</span>
              </label>
              <input
                id="edit-pl-duration"
                type="number"
                className="field-input tabular-nums"
                min={1}
                max={1825}
                required
                value={editDurationDays}
                onChange={(e) => setEditDurationDays(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="edit-pl-price" className="field-label">
                Price (INR) <span aria-hidden="true">*</span>
              </label>
              <input
                id="edit-pl-price"
                type="text"
                inputMode="decimal"
                className="field-input tabular-nums"
                required
                aria-invalid={!parsedEditPrice.ok && editPriceInput.trim() !== ''}
                aria-describedby={editPriceErrorId}
                value={editPriceInput}
                onChange={(e) => setEditPriceInput(e.target.value)}
              />
              <span id={editPriceErrorId} className="field-hint">
                {parsedEditPrice.ok
                  ? `Stored as ${parsedEditPrice.paise} paise (${formatInrFromPaise(parsedEditPrice.paise)})`
                  : parsedEditPrice.error}
              </span>
            </div>
          </div>

          <div className="field">
            <label htmlFor="edit-pl-status" className="field-label">
              Status
            </label>
            <select
              id="edit-pl-status"
              className="field-select"
              value={editActive ? 'active' : 'archived'}
              onChange={(e) => setEditActive(e.target.value === 'active')}
            >
              <option value="active">Active (available for new assignments)</option>
              <option value="archived">Archived (hidden from new assignments)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="edit-pl-desc" className="field-label">
              Description
            </label>
            <textarea
              id="edit-pl-desc"
              className="field-textarea"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>

          <div className="dialog-footer" style={{ padding: 0, border: 0 }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingEdit}
              onClick={() => setEditingPlan(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
