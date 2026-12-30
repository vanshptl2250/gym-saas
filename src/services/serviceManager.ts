import type { GymDataService } from './gymService';
import { ServiceError } from './projections';
import { SupabaseGymService } from './supabaseService';

export { ServiceError };

export type BackendMode = 'supabase';

const LEGACY_KEYS = [
  'gym_os_backend_mode_v1',
  'gym_os_demo_state_v1',
  'gym_os_demo_session_v1',
];

let supabaseInstance: SupabaseGymService | null = null;

function getSupabaseService(): SupabaseGymService {
  if (!supabaseInstance) {
    supabaseInstance = new SupabaseGymService();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        for (const key of LEGACY_KEYS) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage cleanup errors.
    }
  }
  return supabaseInstance;
}

export function getActiveService(): GymDataService {
  return getSupabaseService();
}

export const gymService: GymDataService = {
  get mode() {
    return getActiveService().mode;
  },
  invalidateCaches: (scope) => getActiveService().invalidateCaches?.(scope),
  getDatasetAgeMs: () => getActiveService().getDatasetAgeMs?.() ?? null,
  applyRemoteAttendancePatch: (gymId, patch) =>
    getActiveService().applyRemoteAttendancePatch?.(gymId, patch) ?? false,
  subscribeRealtime: (gymId, onRemoteChange) =>
    getActiveService().subscribeRealtime?.(gymId, onRemoteChange) ?? (() => {}),
  getSchemaStatus: () => getActiveService().getSchemaStatus?.() ?? Promise.resolve({ ready: true }),
  getSession: () => getActiveService().getSession(),
  getGymPlanLimits: () => getActiveService().getGymPlanLimits?.() ?? Promise.resolve(null),
  getMyGymAccessStatus: () =>
    getActiveService().getMyGymAccessStatus?.() ?? Promise.resolve('active' as const),
  getPendingWorkspaceSetup: () =>
    getActiveService().getPendingWorkspaceSetup?.() ?? Promise.resolve(null),
  signInWithCredentials: (email, password) =>
    getActiveService().signInWithCredentials(email, password),
  signInWithGoogle: (redirectTo) => {
    const svc = getActiveService();
    if (!svc.signInWithGoogle) {
      throw new ServiceError('VALIDATION', 'Google sign-in is unavailable.');
    }
    return svc.signInWithGoogle(redirectTo);
  },
  signUpOwner: (input) => {
    const svc = getActiveService();
    if (!svc.signUpOwner) {
      throw new ServiceError('VALIDATION', 'Owner registration is unavailable.');
    }
    return svc.signUpOwner(input);
  },
  createGymWorkspace: (input) => {
    const svc = getActiveService();
    if (!svc.createGymWorkspace) {
      throw new ServiceError('VALIDATION', 'Workspace setup is unavailable.');
    }
    return svc.createGymWorkspace(input);
  },
  signOut: () => getActiveService().signOut(),
  getDashboardSummary: () => getActiveService().getDashboardSummary(),
  listMembers: (filters) => getActiveService().listMembers(filters),
  getMemberDetail: (memberId) => getActiveService().getMemberDetail(memberId),
  createMember: (input) => getActiveService().createMember(input),
  updateMember: (memberId, input) => getActiveService().updateMember(memberId, input),
  listPlans: () => getActiveService().listPlans(),
  createPlan: (input) => getActiveService().createPlan(input),
  updatePlan: (planId, input) => getActiveService().updatePlan(planId, input),
  togglePlanActive: (planId) => getActiveService().togglePlanActive(planId),
  assignOrRenewMembership: (input) => getActiveService().assignOrRenewMembership(input),
  listPayments: (filters) => getActiveService().listPayments(filters),
  recordPayment: (input) => getActiveService().recordPayment(input),
  reversePayment: (paymentId, reason) => getActiveService().reversePayment(paymentId, reason),
  listAttendance: (dateIso) => getActiveService().listAttendance(dateIso),
  listTrialVisitors: () => getActiveService().listTrialVisitors?.() ?? Promise.resolve([]),
  checkInMember: (memberId, note, dateIso) =>
    getActiveService().checkInMember(memberId, note, dateIso),
  unmarkAttendance: (attendanceId) => getActiveService().unmarkAttendance(attendanceId),
  getQrGymInfo: (gymId) => getActiveService().getQrGymInfo?.(gymId) ?? Promise.resolve(null),
  qrCheckInByMemberCode: (gymId, memberCode) => {
    const svc = getActiveService();
    if (!svc.qrCheckInByMemberCode) {
      throw new ServiceError('VALIDATION', 'QR self check-in is unavailable.');
    }
    return svc.qrCheckInByMemberCode(gymId, memberCode);
  },
  qrRegisterTrialVisitor: (gymId, input) => {
    const svc = getActiveService();
    if (!svc.qrRegisterTrialVisitor) {
      throw new ServiceError('VALIDATION', 'Trial visitor registration is unavailable.');
    }
    return svc.qrRegisterTrialVisitor(gymId, input);
  },
  getReports: (fromDate, toDate) => getActiveService().getReports(fromDate, toDate),
  getGymSettings: () => getActiveService().getGymSettings(),
  updateGymSettings: (patch) => getActiveService().updateGymSettings(patch),
  uploadGymLogo: (file) => {
    const svc = getActiveService();
    if (!svc.uploadGymLogo) {
      throw new ServiceError('VALIDATION', 'Logo upload is unavailable.');
    }
    return svc.uploadGymLogo(file);
  },
  removeGymLogo: () => {
    const svc = getActiveService();
    if (!svc.removeGymLogo) {
      throw new ServiceError('VALIDATION', 'Logo removal is unavailable.');
    }
    return svc.removeGymLogo();
  },
  uploadReceiptPdfAndGetLink: (paymentId, pdfBytes) => {
    const svc = getActiveService();
    if (!svc.uploadReceiptPdfAndGetLink) {
      throw new ServiceError('VALIDATION', 'Receipt PDF sharing is unavailable.');
    }
    return svc.uploadReceiptPdfAndGetLink(paymentId, pdfBytes);
  },
  createStaffAccount: (input) => {
    const svc = getActiveService();
    if (!svc.createStaffAccount) {
      throw new ServiceError('VALIDATION', 'Staff provisioning is unavailable.');
    }
    return svc.createStaffAccount(input);
  },
  createReceptionistAccount: (input) => {
    const svc = getActiveService();
    if (!svc.createReceptionistAccount) {
      throw new ServiceError('VALIDATION', 'Receptionist provisioning is unavailable.');
    }
    return svc.createReceptionistAccount(input);
  },
  updateStaffRole: (authUserId, role) => {
    const svc = getActiveService();
    if (!svc.updateStaffRole) {
      throw new ServiceError('VALIDATION', 'Staff role update is unavailable.');
    }
    return svc.updateStaffRole(authUserId, role);
  },
  updateStaffProfile: (authUserId, patch) => {
    const svc = getActiveService();
    if (!svc.updateStaffProfile) {
      throw new ServiceError('VALIDATION', 'Staff profile update is unavailable.');
    }
    return svc.updateStaffProfile(authUserId, patch);
  },
  toggleStaffActive: (authUserId, active) => {
    const svc = getActiveService();
    if (!svc.toggleStaffActive) {
      throw new ServiceError('VALIDATION', 'Staff status update is unavailable.');
    }
    return svc.toggleStaffActive(authUserId, active);
  },
  removeStaffAccount: (authUserId) => {
    const svc = getActiveService();
    if (!svc.removeStaffAccount) {
      throw new ServiceError('VALIDATION', 'Staff removal is unavailable.');
    }
    return svc.removeStaffAccount(authUserId);
  },
  resetStaffPassword: (authUserId, newPassword) => {
    const svc = getActiveService();
    if (!svc.resetStaffPassword) {
      throw new ServiceError('VALIDATION', 'Staff password reset is unavailable.');
    }
    return svc.resetStaffPassword(authUserId, newPassword);
  },
  listEnterpriseBranches: () => {
    const svc = getActiveService();
    if (!svc.listEnterpriseBranches) {
      return Promise.resolve([]);
    }
    return svc.listEnterpriseBranches();
  },
  createEnterpriseBranch: (input) => {
    const svc = getActiveService();
    if (!svc.createEnterpriseBranch) {
      throw new ServiceError('VALIDATION', 'Branch creation is unavailable.');
    }
    return svc.createEnterpriseBranch(input);
  },
  resetEnterpriseBranchPassword: (branchGymId, newPassword) => {
    const svc = getActiveService();
    if (!svc.resetEnterpriseBranchPassword) {
      throw new ServiceError('VALIDATION', 'Branch password reset is unavailable.');
    }
    return svc.resetEnterpriseBranchPassword(branchGymId, newPassword);
  },
  toggleEnterpriseBranchStatus: (branchGymId, active) => {
    const svc = getActiveService();
    if (!svc.toggleEnterpriseBranchStatus) {
      throw new ServiceError('VALIDATION', 'Branch status update is unavailable.');
    }
    return svc.toggleEnterpriseBranchStatus(branchGymId, active);
  },
};
