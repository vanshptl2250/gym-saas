import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  buildPlatformAdminPath,
  type AdminBasePath,
  type SuperAdminSection,
} from '../../lib/adminRouter';
import { closeTopLayerDialog } from '../../lib/topLayer';
import type { PlatformAdminProfile, SuperAdminSnapshot } from '../../types/platform';
import {
  IconAttendance,
  IconBell,
  IconClose,
  IconDashboard,
  IconDumbbell,
  IconHeadset,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPlans,
  IconReports,
  IconSearch,
  IconSettings,
} from '../Icons';
import { ThemeToggle } from '../ThemeToggle';

type SuperAdminShellSection = Exclude<SuperAdminSection, 'forgot-password'>;

interface SuperAdminShellProps {
  admin: PlatformAdminProfile;
  basePath: AdminBasePath;
  activeSection: SuperAdminShellSection;
  selectedGymName?: string;
  snapshot: SuperAdminSnapshot | null;
  onNavigateSection: (section: SuperAdminSection, gymId?: string) => void;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const SECTION_META: Record<SuperAdminShellSection, { label: string; title: string }> = {
  overview: { label: 'Overview', title: 'Platform Overview' },
  gyms: { label: 'Gym Management', title: 'Gym Management' },
  'gym-detail': { label: 'Gym Details', title: 'Gym Workspace Details' },
  plans: { label: 'Subscription Plans', title: 'Subscription Plans' },
  billing: { label: 'Billing & Revenue', title: 'Billing & Revenue' },
  users: { label: 'User Management', title: 'User Management' },
  analytics: { label: 'Platform Analytics', title: 'Platform Analytics' },
  support: { label: 'Support & Tickets', title: 'Support & Tickets' },
  notifications: { label: 'Notifications', title: 'Notifications' },
  'audit-logs': { label: 'Audit Logs', title: 'Audit Logs' },
  settings: { label: 'Platform Settings', title: 'Platform Settings' },
};

const SIDEBAR_ITEMS: { id: SuperAdminSection; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <IconDashboard /> },
  { id: 'gyms', label: 'Gym Management', icon: <IconDumbbell /> },
  { id: 'plans', label: 'Subscription Plans', icon: <IconPlans /> },
  { id: 'billing', label: 'Billing & Revenue', icon: <IconPayments /> },
  { id: 'users', label: 'User Management', icon: <IconMembers /> },
  { id: 'analytics', label: 'Platform Analytics', icon: <IconReports /> },
  { id: 'support', label: 'Support & Tickets', icon: <IconHeadset /> },
  { id: 'notifications', label: 'Notifications', icon: <IconBell /> },
  { id: 'audit-logs', label: 'Audit Logs', icon: <IconAttendance /> },
  { id: 'settings', label: 'Platform Settings', icon: <IconSettings /> },
];

