import { useEffect, useState, type FormEvent } from 'react';
import { formatInrFromPaise } from '../lib/money';
import {
  getRazorpayKeyId,
  openRazorpayCheckout,
  type RazorpaySuccessResponse,
} from '../services/razorpayService';
import type { BillingCycle, SaasPlan } from '../types/platform';
import { IconCheck, IconPayments, IconShield } from './Icons';
import { ModalDialog } from './ModalDialog';

interface RazorpayCheckoutDialogProps {
  open: boolean;
  plan: SaasPlan | null;
  billingCycle: BillingCycle;
  onClose: () => void;
  onProceedToRegister: (params: {
    planSlug: string;
    cycle: BillingCycle;
    paymentId: string;
  }) => void;
}

export function RazorpayCheckoutDialog({
  open,
  plan,
  billingCycle,
  onClose,
  onProceedToRegister,
}: RazorpayCheckoutDialogProps) {
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gymName, setGymName] = useState('');
  const [busy, setBusy] = useState(false);
  const [razorpayActive, setRazorpayActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paidResult, setPaidResult] = useState<RazorpaySuccessResponse | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setBusy(false);
      setRazorpayActive(false);
      setPaidResult(null);
    }
  }, [open, plan?.id, billingCycle]);

  if (!plan) return null;

  const amountPaise =
    billingCycle === 'yearly' ? plan.yearly_price_paise : plan.monthly_price_paise;
  const razorpayConfigured = Boolean(getRazorpayKeyId());

  function saveReceiptAndComplete(response: RazorpaySuccessResponse) {
    try {
      window.sessionStorage.setItem(
        'gymos:pending_razorpay_payment',
        JSON.stringify({
          planId: plan!.id,
          planSlug: plan!.slug,
          planName: plan!.name,
          billingCycle,
          amountPaise,
          paymentId: response.razorpay_payment_id,
          gymName: gymName.trim(),
          ownerName: ownerName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          paidAt: new Date().toISOString(),
        }),
      );
    } catch {
      // Ignore storage errors
    }
    setPaidResult(response);
    setBusy(false);
  }

  async function handlePaySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!plan) return;
    setError(null);

    if (!ownerName.trim() || !email.trim()) {
      setError('Please enter your name and email address.');
      return;
    }

    setBusy(true);
    const opened = await openRazorpayCheckout(
      {
        amount: amountPaise,
        name: 'GYM OS',
        description: `${plan.name} Plan (${billingCycle === 'yearly' ? 'Yearly' : 'Monthly'})`,
        prefill: {
          name: ownerName.trim(),
          email: email.trim().toLowerCase(),
          contact: phone.trim() || undefined,
        },
        notes: {
          plan_slug: plan.slug,
          billing_cycle: billingCycle,
          gym_name: gymName.trim() || 'New Gym',
        },
        theme: { color: '#1d4ed8' },
        handler: (response) => {
          setRazorpayActive(false);
          saveReceiptAndComplete(response);
        },
        modal: {
          ondismiss: () => {
            setRazorpayActive(false);
            setBusy(false);
          },
        },
      },
      (msg) => {
        setRazorpayActive(false);
        setError(msg);
        setBusy(false);
      },
    );

    if (opened) {
      setRazorpayActive(true);
    } else {
      setBusy(false);
    }
  }

  function handleSimulatedTestPayment() {
    if (!plan) return;
    setError(null);
    const fakeId = `pay_test_${Date.now().toString(36)}`;
    saveReceiptAndComplete({ razorpay_payment_id: fakeId });
  }

  return (
    <ModalDialog
      open={open && !razorpayActive}
      title={paidResult ? 'Payment Successful' : `Checkout · ${plan.name} Plan`}
      onClose={() => !busy && onClose()}
      allowLightDismiss={!busy}
      footer={
        paidResult ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                onProceedToRegister({
                  planSlug: plan.slug,
                  cycle: billingCycle,
                  paymentId: paidResult.razorpay_payment_id,
                })
              }
            >
              Continue to Workspace Setup
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            {!razorpayConfigured ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={handleSimulatedTestPayment}
              >
                Simulate Test Payment
              </button>
            ) : null}
            <button
              type="submit"
              form="rzp-checkout-form"
              className="btn btn-primary"
              disabled={busy || !razorpayConfigured}
            >
              <IconPayments />
              <span>
                {busy
                  ? 'Opening Razorpay…'
                  : `Pay ${formatInrFromPaise(amountPaise)} with Razorpay`}
              </span>
            </button>
          </>
        )
      }
    >
      {paidResult ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="alert alert-success" role="status">
            <IconCheck />
            <div>
              <strong>Razorpay Payment Confirmed</strong>
              <div style={{ marginBlockStart: '0.2rem', fontSize: '0.88rem' }}>
                Payment ID: <code>{paidResult.razorpay_payment_id}</code>
              </div>
            </div>
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Your <strong>{plan.name}</strong> ({billingCycle}) subscription payment of{' '}
            <strong>{formatInrFromPaise(amountPaise)}</strong> is recorded. Click{' '}
            <strong>Continue to Workspace Setup</strong> to create your gym account.
          </p>
        </div>
      ) : (
        <form
          id="rzp-checkout-form"
          onSubmit={(e) => void handlePaySubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.75rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-canvas)',
            }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>{plan.name} Plan</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {billingCycle === 'yearly' ? 'Annual billing' : 'Monthly billing'} · Secured by Razorpay
              </div>
            </div>
            <strong className="tabular-nums" style={{ fontSize: '1.15rem' }}>
              {formatInrFromPaise(amountPaise)}
            </strong>
          </div>

          {!razorpayConfigured ? (
            <div className="alert alert-info" role="note">
              <IconShield />
              <div style={{ fontSize: '0.84rem' }}>
                Add <code>VITE_RAZORPAY_KEY_ID=rzp_test_...</code> to <code>.env.local</code> to
                launch the live Razorpay Checkout popup, or use <strong>Simulate Test Payment</strong>{' '}
                below to test the flow.
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="rzp-gym" className="field-label">
              Gym Name
            </label>
            <input
              id="rzp-gym"
              type="text"
              className="field-input"
              placeholder="e.g. IronPulse Fitness"
              value={gymName}
              onChange={(e) => setGymName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="rzp-owner" className="field-label">
              Owner Full Name *
            </label>
            <input
              id="rzp-owner"
              type="text"
              required
              className="field-input"
              placeholder="e.g. Deep Patel"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <div className="field">
              <label htmlFor="rzp-email" className="field-label">
                Email *
              </label>
              <input
                id="rzp-email"
                type="email"
                required
                className="field-input"
                placeholder="owner@gym.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="rzp-phone" className="field-label">
                Phone (10 digits)
              </label>
              <input
                id="rzp-phone"
                type="tel"
                className="field-input"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
