import {
  addDaysToIsoDate,
  diffIsoDatesInDays,
  formatIndiaDate,
  formatIndiaWeekday,
} from '../lib/date.ts';
import { assertIntegerPaise, sumPaise } from '../lib/money.ts';
import { resolveEffectiveMemberStatus } from '../lib/memberLifecycle.ts';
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

export function buildAllMemberSummaries(
  members: readonly Member[],
  allMemberships: readonly MemberMembership[],
  allPayments: readonly Payment[],
  allAttendance: readonly Attendance[],
  todayIst: string,
): { list: MemberSummary[]; byMemberId: Map<string, MemberSummary> } {
  const membershipsByMemberId = new Map<string, MemberMembership[]>();
  for (const ms of allMemberships) {
    const bucket = membershipsByMemberId.get(ms.member_id);
    if (bucket) {
      bucket.push(ms);
    } else {
      membershipsByMemberId.set(ms.member_id, [ms]);
    }
  }

  const paidByMembershipId = new Map<string, number>();
  const unallocatedCreditsByMemberId = new Map<string, number>();
  for (const payment of allPayments) {
    if (payment.membership_id) {
      const prev = paidByMembershipId.get(payment.membership_id) ?? 0;
      paidByMembershipId.set(payment.membership_id, prev + payment.amount_paise);
    } else {
      const prev = unallocatedCreditsByMemberId.get(payment.member_id) ?? 0;
      unallocatedCreditsByMemberId.set(payment.member_id, prev + payment.amount_paise);
    }
  }

  const latestAttendanceByMemberId = new Map<string, { ms: number; iso: string }>();
  for (const att of allAttendance) {
    const ms = Date.parse(att.checked_in_at);
    const existing = latestAttendanceByMemberId.get(att.member_id);
    if (!existing || ms > existing.ms) {
      latestAttendanceByMemberId.set(att.member_id, { ms, iso: att.checked_in_at });
    }
  }

  const list: MemberSummary[] = [];
  const byMemberId = new Map<string, MemberSummary>();

  for (const member of members) {
    const memberMsList = membershipsByMemberId.get(member.id);
    const sortedMs = memberMsList
      ? [...memberMsList].sort(
          (a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at),
        )
      : [];

    const memberships: MembershipWithFinancials[] = sortedMs.map((ms) => {
      const paidPaise = paidByMembershipId.get(ms.id) ?? 0;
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

    const activeOrCurrent =
      memberships.find(
        (m) => m.effective_validity === 'active' || m.effective_validity === 'expiring_soon',
      ) ??
      memberships.find((m) => m.effective_validity === 'upcoming') ??
      memberships[0] ??
      null;

    const { validity, daysRemaining } = computeValidityBadge(activeOrCurrent, todayIst);
    const effectiveStatus = resolveEffectiveMemberStatus(member.status, validity);

    let totalMembershipDues = 0;
    let allocatedPaid = 0;
    for (const ms of memberships) {
      allocatedPaid += ms.paid_paise;
      if (ms.status !== 'cancelled') {
        totalMembershipDues += ms.due_paise;
      }
    }
    const unallocatedCredits = unallocatedCreditsByMemberId.get(member.id) ?? 0;
    const outstandingDuesPaise = Math.max(0, totalMembershipDues - unallocatedCredits);

    let paymentStatus: PaymentStatusBadge = 'no_plan';
    if (memberships.length > 0) {
      if (outstandingDuesPaise === 0) {
        paymentStatus = 'paid';
      } else {
        const totalPaid = allocatedPaid + unallocatedCredits;
        paymentStatus = totalPaid > 0 ? 'partial' : 'unpaid';
      }
    }

    const summary: MemberSummary = {
      ...member,
      status: effectiveStatus,
      latest_membership: activeOrCurrent,
      validity,
      days_remaining: daysRemaining,
      payment_status: paymentStatus,
      outstanding_dues_paise: outstandingDuesPaise,
      last_checkin_at: latestAttendanceByMemberId.get(member.id)?.iso ?? null,
    };
    list.push(summary);
    byMemberId.set(member.id, summary);
  }

  return { list, byMemberId };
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

export function buildAllPaymentViews(
  payments: readonly Payment[],
  members: readonly Member[],
  memberships: readonly MemberMembership[],
  staff: readonly UserProfile[],
): PaymentView[] {
  const memberById = new Map<string, Member>();
  for (const m of members) memberById.set(m.id, m);
  const membershipById = new Map<string, MemberMembership>();
  for (const ms of memberships) membershipById.set(ms.id, ms);
  const staffById = new Map<string, UserProfile>();
  for (const s of staff) staffById.set(s.auth_user_id, s);

  const reversedIds = new Set<string>();
  for (const p of payments) {
    if (p.entry_type === 'reversal' && p.reverses_payment_id) {
      reversedIds.add(p.reverses_payment_id);
    }
  }

  return payments.map((payment) => {
    const member = memberById.get(payment.member_id);
    const ms = payment.membership_id ? membershipById.get(payment.membership_id) : undefined;
    const recorder = staffById.get(payment.recorded_by);
    return {
      ...payment,
      member_name: member?.full_name ?? 'Unknown Member',
      member_code: member?.member_code ?? '—',
      member_phone: member?.phone ?? '',
      member_phone_country_code: member?.phone_country_code ?? '+91',
      member_email: member?.email,
      plan_name: ms?.plan_name_snapshot,
      is_reversed: reversedIds.has(payment.id),
      recorded_by_name: recorder?.full_name ?? 'Staff',
    };
  });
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
    member_email: member?.email,
    plan_name: ms?.plan_name_snapshot,
    is_reversed: isReversed,
    recorded_by_name: recorder?.full_name ?? 'Staff',
  };
}

export function buildAttendanceViewFromMaps(
  att: Attendance,
  summaryByMemberId: ReadonlyMap<string, MemberSummary>,
  staffById: ReadonlyMap<string, UserProfile>,
): AttendanceView {
  const summary = summaryByMemberId.get(att.member_id);
  const recorder = att.recorded_by ? staffById.get(att.recorded_by) : undefined;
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
  precomputed?: {
    summaries: readonly MemberSummary[];
    summaryByMemberId: ReadonlyMap<string, MemberSummary>;
    staffById?: ReadonlyMap<string, UserProfile>;
  },
): DashboardSummary {
  const monthPrefix = todayIst.slice(0, 7);
  const resolved = precomputed ?? (() => {
    const computed = buildAllMemberSummaries(members, memberships, payments, attendance, todayIst);
    return { summaries: computed.list, summaryByMemberId: computed.byMemberId };
  })();
  const summaries = resolved.summaries;
  const staffById =
    precomputed?.staffById ??
    new Map<string, UserProfile>(staff.map((s) => [s.auth_user_id, s]));

  let activeMemberships = 0;
  let expiringWithin7Days = 0;
  let expiredMemberships = 0;
  let upcomingCount = 0;
  let noPlanCount = 0;
  let outstandingDuesPaise = 0;
  const expiringMembers: MemberSummary[] = [];
  const duesMembers: MemberSummary[] = [];

  for (const m of summaries) {
    if (m.validity === 'active') {
      activeMemberships += 1;
    } else if (m.validity === 'expiring_soon') {
      activeMemberships += 1;
      expiringWithin7Days += 1;
      expiringMembers.push(m);
    } else if (m.validity === 'expired') {
      expiredMemberships += 1;
      expiringMembers.push(m);
    } else if (m.validity === 'upcoming') {
      upcomingCount += 1;
    } else {
      noPlanCount += 1;
    }

    if (m.outstanding_dues_paise > 0) {
      duesMembers.push(m);
      outstandingDuesPaise += m.outstanding_dues_paise;
    }
  }

  expiringMembers.sort((a, b) => (a.days_remaining ?? 999) - (b.days_remaining ?? 999));
  duesMembers.sort((a, b) => b.outstanding_dues_paise - a.outstanding_dues_paise);

  let todayCollectionsPaise = 0;
  let monthCollectionsPaise = 0;
  for (const p of payments) {
    if (p.payment_date === todayIst) todayCollectionsPaise += p.amount_paise;
    if (p.payment_date.startsWith(monthPrefix)) monthCollectionsPaise += p.amount_paise;
  }

  const dailyCounts = new Map<string, number>();
  const todayAttendance: Attendance[] = [];
  for (const att of attendance) {
    dailyCounts.set(att.checkin_date_ist, (dailyCounts.get(att.checkin_date_ist) ?? 0) + 1);
    if (att.checkin_date_ist === todayIst) {
      todayAttendance.push(att);
    }
  }
  todayAttendance.sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at));
  const recentCheckins = todayAttendance
    .slice(0, 8)
    .map((a) => buildAttendanceViewFromMaps(a, resolved.summaryByMemberId, staffById));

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
    upcoming: upcomingCount,
    no_plan: noPlanCount,
  };

  return {
    today_ist: todayIst,
    total_members: summaries.length,
    active_memberships: activeMemberships,
    expiring_within_7_days: expiringWithin7Days,
    expired_memberships: expiredMemberships,
    outstanding_dues_paise: outstandingDuesPaise,
    members_with_dues_count: duesMembers.length,
    today_checkins_count: todayAttendance.length,
    today_collections_paise: todayCollectionsPaise,
    month_collections_paise: monthCollectionsPaise,
    attendance_series_14d: attendanceSeries14d,
    membership_breakdown: membershipBreakdown,
    expiring_members: expiringMembers,
    dues_members: duesMembers,
    recent_checkins: recentCheckins,
  };
}

