import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { LoginView } from './components/LoginView';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { canAccessRoute, getRoleCapabilities } from './lib/permissions';
import { subscribeGymMutation } from './lib/sync';
import type { WorkspaceSetupPrompt } from './services/gymService';
import { gymService } from './services/serviceManager';
import type { AppRoute, Member, MemberSummary, PaymentView, SessionContext } from './types/domain';

const WorkspaceSetupView = lazy(() =>
  import('./components/WorkspaceSetupView').then((m) => ({ default: m.WorkspaceSetupView })),
);
const MembersView = lazy(() =>
  import('./components/MembersView').then((m) => ({ default: m.MembersView })),
);
const MemberDetailView = lazy(() =>
  import('./components/MemberDetailView').then((m) => ({ default: m.MemberDetailView })),
);
const PlansView = lazy(() =>
  import('./components/PlansView').then((m) => ({ default: m.PlansView })),
);
const PaymentsView = lazy(() =>
  import('./components/PaymentsView').then((m) => ({ default: m.PaymentsView })),
);
const AttendanceView = lazy(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView })),
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView })),
);
const StaffView = lazy(() =>
  import('./components/StaffView').then((m) => ({ default: m.StaffView })),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);
const MemberFormDialog = lazy(() =>
  import('./components/MemberFormDialog').then((m) => ({ default: m.MemberFormDialog })),
);
const AssignMembershipDialog = lazy(() =>
  import('./components/AssignPlanDialog').then((m) => ({
    default: m.AssignMembershipDialog,
  })),
);
const RecordPaymentDialog = lazy(() =>
  import('./components/RecordPaymentDialog').then((m) => ({ default: m.RecordPaymentDialog })),
);
const ReceiptDialog = lazy(() =>
  import('./components/ReceiptDialog').then((m) => ({ default: m.ReceiptDialog })),
);
const QrCheckinView = lazy(() =>
  import('./components/QrCheckinView').then((m) => ({ default: m.QrCheckinView })),
);

function readQrGymIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URL(window.location.href).searchParams.get('checkin');
  return val && val.trim() ? val.trim() : null;
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard | Gym OS',
  members: 'Members | Gym OS',
  'member-detail': 'Member Profile | Gym OS',
  plans: 'Membership Plans | Gym OS',
  payments: 'Payments & Receipts | Gym OS',
  attendance: 'Attendance | Gym OS',
  reports: 'Reports | Gym OS',
  staff: 'Staff Management | Gym OS',
  settings: 'Gym Settings | Gym OS',
};

