import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  calculateMembershipEndDate,
  formatIndiaDate,
  getTodayIstIso,
  isValidIsoDate,
  suggestRenewalStartDate,
} from '../lib/date';
import { formatInrFromPaise, paiseToInputString, parseInrToPaise } from '../lib/money';
import { getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import {
  buildRenewalEmailDraft,
  isValidEmailAddress,
} from '../lib/receiptEmail';
import { gymService, ServiceError } from '../services/serviceManager';
import { getSupabaseClient } from '../services/supabaseClient';
import type { GymTenant, MemberSummary, MembershipPlan, PaymentMethod, UserRole } from '../types/domain';
import { ModalDialog } from './ModalDialog';
import { PageLoader } from './PageLoader';

interface AssignMembershipDialogProps {
  open: boolean;
  userRole: UserRole;
  gym?: GymTenant;
  member: MemberSummary | null;
  onOpenProfileInstead?: (() => void) | null;
  onClose: () => void;
  onAssigned: (emailNotice?: string) => void;
}

export function AssignMembershipDialog({
  open,
  userRole,
  gym,
  member,
  onOpenProfileInstead,
  onClose,
  onAssigned,
}: AssignMembershipDialogProps) {
  const caps = getRoleCapabilities(userRole);
  const canRecordPayment = caps.recordPayments;
  const canViewFinancials = caps.viewFinancials;

  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [planId, setPlanId] = useState('');
  const [startDate, setStartDate] = useState(getTodayIstIso());

  const [collectNow, setCollectNow] = useState(canRecordPayment);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendEmailOnAssign, setSendEmailOnAssign] = useState(true);
  const amountErrorId = useId();

  useEffect(() => {
    if (!open || !member) return;
    let cancelled = false;
    setError(null);
    setLoadingPlans((prev) => prev && plans.length === 0);
    const todayIst = getTodayIstIso();
    const suggestedStart = suggestRenewalStartDate(
      member.latest_membership?.end_date ?? null,
      todayIst,
    );
    setStartDate(suggestedStart);

    gymService
      .listPlans()
      .then((allPlans) => {
        if (cancelled) return;
        const activePlans = allPlans.filter((p) => p.active);
        setPlans(activePlans);
        if (activePlans.length > 0) {
          const defaultPlan = activePlans[0];
          setPlanId(defaultPlan.id);
          setAmountInput(paiseToInputString(defaultPlan.price_paise));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ServiceError ? err.message : 'Unable to load membership plans.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPlans(false);
      });

    setCollectNow(canRecordPayment);
    setSendEmailOnAssign(Boolean(member.email && isValidEmailAddress(member.email)));
    setMethod('upi');
    setReference('');
    setNotes('');
    return () => {
      cancelled = true;
    };
  }, [open, member, canRecordPayment]);

  const selectedPlan = plans.find((p) => p.id === planId) ?? null;
  const computedEndDate =
    selectedPlan && isValidIsoDate(startDate)
      ? calculateMembershipEndDate(startDate, selectedPlan.duration_days)
      : null;

  const parsedAmount = parseInrToPaise(amountInput);
  const amountInvalid = collectNow && !parsedAmount.ok;

  function handlePlanChange(nextPlanId: string) {
    setPlanId(nextPlanId);
    const nextPlan = plans.find((p) => p.id === nextPlanId);
    if (nextPlan) {
      setAmountInput(paiseToInputString(nextPlan.price_paise));
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!member || !selectedPlan) return;
    setError(null);

    if (!isValidIsoDate(startDate)) {
      setError('Select a valid membership start date.');
      return;
    }

    let initialPaymentPayload:
      | {
          amount_paise: number;
          method: PaymentMethod;
          payment_date: string;
          reference: string;
          notes: string;
        }
      | undefined;

    if (canRecordPayment && collectNow) {
      if (!parsedAmount.ok) {
        setError(parsedAmount.error);
        return;
      }
      if (parsedAmount.paise > 0) {
        initialPaymentPayload = {
          amount_paise: parsedAmount.paise,
          method,
          payment_date: getTodayIstIso(),
          reference,
          notes,
        };
      }
    }

    setSaving(true);
    try {
      await gymService.assignOrRenewMembership({
        member_id: member.id,
        plan_id: selectedPlan.id,
        start_date: startDate,
        initial_payment: initialPaymentPayload,
      });

      let emailNotice: string | undefined;
      const recipientEmail = member.email?.trim().toLowerCase() ?? '';
      if (sendEmailOnAssign && isValidEmailAddress(recipientEmail)) {
        const endDateIso = calculateMembershipEndDate(startDate, selectedPlan.duration_days);
        const draft = buildRenewalEmailDraft({
          memberName: member.full_name,
          memberEmail: recipientEmail,
          gymName: gym?.name ?? 'GYM OS',
          gymCity: gym?.city ?? 'India',
          gymPhone: gym ? formatPhoneDisplay(gym.phone, gym.phone_country_code) : '',
          planName: selectedPlan.name,
          startDateLabel: formatIndiaDate(startDate),
          endDateLabel: formatIndiaDate(endDateIso),
          isRenewal: Boolean(member.latest_membership),
          paidAmountLabel: initialPaymentPayload
            ? formatInrFromPaise(initialPaymentPayload.amount_paise, { showDecimals: 'always' })
            : undefined,
        });

        let sentViaServer = false;
        let emailErrorMsg = '';
        try {
          const sb = getSupabaseClient();
          if (sb) {
            const { data, error: fnErr } = await sb.functions.invoke('send-receipt-email', {
              body: {
                to: recipientEmail,
                subject: draft.subject,
                html: draft.htmlBody,
                text: draft.textBody,
                gymName: gym?.name ?? 'GYM OS',
              },
            });
            sentViaServer = Boolean(!fnErr && data?.sent);
            if (!sentViaServer) {
              const maybeCtx = (fnErr as { context?: Response } | null)?.context;
              if (maybeCtx && typeof maybeCtx.json === 'function') {
                const body = (await maybeCtx.json().catch(() => null)) as { error?: string } | null;
                if (body?.error) emailErrorMsg = body.error;
              }
            }
          }
        } catch {
          sentViaServer = false;
        }

        if (sentViaServer) {
          emailNotice = `Renewal email sent directly to ${recipientEmail}.`;
        } else {
          emailNotice = emailErrorMsg
            ? `Email pending setup: ${emailErrorMsg}`
            : `Renewal email could not be sent automatically yet (configure Resend secrets in Supabase).`;
        }
      }

      onAssigned(emailNotice);
    } catch (err) {
      setError(err instanceof ServiceError ? err.message : 'Unable to assign membership.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      title={member ? `Assign / Renew Plan — ${member.full_name}` : 'Assign Plan'}
      onClose={onClose}
      wide
    >
      {member ? (
        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {member.latest_membership ? (
            <div className="alert alert-info">
              <span>
                Previous period ({member.latest_membership.plan_name_snapshot}:{' '}
                {formatIndiaDate(member.latest_membership.start_date)} –{' '}
                {formatIndiaDate(member.latest_membership.end_date)}) will be preserved in history.
              </span>
            </div>
          ) : null}

          {error ? (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
            </div>
          ) : null}

          {loadingPlans && plans.length === 0 ? (
            <PageLoader label="Loading plans…" />
          ) : plans.length === 0 ? (
            <div className="empty-state">
              <h3>No active membership plans</h3>
              <p>
                {caps.managePlans
                  ? 'Create or activate a plan under Membership Plans first.'
                  : 'Ask a Gym Owner or Branch Manager to add active plans under Membership Plans first.'}
              </p>
            </div>
          ) : (
            <>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="am-plan" className="field-label">
                    Membership plan <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="am-plan"
                    className="field-select"
                    value={planId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.duration_days} days
                        {canViewFinancials ? ` (${formatInrFromPaise(p.price_paise)})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="am-start" className="field-label">
                    Start date <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="am-start"
                    type="date"
                    className="field-input"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
              </div>

              {selectedPlan && computedEndDate ? (
                <div className="card" style={{ background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.75rem' }}>
                    <div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                        Calculated period ({selectedPlan.duration_days} inclusive days)
                      </div>
                      <div style={{ fontWeight: 700 }} className="tabular-nums">
                        {formatIndiaDate(startDate)} → {formatIndiaDate(computedEndDate)}
                      </div>
                    </div>
                    {canViewFinancials ? (
                      <div style={{ textAlign: 'end' }}>
                        <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                          Plan fee
                        </div>
                        <div style={{ fontWeight: 700 }} className="tabular-nums">
                          {formatInrFromPaise(selectedPlan.price_paise, { showDecimals: 'always' })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {canRecordPayment ? (
                <fieldset className="radio-group" style={{ flexDirection: 'column', gap: '0.75rem' }}>
                  <legend>Manual Payment Entry (optional at assignment)</legend>
                  <label className="radio-option">
                    <input
                      type="checkbox"
                      checked={collectNow}
                      onChange={(e) => setCollectNow(e.target.checked)}
                    />
                    <span>
                      Record manual INR payment now (uncheck to activate membership with ₹0 paid /
                      full dues)
                    </span>
                  </label>

                  {collectNow ? (
                    <div className="form-stack">
                      <div className="form-row">
                        <div className="field">
                          <label htmlFor="am-amount" className="field-label">
                            Amount received (₹ INR)
                          </label>
                          <input
                            id="am-amount"
                            type="text"
                            inputMode="decimal"
                            className="field-input tabular-nums"
                            value={amountInput}
                            onChange={(e) => setAmountInput(e.target.value)}
                            aria-invalid={amountInvalid ? 'true' : 'false'}
                            aria-describedby={amountInvalid ? amountErrorId : undefined}
                          />
                          {amountInvalid && !parsedAmount.ok ? (
                            <div id={amountErrorId} className="field-error">
                              Error: {parsedAmount.error}
                            </div>
                          ) : null}
                        </div>

                        <div className="field">
                          <label htmlFor="am-method" className="field-label">
                            Payment mode
                          </label>
                          <select
                            id="am-method"
                            className="field-select"
                            value={method}
                            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                          >
                            <option value="upi">UPI</option>
                            <option value="cash">Cash</option>
                            <option value="card">Card (POS)</option>
                            <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                          </select>
                        </div>
                      </div>

                      <div className="form-row">
                        <div className="field">
                          <label htmlFor="am-ref" className="field-label">
                            Reference / UTR (optional)
                          </label>
                          <input
                            id="am-ref"
                            type="text"
                            className="field-input"
                            placeholder="e.g. UPI-123456"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="am-notes" className="field-label">
                            Notes (optional)
                          </label>
                          <input
                            id="am-notes"
                            type="text"
                            className="field-input"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                </fieldset>
              ) : (
                <div className="alert alert-info" role="status">
                  <span>
                    Confirming activates this member&apos;s account for the selected plan period.
                    Payments are recorded separately by the Gym Owner or Manager.
                  </span>
                </div>
              )}
            </>
          )}

          {member.email && isValidEmailAddress(member.email) ? (
            <label className="radio-option">
              <input
                type="checkbox"
                checked={sendEmailOnAssign}
                onChange={(e) => setSendEmailOnAssign(e.target.checked)}
              />
              <span>
                Email {member.latest_membership ? 'renewal' : 'activation'} confirmation to{' '}
                <strong>{member.email}</strong>
              </span>
            </label>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem', flexWrap: 'wrap' }}>
            {onOpenProfileInstead ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenProfileInstead}
              >
                Skip &amp; View Profile
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || plans.length === 0}
            >
              {saving ? 'Saving…' : 'Confirm Assignment'}
            </button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
