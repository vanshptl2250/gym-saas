import {
  addDaysToIsoDate,
  diffIsoDatesInDays,
  formatIndiaDate,
  formatIndiaWeekday,
} from '../lib/date';
import { assertIntegerPaise, sumPaise } from '../lib/money';
import { resolveEffectiveMemberStatus } from '../lib/memberLifecycle';
import type {
  Attendance,
  AttendanceView,
  DashboardSummary,
  Member,
  MemberMembership,
  MemberSummary,
  MembershipWithFinancials,
  Payment,
  PaymentMethod,
  PaymentStatusBadge,
  PaymentView,
  UserProfile,
  ValidityBadge,
} from '../types/domain';
import type { ReportsSnapshot } from './gymService';

export class ServiceError extends Error {
  public readonly code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'SCHEMA_MISSING';

  constructor(code: ServiceError['code'], message: string) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
  }
}

export function computeValidityBadge(
  membership: Pick<MemberMembership, 'start_date' | 'end_date' | 'status'> | null,
  todayIst: string,
): { validity: ValidityBadge; daysRemaining: number | null } {
  if (!membership || membership.status === 'cancelled') {
    return { validity: 'none', daysRemaining: null };
  }
  if (membership.start_date > todayIst) {
    return {
      validity: 'upcoming',
      daysRemaining: diffIsoDatesInDays(todayIst, membership.end_date) + 1,
    };
  }
  const daysLeft = diffIsoDatesInDays(todayIst, membership.end_date);
  if (daysLeft < 0) {
    return { validity: 'expired', daysRemaining: daysLeft };
  }
  if (daysLeft <= 7) {
    return { validity: 'expiring_soon', daysRemaining: daysLeft };
  }
  return { validity: 'active', daysRemaining: daysLeft };
}

export function computePaymentStatusBadge(
  planPricePaise: number,
  netPaidPaise: number,
): { paymentStatus: PaymentStatusBadge; duePaise: number } {
  const safePrice = assertIntegerPaise(planPricePaise, 'planPricePaise');
  const safePaid = assertIntegerPaise(netPaidPaise, 'netPaidPaise');
  const duePaise = Math.max(0, safePrice - safePaid);
  if (duePaise === 0) {
    return { paymentStatus: 'paid', duePaise: 0 };
  }
  if (safePaid > 0) {
    return { paymentStatus: 'partial', duePaise };
  }
  return { paymentStatus: 'unpaid', duePaise };
}

export function buildMembershipsWithFinancials(
  memberId: string,
  allMemberships: readonly MemberMembership[],
  allPayments: readonly Payment[],
  todayIst: string,
): MembershipWithFinancials[] {
  const list = allMemberships
    .filter((m) => m.member_id === memberId)
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at));

  return list.map((ms) => {
    const paidPaise = sumPaise(
      allPayments.filter((p) => p.membership_id === ms.id).map((p) => p.amount_paise),
    );
    const { validity } = computeValidityBadge(ms, todayIst);
    const { paymentStatus, duePaise } = computePaymentStatusBadge(ms.plan_price_paise, paidPaise);
    return {
      ...ms,
      effective_validity: validity,
      paid_paise: paidPaise,
      due_paise: duePaise,
      payment_status: paymentStatus,
    };
  });
}