export function App() {
  const [qrGymId, setQrGymId] = useState<string | null>(() => readQrGymIdFromUrl());
  const [session, setSession] = useState<SessionContext | null>(null);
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
    const onPopState = () => setQrGymId(readQrGymIdFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    async function bootstrap() {
      try {
        const sess = await gymService.getSession();
        if (sess) {
          setSession(sess);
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
    void gymService.listPlans().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionKey, refreshKey]);

  // Keep open Desk / Attendance views live across QR scanner tabs, phone scans, and Realtime events.
  useEffect(() => {
    const gymId = session?.gym.id;
    if (!gymId) return;

    const triggerSync = (minCooldownMs = 0) => {
      const now = Date.now();
      if (minCooldownMs > 0 && now - lastExternalSyncRef.current < minCooldownMs) {
        return;
      }
      lastExternalSyncRef.current = now;
      gymService.invalidateCaches?.();
      setRefreshKey((k) => k + 1);
    };

    const unsubCrossTab = subscribeGymMutation(gymId, () => triggerSync(300));
    const unsubRealtime = gymService.subscribeRealtime?.(gymId, () => triggerSync(300)) ?? (() => {});
    const onFocus = () => triggerSync(1500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync(1500);
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubCrossTab();
      unsubRealtime();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [session?.gym.id]);

  // Warm-import secondary routes/dialogs quietly during idle time so route navigation is instant.
  useEffect(() => {
    if (!sessionKey) return;
    const warm = () => {
      void import('./components/MembersView');
      void import('./components/PaymentsView');
      void import('./components/AttendanceView');
      void import('./components/PlansView');
      void import('./components/MemberDetailView');
      void import('./components/ReportsView');
      void import('./components/StaffView');
      void import('./components/SettingsView');
      void import('./components/MemberFormDialog');
      void import('./components/AssignPlanDialog');
      void import('./components/RecordPaymentDialog');
      void import('./components/ReceiptDialog');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warm, 180);
    return () => window.clearTimeout(timer);
  }, [sessionKey]);

  const caps = session ? getRoleCapabilities(session.user.role) : null;
  const effectiveRoute: AppRoute =
    session && canAccessRoute(session.user.role, route) ? route : 'dashboard';

  useEffect(() => {
    if (qrGymId) return;
    if (workspacePrompt) {
      document.title = 'Set Up Gym Workspace | Gym OS';
      return;
    }
    document.title = session ? ROUTE_TITLES[effectiveRoute] : 'Sign in | Gym OS';
  }, [qrGymId, session, workspacePrompt, effectiveRoute]);

  function bumpRefresh() {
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
    setRoute('dashboard');
    setSelectedMemberId(null);
  }

  const anyModalOpen =
    memberDialogOpen || Boolean(assignMember) || paymentDialogOpen || Boolean(receiptPayment);

  if (qrGymId) {
    return (
      <Suspense
        fallback={
          <main className="auth-main">
            <div className="loading-state" role="status">
              <p>Loading Reception QR Check-in…</p>
            </div>
          </main>
        }
      >
        <QrCheckinView gymId={qrGymId} />
      </Suspense>
    );
  }

  if (booting) {
    return (
      <main className="auth-main">
        <div className="loading-state" role="status">
          <p>Starting Gym OS…</p>
        </div>
      </main>
    );
  }

  if (workspacePrompt && !session) {
    return (
      <Suspense
        fallback={
          <main className="auth-main">
            <div className="loading-state" role="status">
              <p>Loading workspace setup…</p>
            </div>
          </main>
        }
      >
        <WorkspaceSetupView
          prompt={workspacePrompt}
          onCompleted={(nextSession) => {
            setWorkspacePrompt(null);
            setSession(nextSession);
            setRoute('dashboard');
            bumpRefresh();
          }}
          onSignOut={handleSignOut}
        />
      </Suspense>
    );
  }

  if (!session) {
    return (
      <LoginView
        onSignedIn={(nextSession) => {
          setWorkspacePrompt(null);
          setSession(nextSession);
          setRoute('dashboard');
          bumpRefresh();
        }}
        onNeedsWorkspaceSetup={(prompt) => {
          setWorkspacePrompt(prompt);
        }}
      />
    );
  }

  const routeFallback = (
    <div className="loading-state" role="status">
      <p>Loading section…</p>
    </div>
  );

  return (
    <>
      <AppShell
        session={session}
        activeRoute={effectiveRoute}
        quickMembers={quickMembers}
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
            onDataMutated={bumpRefresh}
          />
        ) : null}

        <Suspense fallback={routeFallback}>
          {effectiveRoute === 'members' ? (
            <MembersView
              refreshKey={refreshKey}
              userRole={session.user.role}
              onOpenMember={openMemberProfile}
              onNewMember={openNewMemberDialog}
              onNotify={pushToast}
              onDataMutated={bumpRefresh}
            />
          ) : null}

          {effectiveRoute === 'member-detail' && selectedMemberId ? (
            <MemberDetailView
              memberId={selectedMemberId}
              userRole={session.user.role}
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
              onDataMutated={bumpRefresh}
            />
          ) : null}

          {effectiveRoute === 'plans' && caps?.managePlans ? (
            <PlansView
              refreshKey={refreshKey}
              userRole={session.user.role}
              onNotify={pushToast}
              onDataMutated={bumpRefresh}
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
              onDataMutated={bumpRefresh}
            />
          ) : null}

          {effectiveRoute === 'attendance' ? (
            <AttendanceView
              refreshKey={refreshKey}
              gym={session.gym}
              userRole={session.user.role}
              onOpenMember={openMemberProfile}
              onOpenQrScanner={() => openQrScanner(session.gym.id)}
              onNotify={pushToast}
              onDataMutated={bumpRefresh}
            />
          ) : null}

          {effectiveRoute === 'reports' && caps?.viewReports ? (
            <ReportsView refreshKey={refreshKey} />
          ) : null}

          {effectiveRoute === 'staff' && caps?.manageStaff ? (
            <StaffView
              refreshKey={refreshKey}
              currentUserId={session.user.auth_user_id}
              userRole={session.user.role}
              onNotify={pushToast}
              onDataMutated={bumpRefresh}
            />
          ) : null}

          {effectiveRoute === 'settings' && caps?.manageSettings ? (
            <SettingsView
              refreshKey={refreshKey}
              userRole={session.user.role}
              onOpenStaffManagement={caps.manageStaff ? () => setRoute('staff') : undefined}
              onNotify={pushToast}
              onDataMutated={bumpRefresh}
            />
          ) : null}
        </Suspense>
      </AppShell>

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
            onAssigned={() => {
              const targetName = assignMember?.full_name ?? 'member';
              const targetId = assignFallbackProfileId ?? assignMember?.id;
              setAssignMember(null);
              setAssignFallbackProfileId(null);
              pushToast(
                'success',
                `Membership activated for ${targetName}. Account is now Active.`,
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
