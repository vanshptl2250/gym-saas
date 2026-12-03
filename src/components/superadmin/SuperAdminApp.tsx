import { useCallback, useEffect, useState } from 'react';
import { buildSuperAdminPath, type SuperAdminSection } from '../../lib/router';
import { gymService, ServiceError } from '../../services/serviceManager';
import { superAdminService } from '../../services/superAdminService';
import type { SessionContext } from '../../types/domain';
import type { PlatformAdminProfile, SuperAdminSnapshot } from '../../types/platform';
import { IconDumbbell, IconShield } from '../Icons';
import { LoginView } from '../LoginView';
import { ToastRegion, type ToastMessage } from '../ToastRegion';
import { AnalyticsSection } from './AnalyticsSection';
import { AuditLogsSection } from './AuditLogsSection';
import { BillingSection } from './BillingSection';
import { GymsSection } from './GymsSection';
import { NotificationsSection } from './NotificationsSection';
import { OverviewSection } from './OverviewSection';
import { PlansSection } from './PlansSection';
import { PlatformSettingsSection } from './PlatformSettingsSection';
import { SuperAdminShell } from './SuperAdminShell';
import { SupportSection } from './SupportSection';
import { UsersSection } from './UsersSection';

interface SuperAdminAppProps {
  section: SuperAdminSection;
  selectedGymId?: string;
  hasGymSession: boolean;
  onNavigatePath: (path: string) => void;
  onGymSignedIn: (session: SessionContext) => void;
  onNeedsWorkspaceSetup: () => void;
}

