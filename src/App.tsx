import { useEffect, useState } from 'react';
import { AppShell, type AppRoute } from './components/AppShell';
import { AssignMembershipDialog } from './components/AssignMembershipDialog';
import { AttendanceView } from './components/AttendanceView';
import { DashboardView } from './components/DashboardView';
import { LoginView } from './components/LoginView';
import { MemberDetailView } from './components/MemberDetailView';
import { MemberFormDialog } from './components/MemberFormDialog';
import { MembersView } from './components/MembersView';
import { PaymentsView } from './components/PaymentsView';
import { PlansView } from './components/PlansView';
import { ReceiptDialog } from './components/ReceiptDialog';
import { RecordPaymentDialog } from './components/RecordPaymentDialog';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { gymService } from './services/demoService';
import type { Member, MemberSummary, PaymentView, SessionContext, UserRole } from './types/domain';

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard | Gym OS',
  members: 'Members | Gym OS',
  'member-detail': 'Member Profile | Gym OS',
  plans: 'Membership Plans | Gym OS',
  payments: 'Payments & Receipts | Gym OS',
  attendance: 'Attendance | Gym OS',
  reports: 'Reports | Gym OS',
  settings: 'Settings & Staff | Gym OS',
};

export function App() {
  const [session, setSession] = useState<SessionContext | null>(null);
  const [booting, setBooting] = useState(true);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [assignMember, setAssignMember] = useState<MemberSummary | null>(null);

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentMemberId, setPaymentMemberId] = useState<string | undefined>(undefined);

  const [receiptPayment, setReceiptPayment] = useState<PaymentView | null>(null);

  useEffect(() => {
    gymService
      .getSession()
      .then((sess) => {
        setSession(sess);
      })
      .finally(() => {
        setBooting(false);
      });
  }, []);

  useEffect(() => {
    document.title = session ? ROUTE_TITLES[route] : 'Sign in | Gym OS';
  }, [session, route]);

  function bumpRefresh() {
    setRefreshKey((k) => k + 1);
    gymService.getSession().then((s) => {
      if (s) setSession(s);
    });
  }

  function openMemberProfile(memberId: string) {
    setSelectedMemberId(memberId);
    setRoute('member-detail');
  }

  function openNewMemberDialog() {
    setEditingMember(null);
    setMemberDialogOpen(true);
  }

  function openEditMemberDialog(member: Member) {
    setEditingMember(member);
    setMemberDialogOpen(true);
  }

  function openRecordPaymentDialog(memberId?: string) {
    setPaymentMemberId(memberId);
    setPaymentDialogOpen(true);
  }

  async function handleSwitchRole(role: UserRole) {
    const next = await gymService.signInDemoRole(role);
    setSession(next);
    bumpRefresh();
  }

  async function handleResetDemo() {
    await gymService.resetDemoData?.();
    setRoute('dashboard');
    setSelectedMemberId(null);
    bumpRefresh();
  }

  async function handleSignOut() {
    await gymService.signOut();
    setSession(null);
    setRoute('dashboard');
    setSelectedMemberId(null);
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

  if (!session) {
    return (
      <LoginView
        onSignedIn={(nextSession) => {
          setSession(nextSession);
          setRoute('dashboard');
          bumpRefresh();
        }}
      />
    );
  }

  return (
    <>
      <AppShell
        session={session}
        activeRoute={route}
        onNavigate={(nextRoute) => setRoute(nextRoute)}
        onSwitchDemoRole={handleSwitchRole}
        onResetDemoData={handleResetDemo}
        onSignOut={handleSignOut}
      >
        {route === 'dashboard' ? (
          <DashboardView
            refreshKey={refreshKey}
            onOpenMember={openMemberProfile}
            onNewMember={openNewMemberDialog}
            onRecordPayment={openRecordPaymentDialog}
            onGoToSection={(r) => setRoute(r)}
            onDataMutated={bumpRefresh}
          />
        ) : null}

        {route === 'members' ? (
          <MembersView
            refreshKey={refreshKey}
            onOpenMember={openMemberProfile}
            onNewMember={openNewMemberDialog}
          />
        ) : null}

        {route === 'member-detail' && selectedMemberId ? (
          <MemberDetailView
            memberId={selectedMemberId}
            refreshKey={refreshKey}
            onBack={() => setRoute('members')}
            onEditMember={openEditMemberDialog}
            onAssignOrRenew={(m) => setAssignMember(m)}
            onRecordPayment={openRecordPaymentDialog}
            onOpenReceipt={(p) => setReceiptPayment(p)}
            onDataMutated={bumpRefresh}
          />
        ) : null}

        {route === 'plans' ? (
          <PlansView
            refreshKey={refreshKey}
            userRole={session.user.role}
            onDataMutated={bumpRefresh}
          />
        ) : null}

        {route === 'payments' ? (
          <PaymentsView
            refreshKey={refreshKey}
            userRole={session.user.role}
            onRecordPayment={() => openRecordPaymentDialog()}
            onOpenReceipt={(p) => setReceiptPayment(p)}
            onOpenMember={openMemberProfile}
            onDataMutated={bumpRefresh}
          />
        ) : null}

        {route === 'attendance' ? (
          <AttendanceView
            refreshKey={refreshKey}
            onOpenMember={openMemberProfile}
            onDataMutated={bumpRefresh}
          />
        ) : null}

        {route === 'reports' ? <ReportsView refreshKey={refreshKey} /> : null}

        {route === 'settings' ? (
          <SettingsView
            refreshKey={refreshKey}
            userRole={session.user.role}
            onDataMutated={bumpRefresh}
          />
        ) : null}
      </AppShell>

      <MemberFormDialog
        open={memberDialogOpen}
        editingMember={editingMember}
        onClose={() => setMemberDialogOpen(false)}
        onSaved={(savedMember) => {
          setMemberDialogOpen(false);
          bumpRefresh();
          openMemberProfile(savedMember.id);
        }}
      />

      <AssignMembershipDialog
        open={Boolean(assignMember)}
        member={assignMember}
        onClose={() => setAssignMember(null)}
        onAssigned={() => {
          setAssignMember(null);
          bumpRefresh();
        }}
      />

      <RecordPaymentDialog
        open={paymentDialogOpen}
        preselectedMemberId={paymentMemberId}
        onClose={() => setPaymentDialogOpen(false)}
        onRecorded={(recordedPayment) => {
          setPaymentDialogOpen(false);
          bumpRefresh();
          setReceiptPayment(recordedPayment);
        }}
      />

      <ReceiptDialog
        payment={receiptPayment}
        gym={session.gym}
        onClose={() => setReceiptPayment(null)}
      />
    </>
  );
}
