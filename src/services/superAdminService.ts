import type {
  BillingCycle,
  GymAccountStatus,
  GymSubscriptionStatus,
  NotificationAudience,
  NotificationCategory,
  PlatformAdminProfile,
  PlatformAdminRole,
  PlatformNotification,
  PlatformSettings,
  PlatformTransaction,
  PlatformTransactionStatus,
  PublicSaasCatalog,
  SaasPlan,
  SuperAdminSnapshot,
  SupportTicket,
  TicketPriority,
  TicketStatus,
} from '../types/platform';
import { ServiceError } from './projections';
import { createEphemeralAuthClient, getSupabaseClient } from './supabaseClient';

export const DEFAULT_PUBLIC_PLANS: SaasPlan[] = [
  {
    id: 'default-free',
    slug: 'free',
    name: 'Free',
    tagline: 'Get started replacing paper registers at one reception desk.',
    monthly_price_paise: 0,
    yearly_price_paise: 0,
    trial_days: 0,
    max_members: 50,
    max_trainers: 1,
    max_branches: 1,
    features: [
      'Up to 50 active members',
      '1 trainer & 1 desk login',
      'Daily attendance & QR poster',
      'Basic member profiles',
    ],
    highlighted: false,
    sort_order: 1,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-basic',
    slug: 'basic',
    name: 'Basic',
    tagline: 'Essential daily operations, billing ledger & expiry reminders.',
    monthly_price_paise: 149900,
    yearly_price_paise: 1499000,
    trial_days: 14,
    max_members: 300,
    max_trainers: 5,
    max_branches: 1,
    features: [
      'Up to 300 members',
      '5 staff / trainer logins',
      'Exact INR receipt & dues tracking',
      'Automated expiry lifecycle & Excel import',
    ],
    highlighted: false,
    sort_order: 2,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-pro',
    slug: 'pro',
    name: 'Pro',
    tagline: 'Complete command center for growing fitness clubs.',
    monthly_price_paise: 349900,
    yearly_price_paise: 3499000,
    trial_days: 14,
    max_members: null,
    max_trainers: 20,
    max_branches: 3,
    features: [
      'Unlimited members',
      'Up to 20 trainers & role access',
      'Multi-branch readiness (up to 3 branches)',
      'Full revenue analytics, reports & priority support',
    ],
    highlighted: true,
    sort_order: 3,
    active: true,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'default-enterprise',
    slug: 'enterprise',
    name: 'Enterprise',
    tagline: 'Custom scale, multi-branch groups & dedicated onboarding.',
    monthly_price_paise: 799900,
    yearly_price_paise: 7999000,
    trial_days: 30,
    max_members: null,
    max_trainers: null,
    max_branches: 25,
    features: [
      'Unlimited members & trainers',
      'Up to 25 gym branches',
      'Custom onboarding & audit trails',
      'Dedicated SLA support & custom agreements',
    ],
    highlighted: false,
    sort_order: 4,
    active: true,
    created_at: '',
    updated_at: '',
  },
];

function mapRpcError(error: unknown, fallbackMessage: string): ServiceError {
  if (error instanceof ServiceError) return error;
  const err = (error ?? {}) as { code?: string; message?: string };
  if (err.code === 'PGRST202' || err.code === 'PGRST205') {
    return new ServiceError(
      'SCHEMA_MISSING',
      'Super Admin & SaaS Platform tables require running supabase/migrations/012_platform_super_admin.sql in your Supabase SQL Editor.',
    );
  }
  if (err.code === '42501') {
    return new ServiceError('FORBIDDEN', err.message || 'Super Admin permissions required.');
  }
  return new ServiceError('VALIDATION', err.message || fallbackMessage);
}

function normalizeFeatures(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x)).filter(Boolean);
  }
  return [];
}

function normalizePlan(row: SaasPlan): SaasPlan {
  return {
    ...row,
    monthly_price_paise: Number(row.monthly_price_paise ?? 0),
    yearly_price_paise: Number(row.yearly_price_paise ?? 0),
    trial_days: Number(row.trial_days ?? 14),
    max_members: row.max_members === null || row.max_members === undefined ? null : Number(row.max_members),
    max_trainers:
      row.max_trainers === null || row.max_trainers === undefined ? null : Number(row.max_trainers),
    max_branches: Number(row.max_branches ?? 1),
    features: normalizeFeatures(row.features),
  };
}

