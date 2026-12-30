import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReceiptEmailDraft,
  buildRenewalEmailDraft,
  isValidEmailAddress,
} from '../src/lib/receiptEmail.ts';
import type { GymTenant, PaymentView } from '../src/types/domain';

test('buildReceiptEmailDraft formats receipt email text, HTML escaping, and mailto link', () => {
  const gym: GymTenant = {
    id: 'gym-1',
    name: 'IronPulse <Studio>',
    city: 'Surat',
    phone: '9876543210',
    phone_country_code: '+91',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    duplicate_checkin_rule: 'block_same_day',
    created_at: '2026-12-01T00:00:00Z',
  };
  const payment: PaymentView = {
    id: 'pay-1',
    gym_id: 'gym-1',
    member_id: 'm-1',
    receipt_number: 'RCP-1001',
    entry_type: 'payment',
    amount_paise: 149950,
    payment_date: '2026-12-20',
    method: 'upi',
    reference: 'UTR-123',
    notes: 'Monthly renewal',
    is_gateway_verified: false,
    recorded_by: 'u-1',
    created_at: '2026-12-20T09:00:00Z',
    member_name: 'Aarav Patel',
    member_code: '12',
    member_phone: '9876543210',
    member_phone_country_code: '+91',
    member_email: 'aarav@example.com',
    plan_name: 'Pro Monthly',
    is_reversed: false,
    recorded_by_name: 'Owner',
  };

  assert.equal(isValidEmailAddress('aarav@example.com'), true);
  assert.equal(isValidEmailAddress('bad-email'), false);

  const draft = buildReceiptEmailDraft(payment, gym, 'aarav@example.com');
  assert.equal(draft.subject, 'Payment Receipt RCP-1001 — IronPulse <Studio>');
  assert.equal(draft.textBody.includes('₹1,499.50'), true);
  assert.equal(draft.textBody.includes('RCP-1001'), true);
  assert.equal(draft.htmlBody.includes('IronPulse &lt;Studio&gt;'), true);
  assert.equal(draft.htmlBody.includes('IronPulse <Studio>'), false);
  assert.equal(draft.mailtoUrl.startsWith('mailto:aarav%40example.com?subject='), true);
  assert.equal(
    draft.gmailComposeUrl.startsWith(
      'https://mail.google.com/mail/?view=cm&fs=1&to=aarav%40example.com&su=',
    ),
    true,
  );

  const withLink = buildReceiptEmailDraft(
    payment,
    gym,
    'aarav@example.com',
    'https://example.supabase.co/storage/v1/object/sign/receipt-pdfs/g/r.pdf?token=abc&x=1',
  );
  assert.equal(
    withLink.textBody.includes(
      'https://example.supabase.co/storage/v1/object/sign/receipt-pdfs/g/r.pdf?token=abc&x=1',
    ),
    true,
  );
  assert.equal(withLink.htmlBody.includes('View / Download Receipt PDF'), true);
  assert.equal(withLink.htmlBody.includes('token=abc&amp;x=1'), true);
});

test('buildRenewalEmailDraft formats renewal confirmation text, HTML escaping, and mailto link', () => {
  const renewal = buildRenewalEmailDraft({
    memberName: 'Aarav Patel',
    memberEmail: 'aarav@gmail.com',
    gymName: 'IronPulse <Studio>',
    gymCity: 'Surat',
    gymPhone: '+91 98765 43210',
    planName: 'Quarterly Pro',
    startDateLabel: '20 Dec 2026',
    endDateLabel: '19 Mar 2027',
    isRenewal: true,
    paidAmountLabel: '₹3,999.00',
  });
  assert.equal(renewal.subject, 'Membership Renewed — Quarterly Pro | IronPulse <Studio>');
  assert.equal(renewal.textBody.includes('₹3,999.00'), true);
  assert.equal(renewal.textBody.includes('19 Mar 2027'), true);
  assert.equal(renewal.htmlBody.includes('IronPulse &lt;Studio&gt;'), true);
  assert.equal(renewal.mailtoUrl.startsWith('mailto:aarav%40gmail.com?subject='), true);
  assert.equal(
    renewal.gmailComposeUrl.startsWith(
      'https://mail.google.com/mail/?view=cm&fs=1&to=aarav%40gmail.com&su=',
    ),
    true,
  );
});
