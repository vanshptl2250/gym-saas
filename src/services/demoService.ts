import {
  calculateMembershipEndDate,
  diffIsoDatesInDays,
  getTodayIstIso,
  isValidIsoDate,
  toIstDateFromTimestamp,
} from '../lib/date';
import { assertIntegerPaise, sumPaise } from '../lib/money';
import { normalizeIndiaPhone } from '../lib/phone';
import type {
  Attendance,
  AttendanceView,
  DashboardSummary,
  DuplicateCheckinRule,
  GymTenant,
  Member,
  MemberMembership,
  MemberSummary,
  MembershipPlan,
  MembershipWithFinancials,
  Payment,
  PaymentMethod,
  PaymentStatusBadge,
  PaymentView,
  SessionContext,
  UserProfile,
  UserRole,
  ValidityBadge,
} from '../types/domain';
import { createInitialDemoState, type DemoDatabaseState } from './demoData';
import type {
  AssignMembershipInput,
  GymDataService,
  MemberDetailResult,
  MemberInput,
  PlanInput,
  RecordPaymentInput,
  ReportsSnapshot,
} from './gymService';

const STORAGE_STATE_KEY = 'gym_os_demo_state_v1';
const STORAGE_SESSION_KEY = 'gym_os_demo_session_v1';

export class ServiceError extends Error {
  public readonly code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT';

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

function readStorage<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Storage quota or privacy mode: keep running in memory.
  }
}

function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors.
  }
}

function cloneState(state: DemoDatabaseState): DemoDatabaseState {
  return JSON.parse(JSON.stringify(state)) as DemoDatabaseState;
}

export class DemoGymService implements GymDataService {
  private state: DemoDatabaseState;
  private activeUserId: string | null;

  constructor(options?: { seedState?: DemoDatabaseState; useStorage?: boolean }) {
    const useStorage = options?.useStorage ?? true;
    const savedState = useStorage ? readStorage<DemoDatabaseState>(STORAGE_STATE_KEY) : null;
    this.state = options?.seedState ? cloneState(options.seedState) : savedState ?? createInitialDemoState();
    this.activeUserId = useStorage ? readStorage<string>(STORAGE_SESSION_KEY) : null;
  }

  private persist(): void {
    writeStorage(STORAGE_STATE_KEY, this.state);
  }

  private requireAuth(): { user: UserProfile; gym: GymTenant } {
    if (!this.activeUserId) {
      throw new ServiceError('UNAUTHORIZED', 'Please sign in to access your gym workspace.');
    }
    const user = this.state.staff.find(
      (s) => s.auth_user_id === this.activeUserId && s.gym_id === this.state.gym.id && s.active,
    );
    if (!user) {
      this.activeUserId = null;
      removeStorage(STORAGE_SESSION_KEY);
      throw new ServiceError('UNAUTHORIZED', 'Your session is no longer active. Sign in again.');
    }
    return { user, gym: this.state.gym };
  }

  private requireOwner(): { user: UserProfile; gym: GymTenant } {
    const ctx = this.requireAuth();
    if (ctx.user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can perform this action.');
    }
    return ctx;
  }

  private assertTenantMatch(recordGymId: string): void {
    const { gym } = this.requireAuth();
    if (recordGymId !== gym.id) {
      throw new ServiceError('FORBIDDEN', 'Cross-tenant access denied.');
    }
  }

  private staffName(userId: string): string {
    return this.state.staff.find((s) => s.auth_user_id === userId)?.full_name ?? 'Staff';
  }

