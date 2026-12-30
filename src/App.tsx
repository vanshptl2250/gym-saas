import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { IconShield } from './components/Icons';
import { PageLoader } from './components/PageLoader';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { syncDocumentFavicon } from './lib/favicon';
import { canAccessRoute, getRoleCapabilities } from './lib/permissions';
import { navigateToPath, parseAppLocation, type ParsedLocation } from './lib/router';
import { subscribeGymMutation } from './lib/sync';
import type { RemoteAttendancePatch, WorkspaceSetupPrompt } from './services/gymService';
import { gymService } from './services/serviceManager';
import {
  clearUserRecoveryPending,
  isUserRecoveryPending,
  subscribeUserRecovery,
} from './services/supabaseClient';
import type { AppRoute, Member, MemberSummary, PaymentView, SessionContext } from './types/domain';

const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const LoginView = lazy(() =>
  import('./components/LoginView').then((m) => ({ default: m.LoginView })),
);
const AppShell = lazy(() =>
  import('./components/AppShell').then((m) => ({ default: m.AppShell })),
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView })),
);
const ForgotPasswordView = lazy(() =>
  import('./components/ForgotPasswordView').then((m) => ({ default: m.ForgotPasswordView })),
);
const WorkspaceSetupView = lazy(() =>
  import('./components/WorkspaceSetupView').then((m) => ({ default: m.WorkspaceSetupView })),
);
const loadMembersView = () => import('./components/MembersView');
const loadMemberDetailView = () => import('./components/MemberDetailView');
const loadPlansView = () => import('./components/PlansView');
const loadPaymentsView = () => import('./components/PaymentsView');
const loadAttendanceView = () => import('./components/AttendanceView');
const loadReportsView = () => import('./components/ReportsView');
const loadStaffView = () => import('./components/StaffView');
const loadBranchesView = () => import('./components/BranchesView');
const loadMyPlanView = () => import('./components/MyPlanView');
const loadSettingsView = () => import('./components/SettingsView');

const MembersView = lazy(() =>
  loadMembersView().then((m) => ({ default: m.MembersView })),
);
const MemberDetailView = lazy(() =>
  loadMemberDetailView().then((m) => ({ default: m.MemberDetailView })),
);
const PlansView = lazy(() =>
  loadPlansView().then((m) => ({ default: m.PlansView })),
);
const PaymentsView = lazy(() =>
  loadPaymentsView().then((m) => ({ default: m.PaymentsView })),
);
const AttendanceView = lazy(() =>
  loadAttendanceView().then((m) => ({ default: m.AttendanceView })),
);
const ReportsView = lazy(() =>
  loadReportsView().then((m) => ({ default: m.ReportsView })),
);
const StaffView = lazy(() =>
  loadStaffView().then((m) => ({ default: m.StaffView })),
);
const BranchesView = lazy(() =>
  loadBranchesView().then((m) => ({ default: m.BranchesView })),
);
const MyPlanView = lazy(() =>
  loadMyPlanView().then((m) => ({ default: m.MyPlanView })),
);
const SettingsView = lazy(() =>
  loadSettingsView().then((m) => ({ default: m.SettingsView })),
);
const prefetchedRoutes = new Set<AppRoute>();

function prefetchRouteModule(targetRoute: AppRoute) {
  if (prefetchedRoutes.has(targetRoute)) return;
  prefetchedRoutes.add(targetRoute);
  switch (targetRoute) {
    case 'members':
      void loadMembersView();
      break;
    case 'member-detail':
      void loadMemberDetailView();
      break;
    case 'plans':
      void loadPlansView();
      break;
    case 'payments':
      void loadPaymentsView();
      break;
    case 'attendance':
      void loadAttendanceView();
      break;
    case 'reports':
      void loadReportsView();
      break;
    case 'staff':
      void loadStaffView();
      break;
    case 'branches':
      void loadBranchesView();
      break;
    case 'subscription':
      void loadMyPlanView();
      break;
    case 'settings':
      void loadSettingsView();
      break;
    default:
      break;
  }
}
const loadMemberFormDialog = () => import('./components/MemberFormDialog');
const loadAssignPlanDialog = () => import('./components/AssignPlanDialog');
const loadRecordPaymentDialog = () => import('./components/RecordPaymentDialog');
const loadReceiptDialog = () => import('./components/ReceiptDialog');
const loadQrCheckinView = () => import('./components/QrCheckinView');

