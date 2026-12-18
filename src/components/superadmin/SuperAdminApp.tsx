import { useCallback, useEffect, useState } from 'react';
import {
  buildPlatformAdminPath,
  navigateAdminPath,
  parsePlatformAdminLocation,
  type ParsedAdminLocation,
  type SuperAdminSection,
} from '../../lib/adminRouter';
import { ServiceError } from '../../services/projections';
import { superAdminService } from '../../services/superAdminService';
import type { PlatformAdminProfile, SuperAdminSnapshot } from '../../types/platform';
import { IconShield } from '../Icons';
import { ThemeToggle } from '../ThemeToggle';
import { ToastRegion, type ToastMessage } from '../ToastRegion';
import { AnalyticsSection } from './AnalyticsSection';
import { AuditLogsSection } from './AuditLogsSection';
import { BillingSection } from './BillingSection';
import { GymsSection } from './GymsSection';
import { NotificationsSection } from './NotificationsSection';
import { OverviewSection } from './OverviewSection';
import { PlansSection } from './PlansSection';
import { PlatformAdminLoginView } from './PlatformAdminLoginView';
import { PlatformSettingsSection } from './PlatformSettingsSection';
import { SuperAdminShell } from './SuperAdminShell';
import { SupportSection } from './SupportSection';
import { UsersSection } from './UsersSection';

const SECTION_TITLES: Record<SuperAdminSection, string> = {
  overview: 'Platform Overview | GYM OS Platform Admin',
  gyms: 'Gym Management | GYM OS Platform Admin',
  'gym-detail': 'Gym Details | GYM OS Platform Admin',
  plans: 'Subscription Plans | GYM OS Platform Admin',
  billing: 'Billing & Revenue | GYM OS Platform Admin',
  users: 'User Management | GYM OS Platform Admin',
  analytics: 'Platform Analytics | GYM OS Platform Admin',
  support: 'Support & Tickets | GYM OS Platform Admin',
  notifications: 'Notifications | GYM OS Platform Admin',
  'audit-logs': 'Audit Logs | GYM OS Platform Admin',
  settings: 'Platform Settings | GYM OS Platform Admin',
  'forgot-password': 'Reset Password | GYM OS Platform Admin',
};

