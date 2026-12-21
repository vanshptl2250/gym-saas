export type StaffAssignableRole = 'manager' | 'receptionist' | 'trainer';
export type UserRole = 'owner' | StaffAssignableRole;

export type AppRoute =
  | 'dashboard'
  | 'members'
  | 'member-detail'
  | 'plans'
  | 'payments'
  | 'attendance'
  | 'reports'
  | 'staff'
  | 'branches'
  | 'subscription'
  | 'settings';

export type DuplicateCheckinRule = 'block_same_day' | 'allow_with_note';

export interface GymTenant {
  id: string;
  name: string;
  city: string;
  phone: string;
  phone_country_code: string;
  logo_url?: string | null;
  timezone: 'Asia/Kolkata';
  currency: 'INR';
  duplicate_checkin_rule: DuplicateCheckinRule;
  created_at: string;
}

export interface UserProfile {
  auth_user_id: string;
  gym_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

export type MemberAccountStatus = 'active' | 'inactive';

export interface Member {
  id: string;
  gym_id: string;
  member_code: string;
  full_name: string;
  phone: string;
  phone_country_code: string;
  email?: string;
  date_of_birth?: string;
  joined_at: string;
  notes: string;
  status: MemberAccountStatus;
  created_at: string;
  updated_at: string;
}

export interface MembershipPlan {
  id: string;
  gym_id: string;
  name: string;
  duration_days: number;
  price_paise: number;
  description: string;
  active: boolean;
}

export type MembershipRecordStatus = 'active' | 'expired' | 'upcoming' | 'cancelled';

export interface MemberMembership {
  id: string;
  gym_id: string;
  member_id: string;
  plan_id: string;
  plan_name_snapshot: string;
  plan_price_paise: number;
  start_date: string;
  end_date: string;
  status: MembershipRecordStatus;
  created_at: string;
}

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';
export type PaymentEntryType = 'payment' | 'reversal';

export interface Payment {
  id: string;
  gym_id: string;
  member_id: string;
  membership_id?: string;
  receipt_number: string;
  entry_type: PaymentEntryType;
  reverses_payment_id?: string;
  amount_paise: number;
  payment_date: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
  is_gateway_verified: false;
  recorded_by: string;
  created_at: string;
}

export interface Attendance {
  id: string;
  gym_id: string;
  member_id: string;
  checked_in_at: string;
  checkin_date_ist: string;
  recorded_by: string | null;
  note: string;
}

export interface QrGymInfo {
  gym_id: string;
  gym_name: string;
  city: string;
  logo_url?: string | null;
  qr_enabled?: boolean;
}

export interface QrCheckinResult {
  attendance_id: string;
  gym_name: string;
  member_id: string;
  member_name: string;
  member_code: string;
  checked_in_at: string;
  checkin_date_ist: string;
  already_checked_in: boolean;
}

export type ValidityBadge = 'active' | 'expiring_soon' | 'upcoming' | 'expired' | 'none';
export type PaymentStatusBadge = 'paid' | 'partial' | 'unpaid' | 'no_plan';

export interface MemberSummary extends Member {
  latest_membership: MemberMembership | null;
  validity: ValidityBadge;
  days_remaining: number | null;
  payment_status: PaymentStatusBadge;
  outstanding_dues_paise: number;
  last_checkin_at: string | null;
}

export interface MembershipWithFinancials extends MemberMembership {
  effective_validity: ValidityBadge;
  paid_paise: number;
  due_paise: number;
  payment_status: PaymentStatusBadge;
}

export interface PaymentView extends Payment {
  member_name: string;
  member_code: string;
  member_phone: string;
  member_phone_country_code: string;
  member_email?: string;
  plan_name?: string;
  is_reversed: boolean;
  recorded_by_name: string;
}

export interface AttendanceView extends Attendance {
  member_name: string;
  member_code: string;
  member_phone: string;
  member_phone_country_code: string;
  validity_at_view: ValidityBadge;
  days_remaining_at_view: number | null;
  recorded_by_name: string;
}

export interface DailyAttendancePoint {
  date: string;
  day_label: string;
  full_label: string;
  count: number;
}

export interface MembershipStatusBreakdown {
  active: number;
  expiring_soon: number;
  expired: number;
  upcoming: number;
  no_plan: number;
}

export interface DashboardSummary {
  today_ist: string;
  total_members: number;
  active_memberships: number;
  expiring_within_7_days: number;
  expired_memberships: number;
  outstanding_dues_paise: number;
  members_with_dues_count: number;
  today_checkins_count: number;
  today_collections_paise: number;
  month_collections_paise: number;
  attendance_series_14d: DailyAttendancePoint[];
  membership_breakdown: MembershipStatusBreakdown;
  expiring_members: MemberSummary[];
  dues_members: MemberSummary[];
  recent_checkins: AttendanceView[];
}

export interface SessionContext {
  mode: 'supabase';
  user: UserProfile;
  gym: GymTenant;
}

export interface GymPlanLimits {
  plan_id: string | null;
  plan_slug: string | null;
  plan_name: string;
  max_members: number | null;
  current_members: number;
  max_trainers: number | null;
  current_trainers: number;
  max_branches: number;
  current_branches?: number;
  subscription_status: string | null;
  trial_ends_at: string | null;
  qr_attendance_enabled?: boolean;
  custom_logo_enabled?: boolean;
  whatsapp_broadcast_enabled?: boolean;
  reports_enabled?: boolean;
  excel_import_enabled?: boolean;
  branches_enabled?: boolean;
  is_child_branch?: boolean;
}

export interface EnterpriseBranch {
  gym_id: string;
  name: string;
  city: string;
  phone: string;
  phone_country_code: string;
  account_status: 'active' | 'suspended';
  subscription_status: string;
  member_count: number;
  staff_count: number;
  owner_user_id: string | null;
  owner_name: string;
  owner_email: string;
  owner_active: boolean;
  created_at: string;
}

export interface CreateEnterpriseBranchInput {
  branch_name: string;
  city: string;
  phone: string;
  phone_country_code?: string;
  owner_name: string;
  owner_email: string;
  password: string;
}

export interface TrialVisitor {
  id: string;
  gym_id: string;
  full_name: string;
  phone: string;
  address: string;
  notes: string;
  visit_date_ist: string;
  visited_at: string;
  created_at: string;
}

export interface QrTrialVisitorInput {
  full_name: string;
  phone: string;
  address: string;
  notes?: string;
}

export interface QrTrialVisitorResult {
  id: string;
  gym_name: string;
  full_name: string;
  phone: string;
  address: string;
  notes: string;
  visit_date_ist: string;
  visited_at: string;
}
