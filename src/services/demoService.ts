import {
  buildIstCheckinTimestamp,
  calculateMembershipEndDate,
  formatIndiaDate,
  getTodayIstIso,
  isValidIsoDate,
  validateAttendanceDate,
} from '../lib/date';
import { assertIntegerPaise } from '../lib/money';
import { matchesMemberAttendanceId } from '../lib/memberLifecycle';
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
  Payment,
  PaymentMethod,
  PaymentView,
  QrCheckinResult,
  QrGymInfo,
  SessionContext,
  UserProfile,
  UserRole,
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
import {
  buildAttendanceView,
  buildDashboardSummaryFromData,
  buildMembershipsWithFinancials,
  buildMemberSummary,
  buildPaymentView,
  buildReportsSnapshotFromData,
  ServiceError,
} from './projections';

export { ServiceError };

const STORAGE_STATE_KEY = 'gym_os_demo_state_v1';
const STORAGE_SESSION_KEY = 'gym_os_demo_session_v1';

function readStorage<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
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
    // Ignore storage errors in private browsing.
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
  public readonly mode = 'demo' as const;
  private state: DemoDatabaseState;
  private activeUserId: string | null;

  constructor(options?: { seedState?: DemoDatabaseState; useStorage?: boolean }) {
    const useStorage = options?.useStorage ?? true;
    const savedState = useStorage ? readStorage<DemoDatabaseState>(STORAGE_STATE_KEY) : null;
    this.state = options?.seedState
      ? cloneState(options.seedState)
      : savedState ?? createInitialDemoState();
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

  private scopedRecords() {
    const { gym } = this.requireAuth();
    return {
      gym,
      members: this.state.members.filter((m) => m.gym_id === gym.id),
      memberships: this.state.memberships.filter((m) => m.gym_id === gym.id),
      payments: this.state.payments.filter((p) => p.gym_id === gym.id),
      attendance: this.state.attendance.filter((a) => a.gym_id === gym.id),
      staff: this.state.staff.filter((s) => s.gym_id === gym.id),
    };
  }

  async getSession(): Promise<SessionContext | null> {
    if (!this.activeUserId) return null;
    const user = this.state.staff.find((s) => s.auth_user_id === this.activeUserId && s.active);
    if (!user) return null;
    return { mode: 'demo', user: { ...user }, gym: { ...this.state.gym } };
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
    return { mode: 'demo', user: { ...matched }, gym: { ...this.state.gym } };
  }

  async signInDemoRole(role: UserRole): Promise<SessionContext> {
    const matched = this.state.staff.find((s) => s.role === role && s.active);
    if (!matched) {
      throw new ServiceError('NOT_FOUND', `No active demo account for role: ${role}`);
    }
    this.activeUserId = matched.auth_user_id;
    writeStorage(STORAGE_SESSION_KEY, this.activeUserId);
    return { mode: 'demo', user: { ...matched }, gym: { ...this.state.gym } };
  }

  async signOut(): Promise<void> {
    this.activeUserId = null;
    removeStorage(STORAGE_SESSION_KEY);
  }

  async resetDemoData(): Promise<void> {
    const currentRole =
      this.state.staff.find((s) => s.auth_user_id === this.activeUserId)?.role ?? null;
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
    const { members, memberships, payments, attendance, staff } = this.scopedRecords();
    return buildDashboardSummaryFromData(
      members,
      memberships,
      payments,
      attendance,
      staff,
      getTodayIstIso(),
    );
  }

  async listMembers(filters?: {
    search?: string;
    validity?: string;
    duesOnly?: boolean;
  }): Promise<MemberSummary[]> {
    const { members, memberships, payments, attendance } = this.scopedRecords();
    const todayIst = getTodayIstIso();
    const query = (filters?.search ?? '').trim().toLowerCase();
    const validityFilter = filters?.validity ?? 'all';
    const duesOnly = filters?.duesOnly ?? false;

    return members
      .map((m) => buildMemberSummary(m, memberships, payments, attendance, todayIst))
      .filter((m) => {
        if (query) {
          const hay = `${m.full_name} ${m.member_code} ${m.phone} ${m.email ?? ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        if (validityFilter !== 'all' && m.validity !== validityFilter) return false;
        if (duesOnly && m.outstanding_dues_paise <= 0) return false;
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getMemberDetail(memberId: string): Promise<MemberDetailResult> {
    const { members, memberships, payments, attendance, staff } = this.scopedRecords();
    const member = this.state.members.find((m) => m.id === memberId);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member record not found.');
    }
    this.assertTenantMatch(member.gym_id);

    const todayIst = getTodayIstIso();
    const summary = buildMemberSummary(member, memberships, payments, attendance, todayIst);
    const memberMemberships = buildMembershipsWithFinancials(
      member.id,
      memberships,
      payments,
      todayIst,
    );
    const memberPayments = payments
      .filter((p) => p.member_id === member.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => buildPaymentView(p, members, memberships, payments, staff));

    const memberAttendance = attendance
      .filter((a) => a.member_id === member.id)
      .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at))
      .map((a) => buildAttendanceView(a, [summary], staff));

    return {
      member: summary,
      memberships: memberMemberships,
      payments: memberPayments,
      attendance: memberAttendance,
    };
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

    this.state.memberships.push(created);

    if (endDate >= todayIst) {
      const idx = this.state.members.findIndex((m) => m.id === member.id);
      if (idx !== -1) {
        this.state.members[idx] = { ...this.state.members[idx], status: 'active' };
      }
    }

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

  async listPayments(filters?: {
    method?: PaymentMethod | 'all';
    search?: string;
  }): Promise<PaymentView[]> {
    const { members, memberships, payments, staff } = this.scopedRecords();
    const methodFilter = filters?.method ?? 'all';
    const query = (filters?.search ?? '').trim().toLowerCase();

    return payments
      .map((p) => buildPaymentView(p, members, memberships, payments, staff))
      .filter((p) => {
        if (methodFilter !== 'all' && p.method !== methodFilter) return false;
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

    const linkedMembershipId = input.membership_id || undefined;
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
    const { members, memberships, payments, staff } = this.scopedRecords();
    return buildPaymentView(payment, members, memberships, payments, staff);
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
      throw new ServiceError(
        'VALIDATION',
        'Provide an audit reason (at least 4 characters) for reversing a payment.',
      );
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
    const { members, memberships, payments, staff } = this.scopedRecords();
    return buildPaymentView(reversal, members, memberships, payments, staff);
  }

  async listAttendance(dateIso?: string): Promise<AttendanceView[]> {
    const { members, memberships, payments, attendance, staff } = this.scopedRecords();
    const todayIst = getTodayIstIso();
    const targetDate = dateIso ?? todayIst;
    const summaries = members.map((m) =>
      buildMemberSummary(m, memberships, payments, attendance, todayIst),
    );

    return attendance
      .filter((a) => !dateIso || a.checkin_date_ist === targetDate)
      .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at))
      .map((a) => buildAttendanceView(a, summaries, staff));
  }

  async checkInMember(memberId: string, note = '', dateIso?: string): Promise<AttendanceView> {
    const { gym, user } = this.requireAuth();
    const member = this.state.members.find((m) => m.id === memberId);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member not found.');
    }
    this.assertTenantMatch(member.gym_id);

    const todayIst = getTodayIstIso();
    const dateCheck = validateAttendanceDate(dateIso, todayIst);
    if (!dateCheck.ok) {
      throw new ServiceError('VALIDATION', dateCheck.error);
    }
    const targetDate = dateCheck.dateIso;

    const summaryBefore = buildMemberSummary(
      member,
      this.state.memberships,
      this.state.payments,
      this.state.attendance,
      todayIst,
    );
    const isOwnerPastBackfill = user.role === 'owner' && targetDate < todayIst;
    if (summaryBefore.status !== 'active' && !isOwnerPastBackfill) {
      throw new ServiceError(
        'VALIDATION',
        `${member.full_name} has an inactive account${summaryBefore.validity === 'expired' ? ' (membership expired)' : ''}. Assign or renew a plan first.`,
      );
    }

    const existingOnDate = this.state.attendance.find(
      (a) => a.gym_id === gym.id && a.member_id === member.id && a.checkin_date_ist === targetDate,
    );
    if (existingOnDate) {
      throw new ServiceError(
        'CONFLICT',
        `${member.full_name} already has attendance marked on ${formatIndiaDate(targetDate)}. Only one check-in per day is allowed.`,
      );
    }

    const checkedInAtIso = buildIstCheckinTimestamp(targetDate, todayIst);
    const record: Attendance = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: gym.id,
      member_id: member.id,
      checked_in_at: checkedInAtIso,
      checkin_date_ist: targetDate,
      recorded_by: user.auth_user_id,
      note: note.trim(),
    };

    this.state.attendance.unshift(record);
    this.state.attendance.sort(
      (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
    );
    this.persist();

    const { memberships, payments, attendance, staff } = this.scopedRecords();
    const summary = buildMemberSummary(member, memberships, payments, attendance, todayIst);
    return buildAttendanceView(record, [summary], staff);
  }

  async unmarkAttendance(attendanceId: string): Promise<void> {
    const { gym } = this.requireOwner();
    const idx = this.state.attendance.findIndex(
      (a) => a.id === attendanceId && a.gym_id === gym.id,
    );
    if (idx === -1) {
      throw new ServiceError('NOT_FOUND', 'Attendance record not found.');
    }
    this.state.attendance.splice(idx, 1);
    this.persist();
  }

  async getQrGymInfo(gymId: string): Promise<QrGymInfo | null> {
    if (this.state.gym.id !== gymId.trim()) return null;
    return {
      gym_id: this.state.gym.id,
      gym_name: this.state.gym.name,
      city: this.state.gym.city,
    };
  }

  async qrCheckInByMemberCode(gymId: string, memberCode: string): Promise<QrCheckinResult> {
    if (this.state.gym.id !== gymId.trim()) {
      throw new ServiceError('NOT_FOUND', 'Invalid gym reception QR code.');
    }
    const clean = memberCode.trim().replace(/\s+/g, '').toUpperCase();
    if (!clean) {
      throw new ServiceError('VALIDATION', 'Enter your Member ID (for example IV-1001).');
    }
    const matched = this.state.members.find((m) => matchesMemberAttendanceId(m.member_code, clean));
    if (!matched) {
      throw new ServiceError('NOT_FOUND', `Member ID "${memberCode.trim()}" was not found.`);
    }

    const todayIst = getTodayIstIso();
    const summary = buildMemberSummary(
      matched,
      this.state.memberships,
      this.state.payments,
      this.state.attendance,
      todayIst,
    );
    if (summary.status !== 'active') {
      throw new ServiceError(
        'VALIDATION',
        `${matched.full_name} (${matched.member_code}) is inactive${summary.validity === 'expired' ? ' because membership expired' : ''}. Please renew at reception.`,
      );
    }

    const existing = this.state.attendance.find(
      (a) => a.gym_id === this.state.gym.id && a.member_id === matched.id && a.checkin_date_ist === todayIst,
    );
    if (existing) {
      return {
        attendance_id: existing.id,
        gym_name: this.state.gym.name,
        member_id: matched.id,
        member_name: matched.full_name,
        member_code: matched.member_code,
        checked_in_at: existing.checked_in_at,
        checkin_date_ist: existing.checkin_date_ist,
        already_checked_in: true,
      };
    }

    const inserted: Attendance = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gym_id: this.state.gym.id,
      member_id: matched.id,
      checked_in_at: new Date().toISOString(),
      checkin_date_ist: todayIst,
      recorded_by: null,
      note: 'Self check-in via Reception QR',
    };
    this.state.attendance.unshift(inserted);
    this.persist();

    return {
      attendance_id: inserted.id,
      gym_name: this.state.gym.name,
      member_id: matched.id,
      member_name: matched.full_name,
      member_code: matched.member_code,
      checked_in_at: inserted.checked_in_at,
      checkin_date_ist: inserted.checkin_date_ist,
      already_checked_in: false,
    };
  }

  async getReports(fromDate: string, toDate: string): Promise<ReportsSnapshot> {
    const { members, memberships, payments, attendance } = this.scopedRecords();
    if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      throw new ServiceError('VALIDATION', 'Select valid From and To dates.');
    }
    if (fromDate > toDate) {
      throw new ServiceError('VALIDATION', 'From date cannot be later than To date.');
    }
    return buildReportsSnapshotFromData(
      fromDate,
      toDate,
      members,
      memberships,
      payments,
      attendance,
      getTodayIstIso(),
    );
  }

  async getGymSettings(): Promise<{ gym: GymTenant; staff: UserProfile[] }> {
    const { gym, staff } = this.scopedRecords();
    return {
      gym: { ...gym },
      staff: staff.map((s) => ({ ...s })),
    };
  }

  async updateGymSettings(patch: {
    name: string;
    city: string;
    phone: string;
    duplicate_checkin_rule?: DuplicateCheckinRule;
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
      duplicate_checkin_rule: 'block_same_day',
    };
    this.persist();
    return { ...this.state.gym };
  }
}
