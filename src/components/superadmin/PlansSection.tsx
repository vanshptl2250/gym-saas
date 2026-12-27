import { useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise, parseInrToPaise } from '../../lib/money';
import { getPlanTierEntitlements } from '../../lib/planFeatures';
import { publicCatalogService } from '../../services/publicCatalogService';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformSettings, SaasPlan } from '../../types/platform';
import { IconCheck, IconClose, IconPlus } from '../Icons';
import { ModalDialog } from '../ModalDialog';

interface PlansSectionProps {
  plans: SaasPlan[];
  settings?: PlatformSettings;
  isSuperAdmin: boolean;
  externalCreateTrigger?: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
  onMutated: () => void;
}

const YEARLY_DISCOUNT_PRESETS = [0, 5, 10, 15, 20, 25] as const;

function computeYearlyFromDiscount(monthlyVal: string, discountPctStr: string): string {
  const monthly = Number(monthlyVal);
  const pct = Number(discountPctStr);
  if (!Number.isFinite(monthly) || monthly <= 0) return '0';
  const clampedPct = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0;
  const annualFull = monthly * 12;
  const discounted = Math.round(annualFull * (1 - clampedPct / 100));
  return String(Math.max(0, discounted));
}

function computeDiscountFromPrices(monthlyVal: string, yearlyVal: string): string {
  const monthly = Number(monthlyVal);
  const yearly = Number(yearlyVal);
  if (!Number.isFinite(monthly) || monthly <= 0 || !Number.isFinite(yearly)) return '0';
  const annualFull = monthly * 12;
  if (yearly >= annualFull) return '0';
  const pct = ((annualFull - yearly) / annualFull) * 100;
  return String(Math.min(100, Math.max(0, Math.round(pct * 10) / 10)));
}

function getEffectivePlanDiscountPct(monthlyPaise: number, yearlyPaise: number): number {
  const annualFull = monthlyPaise * 12;
  if (annualFull <= 0 || yearlyPaise >= annualFull) return 0;
  return Math.round(((annualFull - yearlyPaise) / annualFull) * 1000) / 10;
}