export function SuperAdminShell({
  admin,
  basePath,
  activeSection,
  selectedGymName,
  snapshot,
  onNavigateSection,
  onSignOut,
  children,
}: SuperAdminShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const dismissedStorageKey = `gymos:sa_dismissed_alerts:${admin.auth_user_id}`;
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(dismissedStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const drawerRef = useRef<HTMLDialogElement>(null);
  const searchPopoverRef = useRef<HTMLDivElement>(null);
  const bellTriggerRef = useRef<HTMLButtonElement>(null);
  const bellPopoverRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profilePopoverRef = useRef<HTMLDivElement>(null);
  const bellPopoverId = useId();
  const profilePopoverId = useId();

  useEffect(() => {
    const bindFallbackPosition = (
      trigger: HTMLButtonElement | null,
      popoverEl: HTMLDivElement | null,
    ) => {
      if (!trigger || !popoverEl) return () => {};
      const onBeforeToggle = (event: Event) => {
        const toggleEvt = event as ToggleEvent;
        if (toggleEvt.newState !== 'open') return;
        if (window.CSS?.supports?.('position-area: block-end')) return;
        const rect = trigger.getBoundingClientRect();
        const top = Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 280));
        const rightOffset = Math.max(12, window.innerWidth - rect.right);
        popoverEl.style.top = `${Math.round(top)}px`;
        popoverEl.style.right = `${Math.round(rightOffset)}px`;
        popoverEl.style.left = 'auto';
      };
      popoverEl.addEventListener('beforetoggle', onBeforeToggle);
      return () => popoverEl.removeEventListener('beforetoggle', onBeforeToggle);
    };

    const cleanupBell = bindFallbackPosition(bellTriggerRef.current, bellPopoverRef.current);
    const cleanupProfile = bindFallbackPosition(
      profileTriggerRef.current,
      profilePopoverRef.current,
    );
    return () => {
      cleanupBell();
      cleanupProfile();
    };
  }, []);

  const searchHits = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q || !snapshot) return [];
    const hits: { id: string; label: string; meta: string; section: SuperAdminSection; gymId?: string }[] = [];

    for (const g of snapshot.gyms) {
      if (`${g.name} ${g.owner_name} ${g.owner_email} ${g.city}`.toLowerCase().includes(q)) {
        hits.push({
          id: `gym-${g.id}`,
          label: g.name,
          meta: `Gym · ${g.owner_email || g.city}`,
          section: 'gym-detail',
          gymId: g.id,
        });
      }
      if (hits.length >= 6) break;
    }

    for (const t of snapshot.tickets) {
      if (`${t.ticket_number} ${t.subject} ${t.requester_email}`.toLowerCase().includes(q)) {
        hits.push({
          id: `tkt-${t.id}`,
          label: `${t.ticket_number}: ${t.subject}`,
          meta: `Ticket · ${t.status}`,
          section: 'support',
        });
      }
      if (hits.length >= 9) break;
    }

    for (const u of snapshot.gym_users) {
      if (`${u.full_name} ${u.email} ${u.gym_name}`.toLowerCase().includes(q)) {
        hits.push({
          id: `usr-${u.auth_user_id}`,
          label: u.full_name,
          meta: `User · ${u.email}`,
          section: 'users',
        });
      }
      if (hits.length >= 12) break;
    }

    return hits;
  }, [globalQuery, snapshot]);

  const openTicketAlerts = useMemo(() => {
    const dismissedSet = new Set(dismissedAlertIds);
    return (snapshot?.tickets ?? [])
      .filter((t) => (t.status === 'open' || t.priority === 'urgent') && !dismissedSet.has(t.id))
      .slice(0, 5);
  }, [snapshot, dismissedAlertIds]);

  function handleClearAllAlerts() {
    if (openTicketAlerts.length === 0) return;
    const next = Array.from(new Set([...dismissedAlertIds, ...openTicketAlerts.map((t) => t.id)]));
    setDismissedAlertIds(next);
    try {
      window.localStorage.setItem(dismissedStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  const openMobileDrawer = useCallback(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    dialog.removeAttribute('data-closing');
    setDrawerOpen(true);
    if (!dialog.open) {
      dialog.showModal();
    }
  }, []);

  const closeMobileDrawer = useCallback(() => {
    void closeTopLayerDialog(drawerRef.current);
  }, []);

  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    const onCancel = (event: Event) => {
      if (!event.cancelable) return;
      event.preventDefault();
      closeMobileDrawer();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target === dialog) {
        closeMobileDrawer();
      }
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('pointerdown', onPointerDown);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
    };
  }, [closeMobileDrawer]);

  const appName = snapshot?.settings.platform_name || 'GYM OS';
  const pageTitle =
    activeSection === 'gym-detail' && selectedGymName
      ? selectedGymName
      : SECTION_META[activeSection].title;

  function renderSidebarBody(isDrawer = false) {
    return (
      <div className="sa-sidebar-inner">
        <div className="sa-sidebar-top">
          <div className="sa-brand-row">
            <button
              type="button"
              className="brand-logo-btn"
              onClick={() => {
                onNavigateSection('overview');
                if (isDrawer) closeMobileDrawer();
              }}
            >
              <span className="brand-mark">
                <span className="brand-badge" aria-hidden="true">
                  <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
                </span>
                <span>
                  <span style={{ display: 'block', fontSize: '1rem', fontWeight: 800 }}>{appName}</span>
                  <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: 700 }}>
                    FitSync · Super Admin
                  </span>
                </span>
              </span>
            </button>
            {isDrawer ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close navigation menu"
                onClick={closeMobileDrawer}
              >
                <IconClose />
              </button>
            ) : null}
          </div>

          <nav className="sa-nav" aria-label="Super Admin sections">
            {SIDEBAR_ITEMS.map((item) => {
              const active =
                activeSection === item.id ||
                (activeSection === 'gym-detail' && item.id === 'gyms');
              return (
                <button
                  key={item.id}
                  type="button"
                  className="sa-nav-btn"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    onNavigateSection(item.id);
                    if (isDrawer) closeMobileDrawer();
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sa-sidebar-bottom">
          <div className="sa-profile-box">
            <div style={{ minInlineSize: 0 }}>
              <div className="truncate-line" style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                {admin.full_name}
              </div>
              <div className="truncate-line" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {admin.role === 'super_admin' ? 'Super Admin' : 'Platform Staff'} · {admin.email}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ width: '100%' }}
              onClick={() => void onSignOut()}
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sa-shell">
      <a href="#sa-main" className="skip-link">
        Skip to content
      </a>

      <aside className="sa-sidebar-desktop">{renderSidebarBody(false)}</aside>

      <dialog
        ref={drawerRef}
        id="sa-mobile-nav-drawer"
        className="mobile-drawer"
        aria-label="Super Admin navigation"
        onClose={() => {
          drawerRef.current?.removeAttribute('data-closing');
          setDrawerOpen(false);
        }}
      >
        {drawerOpen ? renderSidebarBody(true) : null}
      </dialog>

      <div className="sa-workspace">
        <header className="sa-topbar">
          <div className="sa-topbar-left">
            <button
              type="button"
              className="btn btn-secondary btn-sm sa-mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="sa-mobile-nav-drawer"
              onClick={openMobileDrawer}
            >
              <IconMenu />
            </button>

            <div>
              <div className="sa-topbar-brand">
                <span className="brand-badge" aria-hidden="true">
                  <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
                </span>
                <span>{appName}</span>
              </div>
              <nav aria-label="Breadcrumbs" className="sa-breadcrumbs">
                <ol>
                  <li>
                    <a
                      href={buildPlatformAdminPath('overview', undefined, basePath)}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigateSection('overview');
                      }}
                    >
                      {appName} · FitSync
                    </a>
                  </li>
                  {activeSection === 'gym-detail' ? (
                    <>
                      <li>
                        <a
                          href={buildPlatformAdminPath('gyms', undefined, basePath)}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigateSection('gyms');
                          }}
                        >
                          Gym Management
                        </a>
                      </li>
                      <li>
                        <a
                          href="#current-gym"
                          aria-current="page"
                          onClick={(e) => e.preventDefault()}
                        >
                          {selectedGymName || 'Gym Details'}
                        </a>
                      </li>
                    </>
                  ) : (
                    <li>
                      <a
                        href="#current-section"
                        aria-current="page"
                        onClick={(e) => e.preventDefault()}
                      >
                        {SECTION_META[activeSection].label}
                      </a>
                    </li>
                  )}
                </ol>
              </nav>
              <h1 className="sa-topbar-title">{pageTitle}</h1>
            </div>
          </div>

          <div className="sa-topbar-right">
            <div ref={searchPopoverRef} className="sa-global-search-wrap">
              <span className="sa-search-icon" aria-hidden="true">
                <IconSearch />
              </span>
              <input
                type="search"
                className="field-input sa-global-search-input"
                aria-label="Global search across gyms, users, and tickets"
                placeholder="Search gyms, users, tickets…"
                spellCheck={false}
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
              />
              {searchHits.length > 0 ? (
                <div className="sa-search-results" role="listbox" aria-label="Search suggestions">
                  {searchHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      className="sa-search-hit"
                      onClick={() => {
                        setGlobalQuery('');
                        onNavigateSection(hit.section, hit.gymId);
                      }}
                    >
                      <strong>{hit.label}</strong>
                      <span>{hit.meta}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              ref={bellTriggerRef}
              type="button"
              className="btn btn-secondary btn-sm sa-icon-btn sa-bell-anchor"
              aria-label="Platform alerts"
              popoverTarget={bellPopoverId}
            >
              <IconBell />
              {openTicketAlerts.length > 0 ? (
                <span className="sa-badge-count">{openTicketAlerts.length}</span>
              ) : null}
            </button>

            <div
              ref={bellPopoverRef}
              id={bellPopoverId}
              popover="auto"
              className="sa-popover-card sa-bell-popover"
            >
              <div className="sa-popover-head">
                <strong>Platform Alerts</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>{openTicketAlerts.length} open</span>
                  {openTicketAlerts.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ paddingBlock: '0.15rem', paddingInline: '0.45rem', fontSize: '0.78rem' }}
                      onClick={handleClearAllAlerts}
                    >
                      Clear all
                    </button>
                  ) : null}
                </div>
              </div>
              {openTicketAlerts.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  No urgent or open tickets right now.
                </p>
              ) : (
                <div className="sa-popover-list">
                  {openTicketAlerts.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="sa-popover-item"
                      onClick={() => onNavigateSection('support')}
                    >
                      <strong>
                        {t.ticket_number} · {t.subject}
                      </strong>
                      <span>
                        {t.requester_email} · {t.priority}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              ref={profileTriggerRef}
              type="button"
              className="sa-avatar-chip sa-profile-anchor"
              popoverTarget={profilePopoverId}
            >
              <span className="sa-avatar-dot">{admin.full_name.slice(0, 1).toUpperCase()}</span>
              <span className="sa-avatar-label">{admin.full_name.split(' ')[0]}</span>
            </button>

            <div
              ref={profilePopoverRef}
              id={profilePopoverId}
              popover="auto"
              className="sa-popover-card sa-profile-popover"
            >
              <div style={{ marginBlockEnd: '0.6rem' }}>
                <div style={{ fontWeight: 700 }}>{admin.full_name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{admin.email}</div>
                <div className="lp-pill-blue" style={{ marginBlockStart: '0.35rem', display: 'inline-flex' }}>
                  {admin.role === 'super_admin' ? 'Super Admin' : 'Platform Staff'}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigateSection('settings')}
                >
                  Platform Settings
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void onSignOut()}
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        </header>

        <main id="sa-main" className="sa-main-content">
          <div key={activeSection} className="route-stage">
            {children}
          </div>
        </main>
      </div>

      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