export const superAdminService = {
  async getPublicCatalog(): Promise<{ catalog: PublicSaasCatalog; fromDatabase: boolean }> {
    const sb = getSupabaseClient();
    if (!sb) {
      return {
        catalog: {
          plans: DEFAULT_PUBLIC_PLANS,
          branding: {
            platform_name: 'GYM OS',
            support_email: 'support@gymos.in',
            currency: 'INR',
            maintenance_mode: false,
            platform_status: 'operational',
            app_version: '1.0.0',
          },
        },
        fromDatabase: false,
      };
    }

    const { data, error } = await sb.rpc('get_public_saas_catalog');
    if (error || !data) {
      return {
        catalog: {
          plans: DEFAULT_PUBLIC_PLANS,
          branding: null,
        },
        fromDatabase: false,
      };
    }

    const parsed = data as PublicSaasCatalog;
    const plans = Array.isArray(parsed.plans) ? parsed.plans.map(normalizePlan) : [];
    return {
      catalog: {
        plans: plans.length > 0 ? plans : DEFAULT_PUBLIC_PLANS,
        branding: parsed.branding ?? null,
      },
      fromDatabase: true,
    };
  },

  async submitContactInquiry(input: {
    name: string;
    email: string;
    subject: string;
    message: string;
    priority?: TicketPriority;
  }): Promise<SupportTicket> {
    const sb = getSupabaseClient();
    if (!sb) {
      throw new ServiceError('VALIDATION', 'Supabase connection is not configured.');
    }
    const { data, error } = await sb.rpc('submit_contact_inquiry', {
      p_name: input.name,
      p_email: input.email,
      p_subject: input.subject,
      p_message: input.message,
      p_priority: input.priority ?? 'medium',
    });
    if (error || !data) {
      throw mapRpcError(error, 'Unable to submit support inquiry.');
    }
    return data as SupportTicket;
  },

  async getSuperAdminSession(): Promise<{
    admin: PlatformAdminProfile | null;
    schemaMissing: boolean;
    signedInEmail: string | null;
  }> {
    const sb = getSupabaseClient();
    if (!sb) {
      return { admin: null, schemaMissing: false, signedInEmail: null };
    }
    const { data: sessionRes } = await sb.auth.getSession();
    const user = sessionRes.session?.user ?? null;
    if (!user) {
      return { admin: null, schemaMissing: false, signedInEmail: null };
    }

    const { data, error } = await sb.rpc('get_platform_admin_me');
    if (error) {
      return {
        admin: null,
        schemaMissing: error.code === 'PGRST202' || error.code === 'PGRST205',
        signedInEmail: user.email ?? null,
      };
    }
    const admin = data && (data as PlatformAdminProfile).auth_user_id ? (data as PlatformAdminProfile) : null;
    return {
      admin,
      schemaMissing: false,
      signedInEmail: user.email ?? null,
    };
  },

  async getMyGymAccessStatus(): Promise<'active' | 'suspended' | 'user_disabled' | 'none'> {
    const sb = getSupabaseClient();
    if (!sb) return 'none';
    const { data, error } = await sb.rpc('get_my_gym_access_status');
    if (error || !data) return 'active';
    const val = String(data);
    if (val === 'suspended' || val === 'user_disabled' || val === 'none') return val;
    return 'active';
  },

  async loadSnapshot(): Promise<SuperAdminSnapshot> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('get_super_admin_snapshot');
    if (error || !data) {
      throw mapRpcError(error, 'Unable to load platform overview snapshot.');
    }
    const snap = data as SuperAdminSnapshot;
    return {
      ...snap,
      gyms: (snap.gyms ?? []).map((g) => ({
        ...g,
        plan_monthly_paise: Number(g.plan_monthly_paise ?? 0),
        plan_yearly_paise: Number(g.plan_yearly_paise ?? 0),
        member_count: Number(g.member_count ?? 0),
        active_member_count: Number(g.active_member_count ?? 0),
        staff_count: Number(g.staff_count ?? 0),
      })),
      plans: (snap.plans ?? []).map(normalizePlan),
      transactions: (snap.transactions ?? []).map((t) => ({
        ...t,
        amount_paise: Number(t.amount_paise ?? 0),
      })),
      tickets: (snap.tickets ?? []).map((t) => ({
        ...t,
        replies: Array.isArray(t.replies) ? t.replies : [],
      })),
    };
  },

  async updateGym(input: {
    gymId: string;
    name: string;
    city: string;
    accountStatus: GymAccountStatus;
    subscriptionPlanId: string | null;
    subscriptionStatus: GymSubscriptionStatus;
    billingCycle: BillingCycle;
  }): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { error } = await sb.rpc('super_admin_update_gym', {
      p_gym_id: input.gymId,
      p_name: input.name,
      p_city: input.city,
      p_account_status: input.accountStatus,
      p_subscription_plan_id: input.subscriptionPlanId,
      p_subscription_status: input.subscriptionStatus,
      p_billing_cycle: input.billingCycle,
    });
    if (error) throw mapRpcError(error, 'Could not update gym workspace.');
  },

  async createGym(input: {
    gymName: string;
    city: string;
    phone: string;
    phoneCountryCode: string;
    ownerName: string;
    ownerEmail: string;
    ownerPassword?: string;
    planId: string | null;
    subscriptionStatus: GymSubscriptionStatus;
    billingCycle: BillingCycle;
  }): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');

    let ownerUserId: string | null = null;
    const cleanEmail = input.ownerEmail.trim().toLowerCase();
    const rawPass = input.ownerPassword?.trim() ?? '';

    if (rawPass.length > 0) {
      if (rawPass.length < 6) {
        throw new ServiceError('VALIDATION', 'Owner password must be at least 6 characters.');
      }
      const ephemeral = createEphemeralAuthClient();
      if (!ephemeral) throw new ServiceError('VALIDATION', 'Supabase auth unavailable.');
      const { data: signUpRes, error: signUpErr } = await ephemeral.auth.signUp({
        email: cleanEmail,
        password: input.ownerPassword!,
        options: { data: { full_name: input.ownerName.trim() } },
      });
      if (signUpErr) {
        throw new ServiceError('VALIDATION', signUpErr.message);
      }
      if (
        !signUpRes.user ||
        (Array.isArray(signUpRes.user.identities) && signUpRes.user.identities.length === 0)
      ) {
        throw new ServiceError(
          'CONFLICT',
          'That owner email already exists. Leave Password blank to link the existing account, or use a new email.',
        );
      }
      ownerUserId = signUpRes.user.id;
    }

    const { error } = await sb.rpc('super_admin_create_gym', {
      p_gym_name: input.gymName,
      p_city: input.city,
      p_phone: input.phone,
      p_phone_country_code: input.phoneCountryCode || '+91',
      p_owner_name: input.ownerName,
      p_owner_email: cleanEmail,
      p_owner_user_id: ownerUserId,
      p_plan_id: input.planId,
      p_subscription_status: input.subscriptionStatus,
      p_billing_cycle: input.billingCycle,
    });
    if (error) throw mapRpcError(error, 'Could not create gym workspace.');
  },

  async upsertPlan(input: {
    id?: string | null;
    slug: string;
    name: string;
    tagline: string;
    monthlyPricePaise: number;
    yearlyPricePaise: number;
    trialDays: number;
    maxMembers: number | null;
    maxTrainers: number | null;
    maxBranches: number;
    features: string[];
    highlighted: boolean;
    sortOrder: number;
    active: boolean;
  }): Promise<SaasPlan> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_upsert_plan', {
      p_plan_id: input.id ?? null,
      p_slug: input.slug,
      p_name: input.name,
      p_tagline: input.tagline,
      p_monthly_price_paise: input.monthlyPricePaise,
      p_yearly_price_paise: input.yearlyPricePaise,
      p_trial_days: input.trialDays,
      p_max_members: input.maxMembers,
      p_max_trainers: input.maxTrainers,
      p_max_branches: input.maxBranches,
      p_features: input.features,
      p_highlighted: input.highlighted,
      p_sort_order: input.sortOrder,
      p_active: input.active,
    });
    if (error || !data) throw mapRpcError(error, 'Could not save subscription plan.');
    return normalizePlan(data as SaasPlan);
  },

  async recordTransaction(input: {
    gymId: string;
    planId: string | null;
    amountPaise: number;
    billingCycle: BillingCycle;
    paymentMethod: string;
    status: PlatformTransactionStatus;
    notes?: string;
  }): Promise<PlatformTransaction> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_record_transaction', {
      p_gym_id: input.gymId,
      p_plan_id: input.planId,
      p_amount_paise: input.amountPaise,
      p_billing_cycle: input.billingCycle,
      p_payment_method: input.paymentMethod,
      p_status: input.status,
      p_notes: input.notes ?? '',
    });
    if (error || !data) throw mapRpcError(error, 'Could not record billing transaction.');
    return data as PlatformTransaction;
  },

  async updateTransactionStatus(
    transactionId: string,
    status: PlatformTransactionStatus,
  ): Promise<PlatformTransaction> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_update_transaction_status', {
      p_transaction_id: transactionId,
      p_status: status,
    });
    if (error || !data) throw mapRpcError(error, 'Could not update transaction status.');
    return data as PlatformTransaction;
  },

  async manageUser(input: {
    kind: 'platform_admin' | 'gym_user';
    authUserId: string;
    fullName: string;
    role: string;
    active: boolean;
  }): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { error } = await sb.rpc('super_admin_manage_user', {
      p_kind: input.kind,
      p_auth_user_id: input.authUserId,
      p_full_name: input.fullName,
      p_role: input.role,
      p_active: input.active,
    });
    if (error) throw mapRpcError(error, 'Could not update user access.');
  },

  async resetUserPassword(targetUserId: string, newPassword: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { error } = await sb.rpc('super_admin_reset_user_password', {
      p_target_user_id: targetUserId,
      p_new_password: newPassword,
    });
    if (error) throw mapRpcError(error, 'Could not reset user password.');
  },

  async promotePlatformAdmin(input: {
    email: string;
    fullName: string;
    role: PlatformAdminRole;
    password?: string;
  }): Promise<PlatformAdminProfile> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const cleanEmail = input.email.trim().toLowerCase();
    const pass = input.password?.trim() ?? '';
    if (pass.length > 0) {
      if (pass.length < 6) {
        throw new ServiceError('VALIDATION', 'Password must be at least 6 characters.');
      }
      const ephemeral = createEphemeralAuthClient();
      if (!ephemeral) throw new ServiceError('VALIDATION', 'Supabase auth unavailable.');
      const { error: signUpErr } = await ephemeral.auth.signUp({
        email: cleanEmail,
        password: input.password!,
        options: { data: { full_name: input.fullName.trim() } },
      });
      if (signUpErr && !signUpErr.message.toLowerCase().includes('already')) {
        throw new ServiceError('VALIDATION', signUpErr.message);
      }
    }

    const { data, error } = await sb.rpc('super_admin_promote_admin', {
      p_email: cleanEmail,
      p_full_name: input.fullName.trim(),
      p_role: input.role,
    });
    if (error || !data) throw mapRpcError(error, 'Could not assign platform administrator.');
    return data as PlatformAdminProfile;
  },

  async manageTicket(input: {
    ticketId: string;
    status: TicketStatus;
    priority: TicketPriority;
    assignedTo: string | null;
    replyText?: string;
  }): Promise<SupportTicket> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_manage_ticket', {
      p_ticket_id: input.ticketId,
      p_status: input.status,
      p_priority: input.priority,
      p_assigned_to: input.assignedTo,
      p_reply_text: input.replyText ?? null,
    });
    if (error || !data) throw mapRpcError(error, 'Could not update support ticket.');
    return data as SupportTicket;
  },

  async sendNotification(input: {
    title: string;
    body: string;
    category: NotificationCategory;
    audienceType: NotificationAudience;
    targetGymIds: string[];
    targetPlanId: string | null;
  }): Promise<PlatformNotification> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_send_notification', {
      p_title: input.title,
      p_body: input.body,
      p_category: input.category,
      p_audience_type: input.audienceType,
      p_target_gym_ids: input.targetGymIds,
      p_target_plan_id: input.targetPlanId,
    });
    if (error || !data) throw mapRpcError(error, 'Could not send announcement.');
    return data as PlatformNotification;
  },

  async updateSettings(patch: Partial<PlatformSettings>): Promise<PlatformSettings> {
    const sb = getSupabaseClient();
    if (!sb) throw new ServiceError('VALIDATION', 'Supabase is not configured.');
    const { data, error } = await sb.rpc('super_admin_update_settings', {
      p_patch: patch,
    });
    if (error || !data) throw mapRpcError(error, 'Could not save platform settings.');
    return data as PlatformSettings;
  },
};