export function PlansSection({
  plans,
  settings,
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
  const [yearlyDiscountPct, setYearlyDiscountPct] = useState('10');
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

  const [togglingTrial, setTogglingTrial] = useState(false);
  const trialEnabled = settings?.trial_enabled !== false;
  const trialDaysLabel = settings?.default_trial_days && settings.default_trial_days > 0
    ? settings.default_trial_days
    : 14;
  const [toggleTarget, setToggleTarget] = useState<SaasPlan | null>(null);
  const [toggling, setToggling] = useState(false);

  function openNewPlan() {
    setEditing(null);
    setCreating(true);
    setName('');
    setSlug('');
    setTagline('');
    setMonthlyInr('1999');
    setYearlyDiscountPct('10');
    setYearlyInr(computeYearlyFromDiscount('1999', '10'));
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
    const nextMonthly = String(plan.monthly_price_paise / 100);
    const nextYearly = String(plan.yearly_price_paise / 100);
    setMonthlyInr(nextMonthly);
    setYearlyInr(nextYearly);
    setYearlyDiscountPct(computeDiscountFromPrices(nextMonthly, nextYearly));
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
      publicCatalogService.notifyCatalogChanged();
      setEditing(null);
      setCreating(false);
      onMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save subscription plan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleGlobalTrial() {
    if (!isSuperAdmin || togglingTrial) return;
    const nextEnabled = !trialEnabled;
    setTogglingTrial(true);
    try {
      await superAdminService.updateSettings({ trial_enabled: nextEnabled });
      onNotify(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? `${trialDaysLabel}-day free trial enabled — shown on landing page and new signups.`
          : `${trialDaysLabel}-day free trial disabled — hidden on landing page and activation blocked.`,
      );
      publicCatalogService.notifyCatalogChanged();
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update free trial setting.');
    } finally {
      setTogglingTrial(false);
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
      publicCatalogService.notifyCatalogChanged();
      setToggleTarget(null);
      onMutated();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not change plan status.');
    } finally {
      setToggling(false);
    }
  }

  function handleMonthlyChange(nextMonthly: string) {
    setMonthlyInr(nextMonthly);
    setYearlyInr(computeYearlyFromDiscount(nextMonthly, yearlyDiscountPct));
  }

  function handleDiscountChange(nextPct: string) {
    setYearlyDiscountPct(nextPct);
    setYearlyInr(computeYearlyFromDiscount(monthlyInr, nextPct));
  }

  function handleYearlyManualChange(nextYearly: string) {
    setYearlyInr(nextYearly);
    setYearlyDiscountPct(computeDiscountFromPrices(monthlyInr, nextYearly));
  }

  const parsedMonthlyNum = Number(monthlyInr);
  const parsedYearlyNum = Number(yearlyInr);
  const annualFullNum =
    Number.isFinite(parsedMonthlyNum) && parsedMonthlyNum > 0 ? parsedMonthlyNum * 12 : 0;
  const annualSavingsNum =
    annualFullNum > 0 && Number.isFinite(parsedYearlyNum) && parsedYearlyNum < annualFullNum
      ? Math.round(annualFullNum - parsedYearlyNum)
      : 0;
  const activeDiscountNum = Number(yearlyDiscountPct);

  const dialogOpen = creating || Boolean(editing);

  return (
    <div className="sa-stack">
      <div className="sa-section-bar" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: '0.75rem' }}>
        {isSuperAdmin ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.65rem', inlineSize: '100%' }}>
            <button type="button" className="btn btn-primary" onClick={openNewPlan}>
              <IconPlus /> <span>Create Plan</span>
            </button>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap',
                inlineSize: '100%',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-sm)',
                border: `1px solid ${trialEnabled ? 'var(--success-border)' : 'var(--border-strong)'}`,
                background: trialEnabled ? 'var(--success-soft)' : 'var(--bg-surface)',
              }}
            >
              <div style={{ minInlineSize: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                  {trialDaysLabel}-Day Free Trial
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {trialEnabled
                    ? `Active — New gym owners automatically get the Basic plan for ${trialDaysLabel} days, then deactivate without a paid plan.`
                    : `Off — Free trial registration and account activation are blocked.`}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={trialEnabled}
                aria-label={`${trialEnabled ? 'Disable' : 'Enable'} ${trialDaysLabel}-day free trial`}
                disabled={togglingTrial}
                className={`sa-plan-switch${trialEnabled ? ' is-on' : ''}`}
                onClick={() => void handleToggleGlobalTrial()}
              >
                <span className="sa-plan-switch-track" aria-hidden="true">
                  <span className="sa-plan-switch-thumb" />
                </span>
                <span className="sa-plan-switch-label">
                  {togglingTrial ? '…' : trialEnabled ? 'Active' : 'Inactive'}
                </span>
              </button>
            </div>
          </div>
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
                {(() => {
                  const pct = getEffectivePlanDiscountPct(
                    plan.monthly_price_paise,
                    plan.yearly_price_paise,
                  );
                  return pct > 0 ? (
                    <span
                      style={{
                        display: 'inline-block',
                        marginBlockStart: '0.2rem',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: 'var(--success)',
                      }}
                    >
                      {pct}% off
                    </span>
                  ) : null;
                })()}
              </div>
            </div>

            <div className="sa-plan-limits">
              <span>Members: {plan.max_members ?? 'Unlimited'}</span>
              <span>Trainers: {plan.max_trainers ?? 'Unlimited'}</span>
              <span>Branches: {plan.max_branches}</span>
            </div>

            <ul className="lp-plan-features" style={{ marginBlockEnd: '1rem' }}>
              {(() => {
                const cardEnt = getPlanTierEntitlements(plan.slug);
                const matrix = [
                  { label: 'QR Attendance', on: cardEnt.qrAttendance },
                  { label: 'Custom Gym Logo', on: cardEnt.customLogo },
                  { label: 'WhatsApp Broadcast', on: cardEnt.whatsappBroadcast },
                  { label: 'Branch Logins', on: cardEnt.multiBranch },
                  { label: 'Reports & Analytics', on: cardEnt.reports },
                  { label: 'Excel Bulk Import', on: cardEnt.excelImport },
                ];
                return matrix.map((item) => (
                  <li key={item.label} className={item.on ? undefined : 'is-locked'}>
                    {item.on ? (
                      <IconCheck width="15" height="15" />
                    ) : (
                      <IconClose width="15" height="15" />
                    )}
                    <span>
                      {item.label}:{' '}
                      <strong style={{ color: item.on ? 'var(--success)' : 'var(--danger)' }}>
                        {item.on ? 'Included' : 'Locked'}
                      </strong>
                    </span>
                  </li>
                ));
              })()}
              {plan.features
                .filter(
                  (f) =>
                    !/qr doorway attendance|custom gym logo|whatsapp broadcast|operational revenue reports|excel \/ csv bulk/i.test(
                      f,
                    ),
                )
                .map((f) => (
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
                onChange={(e) => handleMonthlyChange(e.target.value)}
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
                onChange={(e) => handleYearlyManualChange(e.target.value)}
              />
            </div>
          </div>

          <div
            className="field"
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-subtle)',
              gap: '0.55rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <label htmlFor="sp-y-discount" className="field-label" style={{ margin: 0 }}>
                Yearly discount (%)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input
                  id="sp-y-discount"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  className="field-input tabular-nums"
                  style={{ inlineSize: '92px', paddingBlock: '0.35rem' }}
                  value={yearlyDiscountPct}
                  onChange={(e) => handleDiscountChange(e.target.value)}
                />
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  %
                </span>
              </div>
            </div>

            <div className="pill-row" role="group" aria-label="Yearly discount presets">
              {YEARLY_DISCOUNT_PRESETS.map((preset) => {
                const selected =
                  Number.isFinite(activeDiscountNum) && Math.abs(activeDiscountNum - preset) < 0.01;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    className={`filter-pill filter-pill-sm${selected ? ' is-active' : ''}`}
                    style={
                      selected
                        ? {
                            background: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: 'var(--ink-btn-fg)',
                          }
                        : undefined
                    }
                    onClick={() => handleDiscountChange(String(preset))}
                  >
                    {preset === 0 ? '0% (No discount)' : `${preset}% off`}
                  </button>
                );
              })}
            </div>

            {annualFullNum > 0 ? (
              <span className="field-hint tabular-nums" style={{ margin: 0 }}>
                {`₹${parsedMonthlyNum.toLocaleString('en-IN')} × 12 = ₹${annualFullNum.toLocaleString('en-IN')}`}
                {annualSavingsNum > 0
                  ? ` → ${yearlyDiscountPct || 0}% off saves ₹${annualSavingsNum.toLocaleString('en-IN')}/yr (Yearly: ₹${Math.round(parsedYearlyNum).toLocaleString('en-IN')})`
                  : ' (no yearly discount applied)'}
              </span>
            ) : null}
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
