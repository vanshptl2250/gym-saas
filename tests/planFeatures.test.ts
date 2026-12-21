import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlanTierEntitlements, resolveGymEntitlements } from '../src/lib/planFeatures.ts';

test('plan feature entitlements differentiate Free, Basic, Pro, and Enterprise cleanly', () => {
  assert.deepEqual(getPlanTierEntitlements('free'), {
    qrAttendance: false,
    customLogo: false,
    whatsappBroadcast: false,
    reports: false,
    excelImport: false,
    multiBranch: false,
  });

  assert.deepEqual(getPlanTierEntitlements('basic'), {
    qrAttendance: false,
    customLogo: false,
    whatsappBroadcast: false,
    reports: true,
    excelImport: true,
    multiBranch: false,
  });

  assert.deepEqual(getPlanTierEntitlements('pro'), {
    qrAttendance: true,
    customLogo: true,
    whatsappBroadcast: false,
    reports: true,
    excelImport: true,
    multiBranch: false,
  });

  assert.deepEqual(getPlanTierEntitlements('enterprise'), {
    qrAttendance: true,
    customLogo: true,
    whatsappBroadcast: true,
    reports: true,
    excelImport: true,
    multiBranch: true,
  });

  // Explicit backend flags override slug fallback when provided
  assert.equal(
    resolveGymEntitlements({
      plan_id: 'p1',
      plan_slug: 'basic',
      plan_name: 'Basic',
      max_members: 300,
      current_members: 10,
      max_trainers: 3,
      current_trainers: 1,
      max_branches: 1,
      subscription_status: 'active',
      trial_ends_at: null,
      whatsapp_broadcast_enabled: true,
      reports_enabled: false,
    }).whatsappBroadcast,
    true,
  );
});
