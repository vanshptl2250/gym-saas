import type { SupabaseClient } from '@supabase/supabase-js';
import { calculateMembershipEndDate, getTodayIstIso, isValidIsoDate } from '../lib/date';
import { assertIntegerPaise } from '../lib/money';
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
  SessionContext,
  UserProfile,
} from '../types/domain';
import type {
  AssignMembershipInput,
  GymDataService,
  MemberDetailResult,
  MemberInput,
  PlanInput,
  RecordPaymentInput,
  ReportsSnapshot,
  SchemaHealth,
  SignUpResult,
  WorkspaceSetupPrompt,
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
import { getSupabaseClient } from './supabaseClient';

interface PgErrorShape {
  code?: string;
  message?: string;
  details?: string;
}

function mapPgError(error: unknown, fallbackMessage: string): ServiceError {
  if (error instanceof ServiceError) return error;
  const err = (error ?? {}) as PgErrorShape;
  const code = err.code ?? '';
  const msg = err.message ?? fallbackMessage;

  if (code === 'PGRST205') {
    return new ServiceError(
      'SCHEMA_MISSING',
      'Supabase database schema is not initialized yet. Run supabase/migrations/001_initial_schema.sql in the Supabase SQL Editor.',
    );
  }
  if (code === '23505') {
    if (msg.includes('phone')) {
      return new ServiceError('CONFLICT', 'A member with this mobile number already exists in your gym.');
    }
    if (msg.includes('reversal')) {
      return new ServiceError('CONFLICT', 'This payment receipt has already been reversed.');
    }
    return new ServiceError('CONFLICT', msg);
  }
  if (code === '42501') {
    if (msg.toLowerCase().includes('permission denied for table')) {
      return new ServiceError(
        'SCHEMA_MISSING',
        'Database table permissions for authenticated users are not granted yet. Run supabase/migrations/002_grant_authenticated_privileges.sql in your Supabase SQL Editor.',
      );
    }
    return new ServiceError('FORBIDDEN', 'Permission denied by database Row Level Security policy.');
  }
  if (msg.toLowerCase().includes('already checked in')) {
    return new ServiceError('CONFLICT', msg);
  }
  if (msg.toLowerCase().includes('only') && msg.toLowerCase().includes('owner')) {
    return new ServiceError('FORBIDDEN', msg);
  }
  return new ServiceError('VALIDATION', msg);
}

function toSafePaise(value: unknown, label: string): number {
  const num = typeof value === 'string' ? Number(value) : (value as number);
  return assertIntegerPaise(num, label);
}

function normalizeMemberRow(row: Record<string, unknown>): Member {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    member_code: String(row.member_code),
    full_name: String(row.full_name),
    phone: String(row.phone),
    email: row.email ? String(row.email) : undefined,
    date_of_birth: row.date_of_birth ? String(row.date_of_birth) : undefined,
    joined_at: String(row.joined_at),
    notes: String(row.notes ?? ''),
    status: row.status as Member['status'],
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function normalizePlanRow(row: Record<string, unknown>): MembershipPlan {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    name: String(row.name),
    duration_days: Number(row.duration_days),
    price_paise: toSafePaise(row.price_paise, 'plan price_paise'),
    description: String(row.description ?? ''),
    active: Boolean(row.active),
  };
}

function normalizeMembershipRow(row: Record<string, unknown>): MemberMembership {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    member_id: String(row.member_id),
    plan_id: String(row.plan_id),
    plan_name_snapshot: String(row.plan_name_snapshot),
    plan_price_paise: toSafePaise(row.plan_price_paise, 'membership plan_price_paise'),
    start_date: String(row.start_date),
    end_date: String(row.end_date),
    status: row.status as MemberMembership['status'],
    created_at: String(row.created_at),
  };
}

function normalizePaymentRow(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    member_id: String(row.member_id),
    membership_id: row.membership_id ? String(row.membership_id) : undefined,
    receipt_number: String(row.receipt_number),
    entry_type: row.entry_type as Payment['entry_type'],
    reverses_payment_id: row.reverses_payment_id ? String(row.reverses_payment_id) : undefined,
    amount_paise: toSafePaise(row.amount_paise, 'payment amount_paise'),
    payment_date: String(row.payment_date),
    method: row.method as PaymentMethod,
    reference: String(row.reference ?? ''),
    notes: String(row.notes ?? ''),
    is_gateway_verified: false,
    recorded_by: String(row.recorded_by),
    created_at: String(row.created_at),
  };
}

