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
  getSchemaStatus: () => getActiveService().getSchemaStatus?.() ?? Promise.resolve({ ready: true }),
  getSession: () => getActiveService().getSession(),
  getPendingWorkspaceSetup: () =>
    getActiveService().getPendingWorkspaceSetup?.() ?? Promise.resolve(null),
  signInWithCredentials: (email, password) =>
    getActiveService().signInWithCredentials(email, password),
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
  togglePlanActive: (planId) => getActiveService().togglePlanActive(planId),
  assignOrRenewMembership: (input) => getActiveService().assignOrRenewMembership(input),
  listPayments: (filters) => getActiveService().listPayments(filters),
  recordPayment: (input) => getActiveService().recordPayment(input),
  reversePayment: (paymentId, reason) => getActiveService().reversePayment(paymentId, reason),
  listAttendance: (dateIso) => getActiveService().listAttendance(dateIso),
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
  getReports: (fromDate, toDate) => getActiveService().getReports(fromDate, toDate),
  getGymSettings: () => getActiveService().getGymSettings(),
  updateGymSettings: (patch) => getActiveService().updateGymSettings(patch),
  createReceptionistAccount: (input) => {
    const svc = getActiveService();
    if (!svc.createReceptionistAccount) {
      throw new ServiceError('VALIDATION', 'Receptionist provisioning is unavailable.');
    }
    return svc.createReceptionistAccount(input);
  },
  toggleStaffActive: (authUserId, active) => {
    const svc = getActiveService();
    if (!svc.toggleStaffActive) {
      throw new ServiceError('VALIDATION', 'Staff status update is unavailable.');
    }
    return svc.toggleStaffActive(authUserId, active);
  },
};
