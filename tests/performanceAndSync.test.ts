import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldHandleSyncPayload } from '../src/lib/sync.ts';
import {
  buildAllMemberSummaries,
  buildAllPaymentViews,
  buildDashboardSummaryFromData,
  buildMemberSummary,
  buildPaymentView,
  patchDashboardSummaryWithAttendance,
  patchMemberSummariesWithAttendance,
} from '../src/services/projections.ts';
import type {
  Attendance,
  AttendanceView,
  Member,
  MemberMembership,
  Payment,
  UserProfile,
} from '../src/types/domain.ts';

test('shouldHandleSyncPayload blocks same-tab self-echo while allowing cross-tab updates', () => {
  const sameTab = {
    gymId: 'gym-1',
    senderId: 'tab-A',
    ts: 1000,
    kind: 'attendance_upsert' as const,
  };
  assert.equal(shouldHandleSyncPayload(sameTab, 'gym-1', 'tab-A'), false);
  assert.equal(shouldHandleSyncPayload(sameTab, 'gym-1', 'tab-B'), true);
  assert.equal(shouldHandleSyncPayload(sameTab, 'gym-2', 'tab-B'), false);
  assert.equal(shouldHandleSyncPayload(null, 'gym-1', 'tab-B'), false);
});

test('linear buildAllMemberSummaries and buildAllPaymentViews match single-record projections', () => {
  const todayIst = '2026-12-04';
  const members: Member[] = [
    {
      id: 'm1',
      gym_id: 'g1',
      member_code: '1',
      full_name: 'Aarav Mehta',
      phone: '9880123456',
      phone_country_code: '+91',
      joined_at: '2026-11-01',
      notes: '',
      status: 'active',
      created_at: '2026-11-01T10:00:00Z',
      updated_at: '2026-11-01T10:00:00Z',
    },
    {
      id: 'm2',
      gym_id: 'g1',
      member_code: '2',
      full_name: 'Neha Kapoor',
      phone: '9880123457',
      phone_country_code: '+91',
      joined_at: '2026-10-01',
      notes: '',
      status: 'active',
      created_at: '2026-10-01T10:00:00Z',
      updated_at: '2026-10-01T10:00:00Z',
    },
  ];
  const memberships: MemberMembership[] = [
    {
      id: 'ms1',
      gym_id: 'g1',
      member_id: 'm1',
      plan_id: 'p1',
      plan_name_snapshot: 'Monthly',
      plan_price_paise: 200000,
      start_date: '2026-12-01',
      end_date: '2026-12-30',
      status: 'active',
      created_at: '2026-12-01T08:00:00Z',
    },
    {
      id: 'ms2',
      gym_id: 'g1',
      member_id: 'm2',
      plan_id: 'p1',
      plan_name_snapshot: 'Monthly',
      plan_price_paise: 200000,
      start_date: '2026-10-01',
      end_date: '2026-10-30',
      status: 'expired',
      created_at: '2026-10-01T08:00:00Z',
    },
  ];
  const payments: Payment[] = [
    {
      id: 'pay1',
      gym_id: 'g1',
      member_id: 'm1',
      membership_id: 'ms1',
      receipt_number: 'RCP-1',
      entry_type: 'payment',
      amount_paise: 150000,
      payment_date: '2026-12-01',
      method: 'upi',
      reference: 'UTR1',
      notes: '',
      is_gateway_verified: false,
      recorded_by: 'u1',
      created_at: '2026-12-01T08:05:00Z',
    },
    {
      id: 'pay2',
      gym_id: 'g1',
      member_id: 'm1',
      membership_id: 'ms1',
      receipt_number: 'REV-1',
      entry_type: 'reversal',
      reverses_payment_id: 'pay1',
      amount_paise: -150000,
      payment_date: '2026-12-02',
      method: 'upi',
      reference: 'REV-RCP-1',
      notes: 'Audit reversal: duplicate',
      is_gateway_verified: false,
      recorded_by: 'u1',
      created_at: '2026-12-02T09:00:00Z',
    },
  ];
  const attendance: Attendance[] = [
    {
      id: 'att1',
      gym_id: 'g1',
      member_id: 'm1',
      checked_in_at: '2026-12-02T04:00:00Z',
      checkin_date_ist: '2026-12-02',
      recorded_by: 'u1',
      note: '',
    },
    {
      id: 'att2',
      gym_id: 'g1',
      member_id: 'm1',
      checked_in_at: '2026-12-03T06:00:00Z',
      checkin_date_ist: '2026-12-03',
      recorded_by: null,
      note: 'QR',
    },
  ];
  const staff: UserProfile[] = [
    {
      auth_user_id: 'u1',
      gym_id: 'g1',
      full_name: 'Owner Name',
      email: 'owner@gym.in',
      role: 'owner',
      active: true,
    },
  ];

  const batch = buildAllMemberSummaries(members, memberships, payments, attendance, todayIst);
  assert.equal(batch.list.length, 2);
  for (const m of members) {
    const single = buildMemberSummary(m, memberships, payments, attendance, todayIst);
    assert.deepEqual(batch.byMemberId.get(m.id), single);
  }
  assert.equal(batch.byMemberId.get('m1')?.outstanding_dues_paise, 200000);
  assert.equal(batch.byMemberId.get('m1')?.last_checkin_at, '2026-12-03T06:00:00Z');
  assert.equal(batch.byMemberId.get('m2')?.status, 'inactive');

  const paymentViews = buildAllPaymentViews(payments, members, memberships, staff);
  for (let i = 0; i < payments.length; i += 1) {
    assert.deepEqual(paymentViews[i], buildPaymentView(payments[i], members, memberships, payments, staff));
  }
  assert.equal(paymentViews[0]?.is_reversed, true);
});

