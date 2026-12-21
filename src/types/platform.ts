export type PlatformAdminRole = 'super_admin' | 'platform_staff';

export interface PlatformAdminProfile {
  auth_user_id: string;
  full_name: string;
  email: string;
  role: PlatformAdminRole;
  active: boolean;
  two_factor_enforced: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaasPlan {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  monthly_price_paise: number;
  yearly_price_paise: number;
  trial_days: number;
  max_members: number | null;
  max_trainers: number | null;
  max_branches: number;
  features: string[];
  highlighted: boolean;
  sort_order: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicBranding {
  platform_name: string;
  support_email: string;
  currency: string;
  maintenance_mode: boolean;
  platform_status: 'operational' | 'degraded' | 'maintenance';
  app_version: string;
  trial_enabled?: boolean;
  default_trial_days?: number;
}

export interface PublicSaasCatalog {
  plans: SaasPlan[];
  branding: PublicBranding | null;
}

export type GymAccountStatus = 'active' | 'suspended';
export type GymSubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled';
export type BillingCycle = 'monthly' | 'yearly';

export interface PlatformGymRecord {
  id: string;
  name: string;
  city: string;
  phone: string;
  phone_country_code: string;
  account_status: GymAccountStatus;
  subscription_plan_id: string | null;
  plan_name: string;
  plan_slug: string;
  plan_monthly_paise: number;
  plan_yearly_paise: number;
  subscription_status: GymSubscriptionStatus;
  billing_cycle: BillingCycle;
  trial_ends_at: string | null;
  subscription_renews_at: string | null;
  created_at: string;
  owner_user_id: string | null;
  owner_name: string;
  owner_email: string;
  member_count: number;
  active_member_count: number;
  staff_count: number;
}

export type PlatformTransactionStatus = 'succeeded' | 'pending' | 'failed' | 'refunded';

export interface PlatformTransaction {
  id: string;
  gym_id: string;
  gym_name: string;
  plan_id: string | null;
  plan_name: string;
  transaction_ref: string;
  invoice_number: string;
  amount_paise: number;
  billing_cycle: BillingCycle;
  payment_method: string;
  status: PlatformTransactionStatus;
  is_gateway_verified: boolean;
  notes: string;
  paid_at: string;
  created_at: string;
}

export interface PlatformGymUser {
  auth_user_id: string;
  gym_id: string;
  gym_name: string;
  full_name: string;
  email: string;
  role: 'owner' | 'manager' | 'receptionist' | 'trainer';
  active: boolean;
  created_at: string;
}

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved';

export interface TicketReply {
  id: string;
  author_name: string;
  author_email: string;
  body: string;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  ticket_number: string;
  gym_id: string | null;
  gym_name?: string | null;
  requester_name: string;
  requester_email: string;
  subject: string;
  message: string;
  priority: TicketPriority;
  status: TicketStatus;
  assigned_to_user_id: string | null;
  replies: TicketReply[];
  created_at: string;
  updated_at: string;
}

export type NotificationCategory =
  | 'announcement'
  | 'payment_alert'
  | 'renewal_reminder'
  | 'registration_alert'
  | 'maintenance';

export type NotificationAudience = 'all_gyms' | 'selected_gyms' | 'plan_tier';

export interface PlatformNotification {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  audience_type: NotificationAudience;
  target_gym_ids: string[];
  target_plan_id: string | null;
  created_by_user_id: string | null;
  created_at: string;
}

export interface PlatformAuditLog {
  id: string;
  admin_user_id: string | null;
  admin_name: string;
  admin_email: string;
  action: string;
  target_type: string;
  target_id: string;
  target_label: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PlatformSettings {
  id: number;
  platform_name: string;
  support_email: string;
  currency: string;
  timezone: string;
  default_trial_days: number;
  trial_enabled?: boolean;
  grace_period_days: number;
  auto_renew_enabled: boolean;
  enforce_strong_passwords: boolean;
  session_timeout_minutes: number;
  require_admin_2fa: boolean;
  maintenance_mode: boolean;
  platform_status: 'operational' | 'degraded' | 'maintenance';
  app_version: string;
  updated_at: string;
}

export interface SuperAdminSnapshot {
  gyms: PlatformGymRecord[];
  plans: SaasPlan[];
  transactions: PlatformTransaction[];
  gym_users: PlatformGymUser[];
  platform_admins: PlatformAdminProfile[];
  tickets: SupportTicket[];
  notifications: PlatformNotification[];
  audit_logs: PlatformAuditLog[];
  settings: PlatformSettings;
}
