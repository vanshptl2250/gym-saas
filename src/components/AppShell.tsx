import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SUPPORT_CONTACT_CONFIG } from '../config/supportConfig';
import { formatIndiaDate, getTodayIstIso } from '../lib/date';
import { formatInrFromPaise } from '../lib/money';
import { canAccessRoute, getRoleCapabilities } from '../lib/permissions';
import { formatPhoneDisplay } from '../lib/phone';
import type { AppRoute, MemberSummary, SessionContext } from '../types/domain';
import { ValidityStatusBadge } from './Badges';
import {
  IconAttendance,
  IconBell,
  IconClose,
  IconDashboard,
  IconHeadset,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPlans,
  IconReports,
  IconSettings,
  IconShield,
} from './Icons';
import { MemberQuickLookup } from './MemberQuickLookup';
import { ModalDialog } from './ModalDialog';
import { ThemeToggle } from './ThemeToggle';

export type { AppRoute };

interface NavItem {
  id: Exclude<AppRoute, 'member-detail'>;
  label: string;
  shortLabel: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: <IconDashboard /> },
  { id: 'members', label: 'Members', shortLabel: 'Members', icon: <IconMembers /> },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Check-in', icon: <IconAttendance /> },
  { id: 'payments', label: 'Payments', shortLabel: 'Payments', icon: <IconPayments /> },
  { id: 'plans', label: 'Membership Plans', shortLabel: 'Plans', icon: <IconPlans /> },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: <IconReports /> },
  { id: 'staff', label: 'Staff', shortLabel: 'Staff', icon: <IconShield /> },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: <IconSettings /> },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface AppShellProps {
  session: SessionContext;
  activeRoute: AppRoute;
  quickMembers: MemberSummary[];
  onPrefetchRoute?: (route: AppRoute) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenMember: (memberId: string) => void;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

export function AppShell({
  session,
  activeRoute,
  quickMembers,
  onPrefetchRoute,
  onNavigate,
  onOpenMember,
  onSignOut,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const drawerDialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const alertsPopoverRef = useRef<HTMLDivElement>(null);
  const accountPopoverRef = useRef<HTMLDivElement>(null);

  const caps = getRoleCapabilities(session.user.role);
  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => canAccessRoute(session.user.role, item.id)),
    [session.user.role],
  );

  const currentNavId = activeRoute === 'member-detail' ? 'members' : activeRoute;
  const todayLabel = formatIndiaDate(getTodayIstIso());

  const alertMembers = useMemo(
    () =>
      caps.manageMembers
        ? quickMembers
            .filter(
              (m) =>
                m.validity === 'expiring_soon' ||
                m.validity === 'expired' ||
                (caps.viewFinancials && m.outstanding_dues_paise > 0),
            )
            .slice(0, 8)
        : [],
    [quickMembers, caps.manageMembers, caps.viewFinancials],
  );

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

  useEffect(() => {
    const bindAnchoredFallback = (
      triggerSelector: string,
      popoverEl: HTMLDivElement | null,
    ) => {
      if (!popoverEl) return () => {};
      const onBeforeToggle = (event: Event) => {
        const toggleEvt = event as ToggleEvent;
        if (toggleEvt.newState !== 'open') return;
        if (window.CSS?.supports?.('position-area: block-end')) return;
        const trigger = document.querySelector<HTMLElement>(triggerSelector);
        if (!trigger) return;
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

    const cleanupAlerts = bindAnchoredFallback('.bell-anchor', alertsPopoverRef.current);
    const cleanupAccount = bindAnchoredFallback('.account-anchor', accountPopoverRef.current);
    return () => {
      cleanupAlerts();
      cleanupAccount();
    };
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

  function hidePopovers() {
    try {
      alertsPopoverRef.current?.hidePopover?.();
      accountPopoverRef.current?.hidePopover?.();
    } catch {
      // Ignore if popover is closed or unsupported.
    }
  }

  function renderNavList() {
    return (
      <ul className="nav-list">
        {visibleNavItems.map((item) => {
          const isCurrent = currentNavId === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                className="nav-link"
                aria-current={isCurrent ? 'page' : undefined}
                onMouseEnter={() => onPrefetchRoute?.(item.id)}
                onFocus={() => onPrefetchRoute?.(item.id)}
                onClick={() => handleNavClick(item.id)}
              >
                {item.icon}
                <span className="truncate-line">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  function renderSupportCard() {
    return (
      <div className="sidebar-footer">
        <button
          type="button"
          className="nav-link"
          style={{ inlineSize: '100%', color: 'var(--text-secondary)' }}
          onClick={() => {
            closeDrawer();
            setHelpOpen(true);
          }}
        >
          <IconHeadset width="18" height="18" />
          <span>Help &amp; Guide</span>
        </button>

        <div className="sidebar-account-row">
          <span className="avatar-circle" aria-hidden="true">
            {getInitials(session.user.full_name)}
          </span>
          <div style={{ minInlineSize: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '0.84rem' }} className="truncate-line">
              {session.user.full_name}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              {caps.label}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ paddingInline: '0.5rem', minBlockSize: '32px' }}
            onClick={onSignOut}
          >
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

      <header className="mobile-topbar no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minInlineSize: 0 }}>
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
          <button
            type="button"
            className="brand-mark brand-logo-btn"
            onClick={() => handleNavClick('dashboard')}
            aria-label={`${session.gym.name} — Go to Dashboard`}
          >
            <span className="brand-badge" aria-hidden="true">
              <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
            </span>
            <span className="truncate-line">{session.gym.name}</span>
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
          <ThemeToggle compact />
          {caps.manageMembers ? (
            <button
              type="button"
              className="icon-bell-btn"
              popoverTarget="desk-alerts-popover"
              aria-label={`Desk notifications (${alertMembers.length} pending alerts)`}
              style={{ inlineSize: '36px', blockSize: '36px' }}
            >
              <IconBell />
              {alertMembers.length > 0 ? (
                <span className="bell-count tabular-nums">{alertMembers.length}</span>
              ) : null}
            </button>
          ) : null}
        </div>
      </header>

      <div className="shell-grid">
        <aside className="sidebar-desktop no-print" aria-label="Workspace sidebar">
          <button
            type="button"
            className="brand-mark brand-logo-btn"
            style={{ marginBlockEnd: '1rem', paddingInline: '0.35rem' }}
            onClick={() => handleNavClick('dashboard')}
            aria-label="Gym OS — Go to Dashboard"
          >
            <span className="brand-badge" aria-hidden="true">
              <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
            </span>
            <div style={{ minInlineSize: 0, textAlign: 'start' }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, lineHeight: 1.15 }}>Gym OS</div>
              <div
                style={{
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)',
                  fontWeight: 500,
                }}
                className="truncate-line"
              >
                {session.gym.name}
              </div>
            </div>
          </button>

          <nav aria-label="Primary">{renderNavList()}</nav>

          {renderSupportCard()}
        </aside>

        <div className="shell-main-column">
          <header className="desktop-header no-print">
            <MemberQuickLookup
              members={quickMembers}
              label="Quick find member"
              placeholder={
                caps.manageMembers
                  ? 'Search member (name, ID, phone)…  Ctrl+K'
                  : 'Search member (name or ID)…  Ctrl+K'
              }
              actionLabel="Open"
              compact
              showFinancials={caps.viewFinancials}
              showPhone={caps.manageMembers}
              enableGlobalShortcut
              onSelectMember={(m) => onOpenMember(m.id)}
            />

            <div className="header-right-cluster">
              {caps.manageMembers ? (
                <button
                  type="button"
                  className="icon-bell-btn bell-anchor"
                  popoverTarget="desk-alerts-popover"
                  aria-label={`Desk notifications (${alertMembers.length} pending alerts)`}
                  title="Expiring memberships & pending alerts"
                >
                  <IconBell />
                  {alertMembers.length > 0 ? (
                    <span className="bell-count tabular-nums">{alertMembers.length}</span>
                  ) : null}
                </button>
              ) : null}

              <button
                type="button"
                className="user-pill-btn account-anchor"
                popoverTarget="desk-account-popover"
              >
                <span className="avatar-circle avatar-circle-purple" aria-hidden="true">
                  {getInitials(session.user.full_name)}
                </span>
                <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                  {caps.shortLabel}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }} aria-hidden="true">
                  ▾
                </span>
              </button>
            </div>
          </header>

          {/* Anchored Desk Alerts Popover */}
          <div
            ref={alertsPopoverRef}
            id="desk-alerts-popover"
            popover="auto"
            className="anchored-popover anchored-popover-alerts"
            aria-label="Reception alerts"
          >
            <div className="popover-header">
              <strong>
                {caps.viewFinancials
                  ? `Renewals & Dues (${alertMembers.length})`
                  : `Renewals (${alertMembers.length})`}
              </strong>
              <span className="badge badge-info">{todayLabel}</span>
            </div>
            {alertMembers.length === 0 ? (
              <p style={{ margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                All active memberships are up to date.
              </p>
            ) : (
              <div className="popover-list">
                {alertMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="popover-item"
                    onClick={() => {
                      hidePopovers();
                      onOpenMember(m.id);
                    }}
                  >
                    <div style={{ minInlineSize: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{m.full_name}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        <span className="mono">{m.member_code}</span>
                        {caps.viewFinancials && m.outstanding_dues_paise > 0
                          ? ` • Due ${formatInrFromPaise(m.outstanding_dues_paise)}`
                          : ''}
                      </div>
                    </div>
                    <ValidityStatusBadge validity={m.validity} daysRemaining={m.days_remaining} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Anchored User Account Popover */}
          <div
            ref={accountPopoverRef}
            id="desk-account-popover"
            popover="auto"
            className="anchored-popover anchored-popover-account"
            aria-label="Account menu"
          >
            <div className="popover-account-head">
              <div style={{ fontWeight: 700 }}>{session.user.full_name}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {session.user.email}
              </div>
              <div style={{ marginBlockStart: '0.35rem', display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span className="badge badge-neutral">
                  {caps.label}
                </span>
                <span className="badge badge-info">{session.gym.city}</span>
              </div>
            </div>
            <div className="popover-actions">
              {caps.manageStaff ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    hidePopovers();
                    onNavigate('staff');
                  }}
                >
                  Staff Management
                </button>
              ) : null}
              {caps.manageSettings ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    hidePopovers();
                    onNavigate('settings');
                  }}
                >
                  Gym Settings
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--danger)' }}
                onClick={() => {
                  hidePopovers();
                  onSignOut();
                }}
              >
                Sign out
              </button>
            </div>
          </div>

          <main id="main-content" tabIndex={-1} className="main-content">
            <div key={activeRoute} className="route-stage">
              {children}
            </div>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Quick Bar */}
      <nav className="mobile-bottom-nav no-print" aria-label="Quick mobile navigation">
        {visibleNavItems.slice(0, 4).map((item) => {
          const isCurrent = currentNavId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="mobile-bottom-btn"
              aria-current={isCurrent ? 'page' : undefined}
              onMouseEnter={() => onPrefetchRoute?.(item.id)}
              onFocus={() => onPrefetchRoute?.(item.id)}
              onClick={() => onNavigate(item.id)}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Navigation Drawer (<dialog>) */}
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
          e.preventDefault();
          closeDrawer();
        }}
      >
        <div ref={scrollerRef} className="Drawer-scroller">
          <nav ref={sheetRef} className="Drawer-sheet" aria-label="Mobile menu">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <button
                type="button"
                className="brand-mark brand-logo-btn"
                onClick={() => handleNavClick('dashboard')}
                aria-label="Gym OS — Go to Dashboard"
              >
                <span className="brand-badge" aria-hidden="true">
                  <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
                </span>
                <div style={{ minInlineSize: 0, textAlign: 'start' }}>
                  <div style={{ fontWeight: 800 }}>Gym OS</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }} className="truncate-line">
                    {session.gym.name}
                  </div>
                </div>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close navigation menu"
                onClick={closeDrawer}
              >
                <IconClose />
              </button>
            </div>

            {renderNavList()}

            {renderSupportCard()}
          </nav>
        </div>
      </dialog>

      {/* Help, Contact Support & Formula Details Dialog */}
      <ModalDialog
        open={helpOpen}
        title="Help, Support & Rules"
        wide
        onClose={() => setHelpOpen(false)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setHelpOpen(false)}>
            Got it
          </button>
        }
      >
        <div className="form-stack">
          <div className="alert alert-info">
            <span>{SUPPORT_CONTACT_CONFIG.bannerNote}</span>
          </div>

          <div>
            <div className="help-section-label">
              <span>Support Contact Details</span>
              <span className="badge badge-neutral">
                Branch: {formatPhoneDisplay(session.gym.phone, session.gym.phone_country_code)} ({session.gym.city})
              </span>
            </div>
            <div className="help-contact-grid">
              {SUPPORT_CONTACT_CONFIG.channels.map((ch) => (
                <div key={ch.id} className="help-contact-card">
                  <span className="help-contact-kicker">{ch.label}</span>
                  {ch.href ? (
                    <a
                      href={ch.href}
                      className="help-contact-value"
                      target={ch.href.startsWith('http') ? '_blank' : undefined}
                      rel={ch.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                    >
                      {ch.value}
                    </a>
                  ) : (
                    <span className="help-contact-value" style={{ color: 'var(--text-primary)' }}>
                      {ch.value}
                    </span>
                  )}
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {ch.note}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="help-section-label">
              <span>Gym OS Calculation &amp; Rule Formulas</span>
            </div>
            <div className="help-formula-list">
              {SUPPORT_CONTACT_CONFIG.formulas.map((item) => (
                <div key={item.id} className="help-formula-card">
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-primary)' }}>
                    {item.title}
                  </div>
                  <div className="help-formula-expr">{item.formula}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {item.example}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </ModalDialog>

      <div className="theme-floating-bottom-right theme-floating-app-shell no-print">
        <ThemeToggle compact />
      </div>
    </div>
  );
}