const MemberFormDialog = lazy(() =>
  loadMemberFormDialog().then((m) => ({ default: m.MemberFormDialog })),
);
const AssignMembershipDialog = lazy(() =>
  loadAssignPlanDialog().then((m) => ({
    default: m.AssignMembershipDialog,
  })),
);
const RecordPaymentDialog = lazy(() =>
  loadRecordPaymentDialog().then((m) => ({ default: m.RecordPaymentDialog })),
);
const ReceiptDialog = lazy(() =>
  loadReceiptDialog().then((m) => ({ default: m.ReceiptDialog })),
);
const QrCheckinView = lazy(() =>
  loadQrCheckinView().then((m) => ({ default: m.QrCheckinView })),
);

function readQrGymIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URL(window.location.href).searchParams.get('checkin');
  return val && val.trim() ? val.trim() : null;
}

function readPlanFromSearch(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const val = new URL(window.location.href).searchParams.get('plan');
  return val && val.trim() ? val.trim().toLowerCase() : undefined;
}

function isStandaloneDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard | GYM OS',
  members: 'Members | GYM OS',
  'member-detail': 'Member Profile | GYM OS',
  plans: 'Membership Plans | GYM OS',
  payments: 'Payments & Receipts | GYM OS',
  attendance: 'Attendance | GYM OS',
  reports: 'Reports | GYM OS',
  staff: 'Staff Management | GYM OS',
  branches: 'Branch Logins | GYM OS',
  subscription: 'My Plan & Upgrade | GYM OS',
  settings: 'Gym Settings | GYM OS',
};