export function SuperAdminApp({
  section,
  selectedGymId,
  hasGymSession,
  onNavigatePath,
  onGymSignedIn,
  onNeedsWorkspaceSetup,
}: SuperAdminAppProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [admin, setAdmin] = useState<PlatformAdminProfile | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<SuperAdminSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [quickGymTrigger, setQuickGymTrigger] = useState(0);
  const [quickPlanTrigger, setQuickPlanTrigger] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `sa_toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAuthAndData = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const status = await superAdminService.getSuperAdminSession();
      setAdmin(status.admin);
      setSchemaMissing(status.schemaMissing);
      setSignedInEmail(status.signedInEmail);
      if (status.admin) {
        setLoadingSnapshot(true);
        setSnapshotError(null);
        try {
          const snap = await superAdminService.loadSnapshot();
          setSnapshot(snap);
        } catch (err) {
          setSnapshotError(
            err instanceof ServiceError || err instanceof Error
              ? err.message
              : 'Unable to load platform telemetry.',
          );
        } finally {
          setLoadingSnapshot(false);
        }
      } else {
        setSnapshot(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthAndData();
  }, [refreshAuthAndData]);

  async function reloadSnapshotOnly() {
    if (!admin) return;
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const snap = await superAdminService.loadSnapshot();
      setSnapshot(snap);
    } catch (err) {
      setSnapshotError(err instanceof Error ? err.message : 'Unable to refresh snapshot.');
    } finally {
      setLoadingSnapshot(false);
    }
  }

  async function handleSignOut() {
    await gymService.signOut();
    setAdmin(null);
    setSnapshot(null);
    setSignedInEmail(null);
    onNavigatePath('/login');
  }

  if (checkingAuth) {
    return (
      <main className="auth-main">
        <div className="loading-state" role="status">
          <p>Verifying Super Admin session…</p>
        </div>
      </main>
    );
  }

  if (!signedInEmail && !admin) {
    return (
      <LoginView
        initialTab="signin"
        onBackHome={() => onNavigatePath('/')}
        onForgotPassword={() => onNavigatePath('/forgot-password')}
        onSignedIn={(sess) => {
          onGymSignedIn(sess);
        }}
        onSuperAdminSignedIn={() => {
          void refreshAuthAndData();
        }}
        onNeedsWorkspaceSetup={() => onNeedsWorkspaceSetup()}
      />
    );
  }

  if (!admin) {
    return (
      <div className="auth-page">
        <main className="auth-main">
          <section className="card" style={{ maxInlineSize: '560px', width: '100%' }}>
            <div className="brand-mark" style={{ marginBlockEnd: '1rem' }}>
              <span className="brand-badge brand-badge-lime" aria-hidden="true">
                <IconDumbbell />
              </span>
              <span style={{ fontWeight: 800 }}>GYM OS · Super Admin Security Gate</span>
            </div>

            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
              <IconShield />
              <div>
                <strong>{schemaMissing ? 'Super Admin migration required' : 'Restricted Access'}</strong>
                <div style={{ marginBlockStart: '0.25rem' }}>
                  {schemaMissing
                    ? 'Run supabase/migrations/012_platform_super_admin.sql in your Supabase SQL Editor first, then grant access to your admin email.'
                    : `Signed in as ${signedInEmail}, which does not have active Platform Super Admin authorization in public.platform_admins.`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigatePath('/')}
              >
                Back to Public Website
              </button>
              {hasGymSession ? (
                <button
                  type="button"
                  className="btn btn-lime"
                  onClick={() => onNavigatePath('/desk')}
                >
                  Open Gym Desk →
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => void handleSignOut()}>
                Sign out
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const isSuperAdmin = admin.role === 'super_admin';
  const selectedGymName =
    section === 'gym-detail' && selectedGymId
      ? snapshot?.gyms.find((g) => g.id === selectedGymId)?.name
      : undefined;

  function navigateSection(nextSection: SuperAdminSection, gymId?: string) {
    onNavigatePath(buildSuperAdminPath(nextSection, gymId));
  }

  return (
    <>
      <SuperAdminShell
        admin={admin}
        activeSection={section}
        selectedGymName={selectedGymName}
        snapshot={snapshot}
        hasGymSession={hasGymSession}
        onNavigateSection={navigateSection}
        onOpenPublicSite={() => onNavigatePath('/')}
        onOpenGymDesk={() => onNavigatePath('/desk')}
        onSignOut={handleSignOut}
      >
        {snapshotError ? (
          <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
            <span>{snapshotError}</span>
          </div>
        ) : null}

        {loadingSnapshot && !snapshot ? (
          <div className="loading-state" role="status">
            <p>Loading platform control center…</p>
          </div>
        ) : snapshot ? (
          <>
            {section === 'overview' ? (
              <OverviewSection
                snapshot={snapshot}
                onNavigateSection={navigateSection}
                onQuickAddGym={() => {
                  setQuickGymTrigger((n) => n + 1);
                  navigateSection('gyms');
                }}
                onQuickCreatePlan={() => {
                  setQuickPlanTrigger((n) => n + 1);
                  navigateSection('plans');
                }}
              />
            ) : null}

            {section === 'gyms' || section === 'gym-detail' ? (
              <GymsSection
                gyms={snapshot.gyms}
                plans={snapshot.plans}
                transactions={snapshot.transactions}
                auditLogs={snapshot.audit_logs}
                selectedGymId={section === 'gym-detail' ? selectedGymId : undefined}
                isSuperAdmin={isSuperAdmin}
                externalCreateTrigger={quickGymTrigger}
                onOpenGymDetail={(id) => navigateSection('gym-detail', id)}
                onBackToList={() => navigateSection('gyms')}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'plans' ? (
              <PlansSection
                plans={snapshot.plans}
                isSuperAdmin={isSuperAdmin}
                externalCreateTrigger={quickPlanTrigger}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'billing' ? (
              <BillingSection
                snapshot={snapshot}
                gyms={snapshot.gyms}
                plans={snapshot.plans}
                transactions={snapshot.transactions}
                isSuperAdmin={isSuperAdmin}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'users' ? (
              <UsersSection
                currentAdminId={admin.auth_user_id}
                isSuperAdmin={isSuperAdmin}
                platformAdmins={snapshot.platform_admins}
                gymUsers={snapshot.gym_users}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'analytics' ? <AnalyticsSection snapshot={snapshot} /> : null}

            {section === 'support' ? (
              <SupportSection
                tickets={snapshot.tickets}
                platformAdmins={snapshot.platform_admins}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'notifications' ? (
              <NotificationsSection
                gyms={snapshot.gyms}
                plans={snapshot.plans}
                notifications={snapshot.notifications}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}

            {section === 'audit-logs' ? <AuditLogsSection logs={snapshot.audit_logs} /> : null}

            {section === 'settings' ? (
              <PlatformSettingsSection
                settings={snapshot.settings}
                isSuperAdmin={isSuperAdmin}
                onNotify={pushToast}
                onMutated={() => void reloadSnapshotOnly()}
              />
            ) : null}
          </>
        ) : null}
      </SuperAdminShell>

      <ToastRegion toasts={toasts} suppressed={false} onDismiss={dismissToast} />
    </>
  );
}