export function patchDashboardSummaryWithAttendance(
  summary: DashboardSummary,
  record: AttendanceView,
  options?: { isNew?: boolean },
): DashboardSummary {
  const alreadyRecent = summary.recent_checkins.some((r) => r.id === record.id);
  const isToday = record.checkin_date_ist === summary.today_ist;
  const nextRecent = isToday
    ? [record, ...summary.recent_checkins.filter((r) => r.id !== record.id)]
        .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at))
        .slice(0, 8)
    : summary.recent_checkins;

  const notTruncatedForToday = summary.today_checkins_count <= summary.recent_checkins.length;
  const shouldIncrement =
    options?.isNew === true
      ? !alreadyRecent
      : options?.isNew === false
        ? false
        : !alreadyRecent && (!isToday || notTruncatedForToday);

  const nextTodayCount =
    isToday && shouldIncrement ? summary.today_checkins_count + 1 : summary.today_checkins_count;

  const nextSeries = shouldIncrement
    ? summary.attendance_series_14d.map((pt) =>
        pt.date === record.checkin_date_ist ? { ...pt, count: pt.count + 1 } : pt,
      )
    : summary.attendance_series_14d;

  return {
    ...summary,
    today_checkins_count: nextTodayCount,
    recent_checkins: nextRecent,
    attendance_series_14d: nextSeries,
  };
}

