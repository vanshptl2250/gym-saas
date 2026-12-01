import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatIndiaDate, getTodayIstIso } from '../lib/date';
import type { SessionContext, UserRole } from '../types/domain';
import {
  IconAttendance,
  IconClose,
  IconDashboard,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPlans,
  IconReports,
  IconSettings,
} from './Icons';
import { ModalDialog } from './ModalDialog';

export type AppRoute =
  | 'dashboard'
  | 'members'
  | 'member-detail'
  | 'plans'
  | 'payments'
  | 'attendance'
  | 'reports'
  | 'settings';

interface NavItem {
  id: Exclude<AppRoute, 'member-detail'>;
  label: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <IconDashboard /> },
  { id: 'members', label: 'Members', icon: <IconMembers /> },
  { id: 'plans', label: 'Membership Plans', icon: <IconPlans /> },
  { id: 'payments', label: 'Payments & Receipts', icon: <IconPayments /> },
  { id: 'attendance', label: 'Attendance', icon: <IconAttendance /> },
  { id: 'reports', label: 'Reports', icon: <IconReports /> },
  { id: 'settings', label: 'Settings & Staff', icon: <IconSettings /> },
];

interface AppShellProps {
  session: SessionContext;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onSwitchDemoRole: (role: UserRole) => void;
  onResetDemoData: () => Promise<void>;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

export function AppShell({
  session,
  activeRoute,
  onNavigate,
  onSwitchDemoRole,
  onResetDemoData,
  onSignOut,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const drawerDialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const currentNavId = activeRoute === 'member-detail' ? 'members' : activeRoute;
  const todayLabel = formatIndiaDate(getTodayIstIso());
  const isDemo = session.mode === 'demo';

  useEffect(() => {
    const drawer = drawerDialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!drawer || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && drawer.open) {
          drawer.close();
          setDrawerOpen(false);
        } else if (entry.intersectionRatio === 1) {
          setDrawerOpen(true);
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] },
    );

    observer.observe(sheet);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const drawer = drawerDialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!drawer || !scroller || !sheet) return;

    if (!CSS.supports('animation-timeline: scroll()')) {
      const onScroll = () => {
        const ratio = sheet.offsetWidth > 0 ? 1 - scroller.scrollLeft / sheet.offsetWidth : 1;
        drawer.style.setProperty('--drawer-backdrop', String(Math.max(0, Math.min(1, ratio))));
      };
      scroller.addEventListener('scroll', onScroll, { passive: true });
      return () => scroller.removeEventListener('scroll', onScroll);
    }
  }, []);

  async function openDrawer() {
    const drawer = drawerDialogRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller) return;

    drawer.showModal();
    if (!CSS.supports('scroll-initial-target', 'nearest')) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    }
    scroller.scrollTo({ left: 0, behavior: 'auto' });
  }

  function closeDrawer() {
    const drawer = drawerDialogRef.current;
    const scroller = scrollerRef.current;
    if (!drawer || !scroller || !drawer.open) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawer.close();
      setDrawerOpen(false);
      return;
    }
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  }

  function handleNavClick(route: Exclude<AppRoute, 'member-detail'>) {
    onNavigate(route);
    closeDrawer();
  }

  function renderNavList() {
    return (
      <ul className="nav-list">
        {NAV_ITEMS.map((item) => {
          const isCurrent = currentNavId === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                className="nav-link"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => handleNavClick(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  function renderAccountFooter() {
    const otherRole: UserRole = session.user.role === 'owner' ? 'receptionist' : 'owner';
    return (
      <div className="sidebar-footer">
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{session.user.full_name}</div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
            Role: <strong>{session.user.role === 'owner' ? 'Owner / Admin' : 'Receptionist'}</strong>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
          {isDemo ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSwitchDemoRole(otherRole)}
            >
              Switch to {otherRole === 'owner' ? 'Owner' : 'Receptionist'}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {isDemo ? (
        <div className="demo-banner no-print" role="status">
          <span>
            <span className="demo-banner-strong">DEMO DATA MODE:</span> Local browser prototype for{' '}
            <strong>{session.gym.name}</strong>. Do not store real member or payment records here.
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirmResetOpen(true)}
          >
            Reset Demo Data
          </button>
        </div>
      ) : null}

      <header className="mobile-topbar no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            onClick={openDrawer}
          >
            <IconMenu />
            <span>Menu</span>
          </button>
          <div className="brand-mark">
            <span className="brand-badge" aria-hidden="true">
              G
            </span>
            <span>Gym OS</span>
          </div>
        </div>
        <span className="badge badge-neutral">
          {session.user.role === 'owner' ? 'Owner' : 'Receptionist'}
        </span>
      </header>

      <div className="shell-grid">
        <aside className="sidebar-desktop no-print" aria-label="Workspace sidebar">
          <div className="brand-mark" style={{ marginBlockEnd: '1.25rem', paddingInline: '0.25rem' }}>
            <span className="brand-badge" aria-hidden="true">
              G
            </span>
            <div>
              <div style={{ fontSize: '1.05rem', lineHeight: 1.2 }}>Gym OS</div>
              <div
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                  fontWeight: 500,
                }}
              >
                {session.gym.name}
              </div>
            </div>
          </div>

          <nav aria-label="Primary">{renderNavList()}</nav>

          {renderAccountFooter()}
        </aside>

        <div className="shell-main-column">
          <header className="desktop-header no-print">
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{session.gym.name}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                {session.gym.city} • Currency: {session.gym.currency} • Today (IST): {todayLabel}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span className={`badge ${isDemo ? 'badge-info' : 'badge-success'}`}>
                {isDemo ? 'Demo Workspace' : 'Supabase Live'}
              </span>
              <span className="badge badge-neutral">
                {session.user.role === 'owner' ? 'Owner / Admin' : 'Receptionist'}
              </span>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="main-content">
            {children}
          </main>
        </div>
      </div>

      <dialog
        ref={drawerDialogRef}
        id="mobile-nav-drawer"
        className="Drawer no-print"
        aria-label="Navigation drawer"
        onClick={(e) => {
          if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
            closeDrawer();
          }
        }}
        onCancel={(e) => {
          if (e.cancelable) {
            e.preventDefault();
            closeDrawer();
          }
        }}
      >
        <div ref={scrollerRef} className="Drawer-scroller">
          <nav ref={sheetRef} className="Drawer-sheet" aria-label="Mobile navigation">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="brand-mark">
                <span className="brand-badge" aria-hidden="true">
                  G
                </span>
                <span>{session.gym.name}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close navigation menu"
                autoFocus
                onClick={closeDrawer}
              >
                <IconClose />
              </button>
            </div>
            {renderNavList()}
            {renderAccountFooter()}
          </nav>
        </div>
      </dialog>

      <ModalDialog
        open={confirmResetOpen}
        title="Reset local demo data?"
        onClose={() => setConfirmResetOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              autoFocus
              onClick={() => setConfirmResetOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={resetting}
              onClick={async () => {
                setResetting(true);
                try {
                  await onResetDemoData();
                  setConfirmResetOpen(false);
                } finally {
                  setResetting(false);
                }
              }}
            >
              {resetting ? 'Resetting…' : 'Reset Demo Data'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          This restores the sample IronVault Fitness members, plans, manual payments, and attendance
          records in your browser and discards any local demo changes you added.
        </p>
      </ModalDialog>
    </div>
  );
}
