import type { AppRoute, StaffAssignableRole, UserRole } from '../types/domain';

export interface RoleCapabilities {
  label: string;
  shortLabel: string;
  deskSubtitle: string;
  summary: string;
  allowedRoutes: ReadonlySet<AppRoute>;
  viewFinancials: boolean;
  recordPayments: boolean;
  reversePayments: boolean;
  managePlans: boolean;
  assignPlans: boolean;
  manageMembers: boolean;
  markTodayAttendance: boolean;
  backfillAttendance: boolean;
  viewQrPoster: boolean;
  viewReports: boolean;
  manageSettings: boolean;
  manageStaff: boolean;
  manageBranches: boolean;
}

const ALL_ROUTES: ReadonlySet<AppRoute> = new Set([
  'dashboard',
  'members',
  'member-detail',
  'attendance',
  'payments',
  'plans',
  'reports',
  'staff',
  'branches',
  'subscription',
  'settings',
]);

const MANAGER_ROUTES: ReadonlySet<AppRoute> = new Set([
  'dashboard',
  'members',
  'member-detail',
  'attendance',
  'payments',
  'plans',
  'reports',
]);

const DESK_ROUTES: ReadonlySet<AppRoute> = new Set([
  'dashboard',
  'members',
  'member-detail',
  'attendance',
]);

export const ROLE_CAPABILITIES: Record<UserRole, RoleCapabilities> = {
  owner: {
    label: 'Gym Owner',
    shortLabel: 'Owner',
    deskSubtitle: 'Owner overview',
    summary:
      'Full access to revenue, dues, payments, reversals, plans, reports, attendance backfill, and staff roles.',
    allowedRoutes: ALL_ROUTES,
    viewFinancials: true,
    recordPayments: true,
    reversePayments: true,
    managePlans: true,
    assignPlans: true,
    manageMembers: true,
    markTodayAttendance: true,
    backfillAttendance: true,
    viewQrPoster: true,
    viewReports: true,
    manageSettings: true,
    manageStaff: true,
    manageBranches: true,
  },
  manager: {
    label: 'Branch Manager',
    shortLabel: 'Manager',
    deskSubtitle: 'Manager overview',
    summary:
      'Can manage members, plans, payments, reports, and today check-ins. No gym settings, staff admin, or reversals.',
    allowedRoutes: MANAGER_ROUTES,
    viewFinancials: true,
    recordPayments: true,
    reversePayments: false,
    managePlans: true,
    assignPlans: true,
    manageMembers: true,
    markTodayAttendance: true,
    backfillAttendance: false,
    viewQrPoster: true,
    viewReports: true,
    manageSettings: false,
    manageStaff: false,
    manageBranches: false,
  },
  receptionist: {
    label: 'Receptionist',
    shortLabel: 'Reception',
    deskSubtitle: 'Reception desk',
    summary:
      'Can register/edit members, assign existing plans to members, verify plan validity, mark today attendance, and display QR poster. Cannot create plans or view financials.',
    allowedRoutes: DESK_ROUTES,
    viewFinancials: false,
    recordPayments: false,
    reversePayments: false,
    managePlans: false,
    assignPlans: true,
    manageMembers: true,
    markTodayAttendance: true,
    backfillAttendance: false,
    viewQrPoster: true,
    viewReports: false,
    manageSettings: false,
    manageStaff: false,
    manageBranches: false,
  },
  trainer: {
    label: 'Floor Trainer',
    shortLabel: 'Trainer',
    deskSubtitle: 'Trainer desk',
    summary:
      'Floor access only: check in active members today and view membership validity. No contact editing, payments, dues, or admin tools.',
    allowedRoutes: DESK_ROUTES,
    viewFinancials: false,
    recordPayments: false,
    reversePayments: false,
    managePlans: false,
    assignPlans: false,
    manageMembers: false,
    markTodayAttendance: true,
    backfillAttendance: false,
    viewQrPoster: false,
    viewReports: false,
    manageSettings: false,
    manageStaff: false,
    manageBranches: false,
  },
};

export const ASSIGNABLE_STAFF_ROLES: Array<{
  role: StaffAssignableRole;
  label: string;
  summary: string;
}> = [
  {
    role: 'receptionist',
    label: ROLE_CAPABILITIES.receptionist.label,
    summary: ROLE_CAPABILITIES.receptionist.summary,
  },
  {
    role: 'trainer',
    label: ROLE_CAPABILITIES.trainer.label,
    summary: ROLE_CAPABILITIES.trainer.summary,
  },
  {
    role: 'manager',
    label: ROLE_CAPABILITIES.manager.label,
    summary: ROLE_CAPABILITIES.manager.summary,
  },
];

export function getRoleCapabilities(role: UserRole | string | undefined): RoleCapabilities {
  if (role && role in ROLE_CAPABILITIES) {
    return ROLE_CAPABILITIES[role as UserRole];
  }
  return ROLE_CAPABILITIES.receptionist;
}

export function canAccessRoute(role: UserRole | string | undefined, route: AppRoute): boolean {
  return getRoleCapabilities(role).allowedRoutes.has(route);
}
