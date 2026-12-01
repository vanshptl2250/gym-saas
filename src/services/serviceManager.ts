import { DemoGymService } from './demoService';
import type { GymDataService } from './gymService';
import { ServiceError } from './projections';
import { isSupabaseConfigured } from './supabaseClient';
import { SupabaseGymService } from './supabaseService';

export { ServiceError };

export type BackendMode = 'supabase' | 'demo';

const MODE_STORAGE_KEY = 'gym_os_backend_mode_v1';

function getInitialMode(): BackendMode {
  if (!isSupabaseConfigured) {
    return 'demo';
  }
  try {
    const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === 'demo' || saved === 'supabase') {
      return saved;
    }
  } catch {
    // Ignore storage read failures.
  }
  return 'supabase';
}

const demoInstance = new DemoGymService();
const supabaseInstance = new SupabaseGymService();

let currentMode: BackendMode = getInitialMode();

export function getBackendMode(): BackendMode {
  return currentMode;
}

export function setBackendMode(mode: BackendMode): void {
  if (mode === 'supabase' && !isSupabaseConfigured) {
    currentMode = 'demo';
    return;
  }
  currentMode = mode;
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors.
  }
}

export function getActiveService(): GymDataService {
  return currentMode === 'supabase' ? supabaseInstance : demoInstance;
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
      throw new ServiceError('VALIDATION', 'Sign-up is available in Supabase mode.');
    }
    return svc.signUpOwner(input);
  },
  createGymWorkspace: (input) => {
    const svc = getActiveService();
    if (!svc.createGymWorkspace) {
      throw new ServiceError('VALIDATION', 'Workspace setup is available in Supabase mode.');
    }
    return svc.createGymWorkspace(input);
  },
  signInDemoRole: (role) => {
    const svc = getActiveService();
    if (!svc.signInDemoRole) {
      throw new ServiceError('VALIDATION', 'Demo role sign-in is only available in Demo mode.');
    }
    return svc.signInDemoRole(role);
  },
  signOut: () => getActiveService().signOut(),
  resetDemoData: () => getActiveService().resetDemoData?.() ?? Promise.resolve(),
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
  checkInMember: (memberId, note) => getActiveService().checkInMember(memberId, note),
  getReports: (fromDate, toDate) => getActiveService().getReports(fromDate, toDate),
  getGymSettings: () => getActiveService().getGymSettings(),
  updateGymSettings: (patch) => getActiveService().updateGymSettings(patch),
};