export function buildMemberSummary(
  member: Member,
  allMemberships: readonly MemberMembership[],
  allPayments: readonly Payment[],
  allAttendance: readonly Attendance[],
  todayIst: string,
): MemberSummary {
  const memberships = buildMembershipsWithFinancials(
    member.id,
    allMemberships,
    allPayments,
    todayIst,
  );
  const activeOrCurrent =
    memberships.find(
      (m) => m.effective_validity === 'active' || m.effective_validity === 'expiring_soon',
    ) ??
    memberships.find((m) => m.effective_validity === 'upcoming') ??
    memberships[0] ??
    null;

  const { validity, daysRemaining } = computeValidityBadge(activeOrCurrent, todayIst);
  const effectiveStatus = resolveEffectiveMemberStatus(member.status, validity);

  const totalMembershipDues = sumPaise(
    memberships.filter((m) => m.status !== 'cancelled').map((m) => m.due_paise),
  );
  const unallocatedCredits = sumPaise(
    allPayments
      .filter((p) => p.member_id === member.id && !p.membership_id)
      .map((p) => p.amount_paise),
  );
  const outstandingDuesPaise = Math.max(0, totalMembershipDues - unallocatedCredits);

  let paymentStatus: PaymentStatusBadge = 'no_plan';
  if (memberships.length > 0) {
    if (outstandingDuesPaise === 0) {
      paymentStatus = 'paid';
    } else {
      const totalPaid = sumPaise(memberships.map((m) => m.paid_paise)) + unallocatedCredits;
      paymentStatus = totalPaid > 0 ? 'partial' : 'unpaid';
    }
  }

  const memberAttendance = allAttendance
    .filter((a) => a.member_id === member.id)
    .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at));

  return {
    ...member,
    status: effectiveStatus,
    latest_membership: activeOrCurrent,
    validity,
    days_remaining: daysRemaining,
    payment_status: paymentStatus,
    outstanding_dues_paise: outstandingDuesPaise,
    last_checkin_at: memberAttendance[0]?.checked_in_at ?? null,
  };
}

export function buildPaymentView(
  payment: Payment,
  members: readonly Member[],
  memberships: readonly MemberMembership[],
  allPayments: readonly Payment[],
  staff: readonly UserProfile[],
): PaymentView {
  const member = members.find((m) => m.id === payment.member_id);
  const ms = payment.membership_id
    ? memberships.find((item) => item.id === payment.membership_id)
    : undefined;
  const isReversed = allPayments.some(
    (p) => p.entry_type === 'reversal' && p.reverses_payment_id === payment.id,
  );
  const recorder = staff.find((s) => s.auth_user_id === payment.recorded_by);

  return {
    ...payment,
    member_name: member?.full_name ?? 'Unknown Member',
    member_code: member?.member_code ?? '—',
    member_phone: member?.phone ?? '',
    member_phone_country_code: member?.phone_country_code ?? '+91',
    plan_name: ms?.plan_name_snapshot,
    is_reversed: isReversed,
    recorded_by_name: recorder?.full_name ?? 'Staff',
  };
}

export function buildAttendanceView(
  att: Attendance,
  summaries: readonly MemberSummary[],
  staff: readonly UserProfile[],
): AttendanceView {
  const summary = summaries.find((m) => m.id === att.member_id);
  const recorder = att.recorded_by
    ? staff.find((s) => s.auth_user_id === att.recorded_by)
    : undefined;
  return {
    ...att,
    member_name: summary?.full_name ?? 'Unknown Member',
    member_code: summary?.member_code ?? '—',
    member_phone: summary?.phone ?? '',
    member_phone_country_code: summary?.phone_country_code ?? '+91',
    validity_at_view: summary?.validity ?? 'none',
    days_remaining_at_view: summary?.days_remaining ?? null,
    recorded_by_name: !att.recorded_by ? 'Member QR Scan' : recorder?.full_name ?? 'Staff',
  };
}