function normalizeAttendanceRow(row: Record<string, unknown>): Attendance {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    member_id: String(row.member_id),
    checked_in_at: String(row.checked_in_at),
    checkin_date_ist: String(row.checkin_date_ist),
    recorded_by: String(row.recorded_by),
    note: String(row.note ?? ''),
  };
}

export class SupabaseGymService implements GymDataService {
  public readonly mode = 'supabase' as const;

  private client(): SupabaseClient {
    const sb = getSupabaseClient();
    if (!sb) {
      throw new ServiceError(
        'VALIDATION',
        'Supabase URL and publishable key are not configured in .env.local.',
      );
    }
    return sb;
  }

  async getSchemaStatus(): Promise<SchemaHealth> {
    const sb = this.client();
    const { data: userData } = await sb.auth.getUser();

    if (userData.user) {
      const { error: profErr } = await sb
        .from('user_profiles')
        .select('auth_user_id')
        .eq('auth_user_id', userData.user.id)
        .maybeSingle();

      if (profErr) {
        if (profErr.code === 'PGRST205') {
          return {
            ready: false,
            reason:
              'Database schema is not created yet. Run supabase/migrations/001_initial_schema.sql in your Supabase SQL Editor.',
          };
        }
        if (profErr.code === '42501' && profErr.message.toLowerCase().includes('permission denied for table')) {
          return {
            ready: false,
            reason:
              'Table permissions for authenticated users are missing. Run supabase/migrations/002_grant_authenticated_privileges.sql in your Supabase SQL Editor.',
          };
        }
        return { ready: false, reason: profErr.message };
      }
      return { ready: true };
    }

    const { error } = await sb.from('gyms').select('id').limit(1);
    if (error) {
      if (error.code === 'PGRST205') {
        return {
          ready: false,
          reason:
            'Database schema is not created yet. Run supabase/migrations/001_initial_schema.sql in your Supabase SQL Editor.',
        };
      }
      if (error.code === '42501') {
        return { ready: true };
      }
      return { ready: false, reason: error.message };
    }
    return { ready: true };
  }

  async getSession(): Promise<SessionContext | null> {
    const sb = this.client();
    const { data: userData, error: userErr } = await sb.auth.getUser();
    if (userErr || !userData.user) {
      return null;
    }

    const { data: profile, error: profErr } = await sb
      .from('user_profiles')
      .select('*')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (profErr) {
      throw mapPgError(profErr, 'Unable to verify staff profile.');
    }
    if (!profile || !profile.active) {
      return null;
    }

    const { data: gym, error: gymErr } = await sb
      .from('gyms')
      .select('*')
      .eq('id', profile.gym_id)
      .single();

    if (gymErr || !gym) {
      throw mapPgError(gymErr, 'Unable to load gym tenant.');
    }

    return {
      mode: 'supabase',
      user: profile as UserProfile,
      gym: gym as GymTenant,
    };
  }

  async getPendingWorkspaceSetup(): Promise<WorkspaceSetupPrompt | null> {
    const sb = this.client();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return null;

    const { data: profile, error } = await sb
      .from('user_profiles')
      .select('auth_user_id, active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (error) {
      throw mapPgError(error, 'Unable to verify account setup.');
    }
    if (profile) {
      if (!profile.active) {
        throw new ServiceError('FORBIDDEN', 'Your staff account has been deactivated by the gym owner.');
      }
      return null;
    }

    const metaName = (userData.user.user_metadata?.full_name as string | undefined) ?? '';
    return {
      email: userData.user.email ?? '',
      suggestedName: metaName,
    };
  }

  private async requireContext(): Promise<SessionContext> {
    const session = await this.getSession();
    if (!session) {
      throw new ServiceError('UNAUTHORIZED', 'Please sign in to access your gym workspace.');
    }
    return session;
  }

  async signInWithCredentials(email: string, password: string): Promise<SessionContext> {
    const sb = this.client();
    const { data, error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      throw new ServiceError('UNAUTHORIZED', error?.message ?? 'Invalid email or password.');
    }
    const session = await this.getSession();
    if (!session) {
      throw new ServiceError(
        'NOT_FOUND',
        'Signed in, but this user does not have a gym workspace yet.',
      );
    }
    return session;
  }

