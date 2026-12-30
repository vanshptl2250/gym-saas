import type { SupabaseClient } from '@supabase/supabase-js';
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
import { getRoleCapabilities } from '../lib/permissions';
import { normalizePhoneInput, sanitizeCountryCode } from '../lib/phone';
import { notifyGymMutation, type SyncMutationDetail } from '../lib/sync';
import type {
  Attendance,
  AttendanceView,
  CreateEnterpriseBranchInput,
  DashboardSummary,
  DuplicateCheckinRule,
  EnterpriseBranch,
  GymTenant,
  GymPlanLimits,
  Member,
  MemberMembership,
  MemberSummary,
  MembershipPlan,
  Payment,
  PaymentMethod,
  PaymentView,
  QrCheckinResult,
  QrGymInfo,
  QrTrialVisitorInput,
  QrTrialVisitorResult,
  SessionContext,
  StaffAssignableRole,
  TrialVisitor,
  UserProfile,
} from '../types/domain';
import type {
  AssignMembershipInput,
  GymDataService,
  MemberDetailResult,
  MemberInput,
  PlanInput,
  RecordPaymentInput,
  RemoteAttendancePatch,
  ReportsSnapshot,
  SchemaHealth,
  SignUpResult,
  WorkspaceSetupPrompt,
} from './gymService';
import {
  buildAllMemberSummaries,
  buildAllPaymentViews,
  buildAttendanceViewFromMaps,
  buildDashboardSummaryFromData,
  buildMembershipsWithFinancials,
  buildMemberSummary,
  buildPaymentView,
  buildReportsSnapshotFromData,
  ServiceError,
} from './projections';
import { createEphemeralAuthClient, getSupabaseClient } from './supabaseClient';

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
  if (code === 'PGRST204' && msg.includes('phone_country_code')) {
    return new ServiceError(
      'SCHEMA_MISSING',
      'Database phone column update required. Run supabase/migrations/006_phone_country_and_receptionist.sql in your Supabase SQL Editor.',
    );
  }
  if (code === '23505') {
    if (msg.includes('phone')) {
      return new ServiceError('CONFLICT', 'A member with this phone number already exists in your gym.');
    }
    if (msg.includes('reversal')) {
      return new ServiceError('CONFLICT', 'This payment receipt has already been reversed.');
    }
    return new ServiceError('CONFLICT', msg);
  }
  if (code === '23514' && msg.includes('phone')) {
    return new ServiceError(
      'VALIDATION',
      'Phone constraint requires running supabase/migrations/006_phone_country_and_receptionist.sql in Supabase SQL Editor.',
    );
  }
  if (code === '42501') {
    if (msg.toLowerCase().includes('permission denied for table')) {
      return new ServiceError(
        'SCHEMA_MISSING',
        'Database table permissions are missing for this operation. Run supabase/migrations/002_grant_authenticated_privileges.sql and 004_qr_attendance_and_member_lifecycle.sql in your Supabase SQL Editor.',
      );
    }
    return new ServiceError('FORBIDDEN', 'Permission denied by database Row Level Security policy.');
  }
  if (msg.toLowerCase().includes('already checked in')) {
    return new ServiceError('CONFLICT', msg.replace(/\btoday\b/i, 'on that date'));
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

function normalizeGymRow(row: Record<string, unknown>): GymTenant {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city ?? 'India'),
    phone: String(row.phone),
    phone_country_code: sanitizeCountryCode(
      typeof row.phone_country_code === 'string' ? row.phone_country_code : undefined,
    ),
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    duplicate_checkin_rule:
      (row.duplicate_checkin_rule as DuplicateCheckinRule) ?? 'block_same_day',
    logo_url:
      typeof row.logo_url === 'string' && row.logo_url.trim() ? row.logo_url.trim() : null,
    created_at: String(row.created_at),
  };
}

function normalizeMemberRow(row: Record<string, unknown>): Member {
  return {
    id: String(row.id),
    gym_id: String(row.gym_id),
    member_code: String(row.member_code),
    full_name: String(row.full_name),
    phone: String(row.phone),
    phone_country_code: sanitizeCountryCode(
      typeof row.phone_country_code === 'string' ? row.phone_country_code : undefined,
    ),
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
    recorded_by: row.recorded_by ? String(row.recorded_by) : null,
    note: String(row.note ?? ''),
  };
}

const DATASET_TTL_MS = 120_000;
const PLANS_TTL_MS = 300_000;
const LOCAL_ECHO_TTL_MS = 10_000;

interface GymDataset {
  session: SessionContext;
  members: Member[];
  memberships: MemberMembership[];
  payments: Payment[];
  attendance: Attendance[];
  staff: UserProfile[];
}

function sortPlans(plans: MembershipPlan[]): MembershipPlan[] {
  return [...plans].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.duration_days - b.duration_days;
  });
}

export class SupabaseGymService implements GymDataService {
  public readonly mode = 'supabase' as const;

  private cachedSession: SessionContext | null | undefined = undefined;
  private cachedSessionUserId: string | null = null;
  private sessionPromise: Promise<SessionContext | null> | null = null;
  private authListenerAttached = false;
  private schemaReadyCache = false;

  private cachedDataset: { gymId: string; fetchedAt: number; data: GymDataset } | null = null;
  private datasetPromise: Promise<GymDataset> | null = null;
  private cachedPlans: { gymId: string; fetchedAt: number; data: MembershipPlan[] } | null = null;
  private plansPromise: Promise<MembershipPlan[]> | null = null;
  private dataGeneration = 0;

  private cachedDerivedSummaries: {
    datasetRef: GymDataset;
    todayIst: string;
    list: MemberSummary[];
    byMemberId: Map<string, MemberSummary>;
    staffById: Map<string, UserProfile>;
  } | null = null;
  private recentLocalAttendanceOps = new Map<
    string,
    { action: 'upsert' | 'delete'; expiresAt: number }
  >();
  private syncedExpiredMemberIds = new Set<string>();

  private invalidateDataCaches(scope: 'dataset' | 'all' = 'dataset'): void {
    this.dataGeneration += 1;
    this.cachedDataset = null;
    this.datasetPromise = null;
    this.cachedDerivedSummaries = null;
    if (scope === 'all') {
      this.cachedPlans = null;
      this.plansPromise = null;
      this.syncedExpiredMemberIds.clear();
    }
  }

  public invalidateCaches(scope?: 'dataset' | 'all'): void {
    this.invalidateDataCaches(scope ?? 'dataset');
  }

  public getDatasetAgeMs(): number | null {
    if (!this.cachedDataset) return null;
    return Math.max(0, Date.now() - this.cachedDataset.fetchedAt);
  }

  private getDerivedSummaries(dataset: GymDataset, todayIst: string) {
    if (
      this.cachedDerivedSummaries &&
      this.cachedDerivedSummaries.datasetRef === dataset &&
      this.cachedDerivedSummaries.todayIst === todayIst
    ) {
      return this.cachedDerivedSummaries;
    }
    const { list, byMemberId } = buildAllMemberSummaries(
      dataset.members,
      dataset.memberships,
      dataset.payments,
      dataset.attendance,
      todayIst,
    );
    const staffById = new Map<string, UserProfile>();
    for (const s of dataset.staff) {
      staffById.set(s.auth_user_id, s);
    }
    this.cachedDerivedSummaries = {
      datasetRef: dataset,
      todayIst,
      list,
      byMemberId,
      staffById,
    };
    return this.cachedDerivedSummaries;
  }

  private markLocalAttendanceOp(attendanceId: string, action: 'upsert' | 'delete'): void {
    const now = Date.now();
    for (const [id, entry] of this.recentLocalAttendanceOps.entries()) {
      if (entry.expiresAt <= now) {
        this.recentLocalAttendanceOps.delete(id);
      }
    }
    this.recentLocalAttendanceOps.set(attendanceId, {
      action,
      expiresAt: now + LOCAL_ECHO_TTL_MS,
    });
  }

  private consumeLocalAttendanceOp(attendanceId: string, action: 'upsert' | 'delete'): boolean {
    const entry = this.recentLocalAttendanceOps.get(attendanceId);
    if (!entry) return false;
    if (entry.expiresAt <= Date.now()) {
      this.recentLocalAttendanceOps.delete(attendanceId);
      return false;
    }
    if (entry.action === action) {
      this.recentLocalAttendanceOps.delete(attendanceId);
      return true;
    }
    return false;
  }