export function SuperAdminApp() {
  const [locationState, setLocationState] = useState<ParsedAdminLocation>(() =>
    typeof window !== 'undefined'
      ? parsePlatformAdminLocation(window.location.pathname)
      : { basePath: '', section: 'overview' },
  );

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(() => superAdminService.isRecoveryPending());
  const [admin, setAdmin] = useState<PlatformAdminProfile | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<SuperAdminSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const [quickGymTrigger, setQuickGymTrigger] = useState(0);
  const [quickPlanTrigger, setQuickPlanTrigger] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const syncUrl = () => {
      setLocationState(parsePlatformAdminLocation(window.location.pathname));
    };
    window.addEventListener('popstate', syncUrl);
    return () => window.removeEventListener('popstate', syncUrl);
  }, []);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = `sa_toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadAdminSnapshot = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!silent) {
      setLoadingSnapshot(true);
      setSnapshotError(null);
    }
    try {
      const snap = await superAdminService.loadSnapshot();
      setSnapshot(snap);
      if (silent) {
        setSnapshotError(null);
      }
    } catch (err) {
      if (!silent) {
        setSnapshotError(
          err instanceof ServiceError || err instanceof Error
            ? err.message
            : 'Unable to load platform telemetry.',
        );
      }
    } finally {
      if (!silent) {
        setLoadingSnapshot(false);
      }
    }
  }, []);

  const refreshAuthAndData = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const status = await superAdminService.getSuperAdminSession();
      setAdmin(status.admin);
      setSchemaMissing(status.schemaMissing);
      setSignedInEmail(status.signedInEmail);
      if (status.admin) {
        await loadAdminSnapshot();
      } else {
        setSnapshot(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, [loadAdminSnapshot]);

  useEffect(() => {
    const syncRecovery = () => {
      setRecoveryMode(true);
    };
    const unsubRecovery = superAdminService.subscribeRecoveryPending(syncRecovery);
    const unsubAuth = superAdminService.subscribeAuthEvent((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }
    });
    if (superAdminService.isRecoveryPending()) {
      setRecoveryMode(true);
    }
    void refreshAuthAndData();
    return () => {
      unsubRecovery();
      unsubAuth();
    };
  }, [refreshAuthAndData]);

  useEffect(() => {
    if (!admin) return;
    let timerId: number | undefined;
    const scheduleSilentSync = () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void loadAdminSnapshot({ silent: true });
      }, 350);
    };

    const unsubRealtime = superAdminService.subscribePlatformRealtime(scheduleSilentSync);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadAdminSnapshot({ silent: true });
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAdminSnapshot({ silent: true });
      }
    }, 10_000);

    window.addEventListener('focus', onVisibleOrFocus);
    document.addEventListener('visibilitychange', onVisibleOrFocus);

    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      unsubRealtime();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onVisibleOrFocus);
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
    };
  }, [admin, loadAdminSnapshot]);

  useEffect(() => {
    const appName = snapshot?.settings.platform_name || 'GYM OS';
    if (recoveryMode || locationState.section === 'forgot-password') {
      document.title = `Reset Password | ${appName} · FitSync Platform Admin`;
      return;
    }
    if (!admin) {
      document.title = `Platform Admin Sign In | ${appName} · FitSync`;
      return;
    }
    const baseLabel = SECTION_TITLES[locationState.section].split('|')[0]?.trim() || 'Platform Admin';
    document.title = `${baseLabel} | ${appName} · FitSync Platform Admin`;
  }, [admin, recoveryMode, locationState.section, snapshot?.settings.platform_name]);

  async function handleSignOut() {
    superAdminService.clearRecoveryPending();
    await superAdminService.signOutPlatformAdmin();
    setAdmin(null);
    setSnapshot(null);
    setSignedInEmail(null);
    setRecoveryMode(false);
    navigateAdminPath(buildPlatformAdminPath('overview', undefined, locationState.basePath), true);
  }

  function navigateSection(nextSection: SuperAdminSection, gymId?: string) {
    navigateAdminPath(buildPlatformAdminPath(nextSection, gymId, locationState.basePath));
  }

  if (checkingAuth) {
    return (
      <div className="auth-page">
        <main className="auth-main">
          <div className="loading-state" role="status">
            <p>Verifying Platform Admin session…</p>
          </div>
        </main>
        <div className="theme-floating-bottom-right">
          <ThemeToggle compact />
        </div>
      </div>
    );
  }

  if (recoveryMode || locationState.section === 'forgot-password') {
    return (
      <PlatformAdminLoginView
        basePath={locationState.basePath}
        initialMode={recoveryMode ? 'recovery' : 'forgot'}
        onSignedIn={(signedAdmin) => {
          setAdmin(signedAdmin);
          setRecoveryMode(false);
          navigateSection('overview');
          void loadAdminSnapshot();
        }}
        onBackToSignIn={() => {
          superAdminService.clearRecoveryPending();
          setRecoveryMode(false);
          navigateAdminPath(
            buildPlatformAdminPath('overview', undefined, locationState.basePath),
            true,
          );
        }}
        onRecoveredPassword={() => {
          superAdminService.clearRecoveryPending();
          setRecoveryMode(false);
          navigateAdminPath(
            buildPlatformAdminPath('overview', undefined, locationState.basePath),
            true,
          );
          void refreshAuthAndData();
        }}
      />
    );
  }

  if (!signedInEmail && !admin) {
    return (
      <PlatformAdminLoginView
        basePath={locationState.basePath}
        initialMode="signin"
        onSignedIn={(signedAdmin) => {
          setAdmin(signedAdmin);
          setSignedInEmail(signedAdmin.email);
          setSchemaMissing(false);
          void loadAdminSnapshot();
        }}
        onOpenForgotPassword={() => navigateSection('forgot-password')}
      />
    );
  }

  if (!admin) {
    return (
      <div className="auth-page">
        <main className="auth-main">
          <section className="card" style={{ maxInlineSize: '540px', width: '100%' }}>
            <div className="brand-mark" style={{ marginBlockEnd: '1rem' }}>
              <span className="brand-badge" aria-hidden="true">
                <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
              </span>
              <span style={{ fontWeight: 800 }}>GYM OS · FitSync — Platform Admin Security Gate</span>
            </div>

            <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '1rem' }}>
              <IconShield />
              <div>
                <strong>{schemaMissing ? 'Platform Admin migration required' : 'Access Denied'}</strong>
                <div style={{ marginBlockStart: '0.25rem' }}>
                  {schemaMissing
                    ? 'Run supabase/migrations/012_platform_super_admin.sql in your Supabase SQL Editor first, then grant access to your administrator email.'
                    : `Signed in as ${signedInEmail}, which does not have active Platform Admin authorization in public.platform_admins.`}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSignOut()}
            >
              Sign out &amp; Use Administrator Account
            </button>
          </section>
        </main>
        <div className="theme-floating-bottom-right">
          <ThemeToggle compact />
        </div>
      </div>
    );
  }

  const { section, gymId: selectedGymId, basePath } = locationState;
  const isSuperAdmin = admin.role === 'super_admin';
  const selectedGymName =
    section === 'gym-detail' && selectedGymId
      ? snapshot?.gyms.find((g) => g.id === selectedGymId)?.name
      : undefined;

  return (
    <>
      <SuperAdminShell
        admin={admin}
        basePath={basePath}
        activeSection={section}
        selectedGymName={selectedGymName}
        snapshot={snapshot}
        onNavigateSection={navigateSection}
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
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}

            {section === 'plans' ? (
              <PlansSection
                plans={snapshot.plans}
                isSuperAdmin={isSuperAdmin}
                externalCreateTrigger={quickPlanTrigger}
                onNotify={pushToast}
                onMutated={() => void loadAdminSnapshot()}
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
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}

            {section === 'users' ? (
              <UsersSection
                currentAdminId={admin.auth_user_id}
                isSuperAdmin={isSuperAdmin}
                platformAdmins={snapshot.platform_admins}
                gymUsers={snapshot.gym_users}
                onNotify={pushToast}
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}

            {section === 'analytics' ? <AnalyticsSection snapshot={snapshot} /> : null}

            {section === 'support' ? (
              <SupportSection
                tickets={snapshot.tickets}
                platformAdmins={snapshot.platform_admins}
                onNotify={pushToast}
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}

            {section === 'notifications' ? (
              <NotificationsSection
                gyms={snapshot.gyms}
                plans={snapshot.plans}
                notifications={snapshot.notifications}
                onNotify={pushToast}
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}

            {section === 'audit-logs' ? <AuditLogsSection logs={snapshot.audit_logs} /> : null}

            {section === 'settings' ? (
              <PlatformSettingsSection
                settings={snapshot.settings}
                isSuperAdmin={isSuperAdmin}
                onNotify={pushToast}
                onMutated={() => void loadAdminSnapshot()}
              />
            ) : null}
          </>
        ) : null}
      </SuperAdminShell>

      <ToastRegion toasts={toasts} suppressed={false} onDismiss={dismissToast} />
    </>
  );
}
