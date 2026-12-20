import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  buildPlatformAdminPath,
  type AdminBasePath,
  type SuperAdminSection,
} from '../../lib/adminRouter';
import { formatPlatformLabel } from '../../lib/platformAnalytics';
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

const SECTION_META: Record<SuperAdminShellSection, { title: string }> = {
  overview: { title: 'Platform Overview' },
  gyms: { title: 'Gyms' },
  'gym-detail': { title: 'Gym Details' },
  plans: { title: 'Subscription Plans' },
  billing: { title: 'Billing & Revenue' },
  users: { title: 'Users & Access' },
  analytics: { title: 'Analytics' },
  support: { title: 'Support Tickets' },
  notifications: { title: 'Announcements' },
  'audit-logs': { title: 'Audit Logs' },
  settings: { title: 'Platform Settings' },
};

const PRIMARY_ITEMS: { id: SuperAdminSection; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <IconDashboard /> },
  { id: 'gyms', label: 'Gyms', icon: <IconDumbbell /> },
  { id: 'plans', label: 'Plans', icon: <IconPlans /> },
  { id: 'billing', label: 'Billing', icon: <IconPayments /> },
  { id: 'users', label: 'Users', icon: <IconMembers /> },
];

const OPS_ITEMS: { id: SuperAdminSection; label: string; icon: ReactNode }[] = [
  { id: 'analytics', label: 'Analytics', icon: <IconReports /> },
  { id: 'support', label: 'Support', icon: <IconHeadset /> },
  { id: 'notifications', label: 'Announcements', icon: <IconBell /> },
  { id: 'audit-logs', label: 'Audit Logs', icon: <IconAttendance /> },
  { id: 'settings', label: 'Settings', icon: <IconSettings /> },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const bellTriggerRef = useRef<HTMLButtonElement>(null);
  const bellPopoverRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profilePopoverRef = useRef<HTMLDivElement>(null);
  const bellPopoverId = useId();
  const profilePopoverId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setGlobalQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
          meta: `Ticket · ${formatPlatformLabel(t.status)}`,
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
  const roleLabel = admin.role === 'super_admin' ? 'Super Admin' : 'Platform Staff';
  const pageTitle =
    activeSection === 'gym-detail' && selectedGymName
      ? selectedGymName
      : SECTION_META[activeSection].title;

  function renderNavButtons(items: { id: SuperAdminSection; label: string; icon: ReactNode }[], isDrawer: boolean) {
    return items.map((item) => {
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
    });
  }

  function renderSidebarBody(isDrawer = false) {
    return (
      <div className="sa-sidebar-inner">
        <div className="sa-sidebar-top">
          <div className="sa-brand-row">
            <button
              type="button"
              className="brand-mark brand-logo-btn"
              onClick={() => {
                onNavigateSection('overview');
                if (isDrawer) closeMobileDrawer();
              }}
            >
              <span className="brand-badge" aria-hidden="true">
                <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
              </span>
              <span style={{ textAlign: 'start' }}>
                <span style={{ display: 'block', fontSize: '1.12rem', fontWeight: 800, lineHeight: 1.15 }}>
                  {appName}
                </span>
                <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  Platform Admin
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

          <nav className="sa-nav" aria-label="Platform Admin sections">
            {renderNavButtons(PRIMARY_ITEMS, isDrawer)}
            <div className="sa-nav-group-label" aria-hidden="true">
              Operations
            </div>
            {renderNavButtons(OPS_ITEMS, isDrawer)}
          </nav>
        </div>

        <div className="sa-sidebar-bottom">
          <div className="sidebar-account-row">
            <span className="avatar-circle" aria-hidden="true">
              {getInitials(admin.full_name)}
            </span>
            <div style={{ minInlineSize: 0, flex: 1 }}>
              <div className="truncate-line" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                {admin.full_name}
              </div>
              <div className="truncate-line" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {roleLabel}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ paddingInline: '0.5rem', minBlockSize: '32px' }}
              onClick={() => void onSignOut()}
            >
              Sign out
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
        aria-label="Platform Admin navigation"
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
              <span>Menu</span>
            </button>

            <span className="sa-topbar-brand">
              <span className="brand-badge" aria-hidden="true">
                <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
              </span>
              <span>{appName} Admin</span>
            </span>
          </div>

          <div className="sa-topbar-search-desktop">
            <div className="sa-global-search-wrap">
              <span className="sa-search-icon" aria-hidden="true">
                <IconSearch />
              </span>
              <input
                ref={searchInputRef}
                type="search"
                className="field-input sa-global-search-input"
                aria-label="Search gyms, users, and tickets"
                placeholder="Search gyms, owners, tickets…  Ctrl+K"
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
          </div>

          <div className="sa-topbar-right">
            <button
              ref={bellTriggerRef}
              type="button"
              className="icon-bell-btn sa-bell-anchor"
              aria-label={`Platform alerts (${openTicketAlerts.length} open)`}
              popoverTarget={bellPopoverId}
            >
              <IconBell />
              {openTicketAlerts.length > 0 ? (
                <span className="bell-count tabular-nums">{openTicketAlerts.length}</span>
              ) : null}
            </button>

            <div
              ref={bellPopoverRef}
              id={bellPopoverId}
              popover="auto"
              className="sa-popover-card sa-bell-popover"
            >
              <div className="sa-popover-head">
                <strong>Alerts ({openTicketAlerts.length})</strong>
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
                      onClick={() => {
                        try {
                          bellPopoverRef.current?.hidePopover?.();
                        } catch {
                          // Ignore if popover is already closed
                        }
                        onNavigateSection('support');
                      }}
                    >
                      <strong>
                        {t.ticket_number} · {t.subject}
                      </strong>
                      <span>
                        {t.requester_email} · {formatPlatformLabel(t.priority)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              ref={profileTriggerRef}
              type="button"
              className="user-pill-btn sa-profile-anchor"
              popoverTarget={profilePopoverId}
            >
              <span className="avatar-circle avatar-circle-purple" aria-hidden="true">
                {getInitials(admin.full_name)}
              </span>
              <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                {admin.full_name.split(' ')[0]}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }} aria-hidden="true">
                ▾
              </span>
            </button>

            <div
              ref={profilePopoverRef}
              id={profilePopoverId}
              popover="auto"
              className="sa-popover-card sa-profile-popover"
            >
              <div className="popover-account-head">
                <div style={{ fontWeight: 700 }}>{admin.full_name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{admin.email}</div>
                <div style={{ marginBlockStart: '0.35rem', display: 'inline-flex' }}>
                  <span className="badge badge-neutral">{roleLabel}</span>
                </div>
              </div>
              <div className="popover-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    try {
                      profilePopoverRef.current?.hidePopover?.();
                    } catch {
                      // Ignore if popover is already closed
                    }
                    onNavigateSection('settings');
                  }}
                >
                  Platform Settings
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => void onSignOut()}
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </header>

        <main id="sa-main" className="sa-main-content">
          <div key={activeSection} className="route-stage">
            {activeSection !== 'overview' ? (
              <div className="sa-page-head">
                {activeSection === 'gym-detail' ? (
                  <nav aria-label="Breadcrumbs" className="sa-breadcrumbs">
                    <ol>
                      <li>
                        <a
                          href={buildPlatformAdminPath('gyms', undefined, basePath)}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigateSection('gyms');
                          }}
                        >
                          Gyms
                        </a>
                      </li>
                      <li>
                        <a
                          href="#current-gym"
                          aria-current="page"
                          onClick={(e) => e.preventDefault()}
                        >
                          {selectedGymName || 'Details'}
                        </a>
                      </li>
                    </ol>
                  </nav>
                ) : null}
                <h1 className="page-title">{pageTitle}</h1>
              </div>
            ) : null}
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