  public applyRemoteAttendancePatch(gymId: string, patch: RemoteAttendancePatch): boolean {
    if (!this.cachedDataset || this.cachedDataset.gymId !== gymId) {
      return false;
    }
    const prev = this.cachedDataset.data;
    if (patch.action === 'upsert' && patch.record) {
      const rec = patch.record;
      const memberKnown = prev.members.some((m) => m.id === rec.member_id);
      if (!memberKnown) {
        return false;
      }
      const nextAttendance = [rec, ...prev.attendance.filter((a) => a.id !== rec.id)].sort(
        (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
      );
      this.dataGeneration += 1;
      this.cachedDerivedSummaries = null;
      this.cachedDataset = {
        ...this.cachedDataset,
        data: {
          ...prev,
          attendance: nextAttendance,
        },
      };
      return true;
    }
    if (patch.action === 'delete' && patch.attendanceId) {
      const nextAttendance = prev.attendance.filter((a) => a.id !== patch.attendanceId);
      this.dataGeneration += 1;
      this.cachedDerivedSummaries = null;
      this.cachedDataset = {
        ...this.cachedDataset,
        data: {
          ...prev,
          attendance: nextAttendance,
        },
      };
      return true;
    }
    return false;
  }

  private commitCacheMutation(
    gymId: string,
    updater?: (current: GymDataset) => GymDataset,
    syncDetail?: SyncMutationDetail,
  ): GymDataset | null {
    this.dataGeneration += 1;
    this.datasetPromise = null;
    this.cachedDerivedSummaries = null;
    let nextData: GymDataset | null = null;
    if (updater && this.cachedDataset && this.cachedDataset.gymId === gymId) {
      nextData = updater(this.cachedDataset.data);
      this.cachedDataset = {
        gymId,
        fetchedAt: Date.now(),
        data: nextData,
      };
    } else {
      this.cachedDataset = null;
    }
    notifyGymMutation(gymId, syncDetail);
    return nextData;
  }

  public subscribeRealtime(
    gymId: string,
    onRemoteChange: (event?: RemoteAttendancePatch) => void,
  ): () => void {
    const sb = getSupabaseClient();
    if (!sb || !gymId) return () => {};
    const channel = sb
      .channel(`gym-attendance-${gymId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendance',
          filter: `gym_id=eq.${gymId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const raw = payload.new as Record<string, unknown> | undefined;
            if (!raw?.id) {
              onRemoteChange();
              return;
            }
            const record = normalizeAttendanceRow(raw);
            if (this.consumeLocalAttendanceOp(record.id, 'upsert')) {
              return;
            }
            onRemoteChange({ action: 'upsert', record });
            return;
          }
          if (payload.eventType === 'DELETE') {
            const rawOld = payload.old as Record<string, unknown> | undefined;
            const attendanceId = rawOld?.id ? String(rawOld.id) : undefined;
            if (attendanceId && this.consumeLocalAttendanceOp(attendanceId, 'delete')) {
              return;
            }
            onRemoteChange({ action: 'delete', attendanceId });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payments', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'membership_plans', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_memberships', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_profiles', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trial_visitors', filter: `gym_id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'saas_plans' },
        () => onRemoteChange(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gyms', filter: `id=eq.${gymId}` },
        () => onRemoteChange(),
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }

  public subscribeAccessRealtime(
    gymId: string,
    authUserId: string,
    onAccessChange: () => void,
  ): () => void {
    const sb = getSupabaseClient();
    if (!sb || !gymId || !authUserId) return () => {};
    const channel = sb
      .channel(`gym-access-${gymId}-${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'gyms',
          filter: `id=eq.${gymId}`,
        },
        () => onAccessChange(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_profiles',
          filter: `auth_user_id=eq.${authUserId}`,
        },
        () => onAccessChange(),
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  }

  private invalidateAll(): void {
    this.cachedSession = undefined;
    this.cachedSessionUserId = null;
    this.sessionPromise = null;
    this.recentLocalAttendanceOps.clear();
    this.invalidateDataCaches('all');
  }

  private attachAuthListener(sb: SupabaseClient): void {
    if (this.authListenerAttached) return;
    this.authListenerAttached = true;
    sb.auth.onAuthStateChange((event, authSession) => {
      const nextUid = authSession?.user?.id ?? null;
      if (event === 'SIGNED_OUT' || nextUid !== this.cachedSessionUserId) {
        this.invalidateAll();
      }
    });
  }

  private client(): SupabaseClient {
    const sb = getSupabaseClient();
    if (!sb) {
      throw new ServiceError(
        'VALIDATION',
        'Workspace service is not configured yet. Please contact your administrator.',
      );
    }
    return sb;
  }

  async getSchemaStatus(): Promise<SchemaHealth> {
    if (this.schemaReadyCache) {
      return { ready: true };
    }
    const sb = getSupabaseClient();
    if (!sb) {
      return {
        ready: false,
        reason:
          'Database connection environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY) are missing. Add them to .env / Vercel Environment Variables and redeploy.',
      };
    }
    const { data: sessionData } = await sb.auth.getSession();
    const authUser = sessionData.session?.user ?? null;

    if (authUser) {
      const { error: profErr } = await sb
        .from('user_profiles')
        .select('auth_user_id')
        .eq('auth_user_id', authUser.id)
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
      this.schemaReadyCache = true;
      return { ready: true };
    }

    // Anonymous-safe schema probe (uses public RPC instead of protected `gyms` table
    // so auth pages never log HTTP 401 console errors).
    const { error } = await sb.rpc('get_public_saas_catalog');
    if (error) {
      if (error.code === 'PGRST205') {
        return {
          ready: false,
          reason:
            'Database schema is not created yet. Run supabase/migrations/001_initial_schema.sql in your Supabase SQL Editor.',
        };
      }
      if (error.code === 'PGRST202' || error.code === '42501') {
        this.schemaReadyCache = true;
        return { ready: true };
      }
      return { ready: false, reason: error.message };
    }
    this.schemaReadyCache = true;
    return { ready: true };
  }

  async getSession(): Promise<SessionContext | null> {
    const sb = getSupabaseClient();
    if (!sb) {
      this.invalidateAll();
      this.cachedSession = null;
      return null;
    }
    this.attachAuthListener(sb);
    const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
    const authUser = sessionData.session?.user ?? null;
    if (sessionErr || !authUser) {
      this.invalidateAll();
      this.cachedSession = null;
      return null;
    }

    if (this.cachedSession !== undefined && this.cachedSessionUserId === authUser.id) {
      return this.cachedSession;
    }
    if (this.sessionPromise) {
      return this.sessionPromise;
    }

    this.sessionPromise = (async () => {
      try {
        const { data: profileRow, error: profErr } = await sb
          .from('user_profiles')
          .select('*, gym:gyms(*)')
          .eq('auth_user_id', authUser.id)
          .maybeSingle();

        if (profErr) {
          throw mapPgError(profErr, 'Unable to verify staff profile.');
        }
        if (!profileRow || !profileRow.active) {
          this.cachedSession = null;
          this.cachedSessionUserId = authUser.id;
          return null;
        }

        const rawRow = { ...(profileRow as Record<string, unknown>) };
        const rawGymRecord =
          rawRow.gym && !Array.isArray(rawRow.gym)
            ? (rawRow.gym as Record<string, unknown>)
            : null;
        const embeddedGym = rawGymRecord ? normalizeGymRow(rawGymRecord) : null;
        delete rawRow.gym;

        let gymRowForStatus: Record<string, unknown> | null = rawGymRecord;
        let gym = embeddedGym;
        if (!gym) {
          const { data: gymData, error: gymErr } = await sb
            .from('gyms')
            .select('*')
            .eq('id', String(rawRow.gym_id))
            .single();

          if (gymErr || !gymData) {
            throw mapPgError(gymErr, 'Unable to load gym tenant.');
          }
          gymRowForStatus = gymData as Record<string, unknown>;
          gym = normalizeGymRow(gymRowForStatus);
        }

        const acctStatus = String(gymRowForStatus?.account_status ?? 'active');
        const subStatus = String(gymRowForStatus?.subscription_status ?? '');
        const trialEndsRaw =
          typeof gymRowForStatus?.trial_ends_at === 'string' ? gymRowForStatus.trial_ends_at : null;
        const trialExpired =
          subStatus === 'trialing' &&
          Boolean(trialEndsRaw) &&
          Number.isFinite(Date.parse(trialEndsRaw as string)) &&
          Date.parse(trialEndsRaw as string) <= Date.now();

        if (acctStatus === 'suspended' || trialExpired) {
          this.cachedSession = null;
          this.cachedSessionUserId = authUser.id;
          return null;
        }

        const ctx: SessionContext = {
          mode: 'supabase',
          user: rawRow as unknown as UserProfile,
          gym,
        };
        this.cachedSession = ctx;
        this.cachedSessionUserId = authUser.id;
        this.schemaReadyCache = true;
        return ctx;
      } finally {
        this.sessionPromise = null;
      }
    })();

    return this.sessionPromise;
  }

  async getGymPlanLimits(): Promise<GymPlanLimits | null> {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data: sessionData } = await sb.auth.getSession();
    if (!sessionData.session?.user) return null;
    const { data, error } = await sb.rpc('get_my_gym_plan_limits');
    if (error || !data) return null;
    const raw = data as Record<string, unknown>;
    return {
      plan_id: raw.plan_id ? String(raw.plan_id) : null,
      plan_slug: raw.plan_slug ? String(raw.plan_slug) : null,
      plan_name: String(raw.plan_name ?? 'Standard'),
      max_members:
        raw.max_members === null || raw.max_members === undefined ? null : Number(raw.max_members),
      current_members: Number(raw.current_members ?? 0),
      max_trainers:
        raw.max_trainers === null || raw.max_trainers === undefined ? null : Number(raw.max_trainers),
      current_trainers: Number(raw.current_trainers ?? 0),
      max_branches: Number(raw.max_branches ?? 1),
      current_branches:
        raw.current_branches === null || raw.current_branches === undefined
          ? undefined
          : Number(raw.current_branches),
      subscription_status: raw.subscription_status ? String(raw.subscription_status) : null,
      trial_ends_at: raw.trial_ends_at ? String(raw.trial_ends_at) : null,
      qr_attendance_enabled:
        typeof raw.qr_attendance_enabled === 'boolean' ? raw.qr_attendance_enabled : undefined,
      custom_logo_enabled:
        typeof raw.custom_logo_enabled === 'boolean' ? raw.custom_logo_enabled : undefined,
      whatsapp_broadcast_enabled:
        typeof raw.whatsapp_broadcast_enabled === 'boolean'
          ? raw.whatsapp_broadcast_enabled
          : undefined,
      reports_enabled:
        typeof raw.reports_enabled === 'boolean' ? raw.reports_enabled : undefined,
      excel_import_enabled:
        typeof raw.excel_import_enabled === 'boolean' ? raw.excel_import_enabled : undefined,
      branches_enabled:
        typeof raw.branches_enabled === 'boolean' ? raw.branches_enabled : undefined,
      is_child_branch:
        typeof raw.is_child_branch === 'boolean' ? raw.is_child_branch : undefined,
    };
  }

  async getMyGymAccessStatus(): Promise<'active' | 'suspended' | 'trial_expired' | 'user_disabled' | 'none'> {
    const sb = getSupabaseClient();
    if (!sb) return 'none';
    const { data: sessionData } = await sb.auth.getSession();
    if (!sessionData.session?.user) return 'none';
    const { data, error } = await sb.rpc('get_my_gym_access_status');
    if (error || !data) return 'active';
    const val = String(data);
    if (val === 'suspended' || val === 'trial_expired' || val === 'user_disabled' || val === 'none') {
      return val;
    }
    return 'active';
  }

  async getPendingWorkspaceSetup(): Promise<WorkspaceSetupPrompt | null> {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data: sessionData } = await sb.auth.getSession();
    const authUser = sessionData.session?.user ?? null;
    if (!authUser) return null;

    if (this.cachedSession && this.cachedSessionUserId === authUser.id) {
      return null;
    }

    const { data: profile, error } = await sb
      .from('user_profiles')
      .select('auth_user_id, active')
      .eq('auth_user_id', authUser.id)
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

    const metaName =
      (authUser.user_metadata?.full_name as string | undefined) ??
      (authUser.user_metadata?.name as string | undefined) ??
      '';
    return {
      email: authUser.email ?? '',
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

  private requireCapability(allowed: boolean, message: string): void {
    if (!allowed) {
      throw new ServiceError('FORBIDDEN', message);
    }
  }

  async signInWithCredentials(email: string, password: string): Promise<SessionContext> {
    const sb = this.client();
    const cleanEmail = email.trim().toLowerCase();
    this.invalidateAll();
    const { data, error } = await sb.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (!error && data.user) {
      const session = await this.getSession();
      if (session) {
        return session;
      }
      // If the primary auth email has no active gym profile (e.g. previously removed staff),
      // resolve via the rate-limited server Edge Function instead of exposing an anon RPC.
      let resolvedEmail: string | null = null;
      try {
        const res = await sb.functions.invoke('resolve-staff-login', {
          body: { email: cleanEmail, password },
        });
        const val = (res.data as { authEmail?: unknown } | null)?.authEmail;
        resolvedEmail = typeof val === 'string' && val ? val : null;
      } catch {
        resolvedEmail = null;
      }
      if (resolvedEmail && resolvedEmail !== cleanEmail) {
        await sb.auth.signOut().catch(() => {});
        this.invalidateAll();
        const retry = await sb.auth.signInWithPassword({
          email: resolvedEmail,
          password,
        });
        if (!retry.error && retry.data.user) {
          const retrySession = await this.getSession();
          if (retrySession) {
            return retrySession;
          }
        }
      }
      await sb.auth.signOut().catch(() => {});
      this.invalidateAll();
      throw new ServiceError(
        'NOT_FOUND',
        'Signed in, but this user does not have a gym workspace yet.',
      );
    }

    // Primary email failed (e.g. same email exists in another gym with a different password).
    // Resolve via the rate-limited server Edge Function before failing.
    let resolvedEmail: string | null = null;
    let rateLimitMessage: string | null = null;
    try {
      const res = await sb.functions.invoke('resolve-staff-login', {
        body: { email: cleanEmail, password },
      });
      if (res.error) {
        const errCtx = (res.error as { context?: Response }).context;
        if (errCtx && errCtx.status === 429) {
          const payload = (await errCtx.json().catch(() => null)) as { error?: string } | null;
          rateLimitMessage =
            payload?.error || 'Too many failed login attempts. Please wait 15 minutes and try again.';
        }
      } else {
        const val = (res.data as { authEmail?: unknown } | null)?.authEmail;
        resolvedEmail = typeof val === 'string' && val ? val : null;
      }
    } catch {
      resolvedEmail = null;
    }

    if (rateLimitMessage) {
      throw new ServiceError('UNAUTHORIZED', rateLimitMessage);
    }

    if (resolvedEmail && resolvedEmail !== cleanEmail) {
      const retry = await sb.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });
      if (!retry.error && retry.data.user) {
        const retrySession = await this.getSession();
        if (retrySession) {
          return retrySession;
        }
        await sb.auth.signOut().catch(() => {});
        this.invalidateAll();
        throw new ServiceError(
          'NOT_FOUND',
          'Signed in, but this user does not have a gym workspace yet.',
        );
      }
    }

    throw new ServiceError('UNAUTHORIZED', error?.message ?? 'Invalid email or password.');
  }

  async signInWithGoogle(redirectTo?: string): Promise<void> {
    const sb = this.client();
    this.invalidateAll();
    const targetRedirect =
      redirectTo ??
      (typeof window !== 'undefined' ? `${window.location.origin}/desk` : undefined);
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        ...(targetRedirect ? { redirectTo: targetRedirect } : {}),
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      const msg = error.message || '';
      if (/provider is not enabled|unsupported provider/i.test(msg)) {
        throw new ServiceError(
          'UNAUTHORIZED',
          'Google sign-in is not enabled yet. Enable the Google provider in Supabase Authentication settings.',
        );
      }
      throw new ServiceError('UNAUTHORIZED', msg || 'Unable to start Google sign-in.');
    }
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
    this.invalidateAll();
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
    phone_country_code?: string;
    owner_name: string;
    plan_slug?: string;
  }): Promise<SessionContext> {
    const sb = this.client();
    if (input.gym_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter gym name (at least 2 characters).');
    }
    if (input.owner_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter owner full name (at least 2 characters).');
    }
    const phoneCheck = normalizePhoneInput(input.phone, input.phone_country_code);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }

    let { error } = await sb.rpc('create_gym_workspace', {
      p_gym_name: input.gym_name.trim(),
      p_city: input.city.trim() || 'India',
      p_phone: phoneCheck.digits10,
      p_owner_name: input.owner_name.trim(),
      p_seed_starter_plans: false,
      p_phone_country_code: phoneCheck.countryCode,
      p_plan_slug: input.plan_slug?.trim() || null,
    });
    if (error && error.code === 'PGRST202') {
      const legacyRes = await sb.rpc('create_gym_workspace', {
        p_gym_name: input.gym_name.trim(),
        p_city: input.city.trim() || 'India',
        p_phone: phoneCheck.digits10,
        p_owner_name: input.owner_name.trim(),
        p_seed_starter_plans: false,
      });
      error = legacyRes.error;
    }
    if (error) {
      throw mapPgError(error, 'Unable to create gym workspace.');
    }

    this.invalidateAll();
    const session = await this.getSession();
    if (!session) {
      throw new ServiceError('UNAUTHORIZED', 'Workspace created, please sign in again.');
    }
    return session;
  }

  async signOut(): Promise<void> {
    const sb = this.client();
    this.invalidateAll();
    this.cachedSession = null;
    await sb.auth.signOut();
  }

  private async fetchGymDataset(force = false): Promise<GymDataset> {
    const session = await this.requireContext();
    const now = Date.now();
    if (
      !force &&
      this.cachedDataset &&
      this.cachedDataset.gymId === session.gym.id &&
      now - this.cachedDataset.fetchedAt < DATASET_TTL_MS
    ) {
      return { ...this.cachedDataset.data, session };
    }

    if (!force && this.datasetPromise) {
      return this.datasetPromise;
    }

    const sb = this.client();
    const capturedGen = this.dataGeneration;
    const includePayments = getRoleCapabilities(session.user.role).viewFinancials;

    this.datasetPromise = (async () => {
      try {
        const [membersRes, membershipsRes, paymentsRes, attendanceRes, staffRes] = await Promise.all([
          sb
            .from('members')
            .select(
              'id,gym_id,member_code,full_name,phone,phone_country_code,email,date_of_birth,joined_at,notes,status,created_at,updated_at',
            )
            .order('created_at', { ascending: false }),
          sb
            .from('member_memberships')
            .select(
              'id,gym_id,member_id,plan_id,plan_name_snapshot,plan_price_paise,start_date,end_date,status,created_at',
            )
            .order('start_date', { ascending: false }),
          includePayments
            ? sb
                .from('payments')
                .select(
                  'id,gym_id,member_id,membership_id,receipt_number,entry_type,reverses_payment_id,amount_paise,payment_date,method,reference,notes,is_gateway_verified,recorded_by,created_at',
                )
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [], error: null }),
          sb
            .from('attendance')
            .select('id,gym_id,member_id,checked_in_at,checkin_date_ist,recorded_by,note')
            .order('checked_in_at', { ascending: false }),
          sb.from('user_profiles').select('auth_user_id,gym_id,full_name,email,role,active'),
        ]);

        if (membersRes.error) throw mapPgError(membersRes.error, 'Unable to load members.');
        if (membershipsRes.error) throw mapPgError(membershipsRes.error, 'Unable to load memberships.');
        if (paymentsRes.error) throw mapPgError(paymentsRes.error, 'Unable to load payments.');
        if (attendanceRes.error) throw mapPgError(attendanceRes.error, 'Unable to load attendance.');
        if (staffRes.error) throw mapPgError(staffRes.error, 'Unable to load staff.');

        const rawMembers = (membersRes.data ?? []).map((r) => normalizeMemberRow(r));
        const membershipsList = (membershipsRes.data ?? []).map((r) => normalizeMembershipRow(r));
        const paymentsList = (paymentsRes.data ?? []).map((r) => normalizePaymentRow(r));
        const attendanceList = (attendanceRes.data ?? []).map((r) => normalizeAttendanceRow(r));
        const staffList = (staffRes.data ?? []) as UserProfile[];
        const todayIst = getTodayIstIso();

        const preSummaries = buildAllMemberSummaries(
          rawMembers,
          membershipsList,
          paymentsList,
          attendanceList,
          todayIst,
        );

        const expiredActiveIds: string[] = [];
        const syncedMembers = rawMembers.map((m) => {
          const summary = preSummaries.byMemberId.get(m.id);
          if (m.status === 'active' && summary?.validity === 'expired') {
            if (!this.syncedExpiredMemberIds.has(m.id)) {
              this.syncedExpiredMemberIds.add(m.id);
              expiredActiveIds.push(m.id);
            }
            return { ...m, status: 'inactive' as const };
          }
          return m;
        });

        if (expiredActiveIds.length > 0 && getRoleCapabilities(session.user.role).manageMembers) {
          void sb
            .from('members')
            .update({ status: 'inactive' })
            .in('id', expiredActiveIds)
            .then(
              () => {},
              () => {},
            );
        }

        const dataset: GymDataset = {
          session,
          members: syncedMembers,
          memberships: membershipsList,
          payments: paymentsList,
          attendance: attendanceList,
          staff: staffList,
        };
        if (this.dataGeneration === capturedGen) {
          this.cachedDataset = {
            gymId: session.gym.id,
            fetchedAt: Date.now(),
            data: dataset,
          };
          const staffById = new Map<string, UserProfile>();
          for (const s of staffList) staffById.set(s.auth_user_id, s);
          const nextByMemberId = new Map<string, MemberSummary>();
          const nextList = preSummaries.list.map((s) => {
            const finalItem =
              s.status === 'active' && s.validity === 'expired'
                ? { ...s, status: 'inactive' as const }
                : s;
            nextByMemberId.set(finalItem.id, finalItem);
            return finalItem;
          });
          this.cachedDerivedSummaries = {
            datasetRef: dataset,
            todayIst,
            list: nextList,
            byMemberId: nextByMemberId,
            staffById,
          };
        }
        return dataset;
      } finally {
        this.datasetPromise = null;
      }
    })();

    return this.datasetPromise;
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const dataset = await this.fetchGymDataset();
    const todayIst = getTodayIstIso();
    const derived = this.getDerivedSummaries(dataset, todayIst);
    return buildDashboardSummaryFromData(
      dataset.members,
      dataset.memberships,
      dataset.payments,
      dataset.attendance,
      dataset.staff,
      todayIst,
      {
        summaries: derived.list,
        summaryByMemberId: derived.byMemberId,
        staffById: derived.staffById,
      },
    );
  }

  async listMembers(filters?: {
    search?: string;
    validity?: string;
    duesOnly?: boolean;
  }): Promise<MemberSummary[]> {
    const dataset = await this.fetchGymDataset();
    const derived = this.getDerivedSummaries(dataset, getTodayIstIso());
    const query = (filters?.search ?? '').trim().toLowerCase();
    const validityFilter = filters?.validity ?? 'all';
    const duesOnly = filters?.duesOnly ?? false;

    if (!query && validityFilter === 'all' && !duesOnly) {
      return derived.list;
    }

    return derived.list.filter((m) => {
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
    const dataset = await this.fetchGymDataset();
    const { members, memberships, payments, attendance, staff } = dataset;
    const todayIst = getTodayIstIso();
    const derived = this.getDerivedSummaries(dataset, todayIst);
    const summary = derived.byMemberId.get(memberId);
    if (!summary) {
      throw new ServiceError('NOT_FOUND', 'Member record not found.');
    }

    const memberMemberships = buildMembershipsWithFinancials(
      summary.id,
      memberships,
      payments,
      todayIst,
    );
    const memberPayments = payments
      .filter((p) => p.member_id === summary.id)
      .map((p) => buildPaymentView(p, members, memberships, payments, staff));
    const memberAttendance = attendance
      .filter((a) => a.member_id === summary.id)
      .map((a) => buildAttendanceViewFromMaps(a, derived.byMemberId, derived.staffById));

    return {
      member: summary,
      memberships: memberMemberships,
      payments: memberPayments,
      attendance: memberAttendance,
    };
  }

  async createMember(input: MemberInput): Promise<Member> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageMembers,
      'Your role does not have permission to register members.',
    );
    const sb = this.client();
    const fullName = input.full_name.trim();
    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter member full name (at least 2 characters).');
    }
    const phoneCheck = normalizePhoneInput(input.phone, input.phone_country_code);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    if (!isValidIsoDate(input.joined_at)) {
      throw new ServiceError('VALIDATION', 'Enter a valid joining date.');
    }

    const basePayload = {
      gym_id: gym.id,
      member_code: 'AUTO',
      full_name: fullName,
      phone: phoneCheck.digits10,
      email: input.email?.trim() || null,
      date_of_birth: input.date_of_birth || null,
      joined_at: input.joined_at,
      notes: input.notes.trim(),
      status: 'inactive' as const,
    };

    let { data, error } = await sb
      .from('members')
      .insert({ ...basePayload, phone_country_code: phoneCheck.countryCode })
      .select('*')
      .single();

    if (
      error?.code === 'PGRST204' &&
      error.message?.includes('phone_country_code') &&
      phoneCheck.countryCode === '+91'
    ) {
      const legacy = await sb.from('members').insert(basePayload).select('*').single();
      data = legacy.data;
      error = legacy.error;
    }

    if (error || !data) {
      throw mapPgError(error, 'Unable to create member.');
    }
    const created = normalizeMemberRow(data);
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      members: [created, ...prev.members],
    }));
    return created;
  }

  async updateMember(memberId: string, input: MemberInput): Promise<Member> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageMembers,
      'Your role does not have permission to edit member details.',
    );
    const sb = this.client();
    const fullName = input.full_name.trim();
    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter member full name (at least 2 characters).');
    }
    const phoneCheck = normalizePhoneInput(input.phone, input.phone_country_code);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    if (!isValidIsoDate(input.joined_at)) {
      throw new ServiceError('VALIDATION', 'Enter a valid joining date.');
    }

    const baseUpdate = {
      full_name: fullName,
      phone: phoneCheck.digits10,
      email: input.email?.trim() || null,
      date_of_birth: input.date_of_birth || null,
      joined_at: input.joined_at,
      notes: input.notes.trim(),
    };

    let { data, error } = await sb
      .from('members')
      .update({ ...baseUpdate, phone_country_code: phoneCheck.countryCode })
      .eq('id', memberId)
      .select('*')
      .single();

    if (
      error?.code === 'PGRST204' &&
      error.message?.includes('phone_country_code') &&
      phoneCheck.countryCode === '+91'
    ) {
      const legacy = await sb
        .from('members')
        .update(baseUpdate)
        .eq('id', memberId)
        .select('*')
        .single();
      data = legacy.data;
      error = legacy.error;
    }

    if (error || !data) {
      throw mapPgError(error, 'Unable to update member.');
    }
    const updated = normalizeMemberRow(data);
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === memberId ? updated : m)),
    }));
    return updated;
  }

  async listPlans(): Promise<MembershipPlan[]> {
    const { gym } = await this.requireContext();
    const now = Date.now();
    if (
      this.cachedPlans &&
      this.cachedPlans.gymId === gym.id &&
      now - this.cachedPlans.fetchedAt < PLANS_TTL_MS
    ) {
      return this.cachedPlans.data;
    }
    if (this.plansPromise) {
      return this.plansPromise;
    }

    const sb = this.client();
    this.plansPromise = (async () => {
      try {
        const { data, error } = await sb
          .from('membership_plans')
          .select('*')
          .order('active', { ascending: false })
          .order('duration_days', { ascending: true });

        if (error) throw mapPgError(error, 'Unable to load plans.');
        const plans = (data ?? []).map((r) => normalizePlanRow(r));
        this.cachedPlans = { gymId: gym.id, fetchedAt: Date.now(), data: plans };
        return plans;
      } finally {
        this.plansPromise = null;
      }
    })();

    return this.plansPromise;
  }

  async createPlan(input: PlanInput): Promise<MembershipPlan> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).managePlans,
      'Only a Gym Owner or Manager can create plans.',
    );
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
    const created = normalizePlanRow(data);
    if (this.cachedPlans && this.cachedPlans.gymId === gym.id) {
      this.cachedPlans = {
        gymId: gym.id,
        fetchedAt: Date.now(),
        data: sortPlans([...this.cachedPlans.data, created]),
      };
    }
    return created;
  }

  async updatePlan(
    planId: string,
    input: PlanInput & { active: boolean },
  ): Promise<MembershipPlan> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).managePlans,
      'Only a Gym Owner or Manager can edit plans.',
    );
    const sb = this.client();
    const price = assertIntegerPaise(input.price_paise, 'plan price');

    const { data, error } = await sb
      .from('membership_plans')
      .update({
        name: input.name.trim(),
        duration_days: input.duration_days,
        price_paise: price,
        description: input.description.trim(),
        active: input.active,
      })
      .eq('id', planId)
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to update plan.');
    const updated = normalizePlanRow(data);
    if (this.cachedPlans && this.cachedPlans.gymId === gym.id) {
      this.cachedPlans = {
        gymId: gym.id,
        fetchedAt: Date.now(),
        data: sortPlans(this.cachedPlans.data.map((p) => (p.id === updated.id ? updated : p))),
      };
    }
    return updated;
  }

  async togglePlanActive(planId: string): Promise<MembershipPlan> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).managePlans,
      'Only a Gym Owner or Manager can archive plans.',
    );
    const sb = this.client();
    const cachedPlan =
      this.cachedPlans?.gymId === gym.id
        ? this.cachedPlans.data.find((p) => p.id === planId)
        : undefined;

    let currentActive = cachedPlan?.active;
    if (currentActive === undefined) {
      const { data: existing, error: readErr } = await sb
        .from('membership_plans')
        .select('active')
        .eq('id', planId)
        .single();
      if (readErr || !existing) throw mapPgError(readErr, 'Plan not found.');
      currentActive = Boolean(existing.active);
    }

    const { data, error } = await sb
      .from('membership_plans')
      .update({ active: !currentActive })
      .eq('id', planId)
      .select('*')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to update plan.');
    const updated = normalizePlanRow(data);
    if (this.cachedPlans && this.cachedPlans.gymId === gym.id) {
      this.cachedPlans = {
        gymId: gym.id,
        fetchedAt: Date.now(),
        data: sortPlans(this.cachedPlans.data.map((p) => (p.id === planId ? updated : p))),
      };
    }
    return updated;
  }

  async assignOrRenewMembership(input: AssignMembershipInput): Promise<MemberMembership> {
    const { gym, user } = await this.requireContext();
    const caps = getRoleCapabilities(user.role);
    this.requireCapability(
      caps.assignPlans,
      'Your role does not have permission to assign membership plans to members.',
    );
    if (input.initial_payment && input.initial_payment.amount_paise > 0) {
      this.requireCapability(
        caps.recordPayments,
        'Only a Gym Owner or Manager can record initial payments.',
      );
    }
    const sb = this.client();
    if (!isValidIsoDate(input.start_date)) {
      throw new ServiceError('VALIDATION', 'Enter a valid start date.');
    }

    const plans = await this.listPlans();
    const cachedPlan = plans.find((p) => p.id === input.plan_id);
    let plan = cachedPlan;
    if (!plan) {
      const { data: planRow, error: planErr } = await sb
        .from('membership_plans')
        .select('*')
        .eq('id', input.plan_id)
        .single();

      if (planErr || !planRow) throw mapPgError(planErr, 'Selected plan not found.');
      plan = normalizePlanRow(planRow);
    }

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

    const todayIst = getTodayIstIso();
    const shouldActivate = endDate >= todayIst;
    if (shouldActivate) {
      await sb.from('members').update({ status: 'active' }).eq('id', input.member_id);
    }

    let initialPaymentRow: Payment | null = null;
    if (input.initial_payment && input.initial_payment.amount_paise > 0) {
      const amt = assertIntegerPaise(input.initial_payment.amount_paise, 'initial payment');
      const { data: payData, error: payErr } = await sb
        .from('payments')
        .insert({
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
        })
        .select('*')
        .single();
      if (payErr) throw mapPgError(payErr, 'Membership assigned, but initial payment failed.');
      if (payData) {
        initialPaymentRow = normalizePaymentRow(payData);
      }
    }

    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      members: shouldActivate
        ? prev.members.map((m) => (m.id === input.member_id ? { ...m, status: 'active' as const } : m))
        : prev.members,
      memberships: [createdMembership, ...prev.memberships].sort((a, b) =>
        b.start_date.localeCompare(a.start_date),
      ),
      payments: initialPaymentRow ? [initialPaymentRow, ...prev.payments] : prev.payments,
    }));

    return createdMembership;
  }

  async listPayments(filters?: {
    method?: PaymentMethod | 'all';
    search?: string;
  }): Promise<PaymentView[]> {
    const { session, members, memberships, payments, staff } = await this.fetchGymDataset();
    this.requireCapability(
      getRoleCapabilities(session.user.role).viewFinancials,
      'Financial records are restricted to Gym Owner and Manager roles.',
    );
    const methodFilter = filters?.method ?? 'all';
    const query = (filters?.search ?? '').trim().toLowerCase();

    const viewList = buildAllPaymentViews(payments, members, memberships, staff);
    return viewList.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (query) {
        const hay = `${p.receipt_number} ${p.member_name} ${p.member_code} ${p.reference} ${p.notes}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  async recordPayment(input: RecordPaymentInput): Promise<PaymentView> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).recordPayments,
      'Only a Gym Owner or Manager can record payments.',
    );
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

    const updatedDataset = this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      payments: [recorded, ...prev.payments],
    }));
    const dataset = updatedDataset ?? (await this.fetchGymDataset(true));
    return buildPaymentView(recorded, dataset.members, dataset.memberships, dataset.payments, dataset.staff);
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
    const cachedOrig =
      this.cachedDataset?.gymId === gym.id
        ? this.cachedDataset.data.payments.find((p) => p.id === paymentId)
        : undefined;

    let orig = cachedOrig;
    if (!orig) {
      const { data: origRow, error: origErr } = await sb
        .from('payments')
        .select('*')
        .eq('id', paymentId)
        .single();

      if (origErr || !origRow) throw mapPgError(origErr, 'Original payment not found.');
      orig = normalizePaymentRow(origRow);
    }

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

    const updatedDataset = this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      payments: [reversal, ...prev.payments],
    }));
    const dataset = updatedDataset ?? (await this.fetchGymDataset(true));
    return buildPaymentView(reversal, dataset.members, dataset.memberships, dataset.payments, dataset.staff);
  }

  async listAttendance(dateIso?: string): Promise<AttendanceView[]> {
    const dataset = await this.fetchGymDataset();
    const todayIst = getTodayIstIso();
    const targetDate = dateIso ?? todayIst;
    const derived = this.getDerivedSummaries(dataset, todayIst);

    const rows = dateIso
      ? dataset.attendance.filter((a) => a.checkin_date_ist === targetDate)
      : dataset.attendance;

    return [...rows]
      .sort((a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at))
      .map((a) => buildAttendanceViewFromMaps(a, derived.byMemberId, derived.staffById));
  }

  async checkInMember(memberId: string, note = '', dateIso?: string): Promise<AttendanceView> {
    const { gym, user } = await this.requireContext();
    const caps = getRoleCapabilities(user.role);
    this.requireCapability(
      caps.markTodayAttendance,
      'Your role does not have permission to mark attendance.',
    );
    const sb = this.client();
    const todayIst = getTodayIstIso();
    const dateCheck = validateAttendanceDate(dateIso, todayIst);
    if (!dateCheck.ok) {
      throw new ServiceError('VALIDATION', dateCheck.error);
    }
    const targetDate = dateCheck.dateIso;
    if (targetDate < todayIst && !caps.backfillAttendance) {
      throw new ServiceError(
        'FORBIDDEN',
        'Only a Gym Owner can mark or backfill attendance for previous dates.',
      );
    }

    const currentDataset = await this.fetchGymDataset();
    const currentDerived = this.getDerivedSummaries(currentDataset, todayIst);
    const memberSummary = currentDerived.byMemberId.get(memberId);
    if (!memberSummary) {
      throw new ServiceError('NOT_FOUND', 'Member record not found.');
    }

    const isOwnerPastBackfill = user.role === 'owner' && targetDate < todayIst;
    if (memberSummary.status !== 'active' && !isOwnerPastBackfill) {
      throw new ServiceError(
        'VALIDATION',
        `${memberSummary.full_name} has an inactive account${memberSummary.validity === 'expired' ? ' (membership expired)' : ''}. Assign or renew a plan first.`,
      );
    }

    const existingOnDate = currentDataset.attendance.find(
      (a) => a.member_id === memberId && a.checkin_date_ist === targetDate,
    );
    if (existingOnDate) {
      throw new ServiceError(
        'CONFLICT',
        `${memberSummary.full_name} already has attendance marked on ${formatIndiaDate(targetDate)}. Only one check-in per day is allowed.`,
      );
    }

    const checkedInAtIso = buildIstCheckinTimestamp(targetDate, todayIst);

    const { data, error } = await sb
      .from('attendance')
      .insert({
        gym_id: gym.id,
        member_id: memberId,
        checked_in_at: checkedInAtIso,
        checkin_date_ist: targetDate,
        note: note.trim(),
      })
      .select('id,gym_id,member_id,checked_in_at,checkin_date_ist,recorded_by,note')
      .single();

    if (error || !data) throw mapPgError(error, 'Unable to mark attendance.');
    const inserted = normalizeAttendanceRow(data);
    this.markLocalAttendanceOp(inserted.id, 'upsert');

    const updatedDataset = this.commitCacheMutation(
      gym.id,
      (prev) => ({
        ...prev,
        attendance: [inserted, ...prev.attendance.filter((a) => a.id !== inserted.id)].sort(
          (a, b) => Date.parse(b.checked_in_at) - Date.parse(a.checked_in_at),
        ),
      }),
      { kind: 'attendance_upsert', attendance: inserted },
    );
    const dataset = updatedDataset ?? (await this.fetchGymDataset(true));
    const derived = this.getDerivedSummaries(dataset, todayIst);
    return buildAttendanceViewFromMaps(inserted, derived.byMemberId, derived.staffById);
  }

  async unmarkAttendance(attendanceId: string): Promise<void> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError(
        'FORBIDDEN',
        'Only a Gym Owner / Admin can unmark previous attendance records.',
      );
    }

    const sb = this.client();
    const { error } = await sb
      .from('attendance')
      .delete()
      .eq('id', attendanceId)
      .eq('gym_id', gym.id);

    if (error) {
      if (error.code === '42501') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Owner attendance unmarking requires running supabase/migrations/004_qr_attendance_and_member_lifecycle.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to remove attendance record.');
    }

    this.markLocalAttendanceOp(attendanceId, 'delete');
    this.commitCacheMutation(
      gym.id,
      (prev) => ({
        ...prev,
        attendance: prev.attendance.filter((a) => a.id !== attendanceId),
      }),
      { kind: 'attendance_delete', deletedAttendanceId: attendanceId },
    );
  }

  async getQrGymInfo(gymId: string): Promise<QrGymInfo | null> {
    const sb = this.client();
    const cleanId = gymId.trim();
    if (!cleanId) return null;

    const { data, error } = await sb.rpc('get_qr_gym_info', { p_gym_id: cleanId });
    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as Record<string, unknown>;
      return {
        gym_id: String(row.gym_id),
        gym_name: String(row.gym_name),
        city: String(row.city ?? 'India'),
        logo_url:
          typeof row.logo_url === 'string' && row.logo_url.trim() ? row.logo_url.trim() : null,
        qr_enabled: typeof row.qr_enabled === 'boolean' ? row.qr_enabled : undefined,
      };
    }

    const session = await this.getSession().catch(() => null);
    if (session && session.gym.id === cleanId) {
      return {
        gym_id: session.gym.id,
        gym_name: session.gym.name,
        city: session.gym.city,
        logo_url: session.gym.logo_url ?? null,
      };
    }
    return null;
  }

  async qrCheckInByMemberCode(gymId: string, memberCode: string): Promise<QrCheckinResult> {
    const sb = this.client();
    const cleanGymId = gymId.trim();
    const normalizedCode = memberCode.trim().replace(/\s+/g, '').toUpperCase();
    if (!normalizedCode) {
      throw new ServiceError('VALIDATION', 'Enter your Member ID (for example 1).');
    }

    const { data, error } = await sb.rpc('qr_check_in_by_member_code', {
      p_gym_id: cleanGymId,
      p_member_code: normalizedCode,
    });

    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as Record<string, unknown>;
      const alreadyCheckedIn = Boolean(row.already_checked_in);
      const record: Attendance = {
        id: String(row.attendance_id),
        gym_id: cleanGymId,
        member_id: String(row.member_id),
        checked_in_at: String(row.checked_in_at),
        checkin_date_ist: String(row.checkin_date_ist),
        recorded_by: null,
        note: 'Self check-in via Reception QR',
      };
      if (!alreadyCheckedIn) {
        this.markLocalAttendanceOp(record.id, 'upsert');
        const patched = this.applyRemoteAttendancePatch(cleanGymId, {
          action: 'upsert',
          record,
        });
        if (!patched && this.cachedDataset?.gymId === cleanGymId) {
          this.invalidateDataCaches('dataset');
        }
        notifyGymMutation(cleanGymId, { kind: 'attendance_upsert', attendance: record });
      }
      return {
        attendance_id: record.id,
        gym_name: String(row.gym_name),
        member_id: record.member_id,
        member_name: String(row.member_name),
        member_code: String(row.member_code),
        checked_in_at: record.checked_in_at,
        checkin_date_ist: record.checkin_date_ist,
        already_checked_in: alreadyCheckedIn,
      };
    }

    if (error && error.code !== 'PGRST202') {
      throw mapPgError(error, 'Unable to verify Member ID at reception QR.');
    }

    // Fallback for logged-in reception kiosk tabs before SQL migration 004 is applied
    const session = await this.getSession().catch(() => null);
    if (!session || session.gym.id !== cleanGymId) {
      throw new ServiceError(
        'SCHEMA_MISSING',
        'Public QR scan check-in requires applying supabase/migrations/004_qr_attendance_and_member_lifecycle.sql in your Supabase SQL Editor.',
      );
    }

    const dataset = await this.fetchGymDataset();
    const matched = dataset.members.find((m) => matchesMemberAttendanceId(m.member_code, normalizedCode));
    if (!matched) {
      throw new ServiceError(
        'NOT_FOUND',
        `Member ID "${memberCode.trim()}" not found at ${session.gym.name}.`,
      );
    }

    const todayIst = getTodayIstIso();
    const summary = buildMemberSummary(
      matched,
      dataset.memberships,
      dataset.payments,
      dataset.attendance,
      todayIst,
    );
    if (summary.status !== 'active') {
      throw new ServiceError(
        'VALIDATION',
        `${matched.full_name} (${matched.member_code}) is inactive${summary.validity === 'expired' ? ' because membership expired' : ''}. Please renew at reception.`,
      );
    }

    const existingToday = dataset.attendance.find(
      (a) => a.member_id === matched.id && a.checkin_date_ist === todayIst,
    );
    if (existingToday) {
      return {
        attendance_id: existingToday.id,
        gym_name: session.gym.name,
        member_id: matched.id,
        member_name: matched.full_name,
        member_code: matched.member_code,
        checked_in_at: existingToday.checked_in_at,
        checkin_date_ist: existingToday.checkin_date_ist,
        already_checked_in: true,
      };
    }

    const inserted = await this.checkInMember(matched.id, 'Self check-in via Reception QR', todayIst);
    return {
      attendance_id: inserted.id,
      gym_name: session.gym.name,
      member_id: matched.id,
      member_name: matched.full_name,
      member_code: matched.member_code,
      checked_in_at: inserted.checked_in_at,
      checkin_date_ist: inserted.checkin_date_ist,
      already_checked_in: false,
    };
  }

  async qrRegisterTrialVisitor(
    gymId: string,
    input: QrTrialVisitorInput,
  ): Promise<QrTrialVisitorResult> {
    const sb = this.client();
    const cleanGymId = gymId.trim();
    const fullName = input.full_name.trim();
    const phoneCheck = normalizePhoneInput(input.phone);
    const address = input.address.trim();
    const notes = (input.notes ?? '').trim();

    if (fullName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter your full name (minimum 2 characters).');
    }
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    const phoneDigits = phoneCheck.digits10;
    if (address.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter your address or locality.');
    }

    const { data, error } = await sb.rpc('qr_register_trial_visitor', {
      p_gym_id: cleanGymId,
      p_full_name: fullName,
      p_phone: phoneDigits,
      p_address: address,
      p_notes: notes,
    });

    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Trial visitor registration requires running supabase/migrations/014_trial_visitors.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Could not record trial visit. Please ask reception.');
    }

    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) {
      throw new ServiceError('VALIDATION', 'Trial visit recorded but no confirmation returned.');
    }

    notifyGymMutation(cleanGymId, { kind: 'dataset' });
    return {
      id: String(row.visitor_id ?? row.id),
      gym_name: String(row.gym_name),
      full_name: String(row.visitor_name ?? row.full_name),
      phone: String(row.visitor_phone ?? row.phone),
      address: String(row.visitor_address ?? row.address),
      notes: String(row.visitor_notes ?? row.notes ?? ''),
      visit_date_ist: String(row.visit_date_ist),
      visited_at: String(row.visited_at),
    };
  }

  async listTrialVisitors(): Promise<TrialVisitor[]> {
    const { gym } = await this.requireContext();
    const sb = this.client();
    const { data, error } = await sb
      .from('trial_visitors')
      .select('*')
      .eq('gym_id', gym.id)
      .order('visited_at', { ascending: false })
      .limit(100);

    if (error) {
      // Gracefully return empty if migration 014 hasn't been applied yet
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return [];
      }
      throw mapPgError(error, 'Unable to load trial visitors.');
    }

    return (data ?? []).map((row) => ({
      id: String(row.id),
      gym_id: String(row.gym_id),
      full_name: String(row.full_name),
      phone: String(row.phone),
      address: String(row.address ?? ''),
      notes: String(row.notes ?? ''),
      visit_date_ist: String(row.visit_date_ist),
      visited_at: String(row.visited_at),
      created_at: String(row.created_at),
    }));
  }

  async getReports(fromDate: string, toDate: string): Promise<ReportsSnapshot> {
    const dataset = await this.fetchGymDataset();
    const { session, members, memberships, payments, attendance } = dataset;
    this.requireCapability(
      getRoleCapabilities(session.user.role).viewReports,
      'Reports are restricted to Gym Owner and Manager roles.',
    );
    if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) {
      throw new ServiceError('VALIDATION', 'Select valid From and To dates.');
    }
    if (fromDate > toDate) {
      throw new ServiceError('VALIDATION', 'From date cannot be later than To date.');
    }
    const todayIst = getTodayIstIso();
    const derived = this.getDerivedSummaries(dataset, todayIst);
    return buildReportsSnapshotFromData(
      fromDate,
      toDate,
      members,
      memberships,
      payments,
      attendance,
      todayIst,
      derived.list,
    );
  }

  async getGymSettings(): Promise<{ gym: GymTenant; staff: UserProfile[] }> {
    const { session, staff } = await this.fetchGymDataset();
    this.requireCapability(
      getRoleCapabilities(session.user.role).manageSettings,
      'Gym settings and staff roles are restricted to Gym Owners.',
    );
    return {
      gym: { ...session.gym },
      staff,
    };
  }

  async updateGymSettings(patch: {
    name: string;
    city: string;
    phone: string;
    phone_country_code?: string;
    duplicate_checkin_rule?: DuplicateCheckinRule;
  }): Promise<GymTenant> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can update gym settings.');
    }
    const phoneCheck = normalizePhoneInput(patch.phone, patch.phone_country_code ?? gym.phone_country_code);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }

    const sb = this.client();
    const baseUpdate = {
      name: patch.name.trim(),
      city: patch.city.trim() || 'India',
      phone: phoneCheck.digits10,
      duplicate_checkin_rule: patch.duplicate_checkin_rule ?? 'block_same_day',
    };

    let { data, error } = await sb
      .from('gyms')
      .update({ ...baseUpdate, phone_country_code: phoneCheck.countryCode })
      .eq('id', gym.id)
      .select('*')
      .single();

    if (
      error?.code === 'PGRST204' &&
      error.message?.includes('phone_country_code') &&
      phoneCheck.countryCode === '+91'
    ) {
      const legacy = await sb.from('gyms').update(baseUpdate).eq('id', gym.id).select('*').single();
      data = legacy.data;
      error = legacy.error;
    }

    if (error || !data) throw mapPgError(error, 'Unable to update gym settings.');
    const updatedGym = normalizeGymRow(data as Record<string, unknown>);
    if (this.cachedSession) {
      this.cachedSession = { ...this.cachedSession, gym: updatedGym };
    }
    if (this.cachedDataset && this.cachedDataset.gymId === updatedGym.id) {
      this.cachedDataset = {
        ...this.cachedDataset,
        data: {
          ...this.cachedDataset.data,
          session: { ...this.cachedDataset.data.session, gym: updatedGym },
        },
      };
    }
    return updatedGym;
  }

  private applyUpdatedGymCache(updatedGym: GymTenant): GymTenant {
    if (this.cachedSession) {
      this.cachedSession = { ...this.cachedSession, gym: updatedGym };
    }
    if (this.cachedDataset && this.cachedDataset.gymId === updatedGym.id) {
      this.cachedDataset = {
        ...this.cachedDataset,
        data: {
          ...this.cachedDataset.data,
          session: { ...this.cachedDataset.data.session, gym: updatedGym },
        },
      };
    }
    return updatedGym;
  }

  async uploadGymLogo(file: File): Promise<GymTenant> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can upload the gym logo.');
    }

    const allowedTypes = new Map<string, string>([
      ['image/png', 'png'],
      ['image/jpeg', 'jpg'],
      ['image/webp', 'webp'],
    ]);
    const ext = allowedTypes.get(file.type);
    if (!ext) {
      throw new ServiceError('VALIDATION', 'Please upload a PNG, JPG, or WebP image.');
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new ServiceError('VALIDATION', 'Logo image must be 2 MB or smaller.');
    }

    const sb = this.client();
    const bucket = sb.storage.from('gym-logos');
    const objectPath = `${gym.id}/logo-${Date.now()}.${ext}`;

    const { error: uploadErr } = await bucket.upload(objectPath, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: true,
    });
    if (uploadErr) {
      throw new ServiceError('VALIDATION', uploadErr.message || 'Unable to upload logo image.');
    }

    const { data: pubData } = bucket.getPublicUrl(objectPath);
    const publicUrl = pubData.publicUrl;

    const { data, error } = await sb
      .from('gyms')
      .update({ logo_url: publicUrl })
      .eq('id', gym.id)
      .select('*')
      .single();

    if (error || !data) {
      await bucket.remove([objectPath]).catch(() => {});
      throw mapPgError(error, 'Uploaded image but could not save logo to gym profile.');
    }

    // Best-effort cleanup of older logo files for this gym so storage stays tidy.
    const { data: existingFiles } = await bucket.list(gym.id).catch(() => ({ data: null }));
    if (Array.isArray(existingFiles) && existingFiles.length > 0) {
      const stalePaths = existingFiles
        .map((f) => `${gym.id}/${f.name}`)
        .filter((p) => p !== objectPath);
      if (stalePaths.length > 0) {
        await bucket.remove(stalePaths).catch(() => {});
      }
    }

    const updatedGym = this.applyUpdatedGymCache(normalizeGymRow(data as Record<string, unknown>));
    notifyGymMutation(gym.id, { kind: 'dataset' });
    return updatedGym;
  }

  async removeGymLogo(): Promise<GymTenant> {
    const { gym, user } = await this.requireContext();
    if (user.role !== 'owner') {
      throw new ServiceError('FORBIDDEN', 'Only a Gym Owner / Admin can remove the gym logo.');
    }

    const sb = this.client();
    const { data, error } = await sb
      .from('gyms')
      .update({ logo_url: null })
      .eq('id', gym.id)
      .select('*')
      .single();

    if (error || !data) {
      throw mapPgError(error, 'Unable to remove gym logo.');
    }

    const bucket = sb.storage.from('gym-logos');
    const { data: existingFiles } = await bucket.list(gym.id).catch(() => ({ data: null }));
    if (Array.isArray(existingFiles) && existingFiles.length > 0) {
      await bucket.remove(existingFiles.map((f) => `${gym.id}/${f.name}`)).catch(() => {});
    }

    const updatedGym = this.applyUpdatedGymCache(normalizeGymRow(data as Record<string, unknown>));
    notifyGymMutation(gym.id, { kind: 'dataset' });
    return updatedGym;
  }

  async uploadReceiptPdfAndGetLink(
    input: {
      paymentId: string;
      memberCode: string;
      receiptNumber: string;
    },
    pdfBytes: Uint8Array<ArrayBuffer>,
  ): Promise<string> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).viewFinancials,
      'Only a Gym Owner or Branch Manager can share PDF receipt links.',
    );

    const safePaymentId = input.paymentId.replace(/[^a-zA-Z0-9_-]/g, '');
    const baseGymSlug =
      gym.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'gym';
    const safeMemberCode = input.memberCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || '0';
    const safeInvoiceNo =
      input.receiptNumber.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) ||
      safePaymentId;

    if (!safePaymentId) {
      throw new ServiceError('VALIDATION', 'Invalid payment identifier for PDF receipt.');
    }

    const sb = this.client();
    const bucket = sb.storage.from('receipt-pdfs');
    const objectPath = `${gym.id}/receipt-${safePaymentId}.pdf`;
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });

    const { error: uploadErr } = await bucket.upload(objectPath, pdfBlob, {
      contentType: 'application/pdf',
      cacheControl: '3600',
      upsert: true,
    });
    if (uploadErr) {
      throw new ServiceError(
        'VALIDATION',
        uploadErr.message || 'Unable to upload receipt PDF to secure storage.',
      );
    }

    // Store clean short link mapping (<gym-name>/<member-id>/<invoice>).
    // Retry with short gym ID suffix if another gym shares the exact same name+member+invoice.
    let finalGymSlug = baseGymSlug;
    let saved = false;
    for (const candidateSlug of [baseGymSlug, `${baseGymSlug}-${gym.id.slice(0, 4)}`]) {
      const { error: mapErr } = await sb.from('receipt_share_links').upsert(
        {
          gym_id: gym.id,
          payment_id: input.paymentId,
          gym_slug: candidateSlug,
          member_code: safeMemberCode,
          receipt_number: safeInvoiceNo,
          storage_path: objectPath,
        },
        { onConflict: 'payment_id' },
      );
      if (!mapErr) {
        finalGymSlug = candidateSlug;
        saved = true;
        break;
      }
      if (mapErr.code !== '23505') {
        throw mapPgError(mapErr, 'Uploaded PDF but could not create short receipt link.');
      }
    }

    if (!saved) {
      throw new ServiceError('CONFLICT', 'Could not create a unique short receipt link.');
    }

    const envOrigin = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
    const origin = (envOrigin || window.location.origin).replace(/\/+$/, '');
    return `${origin}/receipt/${encodeURIComponent(finalGymSlug)}/${encodeURIComponent(safeMemberCode)}/${encodeURIComponent(safeInvoiceNo)}`;
  }

  async createStaffAccount(input: {
    full_name: string;
    email: string;
    password: string;
    role: StaffAssignableRole;
  }): Promise<UserProfile> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can create staff accounts.',
    );
    const cleanName = input.full_name.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const role = input.role;
    if (cleanName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter staff full name (at least 2 characters).');
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new ServiceError('VALIDATION', 'Enter a valid email address for the staff login.');
    }
    if (input.password.trim().length < 6) {
      throw new ServiceError('VALIDATION', 'Password must be at least 6 characters.');
    }

    const sb = this.client();

    // Primary path: atomic per-gym RPC that allows reusing the same staff email
    // across separate gym profiles as completely independent staff logins.
    const { data: directProfile, error: directErr } = await sb.rpc('create_staff_account', {
      p_full_name: cleanName,
      p_email: cleanEmail,
      p_password: input.password,
      p_role: role,
    });

    if (!directErr && directProfile) {
      const createdProfile = directProfile as UserProfile;
      this.commitCacheMutation(gym.id, (prev) => ({
        ...prev,
        staff: [...prev.staff, createdProfile],
      }));
      return createdProfile;
    }

    if (directErr && directErr.code !== 'PGRST202') {
      const msg = directErr.message?.toLowerCase() ?? '';
      if (msg.includes('already registered') || msg.includes('already exists')) {
        throw new ServiceError('CONFLICT', directErr.message);
      }
      throw mapPgError(directErr, 'Unable to create staff account.');
    }

    // Legacy fallback if migration 024_per_gym_staff_accounts.sql has not been applied yet.
    const ephemeral = createEphemeralAuthClient();
    if (!ephemeral) {
      throw new ServiceError('VALIDATION', 'Supabase auth is not configured.');
    }

    const { data: signUpData, error: signUpErr } = await ephemeral.auth.signUp({
      email: cleanEmail,
      password: input.password,
      options: { data: { full_name: cleanName } },
    });

    if (signUpErr) {
      if (/already registered|already exists/i.test(signUpErr.message)) {
        throw new ServiceError(
          'CONFLICT',
          'Re-adding a removed staff email or sharing a staff email across gyms requires running supabase/migrations/024_per_gym_staff_accounts.sql once in your Supabase SQL Editor.',
        );
      }
      throw new ServiceError('VALIDATION', signUpErr.message);
    }
    if (
      !signUpData.user ||
      (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0)
    ) {
      throw new ServiceError(
        'CONFLICT',
        'To add the same staff email in multiple gym profiles, run supabase/migrations/024_per_gym_staff_accounts.sql in your Supabase SQL Editor.',
      );
    }

    let { data: profileData, error: rpcErr } = await sb.rpc('create_staff_profile', {
      p_staff_user_id: signUpData.user.id,
      p_full_name: cleanName,
      p_email: cleanEmail,
      p_role: role,
    });

    if (rpcErr?.code === 'PGRST202' && role === 'receptionist') {
      const legacy = await sb.rpc('create_receptionist_profile', {
        p_receptionist_user_id: signUpData.user.id,
        p_full_name: cleanName,
        p_email: cleanEmail,
      });
      profileData = legacy.data;
      rpcErr = legacy.error;
    }

    if (rpcErr || !profileData) {
      if (rpcErr?.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          role === 'receptionist'
            ? 'Receptionist provisioning requires running supabase/migrations/006_phone_country_and_receptionist.sql in your Supabase SQL Editor.'
            : 'Manager & Trainer roles require running supabase/migrations/007_role_based_access.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(
        rpcErr,
        `Login account created for ${cleanEmail}, but linking the staff profile to this gym failed. Please retry or contact support.`,
      );
    }

    const createdProfile = profileData as UserProfile;
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      staff: [...prev.staff, createdProfile],
    }));
    return createdProfile;
  }

  async createReceptionistAccount(input: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<UserProfile> {
    return this.createStaffAccount({ ...input, role: 'receptionist' });
  }

  async updateStaffRole(authUserId: string, role: StaffAssignableRole): Promise<UserProfile> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can change staff roles.',
    );
    if (authUserId === user.auth_user_id) {
      throw new ServiceError('VALIDATION', 'You cannot change your own owner role.');
    }

    const sb = this.client();
    const { data, error } = await sb
      .from('user_profiles')
      .update({ role })
      .eq('auth_user_id', authUserId)
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '23514') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Manager & Trainer roles require running supabase/migrations/007_role_based_access.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to update staff role.');
    }
    const updated = data as UserProfile;
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.auth_user_id === authUserId ? updated : s)),
    }));
    return updated;
  }

  async toggleStaffActive(authUserId: string, active: boolean): Promise<UserProfile> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can manage staff accounts.',
    );
    if (authUserId === user.auth_user_id) {
      throw new ServiceError('VALIDATION', 'You cannot deactivate your own owner account.');
    }

    const sb = this.client();
    const { data, error } = await sb
      .from('user_profiles')
      .update({ active })
      .eq('auth_user_id', authUserId)
      .select('*')
      .single();

    if (error || !data) {
      throw mapPgError(error, 'Unable to update staff status.');
    }
    const updated = data as UserProfile;
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.auth_user_id === authUserId ? updated : s)),
    }));
    return updated;
  }

  async updateStaffProfile(
    authUserId: string,
    patch: { full_name: string; email?: string; role: StaffAssignableRole },
  ): Promise<UserProfile> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can edit staff profiles.',
    );
    if (authUserId === user.auth_user_id) {
      throw new ServiceError('VALIDATION', 'Use your account profile or settings for your own admin profile.');
    }
    const cleanName = patch.full_name.trim();
    if (cleanName.length < 2) {
      throw new ServiceError('VALIDATION', 'Enter staff full name (at least 2 characters).');
    }
    const cleanEmail = patch.email !== undefined ? patch.email.trim().toLowerCase() : undefined;
    if (cleanEmail !== undefined && (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
      throw new ServiceError('VALIDATION', 'Enter a valid email address for the staff login.');
    }

    const existing = this.cachedDataset?.data.staff.find((s) => s.auth_user_id === authUserId);
    const sb = this.client();

    const { data: rpcData, error: rpcErr } = await sb.rpc('update_staff_profile', {
      p_staff_user_id: authUserId,
      p_full_name: cleanName,
      p_role: patch.role,
      p_email: cleanEmail ?? null,
    });

    let updated: UserProfile | null = (rpcData as UserProfile | null) ?? null;

    if (rpcErr) {
      if (rpcErr.code === 'PGRST202') {
        if (cleanEmail !== undefined) {
          let currentEmail = existing?.email.trim().toLowerCase();
          if (!currentEmail) {
            const { data: currentRow } = await sb
              .from('user_profiles')
              .select('email')
              .eq('auth_user_id', authUserId)
              .maybeSingle();
            currentEmail =
              typeof currentRow?.email === 'string'
                ? currentRow.email.trim().toLowerCase()
                : undefined;
          }
          if (cleanEmail !== currentEmail) {
            throw new ServiceError(
              'SCHEMA_MISSING',
              'Editing staff login email requires running supabase/migrations/010_staff_edit_email.sql in your Supabase SQL Editor.',
            );
          }
        }

        const { data: rowData, error: rowErr } = await sb
          .from('user_profiles')
          .update({ full_name: cleanName, role: patch.role })
          .eq('auth_user_id', authUserId)
          .select('*')
          .single();

        if (rowErr || !rowData) {
          if (rowErr?.code === '23514') {
            throw new ServiceError(
              'SCHEMA_MISSING',
              'Manager & Trainer roles require running supabase/migrations/007_role_based_access.sql in your Supabase SQL Editor.',
            );
          }
          throw mapPgError(rowErr, 'Unable to update staff profile.');
        }
        updated = rowData as UserProfile;
      } else if (
        rpcErr.message?.toLowerCase().includes('already exists') ||
        rpcErr.message?.toLowerCase().includes('already registered')
      ) {
        throw new ServiceError('CONFLICT', rpcErr.message);
      } else if (rpcErr.code === '23514') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Manager & Trainer roles require running supabase/migrations/007_role_based_access.sql in your Supabase SQL Editor.',
        );
      } else {
        throw mapPgError(rpcErr, 'Unable to update staff profile.');
      }
    }

    if (!updated) {
      throw new ServiceError('NOT_FOUND', 'Staff profile was not found.');
    }

    const finalUpdated = updated;
    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.auth_user_id === authUserId ? finalUpdated : s)),
    }));
    return finalUpdated;
  }

  async removeStaffAccount(authUserId: string): Promise<void> {
    const { gym, user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can remove staff accounts.',
    );
    if (authUserId === user.auth_user_id) {
      throw new ServiceError('VALIDATION', 'You cannot remove your own owner account.');
    }

    const sb = this.client();
    const { error } = await sb
      .from('user_profiles')
      .delete()
      .eq('auth_user_id', authUserId)
      .eq('gym_id', gym.id);

    if (error) {
      if (error.code === '42501') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Removing staff requires running supabase/migrations/009_staff_management.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to remove staff account.');
    }

    this.commitCacheMutation(gym.id, (prev) => ({
      ...prev,
      staff: prev.staff.filter((s) => s.auth_user_id !== authUserId),
    }));
  }

  async resetStaffPassword(authUserId: string, newPassword: string): Promise<void> {
    const { user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageStaff,
      'Only a Gym Owner can reset staff passwords.',
    );
    if (authUserId === user.auth_user_id) {
      throw new ServiceError(
        'VALIDATION',
        'Use your account settings to change your own owner password.',
      );
    }
    if (!newPassword || newPassword.trim().length < 6) {
      throw new ServiceError('VALIDATION', 'Password must be at least 6 characters.');
    }

    const sb = this.client();
    const { error } = await sb.rpc('reset_staff_password', {
      p_staff_user_id: authUserId,
      p_new_password: newPassword,
    });
    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Direct staff password reset requires running supabase/migrations/011_staff_direct_password_reset.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to reset staff password.');
    }
  }

  async listEnterpriseBranches(): Promise<EnterpriseBranch[]> {
    const { user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageBranches,
      'Only a Gym Owner can view branch logins.',
    );

    const sb = this.client();
    const { data, error } = await sb.rpc('list_my_enterprise_branches');
    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Multi-branch logins require running supabase/migrations/029_enterprise_branches.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to load branch logins.');
    }

    const rows = Array.isArray(data) ? data : [];
    return rows.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        gym_id: String(r.gym_id ?? ''),
        name: String(r.name ?? ''),
        city: String(r.city ?? 'India'),
        phone: String(r.phone ?? ''),
        phone_country_code: String(r.phone_country_code ?? '+91'),
        account_status: r.account_status === 'suspended' ? 'suspended' : 'active',
        subscription_status: String(r.subscription_status ?? 'active'),
        member_count: Number(r.member_count ?? 0),
        staff_count: Number(r.staff_count ?? 0),
        owner_user_id: r.owner_user_id ? String(r.owner_user_id) : null,
        owner_name: String(r.owner_name ?? ''),
        owner_email: String(r.owner_email ?? ''),
        owner_active: Boolean(r.owner_active),
        created_at: String(r.created_at ?? ''),
      };
    });
  }

  async createEnterpriseBranch(input: CreateEnterpriseBranchInput): Promise<EnterpriseBranch> {
    const { user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageBranches,
      'Only an active Enterprise Gym Owner can create branch logins.',
    );

    if (input.branch_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter branch name (at least 2 characters).');
    }
    const phoneCheck = normalizePhoneInput(input.phone, input.phone_country_code);
    if (!phoneCheck.ok) {
      throw new ServiceError('VALIDATION', phoneCheck.error);
    }
    if (input.owner_name.trim().length < 2) {
      throw new ServiceError('VALIDATION', 'Enter branch login full name (at least 2 characters).');
    }
    const email = input.owner_email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ServiceError('VALIDATION', 'Enter a valid login email address.');
    }
    if (!input.password || input.password.trim().length < 6) {
      throw new ServiceError('VALIDATION', 'Password must be at least 6 characters.');
    }

    const sb = this.client();
    const { data, error } = await sb.rpc('create_enterprise_branch', {
      p_branch_name: input.branch_name.trim(),
      p_city: input.city.trim() || 'India',
      p_phone: phoneCheck.digits10,
      p_phone_country_code: phoneCheck.countryCode,
      p_owner_name: input.owner_name.trim(),
      p_owner_email: email,
      p_password: input.password,
    });

    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Multi-branch logins require running supabase/migrations/029_enterprise_branches.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to create branch login.');
    }

    const r = (data ?? {}) as Record<string, unknown>;
    return {
      gym_id: String(r.gym_id ?? ''),
      name: String(r.name ?? input.branch_name.trim()),
      city: String(r.city ?? input.city.trim()),
      phone: String(r.phone ?? phoneCheck.digits10),
      phone_country_code: String(r.phone_country_code ?? phoneCheck.countryCode),
      account_status: r.account_status === 'suspended' ? 'suspended' : 'active',
      subscription_status: String(r.subscription_status ?? 'active'),
      member_count: Number(r.member_count ?? 0),
      staff_count: Number(r.staff_count ?? 0),
      owner_user_id: r.owner_user_id ? String(r.owner_user_id) : null,
      owner_name: String(r.owner_name ?? input.owner_name.trim()),
      owner_email: String(r.owner_email ?? email),
      owner_active: Boolean(r.owner_active ?? true),
      created_at: String(r.created_at ?? new Date().toISOString()),
    };
  }

  async resetEnterpriseBranchPassword(branchGymId: string, newPassword: string): Promise<void> {
    const { user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageBranches,
      'Only an active Enterprise Gym Owner can reset branch passwords.',
    );
    if (!newPassword || newPassword.trim().length < 6) {
      throw new ServiceError('VALIDATION', 'Password must be at least 6 characters.');
    }

    const sb = this.client();
    const { error } = await sb.rpc('reset_enterprise_branch_password', {
      p_branch_gym_id: branchGymId,
      p_new_password: newPassword,
    });
    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Branch password reset requires running supabase/migrations/029_enterprise_branches.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to reset branch password.');
    }
  }

  async toggleEnterpriseBranchStatus(branchGymId: string, active: boolean): Promise<void> {
    const { user } = await this.requireContext();
    this.requireCapability(
      getRoleCapabilities(user.role).manageBranches,
      'Only an active Enterprise Gym Owner can update branch status.',
    );

    const sb = this.client();
    const { error } = await sb.rpc('toggle_enterprise_branch_status', {
      p_branch_gym_id: branchGymId,
      p_active: active,
    });
    if (error) {
      if (error.code === 'PGRST202') {
        throw new ServiceError(
          'SCHEMA_MISSING',
          'Branch status toggle requires running supabase/migrations/029_enterprise_branches.sql in your Supabase SQL Editor.',
        );
      }
      throw mapPgError(error, 'Unable to update branch status.');
    }
  }
}
