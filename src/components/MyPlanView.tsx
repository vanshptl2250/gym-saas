import { useEffect, useMemo, useState } from 'react';
import { formatIndiaDate } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { getPlanTierEntitlements, resolveGymEntitlements } from '../lib/planFeatures';
import { publicCatalogService } from '../services/publicCatalogService';
import { getRazorpayKeyId, openRazorpayCheckout } from '../services/razorpayService';
import { gymService, ServiceError } from '../services/serviceManager';
import type { GymPlanLimits, SessionContext } from '../types/domain';
import type { BillingCycle, SaasPlan } from '../types/platform';
import { IconBolt, IconCheck, IconClose, IconQrCode } from './Icons';
import { ModalDialog } from './ModalDialog';
import { PageLoader } from './PageLoader';
import { AnimatedInrPrice, MotionPlanCard, PricingBillingSwitch } from './PricingMotion';

interface MyPlanViewProps {
  refreshKey: number;
  session: SessionContext;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

function getEffectiveYearlyDiscountPct(monthlyPaise: number, yearlyPaise: number): number {
  const annualFull = monthlyPaise * 12;
  if (annualFull <= 0 || yearlyPaise >= annualFull) return 0;
  return Math.round(((annualFull - yearlyPaise) / annualFull) * 1000) / 10;
}

function getTrialBadgeInfo(limits: GymPlanLimits | null): {
  label: string;
  tone: 'badge-success' | 'badge-info' | 'badge-danger' | 'badge-warning';
} {
  if (!limits) return { label: 'Active', tone: 'badge-success' };
  const status = limits.subscription_status;
  if (status === 'trialing') {
    if (limits.trial_ends_at) {
      const endMs = Date.parse(limits.trial_ends_at);
      if (Number.isFinite(endMs)) {
        const diffMs = endMs - Date.now();
        if (diffMs <= 0) {
          return { label: 'Trial Expired', tone: 'badge-danger' };
        }
        const daysLeft = Math.max(1, Math.ceil(diffMs / 86_400_000));
        return { label: `Free Trial · ${daysLeft}d left`, tone: 'badge-info' };
      }
    }
    return { label: 'Free Trial', tone: 'badge-info' };
  }
  if (status === 'active') return { label: 'Active', tone: 'badge-success' };
  if (status === 'past_due') return { label: 'Past Due', tone: 'badge-warning' };
  if (status === 'cancelled') return { label: 'Cancelled', tone: 'badge-danger' };
  return { label: 'Active', tone: 'badge-success' };
}

function isPlanQrEnabled(slug: string): boolean {
  return getPlanTierEntitlements(slug).qrAttendance;
}

export function MyPlanView({ refreshKey, session, onNotify }: MyPlanViewProps) {
  const [limits, setLimits] = useState<GymPlanLimits | null>(null);
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('yearly');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [targetPlan, setTargetPlan] = useState<SaasPlan | null>(null);
  const [upgradeNotes, setUpgradeNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const razorpayConfigured = Boolean(getRazorpayKeyId());

  useEffect(() => {
    let cancelled = false;
    setLoading((prev) => prev && plans.length === 0);
    setError(null);
    const loadPlanData = async (force = false) => {
      try {
        const [lim, { catalog }] = await Promise.all([
          gymService.getGymPlanLimits?.().catch(() => null) ?? Promise.resolve(null),
          publicCatalogService.getPublicCatalog({ force }),
        ]);
        if (cancelled) return;
        setLimits(lim);
        setPlans(catalog.plans.filter((p) => p.active && p.monthly_price_paise > 0));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load subscription plans.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadPlanData(true);

    const unsubscribe = publicCatalogService.subscribeCatalogChanged(() => {
      void loadPlanData(true);
    });
    const onFocus = () => {
      void loadPlanData(true);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshKey]);

  const currentSlug = (limits?.plan_slug ?? '').trim().toLowerCase();
  const statusBadge = getTrialBadgeInfo(limits);
  const memberPercent = useMemo(() => {
    if (!limits || limits.max_members === null || limits.max_members <= 0) return 0;
    return Math.min(100, Math.round((limits.current_members / limits.max_members) * 100));
  }, [limits]);
  const staffPercent = useMemo(() => {
    if (!limits || limits.max_trainers === null || limits.max_trainers <= 0) return 0;
    return Math.min(100, Math.round((limits.current_trainers / limits.max_trainers) * 100));
  }, [limits]);

  function openUpgradeModal(plan: SaasPlan) {
    setTargetPlan(plan);
    setUpgradeNotes('');
    setModalError(null);
  }

  async function submitUpgradeInquiry(paymentRef?: string) {
    if (!targetPlan) return;
    const pricePaise =
      billingCycle === 'yearly' ? targetPlan.yearly_price_paise : targetPlan.monthly_price_paise;
    const cycleLabel = billingCycle === 'yearly' ? 'Yearly' : 'Monthly';
    const subject = paymentRef
      ? `Plan Upgrade Paid: ${session.gym.name} → ${targetPlan.name} (${cycleLabel})`
      : `Plan Upgrade Request: ${session.gym.name} → ${targetPlan.name} (${cycleLabel})`;
    const messageLines = [
      `Gym Name: ${session.gym.name}`,
      `Gym ID: ${session.gym.id}`,
      `Owner: ${session.user.full_name} (${session.user.email})`,
      `Phone: ${session.gym.phone_country_code} ${session.gym.phone}`,
      `Current Plan: ${limits?.plan_name ?? 'Basic'} (${statusBadge.label})`,
      `Requested Plan: ${targetPlan.name} (${cycleLabel} — ${formatInrFromPaise(pricePaise)})`,
      ...(paymentRef ? [`Razorpay Payment ID: ${paymentRef}`] : []),
      ...(upgradeNotes.trim() ? [`Notes: ${upgradeNotes.trim()}`] : []),
    ];

    await publicCatalogService.submitContactInquiry({
      name: session.user.full_name,
      email: session.user.email,
      subject,
      message: messageLines.join('\n'),
      priority: 'high',
    });
  }

  async function handleRequestUpgrade() {
    if (!targetPlan || submitting) return;
    setModalError(null);
    setSubmitting(true);
    try {
      await submitUpgradeInquiry();
      onNotify(
        'success',
        `Upgrade request sent for ${targetPlan.name} (${billingCycle}). Our team will activate it shortly.`,
      );
      setTargetPlan(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to send upgrade request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayWithRazorpay() {
    if (!targetPlan || submitting) return;
    setModalError(null);
    const amountPaise =
      billingCycle === 'yearly' ? targetPlan.yearly_price_paise : targetPlan.monthly_price_paise;
    setSubmitting(true);
    const opened = await openRazorpayCheckout(
      {
        amount: amountPaise,
        name: 'GYM OS',
        description: `Upgrade ${session.gym.name} to ${targetPlan.name} (${billingCycle})`,
        prefill: {
          name: session.user.full_name,
          email: session.user.email,
          contact: session.gym.phone,
        },
        notes: {
          gym_id: session.gym.id,
          plan_slug: targetPlan.slug,
          billing_cycle: billingCycle,
        },
        theme: { color: '#1152d4' },
        handler: async (resp) => {
          try {
            await submitUpgradeInquiry(resp.razorpay_payment_id);
            onNotify(
              'success',
              `Payment received (${resp.razorpay_payment_id}). Activation request sent for ${targetPlan.name}.`,
            );
            setTargetPlan(null);
          } catch {
            onNotify(
              'info',
              `Payment received (${resp.razorpay_payment_id}). Please contact support to finish activating ${targetPlan.name}.`,
            );
            setTargetPlan(null);
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
          },
        },
      },
      (msg) => {
        setModalError(msg);
        setSubmitting(false);
      },
    );
    if (!opened) {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading subscription plans…" />;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Plan</h1>
        </div>
        <PricingBillingSwitch
          billingCycle={billingCycle}
          onChange={setBillingCycle}
          saveLabel={(() => {
            const maxPct = plans.reduce((acc, p) => {
              const pct = getEffectiveYearlyDiscountPct(p.monthly_price_paise, p.yearly_price_paise);
              return Math.max(acc, Math.round(pct));
            }, 0);
            return maxPct > 0 ? `Save ${maxPct}%` : 'Save';
          })()}
        />
      </div>

      {error ? (
        <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
          <span>{error}</span>
        </div>
      ) : null}

      {/* Current Plan Summary */}
      <section
        className="card"
        style={{
          marginBlockEnd: '1.25rem',
          borderColor: 'var(--accent-border)',
          background: 'var(--bg-surface)',
        }}
        aria-labelledby="current-plan-h"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBlockEnd: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--accent)' }} aria-hidden="true">
              <IconBolt />
            </span>
            <h2 id="current-plan-h" className="card-title" style={{ margin: 0 }}>
              Current Plan: {limits?.plan_name ?? 'Standard'}
            </h2>
            <span className={`badge ${statusBadge.tone}`}>{statusBadge.label}</span>
          </div>
          {limits?.trial_ends_at && limits.subscription_status === 'trialing' ? (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Trial ends on <strong>{formatIndiaDate(limits.trial_ends_at.slice(0, 10))}</strong>
            </span>
          ) : null}
        </div>

        <div className="kpi-grid-3">
          <div className="kpi-card">
            <span className="kpi-label">Members Used</span>
            <span className="kpi-value tabular-nums">
              {limits
                ? limits.max_members !== null
                  ? `${limits.current_members} / ${limits.max_members}`
                  : `${limits.current_members} (Unlimited)`
                : '—'}
            </span>
            {limits && limits.max_members !== null ? (
              <div
                style={{
                  marginBlockStart: '0.45rem',
                  blockSize: '6px',
                  borderRadius: '999px',
                  background: 'var(--bg-subtle)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    inlineSize: `${memberPercent}%`,
                    blockSize: '100%',
                    background:
                      memberPercent >= 100
                        ? 'var(--danger)'
                        : memberPercent >= 85
                          ? 'var(--warning)'
                          : 'var(--accent)',
                  }}
                />
              </div>
            ) : null}
          </div>

          <div className="kpi-card">
            <span className="kpi-label">Staff &amp; Trainers Used</span>
            <span className="kpi-value tabular-nums">
              {limits
                ? limits.max_trainers !== null
                  ? `${limits.current_trainers} / ${limits.max_trainers}`
                  : `${limits.current_trainers} (Unlimited)`
                : '—'}
            </span>
            {limits && limits.max_trainers !== null ? (
              <div
                style={{
                  marginBlockStart: '0.45rem',
                  blockSize: '6px',
                  borderRadius: '999px',
                  background: 'var(--bg-subtle)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    inlineSize: `${staffPercent}%`,
                    blockSize: '100%',
                    background:
                      staffPercent >= 100
                        ? 'var(--danger)'
                        : staffPercent >= 85
                          ? 'var(--warning)'
                          : 'var(--accent)',
                  }}
                />
              </div>
            ) : null}
          </div>

          <div className="kpi-card">
            <span className="kpi-label">Plan Features</span>
            {(() => {
              const ent = resolveGymEntitlements(limits);
              const items = [
                { label: 'QR Attendance', on: ent.qrAttendance },
                { label: 'Custom Gym Logo', on: ent.customLogo },
                { label: 'WhatsApp Broadcast', on: ent.whatsappBroadcast },
                { label: 'Branch Logins', on: ent.multiBranch },
                { label: 'Reports & Analytics', on: ent.reports },
                { label: 'Excel Bulk Import', on: ent.excelImport },
              ];
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', marginBlockStart: '0.25rem' }}>
                  {items.map((item) => (
                    <div
                      key={item.label}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.4rem',
                        fontSize: '0.8rem',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        {item.on ? (
                          <IconCheck width="14" height="14" style={{ color: 'var(--success)', flexShrink: 0 }} />
                        ) : (
                          <IconClose width="14" height="14" style={{ color: 'var(--danger)', flexShrink: 0 }} />
                        )}
                        {item.label === 'QR Attendance' ? <IconQrCode width="14" height="14" /> : null}
                        <span style={item.on ? undefined : { color: 'var(--text-muted)' }}>
                          {item.label}
                        </span>
                      </span>
                      <span className={`badge ${item.on ? 'badge-success' : 'badge-danger'}`}>
                        {item.on ? 'Unlocked' : 'Locked'}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Available Plans Grid */}
      <h2 className="card-title" style={{ marginBlockEnd: '0.85rem' }}>
        Available Plans &amp; Upgrades
      </h2>

      {plans.length === 0 ? (
        <div className="card" style={{ padding: '1.5rem', textAlign: 'center' }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            No upgrade plans are currently listed. Contact support for assistance.
          </p>
        </div>
      ) : (
        <div className="lp-pricing-grid">
          {plans.map((plan, index) => {
            const isCurrent =
              Boolean(currentSlug) && plan.slug.trim().toLowerCase() === currentSlug;
            const pricePaise =
              billingCycle === 'yearly' ? plan.yearly_price_paise : plan.monthly_price_paise;
            const discountPct = getEffectiveYearlyDiscountPct(
              plan.monthly_price_paise,
              plan.yearly_price_paise,
            );
            const isPaidActiveCurrent =
              isCurrent && limits?.subscription_status === 'active';

            return (
              <MotionPlanCard
                key={plan.id}
                index={index}
                total={plans.length}
                highlighted={Boolean(plan.highlighted)}
                className={`lp-plan-card${
                  plan.highlighted && !isCurrent ? ' lp-plan-highlighted' : ''
                }`}
                style={
                  isCurrent
                    ? {
                        borderColor: 'var(--success-border)',
                        boxShadow: '0 0 0 1px var(--success-border)',
                      }
                    : undefined
                }
              >
                <div className="lp-plan-top">
                  <div className="lp-plan-head-row">
                    <h3>{plan.name}</h3>
                    {isCurrent ? (
                      <span className="badge badge-success">Current Plan</span>
                    ) : plan.highlighted ? (
                      <span className="lp-pill-blue">Recommended</span>
                    ) : null}
                  </div>
                  <p className="lp-plan-tagline">{plan.tagline}</p>

                  <div className="lp-plan-price">
                    <AnimatedInrPrice paise={pricePaise} />
                    <span>{billingCycle === 'yearly' ? '/ year' : '/ month'}</span>
                  </div>
                  {billingCycle === 'yearly' && discountPct > 0 ? (
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: 'var(--success)',
                        marginBlockEnd: '0.35rem',
                      }}
                    >
                      Save {discountPct}% on annual billing
                    </div>
                  ) : null}
                  <div className="lp-plan-meta mono">
                    {plan.max_members ? `${plan.max_members} members` : 'Unlimited members'} ·{' '}
                    {plan.max_trainers ? `${plan.max_trainers} staff` : 'Unlimited staff'} ·{' '}
                    {plan.max_branches} {plan.max_branches === 1 ? 'branch' : 'branches'}
                  </div>
                </div>

                <ul className="lp-plan-features">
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
                    .map((feat) => (
                      <li key={feat}>
                        <IconCheck width="15" height="15" />
                        <span>{feat}</span>
                      </li>
                    ))}
                </ul>

                <button
                  type="button"
                  className={isPaidActiveCurrent ? 'btn btn-secondary' : 'btn btn-primary'}
                  disabled={isPaidActiveCurrent}
                  onClick={() => openUpgradeModal(plan)}
                >
                  {isPaidActiveCurrent
                    ? 'Active Plan'
                    : isCurrent
                      ? `Activate ${plan.name} Plan`
                      : `Switch to ${plan.name}`}
                </button>
              </MotionPlanCard>
            );
          })}
        </div>
      )}

      {/* Upgrade Confirmation Modal */}
      <ModalDialog
        open={Boolean(targetPlan)}
        title={targetPlan ? `Upgrade to ${targetPlan.name}` : 'Upgrade Plan'}
        onClose={() => !submitting && setTargetPlan(null)}
        allowLightDismiss={!submitting}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={submitting}
              onClick={() => setTargetPlan(null)}
            >
              Cancel
            </button>
            {razorpayConfigured ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => void handlePayWithRazorpay()}
              >
                {submitting ? 'Opening Checkout…' : 'Pay Online (Razorpay)'}
              </button>
            ) : null}
            <button
              type="button"
              className={razorpayConfigured ? 'btn btn-secondary' : 'btn btn-primary'}
              disabled={submitting}
              onClick={() => void handleRequestUpgrade()}
            >
              {submitting ? 'Submitting…' : 'Request Upgrade'}
            </button>
          </>
        }
      >
        {targetPlan ? (
          <div className="form-stack">
            {modalError ? (
              <div className="alert alert-error" role="alert">
                <span>{modalError}</span>
              </div>
            ) : null}
            <div
              className="card"
              style={{
                background: 'var(--bg-subtle)',
                padding: '0.85rem 1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>
                  {targetPlan.name} ({billingCycle === 'yearly' ? 'Annual' : 'Monthly'})
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {targetPlan.max_members ? `Up to ${targetPlan.max_members} members` : 'Unlimited members'} ·{' '}
                  {isPlanQrEnabled(targetPlan.slug) ? 'QR & custom logo included' : 'Manual desk check-in'}
                </div>
              </div>
              <div style={{ fontWeight: 800, fontSize: '1.15rem' }} className="tabular-nums">
                {formatInrFromPaise(
                  billingCycle === 'yearly'
                    ? targetPlan.yearly_price_paise
                    : targetPlan.monthly_price_paise,
                )}
              </div>
            </div>

            <div className="field">
              <label htmlFor="up-notes" className="field-label">
                Notes for our team (optional)
              </label>
              <textarea
                id="up-notes"
                rows={3}
                className="field-textarea"
                placeholder="e.g. Preferred activation time or UPI payment reference…"
                value={upgradeNotes}
                onChange={(e) => setUpgradeNotes(e.target.value)}
              />
            </div>

            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Submitting an upgrade request notifies our Platform Admin team immediately with your gym details so they can activate your new plan.
            </p>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
