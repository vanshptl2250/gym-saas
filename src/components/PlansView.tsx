import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatInrFromPaise, parseInrToPaise } from '../lib/money';
import { gymService, ServiceError } from '../services/serviceManager';
import type { MembershipPlan, UserRole } from '../types/domain';
import { ModalDialog } from './ModalDialog';

interface PlansViewProps {
  refreshKey: number;
  userRole: UserRole;
  onDataMutated: () => void;
}

export function PlansView({ refreshKey, userRole, onDataMutated }: PlansViewProps) {
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [durationDays, setDurationDays] = useState('30');
  const [priceInput, setPriceInput] = useState('2500');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const priceErrorId = useId();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    gymService
      .listPlans()
      .then((res) => {
        if (!cancelled) setPlans(res);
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

  const isOwner = userRole === 'owner';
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
      await gymService.createPlan({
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
      onDataMutated();
    } catch (err) {
      setFormError(err instanceof ServiceError ? err.message : 'Could not create plan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(planId: string) {
    setToggleError(null);
    try {
      await gymService.togglePlanActive(planId);
      onDataMutated();
    } catch (err) {
      setToggleError(err instanceof ServiceError ? err.message : 'Unable to update plan.');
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
          {isOwner ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              + New Plan
            </button>
          ) : (
            <span className="badge badge-neutral">Owner access required to edit plans</span>
          )}
        </div>
      </div>

      {toggleError ? (
        <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
          <span>{toggleError}</span>
        </div>
      ) : null}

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
          <h3>No membership plans configured</h3>
          <p>Create your first monthly or quarterly INR plan to assign to members.</p>
        </div>
      ) : (
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Membership plans">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Plan Name</th>
                <th scope="col" className="num-col">
                  Duration
                </th>
                <th scope="col" className="num-col">
                  Fee (INR)
                </th>
                <th scope="col">Status</th>
                <th scope="col">Description</th>
                {isOwner ? (
                  <th scope="col" className="num-col">
                    Action
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  <td data-label="Duration" className="num-col tabular-nums">
                    {p.duration_days} days
                  </td>
                  <td data-label="Fee (INR)" className="num-col tabular-nums">
                    <strong>{formatInrFromPaise(p.price_paise, { showDecimals: 'always' })}</strong>
                  </td>
                  <td data-label="Status">
                    <span className={`badge ${p.active ? 'badge-success' : 'badge-neutral'}`}>
                      {p.active ? 'Active' : 'Archived'}
                    </span>
                  </td>
                  <td data-label="Description">{p.description || '—'}</td>
                  {isOwner ? (
                    <td data-label="Action" className="num-col">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleToggle(p.id)}
                      >
                        {p.active ? 'Archive' : 'Activate'}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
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
    </div>
  );
}
