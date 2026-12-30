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
  MembershipWithFinancials,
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

export interface MemberInput {
  full_name: string;
  phone: string;
  phone_country_code?: string;
  email?: string;
  date_of_birth?: string;
  joined_at: string;
  notes: string;
  status: 'active' | 'inactive';
}

export interface PlanInput {
  name: string;
  duration_days: number;
  price_paise: number;
  description: string;
}

export interface AssignMembershipInput {
  member_id: string;
  plan_id: string;
  start_date: string;
  initial_payment?: {
    amount_paise: number;
    method: PaymentMethod;
    payment_date: string;
    reference: string;
    notes: string;
  };
}

export interface RecordPaymentInput {
  member_id: string;
  membership_id?: string;
  amount_paise: number;
  payment_date: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
}

export interface MemberDetailResult {
  member: MemberSummary;
  memberships: MembershipWithFinancials[];
  payments: PaymentView[];
  attendance: AttendanceView[];
}

export interface ReportsSnapshot {
  from_date: string;
  to_date: string;
  total_collected_paise: number;
  total_reversed_paise: number;
  net_collections_paise: number;
  by_method: Array<{ method: PaymentMethod; count: number; net_paise: number }>;
  expiring_soon_count: number;
  expired_count: number;
  outstanding_dues_paise: number;
  attendance_in_range: number;
}

export interface SignUpResult {
  needsEmailConfirmation: boolean;
  needsWorkspaceSetup: boolean;
  session: SessionContext | null;
}

export interface WorkspaceSetupPrompt {
  email: string;
  suggestedName: string;
}

export interface SchemaHealth {
  ready: boolean;
  reason?: string;
}

export interface RemoteAttendancePatch {
  action: 'upsert' | 'delete';
  record?: Attendance;
  attendanceId?: string;
}

export interface GymDataService {
  readonly mode: 'supabase';
  invalidateCaches?(scope?: 'dataset' | 'all'): void;
  getDatasetAgeMs?(): number | null;
  applyRemoteAttendancePatch?(gymId: string, patch: RemoteAttendancePatch): boolean;
  subscribeRealtime?(gymId: string, onRemoteChange: (event?: RemoteAttendancePatch) => void): () => void;
  subscribeAccessRealtime?(gymId: string, authUserId: string, onAccessChange: () => void): () => void;
  getSchemaStatus?(): Promise<SchemaHealth>;
  getSession(): Promise<SessionContext | null>;
  getGymPlanLimits?(): Promise<GymPlanLimits | null>;
  getMyGymAccessStatus?(): Promise<'active' | 'suspended' | 'trial_expired' | 'user_disabled' | 'none'>;
  getPendingWorkspaceSetup?(): Promise<WorkspaceSetupPrompt | null>;
  signInWithCredentials(email: string, password: string): Promise<SessionContext>;
  signInWithGoogle?(redirectTo?: string): Promise<void>;
  signUpOwner?(input: { full_name: string; email: string; password: string }): Promise<SignUpResult>;
  createGymWorkspace?(input: {
    gym_name: string;
    city: string;
    phone: string;
    phone_country_code?: string;
    owner_name: string;
    plan_slug?: string;
  }): Promise<SessionContext>;
  signOut(): Promise<void>;

  getDashboardSummary(): Promise<DashboardSummary>;

  listMembers(filters?: { search?: string; validity?: string; duesOnly?: boolean }): Promise<MemberSummary[]>;
  getMemberDetail(memberId: string): Promise<MemberDetailResult>;
  createMember(input: MemberInput): Promise<Member>;
  updateMember(memberId: string, input: MemberInput): Promise<Member>;

  listPlans(): Promise<MembershipPlan[]>;
  createPlan(input: PlanInput): Promise<MembershipPlan>;
  updatePlan(planId: string, input: PlanInput & { active: boolean }): Promise<MembershipPlan>;
  togglePlanActive(planId: string): Promise<MembershipPlan>;

  assignOrRenewMembership(input: AssignMembershipInput): Promise<MemberMembership>;

  listPayments(filters?: { method?: PaymentMethod | 'all'; search?: string }): Promise<PaymentView[]>;
  recordPayment(input: RecordPaymentInput): Promise<PaymentView>;
  reversePayment(paymentId: string, reason: string): Promise<PaymentView>;

  listAttendance(dateIso?: string): Promise<AttendanceView[]>;
  listTrialVisitors?(): Promise<TrialVisitor[]>;
  checkInMember(memberId: string, note?: string, dateIso?: string): Promise<AttendanceView>;
  unmarkAttendance(attendanceId: string): Promise<void>;
  getQrGymInfo?(gymId: string): Promise<QrGymInfo | null>;
  qrCheckInByMemberCode?(gymId: string, memberCode: string): Promise<QrCheckinResult>;
  qrRegisterTrialVisitor?(gymId: string, input: QrTrialVisitorInput): Promise<QrTrialVisitorResult>;

  getReports(fromDate: string, toDate: string): Promise<ReportsSnapshot>;

  getGymSettings(): Promise<{ gym: GymTenant; staff: UserProfile[] }>;
  updateGymSettings(patch: {
    name: string;
    city: string;
    phone: string;
    phone_country_code?: string;
    duplicate_checkin_rule?: DuplicateCheckinRule;
    logo_url?: string | null;
  }): Promise<GymTenant>;
  uploadGymLogo?(file: File): Promise<GymTenant>;
  removeGymLogo?(): Promise<GymTenant>;
  uploadReceiptPdfAndGetLink?(
    input: {
      paymentId: string;
      memberCode: string;
      receiptNumber: string;
    },
    pdfBytes: Uint8Array<ArrayBuffer>,
  ): Promise<string>;
  createStaffAccount?(input: {
    full_name: string;
    email: string;
    password: string;
    role: StaffAssignableRole;
  }): Promise<UserProfile>;
  createReceptionistAccount?(input: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<UserProfile>;
  updateStaffRole?(authUserId: string, role: StaffAssignableRole): Promise<UserProfile>;
  updateStaffProfile?(
    authUserId: string,
    patch: { full_name: string; email?: string; role: StaffAssignableRole },
  ): Promise<UserProfile>;
  toggleStaffActive?(authUserId: string, active: boolean): Promise<UserProfile>;
  removeStaffAccount?(authUserId: string): Promise<void>;
  resetStaffPassword?(authUserId: string, newPassword: string): Promise<void>;
  listEnterpriseBranches?(): Promise<EnterpriseBranch[]>;
  createEnterpriseBranch?(input: CreateEnterpriseBranchInput): Promise<EnterpriseBranch>;
  resetEnterpriseBranchPassword?(branchGymId: string, newPassword: string): Promise<void>;
  toggleEnterpriseBranchStatus?(branchGymId: string, active: boolean): Promise<void>;
}