export function buildDashboardSummaryFromData(
  members: readonly Member[],
  memberships: readonly MemberMembership[],
  payments: readonly Payment[],
  attendance: readonly Attendance[],
  staff: readonly UserProfile[],
  todayIst: string,
): DashboardSummary {
  const monthPrefix = todayIst.slice(0, 7);
  const summaries = members.map((m) =>
    buildMemberSummary(m, memberships, payments, attendance, todayIst),
  );

  const activeMemberships = summaries.filter(
    (m) => m.validity === 'active' || m.validity === 'expiring_soon',
  ).length;
  const expiringMembers = summaries
    .filter((m) => m.validity === 'expiring_soon' || m.validity === 'expired')
    .sort((a, b) => (a.days_remaining ?? 999) - (b.days_remaining ?? 999));

  const expiringWithin7Days = summaries.filter((m) => m.validity === 'expiring_soon').length;
  const expiredMemberships = summaries.filter((m) => m.validity === 'expired').length;

  const duesMembers = summaries
    .filter((m) => m.outstanding_dues_paise > 0)
    .sort((a, b) => b.outstanding_dues_paise - a.outstanding_dues_paise);

  const outstandingDuesPaise = sumPaise(duesMembers.map((m) => m.outstanding_dues_paise));
  const todayPayments = payments.filter((p) => p.payment_date === todayIst);
  const monthPayments = payments.filter((p) => p.payment_date.startsWith(monthPrefix));

  const todayCheckins = attendance
    .filter((a) => a.checkin_date_ist === todayIst)
    .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at))
    .map((a) => buildAttendanceView(a, summaries, staff));

  const dailyCounts = new Map<string, number>();
  for (const att of attendance) {
    dailyCounts.set(att.checkin_date_ist, (dailyCounts.get(att.checkin_date_ist) ?? 0) + 1);
  }
  const attendanceSeries14d = [];
  for (let offset = -13; offset <= 0; offset += 1) {
    const iso = addDaysToIsoDate(todayIst, offset);
    attendanceSeries14d.push({
      date: iso,
      day_label: formatIndiaWeekday(iso),
      full_label: formatIndiaDate(iso),
      count: dailyCounts.get(iso) ?? 0,
    });
  }

  const membershipBreakdown = {
    active: summaries.filter((m) => m.validity === 'active').length,
    expiring_soon: expiringWithin7Days,
    expired: expiredMemberships,
    upcoming: summaries.filter((m) => m.validity === 'upcoming').length,
    no_plan: summaries.filter((m) => m.validity === 'none').length,
  };

  return {
    today_ist: todayIst,
    total_members: summaries.length,
    active_memberships: activeMemberships,
    expiring_within_7_days: expiringWithin7Days,
    expired_memberships: expiredMemberships,
    outstanding_dues_paise: outstandingDuesPaise,
    members_with_dues_count: duesMembers.length,
    today_checkins_count: todayCheckins.length,
    today_collections_paise: sumPaise(todayPayments.map((p) => p.amount_paise)),
    month_collections_paise: sumPaise(monthPayments.map((p) => p.amount_paise)),
    attendance_series_14d: attendanceSeries14d,
    membership_breakdown: membershipBreakdown,
    expiring_members: expiringMembers,
    dues_members: duesMembers,
    recent_checkins: todayCheckins.slice(0, 8),
  };
}

export function buildReportsSnapshotFromData(
  fromDate: string,
  toDate: string,
  members: readonly Member[],
  memberships: readonly MemberMembership[],
  payments: readonly Payment[],
  attendance: readonly Attendance[],
  todayIst: string,
): ReportsSnapshot {
  const inRangePayments = payments.filter(
    (p) => p.payment_date >= fromDate && p.payment_date <= toDate,
  );
  const totalCollectedPaise = sumPaise(
    inRangePayments.filter((p) => p.entry_type === 'payment').map((p) => p.amount_paise),
  );
  const totalReversedPaise = sumPaise(
    inRangePayments.filter((p) => p.entry_type === 'reversal').map((p) => Math.abs(p.amount_paise)),
  );
  const netCollectionsPaise = sumPaise(inRangePayments.map((p) => p.amount_paise));

  const methods: PaymentMethod[] = ['upi', 'cash', 'card', 'bank_transfer'];
  const byMethod = methods.map((method) => {
    const items = inRangePayments.filter((p) => p.method === method);
    return {
      method,
      count: items.length,
      net_paise: sumPaise(items.map((p) => p.amount_paise)),
    };
  });

  const summaries = members.map((m) =>
    buildMemberSummary(m, memberships, payments, attendance, todayIst),
  );
  const attendanceInRange = attendance.filter(
    (a) => a.checkin_date_ist >= fromDate && a.checkin_date_ist <= toDate,
  ).length;

  return {
    from_date: fromDate,
    to_date: toDate,
    total_collected_paise: totalCollectedPaise,
    total_reversed_paise: totalReversedPaise,
    net_collections_paise: netCollectionsPaise,
    by_method: byMethod,
    expiring_soon_count: summaries.filter((m) => m.validity === 'expiring_soon').length,
    expired_count: summaries.filter((m) => m.validity === 'expired').length,
    outstanding_dues_paise: sumPaise(summaries.map((m) => m.outstanding_dues_paise)),
    attendance_in_range: attendanceInRange,
  };
}
