import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReceiptDocumentData, buildSinglePagePdfFromJpeg } from '../src/lib/receiptPdf.ts';
import type { GymTenant, PaymentView } from '../src/types/domain.ts';

test('buildReceiptDocumentData formats INR receipt and audit reversal cleanly', () => {
  const gym: GymTenant = {
    id: 'g1',
    name: 'IronPulse Studio',
    city: 'Ahmedabad',
    phone: '9876543210',
    phone_country_code: '+91',
    timezone: 'Asia/Kolkata',
    created_at: '2026-12-01T00:00:00Z',
  };

  const payment: PaymentView = {
    id: 'p1',
    gym_id: 'g1',
    member_id: 'm1',
    membership_id: 'ms1',
    receipt_number: 'REC-2412',
    entry_type: 'payment',
    amount_paise: 350000,
    payment_date: '2026-12-18',
    method: 'upi',
    reference: 'UTR429001122',
    notes: 'Quarterly renewal',
    is_gateway_verified: false,
    recorded_by: 'u1',
    created_at: '2026-12-18T05:30:00Z',
    member_name: 'Karan Sharma',
    member_code: '12',
    member_phone: '9988776655',
    member_phone_country_code: '+91',
    plan_name: 'Quarterly Transformation',
    recorded_by_name: 'Front Desk',
    is_reversed: false,
  };

  const data = buildReceiptDocumentData(payment, gym);
  assert.equal(data.title, 'Payment Receipt');
  assert.equal(data.badgeText, 'Manual Receipt');
  assert.equal(data.totalLabel, 'Amount Received');
  assert.equal(data.totalAmount, '₹3,500.00');
  assert.equal(data.rows.some((r) => r.label === 'Reference / UTR' && r.value === 'UTR429001122'), true);

  const reversal = buildReceiptDocumentData(
    { ...payment, entry_type: 'reversal', amount_paise: -350000 },
    gym,
  );
  assert.equal(reversal.title, 'Audit Reversal Voucher');
  assert.equal(reversal.isReversal, true);
  assert.equal(reversal.totalLabel, 'Reversed Amount');
});

test('buildSinglePagePdfFromJpeg generates valid PDF 1.4 binary with exact xref offsets', () => {
  const sampleJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdfBytes = buildSinglePagePdfFromJpeg(sampleJpeg, 1120, 980);
  const ascii = new TextDecoder('latin1').decode(pdfBytes);

  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.includes('/Type /Catalog /Pages 2 0 R'));
  assert.ok(ascii.includes('/Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89]'));
  assert.ok(ascii.includes('/Subtype /Image /Width 1120 /Height 980'));
  assert.ok(ascii.includes(`/Filter /DCTDecode /Length ${sampleJpeg.length}`));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));

  const xrefMatch = ascii.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(xrefMatch);
  const xrefOffset = Number(xrefMatch[1]);
  assert.equal(ascii.slice(xrefOffset, xrefOffset + 4), 'xref');

  const obj4LineMatch = ascii.match(/\n(\d{10}) 00000 n \n(\d{10}) 00000 n \n/);
  assert.ok(obj4LineMatch);
  const obj1Offset = ascii.indexOf('1 0 obj\n');
  assert.ok(ascii.includes(`${String(obj1Offset).padStart(10, '0')} 00000 n `));
});