export function patchMemberSummariesWithAttendance(
  members: readonly MemberSummary[],
  memberId: string,
  checkedInAt: string,
): MemberSummary[] {
  const targetMs = Date.parse(checkedInAt);
  let changed = false;
  const next = members.map((m) => {
    if (m.id !== memberId) return m;
    const prevMs = m.last_checkin_at ? Date.parse(m.last_checkin_at) : -Infinity;
    if (m.last_checkin_at && prevMs >= targetMs) return m;
    changed = true;
    return { ...m, last_checkin_at: checkedInAt };
  });
  return changed ? next : [...members];
}

export function buildReportsSnapshotFromData(
  fromDate: string,
  toDate: string,
  members: readonly Member[],
  memberships: readonly MemberMembership[],
  payments: readonly Payment[],
  attendance: readonly Attendance[],
  todayIst: string,
  precomputedSummaries?: readonly MemberSummary[],
): ReportsSnapshot {
  const methods: PaymentMethod[] = ['upi', 'cash', 'card', 'bank_transfer'];
  const methodTotals = new Map<PaymentMethod, { count: number; net_paise: number }>(
    methods.map((m) => [m, { count: 0, net_paise: 0 }]),
  );
  let totalCollectedPaise = 0;
  let totalReversedPaise = 0;
  let netCollectionsPaise = 0;

  for (const p of payments) {
    if (p.payment_date < fromDate || p.payment_date > toDate) continue;
    netCollectionsPaise += p.amount_paise;
    if (p.entry_type === 'payment') {
      totalCollectedPaise += p.amount_paise;
    } else if (p.entry_type === 'reversal') {
      totalReversedPaise += Math.abs(p.amount_paise);
    }
    const bucket = methodTotals.get(p.method);
    if (bucket) {
      bucket.count += 1;
      bucket.net_paise += p.amount_paise;
    }
  }

  const byMethod = methods.map((method) => {
    const bucket = methodTotals.get(method)!;
    return { method, count: bucket.count, net_paise: bucket.net_paise };
  });

  const summaries =
    precomputedSummaries ??
    buildAllMemberSummaries(members, memberships, payments, attendance, todayIst).list;

  let expiringSoonCount = 0;
  let expiredCount = 0;
  let outstandingDuesPaise = 0;
  for (const s of summaries) {
    if (s.validity === 'expiring_soon') expiringSoonCount += 1;
    else if (s.validity === 'expired') expiredCount += 1;
    outstandingDuesPaise += s.outstanding_dues_paise;
  }

  let attendanceInRange = 0;
  for (const a of attendance) {
    if (a.checkin_date_ist >= fromDate && a.checkin_date_ist <= toDate) {
      attendanceInRange += 1;
    }
  }

  return {
    from_date: fromDate,
    to_date: toDate,
    total_collected_paise: totalCollectedPaise,
    total_reversed_paise: totalReversedPaise,
    net_collections_paise: netCollectionsPaise,
    by_method: byMethod,
    expiring_soon_count: expiringSoonCount,
    expired_count: expiredCount,
    outstanding_dues_paise: outstandingDuesPaise,
    attendance_in_range: attendanceInRange,
  };
}