  async signUpOwner(input: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<SignUpResult> {
    const sb = this.client();
    const fullName = input.full_name.trim();
    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter your full name (minimum 2 characters).');
    }
    const { data, error } = await sb.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: { full_name: fullName },
      },
    });
    if (error) {
      throw new ServiceError('VALIDATION', error.message);
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new ServiceError(
        'CONFLICT',
        'An account with this email already exists. Switch to Sign in instead.',
      );
    }
    if (!data.session) {
      return {
        needsEmailConfirmation: true,
        needsWorkspaceSetup: false,
        session: null,
      };
    }
    const existing = await this.getSession();
    return {
      needsEmailConfirmation: false,
      needsWorkspaceSetup: !existing,
      session: existing,
    };
  }

  async createGymWorkspace(input: {
    gym_name: string;
    city: string;
    phone: string;
    owner_name: string;
  }): Promise<SessionContext> {
    const sb = this.client();
    if (input.gym_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter gym name (at least 2 characters).');
    }
    if (input.owner_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter owner full name (at least 2 characters).');
    }
    const phoneCheck = normalizeIndiaPhone(input.phone);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }

    const { error } = await sb.rpc('create_gym_workspace', {
      p_gym_name: input.gym_name.trim(),
      p_city: input.city.trim() || 'India',
      p_phone: phoneCheck.digits10,
      p_owner_name: input.owner_name.trim(),
      p_seed_starter_plans: true,
    });
    if (error) {
      throw mapPgError(error, 'Unable to create gym workspace.');
    }

    const session = await this.getSession();
    if (!session) {
      throw new ServiceError('UNAUTHORIZED', 'Workspace created, please sign in again.');
    }
    return session;
  }

  async signOut(): Promise<void> {
    const sb = this.client();
    await sb.auth.signOut();
  }

  private async fetchGymDataset() {
    const session = await this.requireContext();
    const sb = this.client();

    const [membersRes, membershipsRes, paymentsRes, attendanceRes, staffRes] = await Promise.all([
      sb.from('members').select('*').order('created_at', { ascending: false }),
      sb.from('member_memberships').select('*').order('start_date', { ascending: false }),
      sb.from('payments').select('*').order('created_at', { ascending: false }),
      sb.from('attendance').select('*').order('checked_in_at', { ascending: false }),
      sb.from('user_profiles').select('*'),
    ]);

    if (membersRes.error) throw mapPgError(membersRes.error, 'Unable to load members.');
    if (membershipsRes.error) throw mapPgError(membershipsRes.error, 'Unable to load memberships.');
    if (paymentsRes.error) throw mapPgError(paymentsRes.error, 'Unable to load payments.');
    if (attendanceRes.error) throw mapPgError(attendanceRes.error, 'Unable to load attendance.');
    if (staffRes.error) throw mapPgError(staffRes.error, 'Unable to load staff.');

    return {
      session,
      members: (membersRes.data ?? []).map((r) => normalizeMemberRow(r)),
      memberships: (membershipsRes.data ?? []).map((r) => normalizeMembershipRow(r)),
      payments: (paymentsRes.data ?? []).map((r) => normalizePaymentRow(r)),
      attendance: (attendanceRes.data ?? []).map((r) => normalizeAttendanceRow(r)),
      staff: (staffRes.data ?? []) as UserProfile[],
    };
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const { members, memberships, payments, attendance, staff } = await this.fetchGymDataset();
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
    const { members, memberships, payments, attendance } = await this.fetchGymDataset();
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
      });
  }

  async getMemberDetail(memberId: string): Promise<MemberDetailResult> {
    const { members, memberships, payments, attendance, staff } = await this.fetchGymDataset();
    const member = members.find((m) => m.id === memberId);
    if (!member) {
      throw new ServiceError('NOT_FOUND', 'Member record not found.');
    }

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
      .map((p) => buildPaymentView(p, members, memberships, payments, staff));
    const memberAttendance = attendance
      .filter((a) => a.member_id === member.id)
      .map((a) => buildAttendanceView(a, [summary], staff));

    return {
      member: summary,
      memberships: memberMemberships,
      payments: memberPayments,
      attendance: memberAttendance,
    };
  }

  async createMember(input: MemberInput): Promise<Member> {
    const { gym } = await this.requireContext();
    const sb = this.client();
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

    const { data, error } = await sb
      .from('members')
      .insert({
        gym_id: gym.id,
        member_code: 'AUTO',
        full_name: fullName,
        phone: phoneCheck.digits10,
        email: input.email?.trim() || null,
        date_of_birth: input.date_of_birth || null,
        joined_at: input.joined_at,
        notes: input.notes.trim(),
        status: input.status,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapPgError(error, 'Unable to create member.');
    }
    return normalizeMemberRow(data);
  }

  async updateMember(memberId: string, input: MemberInput): Promise<Member> {
    await this.requireContext();
    const sb = this.client();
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

    const { data, error } = await sb
      .from('members')
      .update({
        full_name: fullName,
        phone: phoneCheck.digits10,
        email: input.email?.trim() || null,
        date_of_birth: input.date_of_birth || null,
        joined_at: input.joined_at,
        notes: input.notes.trim(),
        status: input.status,
      })
      .eq('id', memberId)
      .select('*')
      .single();

    if (error || !data) {
      throw mapPgError(error, 'Unable to update member.');
    }
    return normalizeMemberRow(data);
  }

  async listPlans(): Promise<MembershipPlan[]> {
    await this.requireContext();
    const sb = this.client();
    const { data, error } = await sb
      .from('membership_plans')
      .select('*')
      .order('active', { ascending: false })
      .order('duration_days', { ascending: true });

    if (error) throw mapPgError(error, 'Unable to load plans.');
    return (data ?? []).map((r) => normalizePlanRow(r));
  }

  async createPlan(input: PlanInput): Promise<MembershipPlan> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can create plans.');
    }
    const sb = this.client();
    const price = assertIntegerPaise(input.price_paise, 'plan price');

    const { data, error } = await sb
      .from('membership_plans')
      .insert({
        gym_id: gym.id,
        name: input.name.trim(),
        duration_days: input.duration_days,
        price_paise: price,
        description: input.description.trim(),
        active: true,
      })
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to create plan.');
    return normalizePlanRow(data);
  }

  async togglePlanActive(planId: string): Promise<MembershipPlan> {
    const { user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can archive plans.');
    }
    const sb = this.client();
    const { data: existing, error: readErr } = await sb
      .from('membership_plans')
      .select('*')
      .eq('id', planId)
      .single();

    if (readErr || !existing) throw mapPgError(readErr, 'Plan not found.');

    const { data, error } = await sb
      .from('membership_plans')
      .update({ active: !existing.active })
      .eq('id', planId)
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to update plan.');
    return normalizePlanRow(data);
  }

  async assignOrRenewMembership(input: AssignMembershipInput): Promise<MemberMembership> {
    const { gym } = await this.requireContext();
    const sb = this.client();
    if (!isValidIsoDate(input.start_date)) {
      throw new ServiceError('VALIDATION', 'Enter a valid start date.');
    }

    const { data: planRow, error: planErr } = await sb
      .from('membership_plans')
      .select('*')
      .eq('id', input.plan_id)
      .single();

    if (planErr || !planRow) throw mapPgError(planErr, 'Selected plan not found.');
    const plan = normalizePlanRow(planRow);

    const endDate = calculateMembershipEndDate(input.start_date, plan.duration_days);
    const { data: msData, error: msErr } = await sb
      .from('member_memberships')
      .insert({
        gym_id: gym.id,
        member_id: input.member_id,
        plan_id: plan.id,
        plan_name_snapshot: plan.name,
        plan_price_paise: plan.price_paise,
        start_date: input.start_date,
        end_date: endDate,
        status: 'active',
      })
      .select('*')
      .single();

    if (msErr || !msData) throw mapPgError(msErr, 'Unable to assign membership.');
    const createdMembership = normalizeMembershipRow(msData);

    if (input.initial_payment && input.initial_payment.amount_paise > 0) {
      const amt = assertIntegerPaise(input.initial_payment.amount_paise, 'initial payment');
      const { error: payErr } = await sb.from('payments').insert({
        gym_id: gym.id,
        member_id: input.member_id,
        membership_id: createdMembership.id,
        receipt_number: 'AUTO',
        entry_type: 'payment',
        amount_paise: amt,
        payment_date: input.initial_payment.payment_date,
        method: input.initial_payment.method,
        reference: input.initial_payment.reference.trim(),
        notes: input.initial_payment.notes.trim() || `Payment against ${plan.name}`,
      });
      if (payErr) throw mapPgError(payErr, 'Membership assigned, but initial payment failed.');
    }

    return createdMembership;
  }

  async listPayments(filters?: {
    method?: PaymentMethod | 'all';
    search?: string;
  }): Promise<PaymentView[]> {
    const { members, memberships, payments, staff } = await this.fetchGymDataset();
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
      });
  }

  async recordPayment(input: RecordPaymentInput): Promise<PaymentView> {
    const { gym } = await this.requireContext();
    const sb = this.client();
    const amountPaise = assertIntegerPaise(input.amount_paise, 'payment amount');
    if (amountPaise <= 0) {
      throw new ServiceError('VALIDATION', 'Payment amount must be greater than ₹0.');
    }
    if (!isValidIsoDate(input.payment_date)) {
      throw new ServiceError('VALIDATION', 'Enter a valid payment date.');
    }

    const { data, error } = await sb
      .from('payments')
      .insert({
        gym_id: gym.id,
        member_id: input.member_id,
        membership_id: input.membership_id || null,
        receipt_number: 'AUTO',
        entry_type: 'payment',
        amount_paise: amountPaise,
        payment_date: input.payment_date,
        method: input.method,
        reference: input.reference.trim(),
        notes: input.notes.trim(),
      })
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to record payment.');
    const recorded = normalizePaymentRow(data);

    const { members, memberships, payments, staff } = await this.fetchGymDataset();
    return buildPaymentView(recorded, members, memberships, payments, staff);
  }

  async reversePayment(paymentId: string, reason: string): Promise<PaymentView> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can reverse payments.');
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 4) {
      throw new ServiceError(
        'VALIDATION',
        'Provide an audit reason (at least 4 characters) for reversing a payment.',
      );
    }

    const sb = this.client();
    const { data: origRow, error: origErr } = await sb
      .from('payments')
      .select('*')
      .eq('id', paymentId)
      .single();

    if (origErr || !origRow) throw mapPgError(origErr, 'Original payment not found.');
    const orig = normalizePaymentRow(origRow);

    const { data, error } = await sb
      .from('payments')
      .insert({
        gym_id: gym.id,
        member_id: orig.member_id,
        membership_id: orig.membership_id ?? null,
        receipt_number: `REV-${orig.receipt_number.replace(/^RCP-/, '')}`,
        entry_type: 'reversal',
        reverses_payment_id: orig.id,
        amount_paise: -orig.amount_paise,
        payment_date: getTodayIstIso(),
        method: orig.method,
        reference: `REV-${orig.receipt_number}`,
        notes: `Audit reversal: ${cleanReason}`,
      })
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to post reversal.');
    const reversal = normalizePaymentRow(data);

    const { members, memberships, payments, staff } = await this.fetchGymDataset();
    return buildPaymentView(reversal, members, memberships, payments, staff);
  }

  async listAttendance(dateIso?: string): Promise<AttendanceView[]> {
    const { members, memberships, payments, attendance, staff } = await this.fetchGymDataset();
    const todayIst = getTodayIstIso();
    const targetDate = dateIso ?? todayIst;
    const summaries = members.map((m) =>
      buildMemberSummary(m, memberships, payments, attendance, todayIst),
    );

    return attendance
      .filter((a) => !dateIso || a.checkin_date_ist === targetDate)
      .map((a) => buildAttendanceView(a, summaries, staff));
  }

  async checkInMember(memberId: string, note = ''): Promise<AttendanceView> {
    const { gym } = await this.requireContext();
    const sb = this.client();

    const { data, error } = await sb
      .from('attendance')
      .insert({
        gym_id: gym.id,
        member_id: memberId,
        note: note.trim(),
      })
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to mark attendance.');
    const inserted = normalizeAttendanceRow(data);

    const { members, memberships, payments, attendance, staff } = await this.fetchGymDataset();
    const member = members.find((m) => m.id === memberId);
    const todayIst = getTodayIstIso();
    const summary = member
      ? buildMemberSummary(member, memberships, payments, attendance, todayIst)
      : null;

    return buildAttendanceView(inserted, summary ? [summary] : [], staff);
  }

  async getReports(fromDate: string, toDate: string): Promise<ReportsSnapshot> {
    if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      throw new ServiceError('VALIDATION', 'Select valid From and To dates.');
    }
    if (fromDate > toDate) {
      throw new ServiceError('VALIDATION', 'From date cannot be later than To date.');
    }
    const { members, memberships, payments, attendance } = await this.fetchGymDataset();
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
    const { session, staff } = await this.fetchGymDataset();
    return {
      gym: { ...session.gym },
      staff,
    };
  }

  async updateGymSettings(patch: {
    name: string;
    city: string;
    phone: string;
    duplicate_checkin_rule: DuplicateCheckinRule;
  }): Promise<GymTenant> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can update gym settings.');
    }
    const phoneCheck = normalizeIndiaPhone(patch.phone);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }

    const sb = this.client();
    const { data, error } = await sb
      .from('gyms')
      .update({
        name: patch.name.trim(),
        city: patch.city.trim() || 'India',
        phone: phoneCheck.digits10,
        duplicate_checkin_rule: patch.duplicate_checkin_rule,
      })
      .eq('id', gym.id)
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to update gym settings.');
    return data as GymTenant;
  }
}