export function App() {
  const [qrGymId, setQrGymId] = useState<string | null>(() => readQrGymIdFromUrl());
  const [locationState, setLocationState] = useState<ParsedLocation>(() => {
    if (typeof window === 'undefined') return { area: 'public', section: 'home' };
    const parsed = parseAppLocation(window.location.pathname);
    if (parsed.area === 'public' && isStandaloneDesktopApp()) {
      return { area: 'login' };
    }
    return parsed;
  });
  const [selectedPlanSlug, setSelectedPlanSlug] = useState<string | undefined>(() =>
    readPlanFromSearch(),
  );

  const [session, setSession] = useState<SessionContext | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(() => isUserRecoveryPending());
  const [gymSuspended, setGymSuspended] = useState(false);
  const [trialExpired, setTrialExpired] = useState(false);
  const [workspacePrompt, setWorkspacePrompt] = useState<WorkspaceSetupPrompt | null>(null);
  const [booting, setBooting] = useState(true);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [quickMembers, setQuickMembers] = useState<MemberSummary[]>([]);

  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [assignMember, setAssignMember] = useState<MemberSummary | null>(null);
  const [assignFallbackProfileId, setAssignFallbackProfileId] = useState<string | null>(null);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentMemberId, setPaymentMemberId] = useState<string | undefined>(undefined);

  const [receiptPayment, setReceiptPayment] = useState<PaymentView | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const lastExternalSyncRef = useRef(0);

  useEffect(() => {
    const syncUrl = () => {
      setQrGymId(readQrGymIdFromUrl());
      setLocationState(parseAppLocation(window.location.pathname));
      setSelectedPlanSlug(readPlanFromSearch());
    };
    window.addEventListener('popstate', syncUrl);
    return () => window.removeEventListener('popstate', syncUrl);
  }, []);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const syncRecovery = () => {
      setRecoveryMode(true);
    };
    const unsubRecovery = subscribeUserRecovery(syncRecovery);
    if (isUserRecoveryPending()) {
      setRecoveryMode(true);
    }

    async function bootstrap() {
      try {
        const sess = await gymService.getSession().catch(() => null);
        if (sess) {
          setSession(sess);
          setGymSuspended(false);
          setTrialExpired(false);
          return;
        }
        const accessStatus = (await gymService.getMyGymAccessStatus?.().catch(() => 'none')) ?? 'none';
        if (accessStatus === 'suspended') {
          setGymSuspended(true);
          return;
        }
        if (accessStatus === 'trial_expired') {
          setTrialExpired(true);
          return;
        }
        if (accessStatus === 'user_disabled') {
          await gymService.signOut().catch(() => {});
          pushToast('error', 'Your staff account has been disabled by your Gym Owner.');
          return;
        }
        const pending = await gymService.getPendingWorkspaceSetup?.();
        if (pending) {
          setWorkspacePrompt(pending);
        }
      } catch {
        setSession(null);
      } finally {
        setBooting(false);
      }
    }
    bootstrap();

    return () => {
      unsubRecovery();
    };
  }, []);

  const sessionKey = session
    ? `${session.mode}:${session.gym.id}:${session.user.auth_user_id}:${session.user.role}:${session.gym.name}`
    : null;

  useEffect(() => {
    if (!sessionKey) {
      setQuickMembers([]);
      return;
    }
    let cancelled = false;
    gymService
      .listMembers()
      .then((list) => {
        if (!cancelled) setQuickMembers(list);
      })
      .catch(() => {
        if (!cancelled) setQuickMembers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionKey, refreshKey]);

  useEffect(() => {
    const gymId = session?.gym.id;
    if (!gymId) return;

    const triggerFullSync = (minCooldownMs = 0) => {
      const now = Date.now();
      if (minCooldownMs > 0 && now - lastExternalSyncRef.current < minCooldownMs) {
        return;
      }
      lastExternalSyncRef.current = now;
      gymService.invalidateCaches?.('dataset');
      setRefreshKey((k) => k + 1);
      gymService.getSession().then((s) => {
        if (!s) return;
        setSession((prev) => {
          if (
            prev &&
            prev.mode === s.mode &&
            prev.user.auth_user_id === s.user.auth_user_id &&
            prev.user.role === s.user.role &&
            prev.gym.name === s.gym.name &&
            prev.gym.city === s.gym.city &&
            prev.gym.phone === s.gym.phone &&
            (prev.gym.logo_url ?? null) === (s.gym.logo_url ?? null) &&
            prev.gym.duplicate_checkin_rule === s.gym.duplicate_checkin_rule
          ) {
            return prev;
          }
          return s;
        });
      });
    };

    const handleAttendanceEvent = (patch?: RemoteAttendancePatch) => {
      if (patch && gymService.applyRemoteAttendancePatch?.(gymId, patch)) {
        setRefreshKey((k) => k + 1);
        return;
      }
      triggerFullSync(400);
    };

    const unsubCrossTab = subscribeGymMutation(gymId, (payload) => {
      if (payload.kind === 'attendance_upsert' && payload.attendance) {
        handleAttendanceEvent({ action: 'upsert', record: payload.attendance });
        return;
      }
      if (payload.kind === 'attendance_delete' && payload.deletedAttendanceId) {
        handleAttendanceEvent({ action: 'delete', attendanceId: payload.deletedAttendanceId });
        return;
      }
      triggerFullSync(300);
    });

    const unsubRealtime =
      gymService.subscribeRealtime?.(gymId, (event) => handleAttendanceEvent(event)) ??
      (() => {});

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const ageMs = gymService.getDatasetAgeMs?.() ?? null;
      if (ageMs === null || ageMs >= 30_000) {
        triggerFullSync(10_000);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        const ageMs = gymService.getDatasetAgeMs?.() ?? null;
        if (ageMs === null || ageMs >= 55_000) {
          triggerFullSync(55_000);
        }
      }
    }, 60_000);

    window.addEventListener('focus', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubCrossTab();
      unsubRealtime();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [session?.gym.id]);

  useEffect(() => {
    const gymId = session?.gym.id;
    const authUserId = session?.user.auth_user_id;
    if (!gymId || !authUserId) return;

    let cancelled = false;
    let checking = false;

    const checkAccess = async () => {
      if (cancelled || checking) return;
      checking = true;
      try {
        const status = await gymService.getMyGymAccessStatus?.();
        if (cancelled || !status || status === 'active') return;
        gymService.invalidateCaches?.('all');
        if (status === 'suspended') {
          setSession(null);
          setGymSuspended(true);
          return;
        }
        if (status === 'trial_expired') {
          setSession(null);
          setTrialExpired(true);
          return;
        }
        await gymService.signOut().catch(() => {});
        if (!cancelled) {
          setSession(null);
          setGymSuspended(false);
          setTrialExpired(false);
          pushToast('error', 'Your account access has been disabled or removed.');
        }
      } catch {
        // Ignore transient network errors during background access check
      } finally {
        checking = false;
      }
    };

    const unsubAccessRealtime =
      gymService.subscribeAccessRealtime?.(gymId, authUserId, () => {
        void checkAccess();
      }) ?? (() => {});

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkAccess();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkAccess();
      }
    }, 60_000);

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      cancelled = true;
      unsubAccessRealtime();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [session?.gym.id, session?.user.auth_user_id, pushToast]);

  useEffect(() => {
    if (!sessionKey || !session) return;
    const role = session.user.role;
    const roleCaps = getRoleCapabilities(role);
    const warmCoreWorkspace = () => {
      prefetchRouteModule('attendance');
      prefetchRouteModule('members');
      prefetchRouteModule('member-detail');
      if (roleCaps.managePlans) prefetchRouteModule('plans');
      if (roleCaps.viewFinancials) prefetchRouteModule('payments');
      if (roleCaps.viewReports) prefetchRouteModule('reports');
      if (roleCaps.manageStaff) prefetchRouteModule('staff');
      if (roleCaps.manageSettings) {
        prefetchRouteModule('subscription');
        prefetchRouteModule('settings');
      }

      if (roleCaps.manageMembers) void loadMemberFormDialog();
      if (roleCaps.assignPlans) void loadAssignPlanDialog();
      if (roleCaps.recordPayments) {
        void loadRecordPaymentDialog();
        void loadReceiptDialog();
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmCoreWorkspace, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warmCoreWorkspace, 300);
    return () => window.clearTimeout(timer);
  }, [sessionKey, session?.user.role]);

  const caps = session ? getRoleCapabilities(session.user.role) : null;
  const effectiveRoute: AppRoute =
    session && canAccessRoute(session.user.role, route) ? route : 'dashboard';

  useEffect(() => {
    if (qrGymId) return;
    if (recoveryMode) {
      document.title = 'Set New Password | GYM OS';
      return;
    }
    if (locationState.area === 'forgot-password') {
      document.title = 'Reset Password | GYM OS';
      return;
    }
    if (locationState.area === 'not-found' && !isStandaloneDesktopApp()) {
      document.title = 'Page Not Found | GYM OS';
      return;
    }

    if (locationState.area === 'public' && !isStandaloneDesktopApp()) {
      document.title =
        locationState.section === 'home'
          ? 'GYM OS — Your Gym. Your Business. Under Control.'
          : `${locationState.section[0].toUpperCase()}${locationState.section.slice(1)} | GYM OS`;
      return;
    }
    if (workspacePrompt && (locationState.area === 'setup' || locationState.area === 'desk')) {
      document.title = 'Set Up Gym Workspace | GYM OS';
      return;
    }
    if (!session && locationState.area === 'register') {
      document.title = 'Create Account | GYM OS';
      return;
    }
    document.title = session ? ROUTE_TITLES[effectiveRoute] : 'Sign in | GYM OS';
  }, [qrGymId, recoveryMode, locationState, session, workspacePrompt, effectiveRoute]);

  useEffect(() => {
    if (qrGymId) return;
    if (locationState.area === 'desk' && session?.gym?.logo_url) {
      syncDocumentFavicon(session.gym.logo_url);
      return;
    }
    syncDocumentFavicon(null);
  }, [qrGymId, locationState.area, session?.gym?.logo_url]);

  useEffect(() => {
    if (isStandaloneDesktopApp() && window.location.pathname === '/') {
      navigateToPath(session ? '/desk' : '/login', true);
    }
  }, [session]);

  function bumpRefresh(refreshSession = false) {
    setRefreshKey((k) => k + 1);
    if (!refreshSession) return;
    gymService.getSession().then((s) => {
      if (!s) return;
      setSession((prev) => {
        if (
          prev &&
          prev.mode === s.mode &&
          prev.user.auth_user_id === s.user.auth_user_id &&
          prev.user.role === s.user.role &&
          prev.gym.name === s.gym.name &&
          prev.gym.city === s.gym.city &&
          prev.gym.phone === s.gym.phone &&
          (prev.gym.logo_url ?? null) === (s.gym.logo_url ?? null) &&
          prev.gym.duplicate_checkin_rule === s.gym.duplicate_checkin_rule
        ) {
          return prev;
        }
        return s;
      });
    });
  }

  function navigateDirectlyToProfile(memberId: string) {
    setSelectedMemberId(memberId);
    setRoute('member-detail');
  }

  function openMemberProfile(memberId: string, knownMember?: MemberSummary) {
    const candidate = knownMember ?? quickMembers.find((m) => m.id === memberId);
    if (
      caps?.assignPlans &&
      candidate &&
      (candidate.status === 'inactive' || candidate.validity === 'expired')
    ) {
      setAssignMember(candidate);
      setAssignFallbackProfileId(candidate.id);
      return;
    }
    navigateDirectlyToProfile(memberId);
  }

  function openQrScanner(gymId: string) {
    const url = new URL(window.location.href);
    url.searchParams.set('checkin', gymId);
    window.history.pushState({}, '', url.toString());
    setQrGymId(gymId);
  }

  function openNewMemberDialog() {
    if (!caps?.manageMembers) return;
    setEditingMember(null);
    setMemberDialogOpen(true);
  }

  function openEditMemberDialog(member: Member) {
    if (!caps?.manageMembers) return;
    setEditingMember(member);
    setMemberDialogOpen(true);
  }

  function openRecordPaymentDialog(memberId?: string) {
    if (!caps?.recordPayments) return;
    setPaymentMemberId(memberId);
    setPaymentDialogOpen(true);
  }

  async function handleSignOut() {
    await gymService.signOut();
    setSession(null);
    setWorkspacePrompt(null);
    setGymSuspended(false);
    setTrialExpired(false);
    setRoute('dashboard');
    setSelectedMemberId(null);
    navigateToPath('/login');
  }

  const anyModalOpen =
    memberDialogOpen || Boolean(assignMember) || paymentDialogOpen || Boolean(receiptPayment);

  if (qrGymId) {
    return (
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" subtitle="Opening check-in…" />}>
        <QrCheckinView gymId={qrGymId} />
      </Suspense>
    );
  }

  if (recoveryMode || locationState.area === 'forgot-password') {
    return (
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" subtitle="Opening password reset…" />}>
        <ForgotPasswordView
          initialMode={recoveryMode ? 'recovery' : 'request'}
          onBackToLogin={() => {
            clearUserRecoveryPending();
            setRecoveryMode(false);
            navigateToPath('/login', true);
          }}
          onBackHome={() => {
            clearUserRecoveryPending();
            setRecoveryMode(false);
            navigateToPath('/', true);
          }}
          onContinueAfterReset={() => {
            clearUserRecoveryPending();
            setRecoveryMode(false);
            if (session) {
              navigateToPath('/desk', true);
            } else {
              navigateToPath('/login', true);
            }
          }}
        />
      </Suspense>
    );
  }

  if (locationState.area === 'not-found' && !isStandaloneDesktopApp()) {
    return (
      <main
        style={{
          minBlockSize: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '2rem 1rem',
          background: 'var(--bg-canvas)',
          color: 'var(--text-primary)',
        }}
      >
        <section className="card" style={{ maxInlineSize: '440px', width: '100%', padding: '2rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent-text)', marginBlockEnd: '0.35rem' }}>
            404 · Not Found
          </div>
          <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.6rem', fontWeight: 800 }}>
            Page not found
          </h1>
          <p style={{ margin: '0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            The page you requested does not exist or may have moved.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => navigateToPath('/', true)}>
              ← Back to Home
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => navigateToPath('/login', true)}>
              Gym Login
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (locationState.area === 'public' && !isStandaloneDesktopApp()) {
    return (
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" />}>
        <LandingPage
          activeSection={locationState.section}
          hasGymSession={Boolean(session)}
          hasPendingSetup={Boolean(workspacePrompt && !session)}
          onNavigate={(path) => navigateToPath(path)}
        />
      </Suspense>
    );
  }

  if (booting) {
    return <PageLoader fullScreen label="GYM OS" subtitle="Opening your desk…" />;
  }

  if (gymSuspended || trialExpired) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <div className="auth-topbar-inner">
            <span className="auth-brand-link">
              <span className="brand-badge" aria-hidden="true">
                <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
              </span>
              <span>GYM OS</span>
            </span>
          </div>
        </header>
        <main className="auth-main">
          <div className="auth-stage">
            <section className="auth-card">
              <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
                <IconShield />
                <div>
                  <strong>{trialExpired ? 'Free Trial Expired' : 'Workspace Suspended'}</strong>
                  <div style={{ marginBlockStart: '0.25rem' }}>
                    {trialExpired
                      ? 'Your free trial period has ended and your account is deactivated because no paid plan is active. Purchase a plan or contact support to reactivate.'
                      : 'Your gym workspace has been suspended. Contact support to review your account status.'}
                  </div>
                </div>
              </div>
              <div className="auth-action-row">
                {trialExpired ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => navigateToPath('/pricing')}
                  >
                    View Plans &amp; Upgrade
                  </button>
                ) : null}
                <button
                  type="button"
                  className={trialExpired ? 'btn btn-secondary' : 'btn btn-primary'}
                  onClick={() => navigateToPath('/contact')}
                >
                  Contact Support
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (workspacePrompt && !session) {
    return (
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" subtitle="Opening setup…" />}>
        <WorkspaceSetupView
          prompt={workspacePrompt}
          selectedPlanSlug={selectedPlanSlug}
          onCompleted={(nextSession) => {
            setWorkspacePrompt(null);
            setSession(nextSession);
            setRoute('dashboard');
            navigateToPath('/desk', true);
            bumpRefresh();
          }}
          onSignOut={handleSignOut}
        />
      </Suspense>
    );
  }

  if (!session) {
    return (
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" subtitle="Opening sign in…" />}>
        <LoginView
          initialTab={locationState.area === 'register' ? 'signup' : 'signin'}
          selectedPlanSlug={selectedPlanSlug}
          onSwitchMode={(nextMode) => navigateToPath(nextMode === 'signup' ? '/register' : '/login')}
          onBackHome={() => navigateToPath('/')}
          onForgotPassword={() => navigateToPath('/forgot-password')}
          onSignedIn={(nextSession) => {
            setWorkspacePrompt(null);
            setSession(nextSession);
            setRoute('dashboard');
            navigateToPath('/desk', true);
            bumpRefresh();
          }}
          onNeedsWorkspaceSetup={(prompt) => {
            setWorkspacePrompt(prompt);
            navigateToPath('/setup', true);
          }}
        />
      </Suspense>
    );
  }

  const routeFallback = <PageLoader label="Loading…" />;

  return (
    <>
      <Suspense fallback={<PageLoader fullScreen label="GYM OS" subtitle="Opening workspace…" />}>
        <AppShell
          session={session}
          activeRoute={effectiveRoute}
          quickMembers={quickMembers}
          onPrefetchRoute={prefetchRouteModule}
          onNavigate={(nextRoute) => {
            if (canAccessRoute(session.user.role, nextRoute)) {
              setRoute(nextRoute);
            } else {
              setRoute('dashboard');
            }
          }}
          onOpenMember={openMemberProfile}
          onSignOut={handleSignOut}
        >
          {effectiveRoute === 'dashboard' ? (
            <DashboardView
              refreshKey={refreshKey}
              userRole={session.user.role}
              gymId={session.gym.id}
              gymName={session.gym.name}
              quickMembers={quickMembers}
              onOpenMember={openMemberProfile}
              onNewMember={openNewMemberDialog}
              onRenewMember={(m) => {
                if (caps?.assignPlans) setAssignMember(m);
              }}
              onRecordPayment={openRecordPaymentDialog}
              onGoToSection={(r) => {
                if (canAccessRoute(session.user.role, r)) {
                  setRoute(r);
                }
              }}
              onNotify={pushToast}
              onDataMutated={() => bumpRefresh()}
            />
          ) : null}

          <Suspense fallback={routeFallback}>
            {effectiveRoute === 'members' ? (
              <MembersView
                refreshKey={refreshKey}
                userRole={session.user.role}
                gymId={session.gym.id}
                gymName={session.gym.name}
                onOpenMember={openMemberProfile}
                onNewMember={openNewMemberDialog}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'member-detail' && selectedMemberId ? (
              <MemberDetailView
                memberId={selectedMemberId}
                userRole={session.user.role}
                gymName={session.gym.name}
                refreshKey={refreshKey}
                onBack={() => setRoute('members')}
                onEditMember={openEditMemberDialog}
                onAssignOrRenew={(m) => {
                  if (!caps?.assignPlans) return;
                  setAssignFallbackProfileId(null);
                  setAssignMember(m);
                }}
                onRecordPayment={openRecordPaymentDialog}
                onOpenReceipt={(p) => setReceiptPayment(p)}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'plans' && caps?.managePlans ? (
              <PlansView
                refreshKey={refreshKey}
                userRole={session.user.role}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'payments' && caps?.viewFinancials ? (
              <PaymentsView
                refreshKey={refreshKey}
                userRole={session.user.role}
                onRecordPayment={() => openRecordPaymentDialog()}
                onOpenReceipt={(p) => setReceiptPayment(p)}
                onOpenMember={openMemberProfile}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'attendance' ? (
              <AttendanceView
                refreshKey={refreshKey}
                gym={session.gym}
                userRole={session.user.role}
                onOpenMember={openMemberProfile}
                onOpenQrScanner={() => openQrScanner(session.gym.id)}
                onOpenUpgrade={caps?.manageSettings ? () => setRoute('subscription') : undefined}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'reports' && caps?.viewReports ? (
              <ReportsView
                refreshKey={refreshKey}
                onOpenUpgrade={caps?.manageSettings ? () => setRoute('subscription') : undefined}
              />
            ) : null}

            {effectiveRoute === 'staff' && caps?.manageStaff ? (
              <StaffView
                refreshKey={refreshKey}
                currentUserId={session.user.auth_user_id}
                userRole={session.user.role}
                onNotify={pushToast}
                onDataMutated={() => bumpRefresh()}
              />
            ) : null}

            {effectiveRoute === 'branches' && caps?.manageBranches ? (
              <BranchesView
                refreshKey={refreshKey}
                gymName={session.gym.name}
                gymCity={session.gym.city}
                onOpenUpgrade={() => setRoute('subscription')}
                onNotify={pushToast}
              />
            ) : null}

            {effectiveRoute === 'subscription' && caps?.manageSettings ? (
              <MyPlanView
                refreshKey={refreshKey}
                session={session}
                onNotify={pushToast}
              />
            ) : null}

            {effectiveRoute === 'settings' && caps?.manageSettings ? (
              <SettingsView
                refreshKey={refreshKey}
                userRole={session.user.role}
                onOpenStaffManagement={caps.manageStaff ? () => setRoute('staff') : undefined}
                onOpenUpgrade={() => setRoute('subscription')}
                onNotify={pushToast}
                onGymUpdated={(updatedGym) =>
                  setSession((prev) => (prev ? { ...prev, gym: updatedGym } : prev))
                }
                onDataMutated={() => bumpRefresh(true)}
              />
            ) : null}
          </Suspense>
        </AppShell>
      </Suspense>

      <ToastRegion toasts={toasts} suppressed={anyModalOpen} onDismiss={dismissToast} />

      <Suspense fallback={null}>
        {memberDialogOpen && caps?.manageMembers ? (
          <MemberFormDialog
            open={memberDialogOpen}
            editingMember={editingMember}
            onClose={() => setMemberDialogOpen(false)}
            onSaved={(savedMember, wasEdit) => {
              bumpRefresh();
              if (wasEdit) {
                setMemberDialogOpen(false);
                pushToast(
                  'success',
                  `Updated ${savedMember.full_name} (${savedMember.member_code}).`,
                );
                navigateDirectlyToProfile(savedMember.id);
              }
            }}
            onAssignPlanNow={
              caps.assignPlans
                ? (savedMember) => {
                    const inactiveSummary: MemberSummary = {
                      ...savedMember,
                      latest_membership: null,
                      validity: 'none',
                      days_remaining: null,
                      payment_status: 'no_plan',
                      outstanding_dues_paise: 0,
                      last_checkin_at: null,
                    };
                    setMemberDialogOpen(false);
                    setAssignMember(inactiveSummary);
                    setAssignFallbackProfileId(savedMember.id);
                  }
                : undefined
            }
            onViewProfile={(savedMember) => {
              setMemberDialogOpen(false);
              pushToast(
                'info',
                `Added ${savedMember.full_name} with Attendance ID ${savedMember.member_code} (Inactive).`,
              );
              navigateDirectlyToProfile(savedMember.id);
            }}
          />
        ) : null}

        {assignMember && caps?.assignPlans ? (
          <AssignMembershipDialog
            open={Boolean(assignMember)}
            userRole={session.user.role}
            gym={session.gym}
            member={assignMember}
            onOpenProfileInstead={
              assignFallbackProfileId
                ? () => {
                    const targetId = assignFallbackProfileId;
                    setAssignMember(null);
                    setAssignFallbackProfileId(null);
                    navigateDirectlyToProfile(targetId);
                  }
                : null
            }
            onClose={() => {
              setAssignMember(null);
              setAssignFallbackProfileId(null);
            }}
            onAssigned={(emailNotice) => {
              const targetName = assignMember?.full_name ?? 'member';
              const targetId = assignFallbackProfileId ?? assignMember?.id;
              setAssignMember(null);
              setAssignFallbackProfileId(null);
              pushToast(
                'success',
                `Membership activated for ${targetName}. Account is now Active.${emailNotice ? ` ${emailNotice}` : ''}`,
              );
              bumpRefresh();
              if (assignFallbackProfileId && targetId) {
                navigateDirectlyToProfile(targetId);
              }
            }}
          />
        ) : null}

        {paymentDialogOpen && caps?.recordPayments ? (
          <RecordPaymentDialog
            open={paymentDialogOpen}
            preselectedMemberId={paymentMemberId}
            onClose={() => setPaymentDialogOpen(false)}
            onRecorded={(recordedPayment) => {
              setPaymentDialogOpen(false);
              pushToast('success', `Recorded receipt ${recordedPayment.receipt_number}.`);
              bumpRefresh();
              setReceiptPayment(recordedPayment);
            }}
          />
        ) : null}

        {receiptPayment ? (
          <ReceiptDialog
            payment={receiptPayment}
            gym={session.gym}
            onClose={() => setReceiptPayment(null)}
          />
        ) : null}
      </Suspense>
    </>
  );
}
