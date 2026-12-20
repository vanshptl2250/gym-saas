import { useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise, parseInrToPaise } from '../../lib/money';
import { superAdminService } from '../../services/superAdminService';
import type { SaasPlan } from '../../types/platform';
import { IconCheck, IconPlus } from '../Icons';
import { ModalDialog } from '../ModalDialog';

interface PlansSectionProps {
  plans: SaasPlan[];
  isSuperAdmin: boolean;
  externalCreateTrigger?: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

export function PlansSection({
  plans,
  isSuperAdmin,
  externalCreateTrigger = 0,
  onNotify,
  onMutated,
}: PlansSectionProps) {
  const [editing, setEditing] = useState<SaasPlan | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (externalCreateTrigger > 0 && isSuperAdmin) {
      openNewPlan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [tagline, setTagline] = useState('');
  const [monthlyInr, setMonthlyInr] = useState('1499');
  const [yearlyInr, setYearlyInr] = useState('14990');
  const [trialDays, setTrialDays] = useState('14');
  const [maxMembers, setMaxMembers] = useState('');
  const [maxTrainers, setMaxTrainers] = useState('5');
  const [maxBranches, setMaxBranches] = useState('1');
  const [featuresText, setFeaturesText] = useState('');
  const [highlighted, setHighlighted] = useState(false);
  const [sortOrder, setSortOrder] = useState('5');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [toggleTarget, setToggleTarget] = useState<SaasPlan | null>(null);
  const [toggling, setToggling] = useState(false);

  function openNewPlan() {
    setEditing(null);
    setCreating(true);
    setName('');
    setSlug('');
    setTagline('');
    setMonthlyInr('1999');
    setYearlyInr('19990');
    setTrialDays('14');
    setMaxMembers('500');
    setMaxTrainers('10');
    setMaxBranches('2');
    setFeaturesText('Unlimited check-ins\nINR receipt ledger\nStaff role access');
    setHighlighted(false);
    setSortOrder(String(plans.length + 1));
    setActive(true);
    setErrorMsg(null);
  }

  function openEditPlan(plan: SaasPlan) {
    setCreating(false);
    setEditing(plan);
    setName(plan.name);
    setSlug(plan.slug);
    setTagline(plan.tagline);
    setMonthlyInr(String(plan.monthly_price_paise / 100));
    setYearlyInr(String(plan.yearly_price_paise / 100));
    setTrialDays(String(plan.trial_days));
    setMaxMembers(plan.max_members === null ? '' : String(plan.max_members));
    setMaxTrainers(plan.max_trainers === null ? '' : String(plan.max_trainers));
    setMaxBranches(String(plan.max_branches));
    setFeaturesText(plan.features.join('\n'));
    setHighlighted(plan.highlighted);
    setSortOrder(String(plan.sort_order));
    setActive(plan.active);
    setErrorMsg(null);
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('Enter a plan name (minimum 2 characters).');
      return;
    }
    const monthlyCheck = parseInrToPaise(monthlyInr || '0');
    const yearlyCheck = parseInrToPaise(yearlyInr || '0');
    if (!monthlyCheck.ok) {
      setErrorMsg(monthlyCheck.error);
      return;
    }
    if (!yearlyCheck.ok) {
      setErrorMsg(yearlyCheck.error);
      return;
    }

    const parsedTrial = Number(trialDays.trim() || '0');
    if (!Number.isFinite(parsedTrial) || parsedTrial < 0) {
      setErrorMsg('Trial days must be 0 or greater.');
      return;
    }
    const parsedMaxMembers = maxMembers.trim() ? Number(maxMembers.trim()) : null;
    if (parsedMaxMembers !== null && (!Number.isInteger(parsedMaxMembers) || parsedMaxMembers < 1)) {
      setErrorMsg('Max members must be a whole number of at least 1 (or leave blank for unlimited).');
      return;
    }
    const parsedMaxTrainers = maxTrainers.trim() ? Number(maxTrainers.trim()) : null;
    if (parsedMaxTrainers !== null && (!Number.isInteger(parsedMaxTrainers) || parsedMaxTrainers < 1)) {
      setErrorMsg('Max trainers must be a whole number of at least 1 (or leave blank for unlimited).');
      return;
    }
    const parsedMaxBranches = Number(maxBranches.trim() || '1');
    if (!Number.isInteger(parsedMaxBranches) || parsedMaxBranches < 1) {
      setErrorMsg('Max branches must be a whole number of at least 1.');
      return;
    }

    setSaving(true);
    try {
      await superAdminService.upsertPlan({
        id: editing?.id ?? null,
        slug: (slug.trim() || name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')),
        name: name.trim(),
        tagline: tagline.trim(),
        monthlyPricePaise: monthlyCheck.paise,
        yearlyPricePaise: yearlyCheck.paise,
        trialDays: Math.floor(parsedTrial),
        maxMembers: parsedMaxMembers,
        maxTrainers: parsedMaxTrainers,
        maxBranches: parsedMaxBranches,
        features: featuresText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
        highlighted,
        sortOrder: Number(sortOrder) || 1,
        active,
      });
      onNotify('success', `${editing ? 'Updated' : 'Created'} ${name.trim()} plan.`);
      setEditing(null);
      setCreating(false);
      onMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save subscription plan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleConfirm() {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      await superAdminService.upsertPlan({
        id: toggleTarget.id,
        slug: toggleTarget.slug,
        name: toggleTarget.name,
        tagline: toggleTarget.tagline,
        monthlyPricePaise: toggleTarget.monthly_price_paise,
        yearlyPricePaise: toggleTarget.yearly_price_paise,
        trialDays: toggleTarget.trial_days,
        maxMembers: toggleTarget.max_members,
        maxTrainers: toggleTarget.max_trainers,
        maxBranches: toggleTarget.max_branches,
        features: toggleTarget.features,
        highlighted: toggleTarget.highlighted,
        sortOrder: toggleTarget.sort_order,
        active: !toggleTarget.active,
      });
      onNotify(
        'info',
        `${toggleTarget.name} plan ${toggleTarget.active ? 'deactivated' : 'activated'}.`,
      );
      setToggleTarget(null);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not change plan status.');
    } finally {
      setToggling(false);
    }
  }

  const dialogOpen = creating || Boolean(editing);

  return (
    <div className="sa-stack">
      <div className="sa-section-bar">
        <span />
        {isSuperAdmin ? (
          <button type="button" className="btn btn-primary" onClick={openNewPlan}>
            <IconPlus /> <span>Create Plan</span>
          </button>
        ) : null}
      </div>

      <div className="sa-plans-grid">
        {plans.map((plan) => (
          <article
            key={plan.id}
            className={`card sa-plan-card${plan.highlighted ? ' sa-plan-card-hl' : ''}`}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
              <h2 className="card-title">{plan.name}</h2>
              <span className={`badge ${plan.active ? 'badge-success' : 'badge-neutral'}`}>
                {plan.active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <p style={{ margin: '0.5rem 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {plan.tagline || 'No tagline configured.'}
            </p>

            <div className="sa-plan-prices">
              <div>
                <span>Monthly</span>
                <strong className="tabular-nums">{formatInrFromPaise(plan.monthly_price_paise)}</strong>
              </div>
              <div>
                <span>Yearly</span>
                <strong className="tabular-nums">{formatInrFromPaise(plan.yearly_price_paise)}</strong>
              </div>
              <div>
                <span>Trial</span>
                <strong>{plan.trial_days} days</strong>
              </div>
            </div>

            <div className="sa-plan-limits">
              <span>Members: {plan.max_members ?? 'Unlimited'}</span>
              <span>Trainers: {plan.max_trainers ?? 'Unlimited'}</span>
              <span>Branches: {plan.max_branches}</span>
            </div>

            <ul className="lp-plan-features" style={{ marginBlockEnd: '1rem' }}>
              {plan.features.map((f) => (
                <li key={f}>
                  <IconCheck width="15" height="15" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            {isSuperAdmin ? (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: 'auto' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEditPlan(plan)}
                >
                  Edit Plan
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setToggleTarget(plan)}
                >
                  {plan.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ) : null}
          </article>
        ))}
      </div>

      {/* Create / Edit Plan Dialog */}
      <ModalDialog
        open={dialogOpen}
        title={editing ? `Edit Plan — ${editing.name}` : 'Create Subscription Plan'}
        wide
        onClose={() => {
          if (!saving) {
            setCreating(false);
            setEditing(null);
          }
        }}
        allowLightDismiss={!saving}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="sa-plan-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save Plan' : 'Create Plan'}
            </button>
          </>
        }
      >
        <form id="sa-plan-form" className="form-stack" onSubmit={handleSave} noValidate>
          {errorMsg ? (
            <div className="alert alert-error" role="alert">
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <div className="form-row">
            <div className="field">
              <label htmlFor="sp-name" className="field-label">Plan name *</label>
              <input
                id="sp-name"
                type="text"
                className="field-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sp-slug" className="field-label">Slug *</label>
              <input
                id="sp-slug"
                type="text"
                className="field-input"
                placeholder="pro-plus"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="sp-tagline" className="field-label">Tagline</label>
            <input
              id="sp-tagline"
              type="text"
              className="field-input"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="sp-m" className="field-label">Monthly price (₹) *</label>
              <input
                id="sp-m"
                type="number"
                min="0"
                className="field-input"
                value={monthlyInr}
                onChange={(e) => setMonthlyInr(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sp-y" className="field-label">Yearly price (₹) *</label>
              <input
                id="sp-y"
                type="number"
                min="0"
                className="field-input"
                value={yearlyInr}
                onChange={(e) => setYearlyInr(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="sp-trial" className="field-label">Trial days</label>
              <input
                id="sp-trial"
                type="number"
                min="0"
                max="365"
                className="field-input"
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sp-branches" className="field-label">Branch limit</label>
              <input
                id="sp-branches"
                type="number"
                min="1"
                className="field-input"
                value={maxBranches}
                onChange={(e) => setMaxBranches(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="sp-members" className="field-label">Member limit (blank = unlimited)</label>
              <input
                id="sp-members"
                type="number"
                min="1"
                placeholder="Unlimited"
                className="field-input"
                value={maxMembers}
                onChange={(e) => setMaxMembers(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sp-trainers" className="field-label">Trainer limit (blank = unlimited)</label>
              <input
                id="sp-trainers"
                type="number"
                min="1"
                placeholder="Unlimited"
                className="field-input"
                value={maxTrainers}
                onChange={(e) => setMaxTrainers(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="sp-features" className="field-label">Feature access list (one per line)</label>
            <textarea
              id="sp-features"
              rows={4}
              className="field-textarea"
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="sp-sort" className="field-label">Display order</label>
              <input
                id="sp-sort"
                type="number"
                className="field-input"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <div className="field" style={{ justifyContent: 'flex-end', gap: '0.6rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  checked={highlighted}
                  onChange={(e) => setHighlighted(e.target.checked)}
                />
                <span>Highlight as Most Popular</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                <span>Plan Active</span>
              </label>
            </div>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.active ? `Deactivate ${toggleTarget.name}?` : `Activate ${toggleTarget?.name}?`}
        onClose={() => !toggling && setToggleTarget(null)}
        allowLightDismiss={!toggling}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={toggling}
              onClick={() => setToggleTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={toggleTarget?.active ? 'btn btn-danger' : 'btn btn-primary'}
              disabled={toggling}
              onClick={() => void handleToggleConfirm()}
            >
              {toggling ? 'Updating…' : toggleTarget?.active ? 'Deactivate' : 'Activate'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          {toggleTarget?.active
            ? `Hide ${toggleTarget.name} from new public signups while keeping existing gyms intact?`
            : `Make ${toggleTarget?.name} active and visible on the public pricing page?`}
        </p>
      </ModalDialog>
    </div>
  );
}