  private memberMembershipsWithFinancials(memberId: string, todayIst: string): MembershipWithFinancials[] {
    const { gym } = this.requireAuth();
    const list = this.state.memberships
      .filter((m) => m.gym_id === gym.id && m.member_id === memberId)
      .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at));

    return list.map((ms) => {
      const paidPaise = sumPaise(
        this.state.payments
          .filter((p) => p.gym_id === gym.id && p.membership_id === ms.id)
          .map((p) => p.amount_paise),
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

  private buildMemberSummary(member: Member, todayIst: string): MemberSummary {
    const { gym } = this.requireAuth();
    const memberships = this.memberMembershipsWithFinancials(member.id, todayIst);
    const activeOrCurrent =
      memberships.find((m) => m.effective_validity === 'active' || m.effective_validity === 'expiring_soon') ??
      memberships.find((m) => m.effective_validity === 'upcoming') ??
      memberships[0] ??
      null;

    const { validity, daysRemaining } = computeValidityBadge(activeOrCurrent, todayIst);

    // Total outstanding dues across ALL non-cancelled memberships for this member,
    // minus any unallocated member payments.
    const totalMembershipDues = sumPaise(
      memberships.filter((m) => m.status !== 'cancelled').map((m) => m.due_paise),
    );
    const unallocatedCredits = sumPaise(
      this.state.payments
        .filter((p) => p.gym_id === gym.id && p.member_id === member.id && !p.membership_id)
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

    const memberAttendance = this.state.attendance
      .filter((a) => a.gym_id === gym.id && a.member_id === member.id)
      .sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at));

    return {
      ...member,
      latest_membership: activeOrCurrent,
      validity,
      days_remaining: daysRemaining,
      payment_status: paymentStatus,
      outstanding_dues_paise: outstandingDuesPaise,
      last_checkin_at: memberAttendance[0]?.checked_in_at ?? null,
    };
  }

  private buildPaymentView(payment: Payment): PaymentView {
    const member = this.state.members.find((m) => m.id === payment.member_id);
    const ms = payment.membership_id
      ? this.state.memberships.find((item) => item.id === payment.membership_id)
      : undefined;
    const isReversed = this.state.payments.some(
      (p) => p.entry_type === 'reversal' && p.reverses_payment_id === payment.id,
    );

    return {
      ...payment,
      member_name: member?.full_name ?? 'Unknown Member',
      member_code: member?.member_code ?? '—',
      member_phone: member?.phone ?? '',
      plan_name: ms?.plan_name_snapshot,
      is_reversed: isReversed,
      recorded_by_name: this.staffName(payment.recorded_by),
    };
  }

  async getSession(): Promise<SessionContext | null> {
    if (!this.activeUserId) {
      return null;
    }
    const user = this.state.staff.find((s) => s.auth_user_id === this.activeUserId && s.active);
    if (!user) {
      return null;
    }
    return {
      mode: 'demo',
      user: { ...user },
      gym: { ...this.state.gym },
    };
  }

  async signInWithCredentials(email: string, password: string): Promise<SessionContext> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password.trim()) {
      throw new ServiceError('VALIDATION', 'Enter both email and password.');
    }
    const matched = this.state.staff.find(
      (s) => s.email.toLowerCase() === normalizedEmail && s.active,
    );
    if (!matched || password !== 'demo1234') {
      throw new ServiceError(
        'UNAUTHORIZED',
        'Invalid demo credentials. Use owner@ironvault.demo or desk@ironvault.demo with password demo1234.',
      );
    }
    this.activeUserId = matched.auth_user_id;
    writeStorage(STORAGE_SESSION_KEY, this.activeUserId);
    return {
      mode: 'demo',
      user: { ...matched },
      gym: { ...this.state.gym },
    };
  }

  async signInDemoRole(role: UserRole): Promise<SessionContext> {
    const matched = this.state.staff.find((s) => s.role === role && s.active);
    if (!matched) {
      throw new ServiceError('NOT_FOUND', `No active demo account for role: ${role}`);
    }
    this.activeUserId = matched.auth_user_id;
    writeStorage(STORAGE_SESSION_KEY, this.activeUserId);
    return {
      mode: 'demo',
      user: { ...matched },
      gym: { ...this.state.gym },
    };
  }

  async signOut(): Promise<void> {
    this.activeUserId = null;
    removeStorage(STORAGE_SESSION_KEY);
  }

  async resetDemoData(): Promise<void> {
    const currentRole = this.state.staff.find((s) => s.auth_user_id === this.activeUserId)?.role ?? null;
    this.state = createInitialDemoState();
    this.persist();
    if (currentRole) {
      const nextUser = this.state.staff.find((s) => s.role === currentRole);
      this.activeUserId = nextUser?.auth_user_id ?? null;
      if (this.activeUserId) {
        writeStorage(STORAGE_SESSION_KEY, this.activeUserId);
      }
    }
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const { gym } = this.requireAuth();
    const todayIst = getTodayIstIso();
    const monthPrefix = todayIst.slice(0, 7);

    const summaries = this.state.members
      .filter((m) => m.gym_id === gym.id)
      .map((m) => this.buildMemberSummary(m, todayIst));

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

    const todayPayments = this.state.payments.filter(
      (p) => p.gym_id === gym.id && p.payment_date === todayIst,
    );
    const monthPayments = this.state.payments.filter(
      (p) => p.gym_id === gym.id && p.payment_date.startsWith(monthPrefix),
    );

    const recentCheckins = await this.listAttendance(todayIst);

    return {
      today_ist: todayIst,
      total_members: summaries.length,
      active_memberships: activeMemberships,
      expiring_within_7_days: expiringWithin7Days,
      expired_memberships: expiredMemberships,
      outstanding_dues_paise: outstandingDuesPaise,
      members_with_dues_count: duesMembers.length,
      today_checkins_count: recentCheckins.length,
      today_collections_paise: sumPaise(todayPayments.map((p) => p.amount_paise)),
      month_collections_paise: sumPaise(monthPayments.map((p) => p.amount_paise)),
      expiring_members: expiringMembers,
      dues_members: duesMembers,
      recent_checkins: recentCheckins.slice(0, 8),
    };
  }

  async listMembers(filters?: { search?: string; validity?: string; duesOnly?: boolean }): Promise<MemberSummary[]> {
    const { gym } = this.requireAuth();
    const todayIst = getTodayIstIso();
    const query = (filters?.search ?? '').trim().toLowerCase();
    const validityFilter = filters?.validity ?? 'all';
    const duesOnly = filters?.duesOnly ?? false;

    return this.state.members
      .filter((m) => m.gym_id === gym.id)
      .map((m) => this.buildMemberSummary(m, todayIst))
      .filter((m) => {
        if (query) {
          const hay = `${m.full_name} ${m.member_code} ${m.phone} ${m.email ?? ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        if (validityFilter !== 'all' && m.validity !== validityFilter) {
          return false;
        }
        if (duesOnly && m.outstanding_dues_paise <= 0) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getMemberDetail(memberId: string): Promise<MemberDetailResult> {
    const { gym } = this.requireAuth();
    const member = this.state.members.find((m) => m.id === memberId);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member record not found.');
    }
    this.assertTenantMatch(member.gym_id);

    const todayIst = getTodayIstIso();
    const summary = this.buildMemberSummary(member, todayIst);
    const memberships = this.memberMembershipsWithFinancials(member.id, todayIst);
    const payments = this.state.payments
      .filter((p) => p.gym_id === gym.id && p.member_id === member.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => this.buildPaymentView(p));

    const attendance = this.state.attendance
      .filter((a) => a.gym_id === gym.id && a.member_id === member.id)
      .sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at))
      .map((a) => ({
        ...a,
        member_name: member.full_name,
        member_code: member.member_code,
        member_phone: member.phone,
        validity_at_view: summary.validity,
        days_remaining_at_view: summary.days_remaining,
        recorded_by_name: this.staffName(a.recorded_by),
      }));

    return { member: summary, memberships, payments, attendance };
  }

  async createMember(input: MemberInput): Promise<Member> {
    const { gym } = this.requireAuth();
    const fullName = input.full_name.trim();
    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter member full name (at least 2 characters).');
    }
    const phoneCheck = normalizeIndiaPhone(input.phone);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    if (!isValidIsoDate(input.joined_at)) {
      throw new ServiceError('VALIDATION', 'Enter a valid joining date.');
    }
    if (input.date_of_birth && !isValidIsoDate(input.date_of_birth)) {
      throw new ServiceError('VALIDATION', 'Enter a valid date of birth.');
    }
    const emailTrimmed = input.email?.trim() || undefined;
    if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      throw new ServiceError('VALIDATION', 'Enter a valid email address or leave it blank.');
    }

    const duplicatePhone = this.state.members.find(
      (m) => m.gym_id === gym.id && m.phone === phoneCheck.digits10,
    );
    if (duplicatePhone) {
      throw new ServiceError(
        'CONFLICT',
        `A member with phone ${phoneCheck.digits10} already exists (${duplicatePhone.full_name}, ${duplicatePhone.member_code}).`,
      );
    }

    const nowIso = new Date().toISOString();
    const memberCode = `IV-${this.state.nextMemberSeq++}`;
    const created: Member = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_code: memberCode,
      full_name: fullName,
      phone: phoneCheck.digits10,
      email: emailTrimmed,
      date_of_birth: input.date_of_birth || undefined,
      joined_at: input.joined_at,
      notes: input.notes.trim(),
      status: input.status,
      created_at: nowIso,
      updated_at: nowIso,
    };

    this.state.members.unshift(created);
    this.persist();
    return { ...created };
  }

  async updateMember(memberId: string, input: MemberInput): Promise<Member> {
    const { gym } = this.requireAuth();
    const index = this.state.members.findIndex((m) => m.id === memberId);
    if (index === -1) {
      throw new ServiceError('NOT_FOUND', 'Member not found.');
    }
    this.assertTenantMatch(this.state.members[index].gym_id);

    const fullName = input.full_name.trim();
    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter member full name (at least 2 characters).');
    }
    const phoneCheck = normalizeIndiaPhone(input.phone);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    if (!isValidIsoDate(input.joined_at)) {
      throw new ServiceError('VALIDATION', 'Enter a valid joining date.');
    }
    const emailTrimmed = input.email?.trim() || undefined;
    if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      throw new ServiceError('VALIDATION', 'Enter a valid email address or leave it blank.');
    }

    const duplicatePhone = this.state.members.find(
      (m) => m.gym_id === gym.id && m.id !== memberId && m.phone === phoneCheck.digits10,
    );
    if (duplicatePhone) {
      throw new ServiceError(
        'CONFLICT',
        `Phone ${phoneCheck.digits10} is already used by ${duplicatePhone.full_name} (${duplicatePhone.member_code}).`,
      );
    }

    const updated: Member = {
      ...this.state.members[index],
      full_name: fullName,
      phone: phoneCheck.digits10,
      email: emailTrimmed,
      date_of_birth: input.date_of_birth || undefined,
      joined_at: input.joined_at,
      notes: input.notes.trim(),
      status: input.status,
      updated_at: new Date().toISOString(),
    };

    this.state.members[index] = updated;
    this.persist();
    return { ...updated };
  }

  async listPlans(): Promise<MembershipPlan[]> {
    const { gym } = this.requireAuth();
    return this.state.plans
      .filter((p) => p.gym_id === gym.id)
      .map((p) => ({ ...p }))
      .sort((a, b) => Number(b.active) - Number(a.active) || a.duration_days - b.duration_days);
  }

  async createPlan(input: PlanInput): Promise<MembershipPlan> {
    const { gym } = this.requireOwner();
    const name = input.name.trim();
    if (name.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter a plan name (at least 2 characters).');
    }
    if (!Number.isInteger(input.duration_days) || input.duration_days < 1 || input.duration_days > 1825) {
      throw new ServiceError('VALIDATION', 'Plan duration must be between 1 and 1825 days.');
    }
    const price = assertIntegerPaise(input.price_paise, 'plan price');
    if (price < 0) {
      throw new ServiceError('VALIDATION', 'Plan price cannot be negative.');
    }

    const created: MembershipPlan = {
      id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      name,
      duration_days: input.duration_days,
      price_paise: price,
      description: input.description.trim(),
      active: true,
    };

    this.state.plans.push(created);
    this.persist();
    return { ...created };
  }

  async togglePlanActive(planId: string): Promise<MembershipPlan> {
    this.requireOwner();
    const idx = this.state.plans.findIndex((p) => p.id === planId);
    if (idx === -1) {
      throw new ServiceError('NOT_FOUND', 'Membership plan not found.');
    }
    this.assertTenantMatch(this.state.plans[idx].gym_id);
    const updated = { ...this.state.plans[idx], active: !this.state.plans[idx].active };
    this.state.plans[idx] = updated;
    this.persist();
    return { ...updated };
  }

  async assignOrRenewMembership(input: AssignMembershipInput): Promise<MemberMembership> {
    const { gym, user } = this.requireAuth();
    const member = this.state.members.find((m) => m.id === input.member_id);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member not found.');
    }
    this.assertTenantMatch(member.gym_id);

    const plan = this.state.plans.find((p) => p.id === input.plan_id);
    if (!plan) {
      throw new ServiceError('NOT_FOUND', 'Membership plan not found.');
    }
    this.assertTenantMatch(plan.gym_id);
    if (!plan.active) {
      throw new ServiceError('VALIDATION', 'Archived plans cannot be assigned to members.');
    }
    if (!isValidIsoDate(input.start_date)) {
      throw new ServiceError('VALIDATION', 'Enter a valid start date.');
    }

    const endDate = calculateMembershipEndDate(input.start_date, plan.duration_days);
    const todayIst = getTodayIstIso();
    const status = input.start_date > todayIst ? 'upcoming' : endDate < todayIst ? 'expired' : 'active';

    const created: MemberMembership = {
      id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_id: member.id,
      plan_id: plan.id,
      plan_name_snapshot: plan.name,
      plan_price_paise: plan.price_paise,
      start_date: input.start_date,
      end_date: endDate,
      status,
      created_at: new Date().toISOString(),
    };

    // Preserve prior membership records untouched — append new period.
    this.state.memberships.push(created);

    if (input.initial_payment && input.initial_payment.amount_paise > 0) {
      const amt = assertIntegerPaise(input.initial_payment.amount_paise, 'initial payment');
      if (!isValidIsoDate(input.initial_payment.payment_date)) {
        throw new ServiceError('VALIDATION', 'Enter a valid payment date.');
      }
      const seq = String(this.state.nextReceiptSeq++).padStart(4, '0');
      const payment: Payment = {
        id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        gym_id: gym.id,
        member_id: member.id,
        membership_id: created.id,
        receipt_number: `RCP-2026-${seq}`,
        entry_type: 'payment',
        amount_paise: amt,
        payment_date: input.initial_payment.payment_date,
        method: input.initial_payment.method,
        reference: input.initial_payment.reference.trim(),
        notes: input.initial_payment.notes.trim() || `Payment against ${plan.name}`,
        is_gateway_verified: false,
        recorded_by: user.auth_user_id,
        created_at: new Date().toISOString(),
      };
      this.state.payments.unshift(payment);
    }

    this.persist();
    return { ...created };
  }

  async listPayments(filters?: { method?: PaymentMethod | 'all'; search?: string }): Promise<PaymentView[]> {
    const { gym } = this.requireAuth();
    const methodFilter = filters?.method ?? 'all';
    const query = (filters?.search ?? '').trim().toLowerCase();

    return this.state.payments
      .filter((p) => p.gym_id === gym.id)
      .map((p) => this.buildPaymentView(p))
      .filter((p) => {
        if (methodFilter !== 'all' && p.method !== methodFilter) {
          return false;
        }
        if (query) {
          const hay = `${p.receipt_number} ${p.member_name} ${p.member_code} ${p.reference} ${p.notes}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async recordPayment(input: RecordPaymentInput): Promise<PaymentView> {
    const { gym, user } = this.requireAuth();
    const member = this.state.members.find((m) => m.id === input.member_id);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member not found.');
    }
    this.assertTenantMatch(member.gym_id);

    const amountPaise = assertIntegerPaise(input.amount_paise, 'payment amount');
    if (amountPaise <= 0) {
      throw new ServiceError('VALIDATION', 'Payment amount must be greater than ₹0.');
    }
    if (!isValidIsoDate(input.payment_date)) {
      throw new ServiceError('VALIDATION', 'Enter a valid payment date.');
    }

    let linkedMembershipId: string | undefined = input.membership_id || undefined;
    if (linkedMembershipId) {
      const ms = this.state.memberships.find((m) => m.id === linkedMembershipId);
      if (!ms || ms.member_id !== member.id) {
        throw new ServiceError('VALIDATION', 'Selected membership does not belong to this member.');
      }
      this.assertTenantMatch(ms.gym_id);
    }

    const seq = String(this.state.nextReceiptSeq++).padStart(4, '0');
    const payment: Payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_id: member.id,
      membership_id: linkedMembershipId,
      receipt_number: `RCP-2026-${seq}`,
      entry_type: 'payment',
      amount_paise: amountPaise,
      payment_date: input.payment_date,
      method: input.method,
      reference: input.reference.trim(),
      notes: input.notes.trim(),
      is_gateway_verified: false,
      recorded_by: user.auth_user_id,
      created_at: new Date().toISOString(),
    };

    this.state.payments.unshift(payment);
    this.persist();
    return this.buildPaymentView(payment);
  }

  async reversePayment(paymentId: string, reason: string): Promise<PaymentView> {
    const { gym, user } = this.requireOwner();
    const original = this.state.payments.find((p) => p.id === paymentId);
    if (!original) {
      throw new ServiceError('NOT_FOUND', 'Original payment entry not found.');
    }
    this.assertTenantMatch(original.gym_id);

    if (original.entry_type === 'reversal') {
      throw new ServiceError('VALIDATION', 'A reversal entry cannot be reversed again.');
    }
    const alreadyReversed = this.state.payments.some(
      (p) => p.gym_id === gym.id && p.entry_type === 'reversal' && p.reverses_payment_id === original.id,
    );
    if (alreadyReversed) {
      throw new ServiceError('CONFLICT', `Receipt ${original.receipt_number} has already been reversed.`);
    }

    const cleanReason = reason.trim();
    if (cleanReason.length < 4) {
      throw new ServiceError('VALIDATION', 'Provide an audit reason (at least 4 characters) for reversing a payment.');
    }

    const reversal: Payment = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_id: original.member_id,
      membership_id: original.membership_id,
      receipt_number: `REV-${original.receipt_number.replace(/^RCP-/, '')}`,
      entry_type: 'reversal',
      reverses_payment_id: original.id,
      amount_paise: -original.amount_paise,
      payment_date: getTodayIstIso(),
      method: original.method,
      reference: `REV-${original.receipt_number}`,
      notes: `Audit reversal: ${cleanReason}`,
      is_gateway_verified: false,
      recorded_by: user.auth_user_id,
      created_at: new Date().toISOString(),
    };

    this.state.payments.unshift(reversal);
    this.persist();
    return this.buildPaymentView(reversal);
  }

  async listAttendance(dateIso?: string): Promise<AttendanceView[]> {
    const { gym } = this.requireAuth();
    const todayIst = getTodayIstIso();
    const targetDate = dateIso ?? todayIst;

    return this.state.attendance
      .filter((a) => a.gym_id === gym.id && (!dateIso || a.checkin_date_ist === targetDate))
      .sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at))
      .map((a) => {
        const member = this.state.members.find((m) => m.id === a.member_id);
        const summary = member ? this.buildMemberSummary(member, todayIst) : null;
        return {
          ...a,
          member_name: member?.full_name ?? 'Unknown Member',
          member_code: member?.member_code ?? '—',
          member_phone: member?.phone ?? '',
          validity_at_view: summary?.validity ?? 'none',
          days_remaining_at_view: summary?.days_remaining ?? null,
          recorded_by_name: this.staffName(a.recorded_by),
        };
      });
  }

  async checkInMember(memberId: string, note = ''): Promise<AttendanceView> {
    const { gym, user } = this.requireAuth();
    const member = this.state.members.find((m) => m.id === memberId);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member not found.');
    }
    this.assertTenantMatch(member.gym_id);

    if (member.status !== 'active') {
      throw new ServiceError('VALIDATION', `${member.full_name} is currently marked inactive.`);
    }

    const nowIso = new Date().toISOString();
    const todayIst = toIstDateFromTimestamp(nowIso);

    if (gym.duplicate_checkin_rule === 'block_same_day') {
      const existingToday = this.state.attendance.find(
        (a) => a.gym_id === gym.id && a.member_id === member.id && a.checkin_date_ist === todayIst,
      );
      if (existingToday) {
        throw new ServiceError(
          'CONFLICT',
          `${member.full_name} is already checked in today (${todayIst}). Change duplicate rule in Settings if multiple same-day check-ins are allowed.`,
        );
      }
    }

    const record: Attendance = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_id: member.id,
      checked_in_at: nowIso,
      checkin_date_ist: todayIst,
      recorded_by: user.auth_user_id,
      note: note.trim(),
    };

    this.state.attendance.unshift(record);
    this.persist();

    const summary = this.buildMemberSummary(member, todayIst);
    return {
      ...record,
      member_name: member.full_name,
      member_code: member.member_code,
      member_phone: member.phone,
      validity_at_view: summary.validity,
      days_remaining_at_view: summary.days_remaining,
      recorded_by_name: this.staffName(user.auth_user_id),
    };
  }

  async getReports(fromDate: string, toDate: string): Promise<ReportsSnapshot> {
    const { gym } = this.requireAuth();
    if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      throw new ServiceError('VALIDATION', 'Select valid From and To dates.');
    }
    if (fromDate > toDate) {
      throw new ServiceError('VALIDATION', 'From date cannot be later than To date.');
    }

    const inRangePayments = this.state.payments.filter(
      (p) => p.gym_id === gym.id && p.payment_date >= fromDate && p.payment_date <= toDate,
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

    const todayIst = getTodayIstIso();
    const summaries = this.state.members
      .filter((m) => m.gym_id === gym.id)
      .map((m) => this.buildMemberSummary(m, todayIst));

    const attendanceInRange = this.state.attendance.filter(
      (a) => a.gym_id === gym.id && a.checkin_date_ist >= fromDate && a.checkin_date_ist <= toDate,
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

  async getGymSettings(): Promise<{ gym: GymTenant; staff: UserProfile[] }> {
    const { gym } = this.requireAuth();
    return {
      gym: { ...gym },
      staff: this.state.staff.filter((s) => s.gym_id === gym.id).map((s) => ({ ...s })),
    };
  }

  async updateGymSettings(patch: {
    name: string;
    city: string;
    phone: string;
    duplicate_checkin_rule: DuplicateCheckinRule;
  }): Promise<GymTenant> {
    this.requireOwner();
    const name = patch.name.trim();
    if (name.length < 2) {
      throw new ServiceError('VALIDATION', 'Gym name must be at least 2 characters.');
    }
    const phoneCheck = normalizeIndiaPhone(patch.phone);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }

    this.state.gym = {
      ...this.state.gym,
      name,
      city: patch.city.trim() || 'India',
      phone: phoneCheck.digits10,
      duplicate_checkin_rule: patch.duplicate_checkin_rule,
    };
    this.persist();
    return { ...this.state.gym };
  }
}

export const gymService: GymDataService = new DemoGymService();