test('patchDashboardSummaryWithAttendance and patchMemberSummariesWithAttendance update immediately without refetch', () => {
  const todayIst = '2026-12-04';
  const members: Member[] = [
    {
      id: 'm1',
      gym_id: 'g1',
      member_code: '1',
      full_name: 'Rohan Sharma',
      phone: '9880123458',
      phone_country_code: '+91',
      joined_at: '2026-12-01',
      notes: '',
      status: 'active',
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
  ];
  const summary = buildDashboardSummaryFromData(members, [], [], [], [], todayIst);
  assert.equal(summary.today_checkins_count, 0);
  assert.equal(summary.recent_checkins.length, 0);

  const todayRec: AttendanceView = {
    id: 'att-today',
    gym_id: 'g1',
    member_id: 'm1',
    checked_in_at: '2026-12-04T06:30:00Z',
    checkin_date_ist: todayIst,
    recorded_by: 'u1',
    note: 'Morning',
    member_name: 'Rohan Sharma',
    member_code: '1',
    member_phone: '9880123458',
    member_phone_country_code: '+91',
    validity_at_view: 'active',
    days_remaining_at_view: 20,
    recorded_by_name: 'Owner',
  };

  const patchedToday = patchDashboardSummaryWithAttendance(summary, todayRec);
  assert.equal(patchedToday.today_checkins_count, 1);
  assert.equal(patchedToday.recent_checkins[0]?.id, 'att-today');
  assert.equal(
    patchedToday.attendance_series_14d.find((pt) => pt.date === todayIst)?.count,
    1,
  );

  // Deduplicates repeat id cleanly
  const deduped = patchDashboardSummaryWithAttendance(patchedToday, todayRec);
  assert.equal(deduped.today_checkins_count, 1);
  assert.equal(deduped.recent_checkins.length, 1);

  // Backdated check-in increments yesterday's series point without changing today_checkins_count
  const yesterdayRec: AttendanceView = {
    ...todayRec,
    id: 'att-yest',
    checked_in_at: '2026-12-03T03:30:00Z',
    checkin_date_ist: '2026-12-03',
  };
  const patchedYest = patchDashboardSummaryWithAttendance(patchedToday, yesterdayRec);
  assert.equal(patchedYest.today_checkins_count, 1);
  assert.equal(
    patchedYest.attendance_series_14d.find((pt) => pt.date === '2026-12-03')?.count,
    1,
  );

  const baseMembers = buildAllMemberSummaries(members, [], [], [], todayIst).list;
  const patchedMembers = patchMemberSummariesWithAttendance(
    baseMembers,
    'm1',
    todayRec.checked_in_at,
  );
  assert.equal(patchedMembers[0]?.last_checkin_at, todayRec.checked_in_at);
});
