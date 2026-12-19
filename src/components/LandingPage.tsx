import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  triggerOsShortcutDownload,
  type GeneratedShortcutFile,
} from '../lib/desktopShortcut';
import { formatInrFromPaise } from '../lib/money';
import type { PublicMarketingSection } from '../lib/router';
import { DEFAULT_PUBLIC_PLANS, publicCatalogService } from '../services/publicCatalogService';
import type { BillingCycle, PublicBranding, SaasPlan } from '../types/platform';
import { CopyButton } from './CopyButton';
import {
  IconAttendance,
  IconBolt,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPlans,
  IconQrCode,
  IconReports,
  IconShield,
} from './Icons';
import { ModalDialog } from './ModalDialog';
import { RazorpayCheckoutDialog } from './RazorpayCheckoutDialog';
import { ThemeToggle } from './ThemeToggle';

interface LandingPageProps {
  activeSection: PublicMarketingSection;
  hasGymSession: boolean;
  hasPendingSetup: boolean;
  onNavigate: (path: string) => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __gymOsDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

type DesktopGuideTab = 'chromium' | 'edge' | 'safari';

function detectDefaultDesktopGuide(): DesktopGuideTab {
  if (typeof navigator === 'undefined') return 'chromium';
  const ua = navigator.userAgent;
  if (/Edg\//i.test(ua)) return 'edge';
  if (/Macintosh|Mac OS/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) {
    return 'safari';
  }
  return 'chromium';
}

const COMPACT_MODULES = [
  {
    id: 'members',
    title: 'Fast Member Directory',
    description:
      'Instant lookup by phone suffix or code, bulk CSV/XLSX onboarding, and single-click profile history.',
    icon: <IconMembers width="18" height="18" />,
  },
  {
    id: 'plans',
    title: 'Automated Plan Lifecycles',
    description:
      'Active, expiring, queued upcoming, and expired states tracked reliably without spreadsheet formulas.',
    icon: <IconPlans width="18" height="18" />,
  },
  {
    id: 'roles',
    title: 'Role-Scoped Desk Access',
    description:
      'Trainers handle floor check-ins without viewing revenue totals; owners lock receipt reversals.',
    icon: <IconShield width="18" height="18" />,
  },
  {
    id: 'reports',
    title: 'Collections & Attendance Trends',
    description:
      'Compare daily cash vs UPI collections, 14-day footfall charts, and printable closing summaries.',
    icon: <IconReports width="18" height="18" />,
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Provision your branch workspace',
    detail:
      'Sign up as Gym Owner to spin up your isolated database space with starter INR membership tiers ready.',
  },
  {
    step: '02',
    title: 'Load existing members cleanly',
    detail:
      'Upload your current spreadsheet or add walk-ins at the desk while preserving partial balances and expiry dates.',
  },
  {
    step: '03',
    title: 'Run daily check-ins & receipts',
    detail:
      'Print the front-door QR poster, log once-daily IST attendance, and issue numbered receipts on every collection.',
  },
];

export function LandingPage({
  activeSection,
  hasGymSession,
  hasPendingSetup,
  onNavigate,
}: LandingPageProps) {
  const [plans, setPlans] = useState<SaasPlan[]>(DEFAULT_PUBLIC_PLANS);
  const [branding, setBranding] = useState<PublicBranding | null>(null);
  const [catalogLoadedFromDb, setCatalogLoadedFromDb] = useState(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [legalDialog, setLegalDialog] = useState<'privacy' | 'terms' | null>(null);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactTicketNum, setContactTicketNum] = useState<string | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<SaasPlan | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__gymOsDeferredPrompt ?? null;
  });
  const [appInstalled, setAppInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  });
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [downloadedShortcut, setDownloadedShortcut] = useState<GeneratedShortcutFile | null>(null);
  const [desktopGuideTab, setDesktopGuideTab] = useState<DesktopGuideTab>(detectDefaultDesktopGuide);

  const headerRef = useRef<HTMLElement>(null);
  const headerInnerRef = useRef<HTMLDivElement>(null);
  const navListRef = useRef<HTMLUListElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const modulesBtnRef = useRef<HTMLButtonElement>(null);
  const modulesMenuRef = useRef<HTMLDivElement>(null);
  const [isWideNav, setIsWideNav] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modulesMenuOpen, setModulesMenuOpen] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);

  const menuId = useId();
  const modulesMenuId = useId();
  const shortcutUrlInputId = useId();

  useEffect(() => {
    let cancelled = false;
    publicCatalogService.getPublicCatalog().then(({ catalog, fromDatabase }) => {
      if (cancelled) return;
      setPlans(catalog.plans.filter((p) => p.active));
      setBranding(catalog.branding);
      setCatalogLoadedFromDb(fromDatabase);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (window.__gymOsDeferredPrompt) {
      setInstallPrompt(window.__gymOsDeferredPrompt);
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      window.__gymOsDeferredPrompt = promptEvt;
      setInstallPrompt(promptEvt);
    };
    const onInstalled = () => {
      setAppInstalled(true);
      window.__gymOsDeferredPrompt = null;
      setInstallPrompt(null);
      setInstallHelpOpen(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  function downloadShortcutFile(): GeneratedShortcutFile {
    const origin = window.location.origin;
    const launchPath = hasGymSession ? '/desk' : '/login';
    const generated = triggerOsShortcutDownload({
      appName: brandName,
      launchUrl: `${origin}${launchPath}`,
    });
    setDownloadedShortcut(generated);
    return generated;
  }

  async function triggerNativeInstall(): Promise<boolean> {
    const pendingPrompt = installPrompt ?? window.__gymOsDeferredPrompt ?? null;
    if (!pendingPrompt) return false;
    await pendingPrompt.prompt();
    const choice = await pendingPrompt.userChoice.catch(() => null);
    window.__gymOsDeferredPrompt = null;
    setInstallPrompt(null);
    if (choice?.outcome === 'accepted') {
      setAppInstalled(true);
      setInstallHelpOpen(false);
      return true;
    }
    return false;
  }

  async function handleDesktopInstallClick() {
    if (appInstalled) {
      onNavigate(hasGymSession ? '/desk' : '/login');
      return;
    }
    const installed = await triggerNativeInstall();
    if (installed) {
      return;
    }
    downloadShortcutFile();
    setInstallHelpOpen(true);
  }

  useEffect(() => {
    const inner = headerInnerRef.current;
    const header = headerRef.current;
    if (!inner || !header) return;

    const measure = () => {
      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      const fits = Math.ceil(inner.scrollWidth) <= Math.floor(inner.clientWidth);
      setIsWideNav(fits);
      if (!fits) {
        header.classList.remove('is-wide');
      }
      requestAnimationFrame(() => header.classList.remove('is-measuring'));
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(document.documentElement);
    ro.observe(header);
    ro.observe(inner);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [hasGymSession, hasPendingSetup]);

  useEffect(() => {
    const onScroll = () => {
      setScrolledHeader(window.scrollY > 10);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const navList = navListRef.current as (HTMLUListElement & { hidePopover?: () => void }) | null;
    const modMenu = modulesMenuRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (!navList) return;
    if (isWideNav) {
      if (typeof navList.hidePopover === 'function') {
        try {
          navList.hidePopover();
        } catch {
          // Ignore if already closed.
        }
      }
      navList.removeAttribute('popover');
      setMobileMenuOpen(false);
    } else {
      navList.setAttribute('popover', 'auto');
      if (modMenu && typeof modMenu.hidePopover === 'function') {
        try {
          modMenu.hidePopover();
        } catch {
          // Ignore if already closed.
        }
      }
    }
  }, [isWideNav]);

  useEffect(() => {
    const navList = navListRef.current;
    const btn = menuBtnRef.current;
    if (!navList || !btn) return;
    const onToggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === 'open';
      setMobileMenuOpen(open);
      if (open && !window.CSS?.supports?.('top: anchor(bottom)')) {
        const rect = btn.getBoundingClientRect();
        navList.style.top = `${Math.round(rect.bottom + 8)}px`;
        navList.style.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
      }
    };
    navList.addEventListener('toggle', onToggle);
    return () => navList.removeEventListener('toggle', onToggle);
  }, []);

  useEffect(() => {
    const modMenu = modulesMenuRef.current;
    const modBtn = modulesBtnRef.current;
    if (!modMenu || !modBtn) return;
    const onToggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === 'open';
      setModulesMenuOpen(open);
      if (open && !window.CSS?.supports?.('position-area: block-end')) {
        const rect = modBtn.getBoundingClientRect();
        modMenu.style.top = `${Math.round(rect.bottom + 10)}px`;
        modMenu.style.left = `${Math.max(12, Math.round(Math.min(rect.left, window.innerWidth - 460)))}px`;
      }
    };
    modMenu.addEventListener('toggle', onToggle);
    return () => modMenu.removeEventListener('toggle', onToggle);
  }, []);

  useEffect(() => {
    if (activeSection === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(`section-${activeSection}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [activeSection]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.CSS?.supports?.('(animation-timeline: view()) and (animation-range: entry)') ||
      !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    targets.forEach((el) => el.classList.add('is-reveal-ready'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -32px 0px' },
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [plans.length]);

  function closeAllPopovers() {
    const navList = navListRef.current as (HTMLUListElement & { hidePopover?: () => void }) | null;
    if (navList && !isWideNav && typeof navList.hidePopover === 'function') {
      try {
        navList.hidePopover();
      } catch {
        // Ignore if already closed.
      }
    }
    const modMenu = modulesMenuRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (modMenu && typeof modMenu.hidePopover === 'function') {
      try {
        modMenu.hidePopover();
      } catch {
        // Ignore if already closed.
      }
    }
  }

  function handleNavClick(path: string, targetId?: string) {
    closeAllPopovers();
    onNavigate(path);
    if (targetId) {
      const el = document.getElementById(targetId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function handleContactSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setContactError(null);
    setContactTicketNum(null);
    if (contactName.trim().length < 2) {
      setContactError('Enter your name (minimum 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactError('Enter a valid email address.');
      return;
    }
    if (contactSubject.trim().length < 3 || contactMessage.trim().length < 5) {
      setContactError('Enter a subject and brief message.');
      return;
    }
    setContactSubmitting(true);
    try {
      const created = await publicCatalogService.submitContactInquiry({
        name: contactName,
        email: contactEmail,
        subject: contactSubject,
        message: contactMessage,
        priority: 'medium',
      });
      setContactTicketNum(created.ticket_number);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactError(
        err instanceof Error ? err.message : 'Unable to send message right now.',
      );
    } finally {
      setContactSubmitting(false);
    }
  }

  const brandName = branding?.platform_name || 'GYM OS';
  const supportEmail = branding?.support_email || 'support@gymos.in';

  return (
    <div className="lp-page">
      <a href="#lp-main" className="skip-link">
        Skip to content
      </a>

      {/* Frosted Architectural Header Bar */}
      <header
        ref={headerRef}
        className={`lp-header${isWideNav ? ' is-wide' : ''}${scrolledHeader ? ' is-scrolled' : ''}`}
      >
        <div ref={headerInnerRef} className="lp-header-inner">
          <a
            href="/"
            className="lp-logo"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('/');
            }}
          >
            <span className="brand-badge" aria-hidden="true">
              <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
            </span>
            <span className="lp-logo-wordmark">{brandName}</span>
          </a>

          <nav className="lp-nav" aria-label="Primary">
            <button
              ref={menuBtnRef}
              type="button"
              className="btn btn-secondary btn-sm lp-menu-btn"
              popoverTarget={menuId}
              popoverTargetAction="toggle"
              aria-expanded={mobileMenuOpen}
              aria-controls={menuId}
            >
              <IconMenu />
              <span>Menu</span>
            </button>

            <ul ref={navListRef} id={menuId} className="lp-nav-links">
              {isWideNav ? (
                <li>
                  <button
                    ref={modulesBtnRef}
                    type="button"
                    className="lp-nav-trigger"
                    popoverTarget={modulesMenuId}
                    popoverTargetAction="toggle"
                    aria-expanded={modulesMenuOpen}
                    aria-controls={modulesMenuId}
                  >
                    <span>Platform</span>
                    <IconChevronDown width="14" height="14" />
                  </button>
                </li>
              ) : null}
              <li>
                <a
                  href="/features"
                  aria-current={activeSection === 'features' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/features', 'section-features');
                  }}
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="/#how-it-works"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/', 'how-it-works');
                  }}
                >
                  Workflow
                </a>
              </li>
              <li>
                <a
                  href="/pricing"
                  aria-current={activeSection === 'pricing' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/pricing', 'section-pricing');
                  }}
                >
                  Pricing
                </a>
              </li>
              <li>
                <a
                  href="/about"
                  aria-current={activeSection === 'about' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/about', 'section-about');
                  }}
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  aria-current={activeSection === 'contact' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/contact', 'section-contact');
                  }}
                >
                  Contact
                </a>
              </li>
              {!isWideNav ? (
                <li className="lp-nav-mobile-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleNavClick('/login')}
                  >
                    Gym Login
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleNavClick('/register')}
                  >
                    Start Free
                  </button>
                </li>
              ) : null}
            </ul>
          </nav>

          <div className="lp-header-actions">
            {hasGymSession ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('/desk')}
              >
                Open Gym Desk →
              </button>
            ) : hasPendingSetup ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('/setup')}
              >
                Finish Setup →
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onNavigate('/login')}
                >
                  Gym Login
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNavigate('/register')}
                >
                  Start Workspace
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Desktop Frosted Blurred Platform Menu Popover */}
      <div
        ref={modulesMenuRef}
        id={modulesMenuId}
        popover="auto"
        className="lp-mega-popover"
        role="region"
        aria-label="Platform capabilities menu"
      >
        <div className="lp-mega-grid">
          <button
            type="button"
            className="lp-mega-item"
            onClick={() => handleNavClick('/features', 'section-features')}
          >
            <span className="lp-mega-icon" aria-hidden="true">
              <IconQrCode width="17" height="17" />
            </span>
            <div>
              <strong>QR Entrance &amp; Check-in</strong>
              <span>Once-daily IST lock, backfill &amp; walk-in trial capture</span>
            </div>
          </button>

          <button
            type="button"
            className="lp-mega-item"
            onClick={() => handleNavClick('/features', 'section-features')}
          >
            <span className="lp-mega-icon" aria-hidden="true">
              <IconPayments width="17" height="17" />
            </span>
            <div>
              <strong>Paise-Exact INR Ledger</strong>
              <span>Split UPI, cash &amp; card receipts with reversal locks</span>
            </div>
          </button>

          <button
            type="button"
            className="lp-mega-item"
            onClick={() => handleNavClick('/', 'lp-compare-section')}
          >
            <span className="lp-mega-icon" aria-hidden="true">
              <IconAttendance width="17" height="17" />
            </span>
            <div>
              <strong>7-Day Renewal Radar</strong>
              <span>Flag ending plans early with direct WhatsApp nudges</span>
            </div>
          </button>

          <button
            type="button"
            className="lp-mega-item"
            onClick={() => handleNavClick('/pricing', 'section-pricing')}
          >
            <span className="lp-mega-icon" aria-hidden="true">
              <IconShield width="17" height="17" />
            </span>
            <div>
              <strong>Multi-Role Staff Access</strong>
              <span>Owner, Manager, Receptionist &amp; Trainer isolation</span>
            </div>
          </button>
        </div>
      </div>

      <main id="lp-main">
        {hasPendingSetup ? (
          <div className="lp-setup-banner">
            <div className="lp-container lp-setup-banner-inner">
              <span>Your owner account is verified and ready for branch configuration.</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/setup')}>
                Complete Setup →
              </button>
            </div>
          </div>
        ) : null}

        {/* HERO: Editorial Copy + Attractive Gym Equipment Photography */}
        <section className="lp-hero" aria-labelledby="hero-heading">
          <div className="lp-hero-glow" aria-hidden="true" />
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <h1 id="hero-heading" className="lp-hero-title">
                Run your gym floor, renewals, and INR desk—in rhythm.
              </h1>

              <p className="lp-hero-desc">
                Look up members in two keystrokes, mark once-daily attendance by ID or doorway QR,
                and print numbered receipts while tracking partial dues cleanly.
              </p>

              <div className="lp-hero-ctas">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigate('/register')}
                >
                  Create Gym Workspace →
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-lg"
                  onClick={() => void handleDesktopInstallClick()}
                >
                  <IconDownload width="18" height="18" />
                  <span>{appInstalled ? 'Open Desktop App' : 'Desktop App'}</span>
                </button>
              </div>

              <dl className="lp-hero-specs">
                <div>
                  <dt>Exact INR Ledger</dt>
                  <dd>Integer paise math across cash &amp; UPI</dd>
                </div>
                <div>
                  <dt>IST Check-in Lock</dt>
                  <dd>Duplicate prevention &amp; missed-day backfill</dd>
                </div>
                <div>
                  <dt>4 Scoped Roles</dt>
                  <dd>Isolated branch data &amp; audit trails</dd>
                </div>
              </dl>
            </div>

            {/* Right Hero Column: Attractive Architectural Gym Equipment Photography */}
            <div className="lp-hero-photo-stage">
              <img
                src="/images/hero-gym-equipment.jpg"
                alt="Modern strength rack, barbell lifting platform, and kettlebells inside a contemporary fitness studio"
                width={960}
                height={540}
                fetchPriority="high"
                loading="eager"
                decoding="async"
                className="lp-hero-photo-img"
              />
              <div className="lp-hero-photo-scrim" aria-hidden="true" />
              <button
                type="button"
                className="lp-hero-photo-jump"
                onClick={() => handleNavClick('/', 'section-desk-preview')}
              >
                <span>App Screenshots ↓</span>
              </button>
            </div>
          </div>
        </section>

        {/* COMPACT PROOF STRIP */}
        <section className="lp-spec-band" aria-label="Operational highlights">
          <div className="lp-container lp-spec-grid">
            <div className="lp-spec-cell" data-reveal>
              <span className="lp-spec-icon" aria-hidden="true">
                <IconMembers width="16" height="16" />
              </span>
              <strong>Instant Front-Desk Lookup</strong>
              <p>Find members by name, phone digits, or sequential numeric ID without lag.</p>
            </div>
            <div className="lp-spec-cell" data-reveal>
              <span className="lp-spec-icon" aria-hidden="true">
                <IconPayments width="16" height="16" />
              </span>
              <strong>Separate Validity &amp; Dues</strong>
              <p>Track active plans with pending installments separately from expired memberships.</p>
            </div>
            <div className="lp-spec-cell" data-reveal>
              <span className="lp-spec-icon" aria-hidden="true">
                <IconQrCode width="16" height="16" />
              </span>
              <strong>Doorway QR Poster Mode</strong>
              <p>One entrance scan flow handles regular check-ins and walk-in trial leads.</p>
            </div>
            <div className="lp-spec-cell" data-reveal>
              <span className="lp-spec-icon" aria-hidden="true">
                <IconShield width="16" height="16" />
              </span>
              <strong>Owner-Only Financial Controls</strong>
              <p>Lock monthly revenue figures and receipt reversals behind owner credentials.</p>
            </div>
          </div>
        </section>

        {/* STATIC WORKFLOW APP SCREENSHOTS: ATTENDANCE & PAYMENTS */}
        <section id="lp-compare-section" className="lp-section" aria-labelledby="compare-heading">
          <div className="lp-container">
            <div className="lp-section-head-left" data-reveal>
              <span className="lp-section-eyebrow">Daily Reception Workflows</span>
              <h2 id="compare-heading" className="lp-section-title">
                Built for the rush hour between 6 AM and 9 PM.
              </h2>
              <p className="lp-section-sub">
                Real screenshots of the GYM OS reception desk—log once-daily IST attendance on the
                dynamic monthly calendar and reconcile Cash, UPI, Card, and Bank receipts cleanly.
              </p>
            </div>

            <div className="lp-screenshots-grid" data-reveal>
              <figure className="lp-shot-card">
                <div className="lp-shot-chrome" aria-hidden="true">
                  <span className="lp-shot-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="mono lp-shot-url">gym-os · Attendance Desk</span>
                </div>
                <div className="lp-shot-stage">
                  <img
                    src="/images/app-attendance-light.png"
                    alt="GYM OS Attendance Desk web app showing Quick Check-in lookup, date selection, and monthly calendar heatmap"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-light"
                  />
                  <img
                    src="/images/app-attendance-dark.png"
                    alt="GYM OS Attendance Desk web app in dark mode showing Quick Check-in lookup, date selection, and monthly calendar heatmap"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-dark"
                  />
                </div>
                <figcaption className="lp-shot-caption">
                  <span className="lp-shot-kicker">Attendance &amp; QR Check-in</span>
                  <h3>Dynamic monthly IST calendar &amp; instant check-ins</h3>
                  <p>
                    Search any member by name, ID, or phone to mark check-ins once per IST day,
                    inspect calendar footfall counts, and open the printable branch QR code.
                  </p>
                </figcaption>
              </figure>

              <figure className="lp-shot-card">
                <div className="lp-shot-chrome" aria-hidden="true">
                  <span className="lp-shot-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="mono lp-shot-url">gym-os · Payments &amp; Receipts</span>
                </div>
                <div className="lp-shot-stage">
                  <img
                    src="/images/app-payments-light.png"
                    alt="GYM OS Manual Payments and Receipts screen showing filtered INR collection totals, payment mode pills, and numbered receipts"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-light"
                  />
                  <img
                    src="/images/app-payments-dark.png"
                    alt="GYM OS Manual Payments and Receipts screen in dark mode showing filtered INR collection totals and numbered receipts"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-dark"
                  />
                </div>
                <figcaption className="lp-shot-caption">
                  <span className="lp-shot-kicker">Paise-Exact Ledger</span>
                  <h3>Sequential INR receipts &amp; owner-locked reversals</h3>
                  <p>
                    Separate filtered Cash, UPI, Card, and Bank collections in integer paise, open
                    printable PDF receipts, and preserve full audit trails on reversals.
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* BENTO CAPABILITIES */}
        <section id="section-features" className="lp-section lp-section-alt" aria-labelledby="features-heading">
          <div className="lp-container">
            <div className="lp-section-head-left" data-reveal>
              <span className="lp-section-eyebrow">Core Capabilities</span>
              <h2 id="features-heading" className="lp-section-title">
                Every daily desk routine, stitched together cleanly.
              </h2>
            </div>

            <div className="lp-bento-frame">
              {/* Primary Wide Cell A: QR Attendance */}
              <article className="lp-bento-cell lp-bento-wide" data-reveal>
                <div className="lp-bento-meta">
                  <span className="lp-bento-chip">Attendance &amp; QR</span>
                  <IconQrCode width="18" height="18" />
                </div>
                <h3>Doorway QR check-in &amp; walk-in trial capture</h3>
                <p>
                  Display a printed branch QR poster at reception so active members mark their visit
                  in seconds while walk-in prospects submit trial details straight to the desk.
                </p>
                <div className="lp-bento-artifact" aria-label="Sample check-in log snippet">
                  <div className="lp-artifact-row">
                    <span>
                      <strong className="mono">#104</strong> K. Sharma
                    </span>
                    <span className="lp-pill-ok">QR · 07:14 IST</span>
                  </div>
                  <div className="lp-artifact-row">
                    <span>Walk-in Trial · Aarav P.</span>
                    <span className="lp-pill-blue">Desk Alert</span>
                  </div>
                </div>
              </article>

              {/* Primary Wide Cell B: Receipts Ledger */}
              <article className="lp-bento-cell lp-bento-wide" data-reveal>
                <div className="lp-bento-meta">
                  <span className="lp-bento-chip">Payments &amp; Dues</span>
                  <IconPayments width="18" height="18" />
                </div>
                <h3>Paise-accurate receipts &amp; separate dues balance</h3>
                <p>
                  Log Cash, UPI, Card, or Bank Transfer collections cleanly against plan invoices.
                  Printable receipt numbers increment reliably and reversals leave an owner audit
                  trail.
                </p>
                <div className="lp-bento-artifact" aria-label="Sample receipt stub">
                  <div className="lp-artifact-row">
                    <span>
                      <strong className="mono">REC-2412</strong> · UPI Transfer
                    </span>
                    <strong className="mono tabular-nums">₹3,500.00</strong>
                  </div>
                  <div className="lp-artifact-row">
                    <span className="lp-artifact-muted">Pro Quarterly · Valid 90d</span>
                    <span className="lp-pill-ok">Settled ₹0</span>
                  </div>
                </div>
              </article>

              {/* Four Compact Architectural Compartments */}
              {COMPACT_MODULES.map((mod) => (
                <article key={mod.id} className="lp-bento-cell lp-bento-compact" data-reveal>
                  <div className="lp-bento-meta">
                    <span className="lp-bento-icon-box" aria-hidden="true">
                      {mod.icon}
                    </span>
                  </div>
                  <h3>{mod.title}</h3>
                  <p>{mod.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* CONNECTED 3-STEP ROLLOUT TIMELINE */}
        <section id="how-it-works" className="lp-section" aria-labelledby="how-heading">
          <div className="lp-container">
            <div className="lp-section-head-left" data-reveal>
              <span className="lp-section-eyebrow">Quick Onboarding</span>
              <h2 id="how-heading" className="lp-section-title">
                Up and running before tomorrow&apos;s morning batch.
              </h2>
            </div>

            <ol className="lp-timeline">
              {WORKFLOW_STEPS.map((item) => (
                <li key={item.step} className="lp-timeline-step" data-reveal>
                  <div className="lp-timeline-node mono" aria-hidden="true">
                    {item.step}
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* PRICING MATRIX (DB-DRIVEN + RAZORPAY CHECKOUT) */}
        <section id="section-pricing" className="lp-section lp-section-alt" aria-labelledby="pricing-heading">
          <div className="lp-container">
            <div className="lp-pricing-top" data-reveal>
              <div>
                <span className="lp-section-eyebrow">Transparent Pricing</span>
                <h2 id="pricing-heading" className="lp-section-title">
                  Simple plans for single studios and multi-branch gyms.
                </h2>
                <p className="lp-section-sub">
                  {catalogLoadedFromDb
                    ? 'Rates loaded directly from active platform plan configuration.'
                    : 'Start free on your first branch and upgrade only as active headcount grows.'}
                </p>
              </div>

              <div className="lp-billing-toggle" role="group" aria-label="Billing interval">
                <button
                  type="button"
                  aria-pressed={billingCycle === 'monthly'}
                  onClick={() => setBillingCycle('monthly')}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  aria-pressed={billingCycle === 'yearly'}
                  onClick={() => setBillingCycle('yearly')}
                >
                  Annual <span className="lp-save-pill">Best value</span>
                </button>
              </div>
            </div>

            <div className="lp-pricing-grid">
              {plans.map((plan) => {
                const pricePaise =
                  billingCycle === 'yearly' ? plan.yearly_price_paise : plan.monthly_price_paise;
                const intervalLabel =
                  pricePaise === 0 ? 'forever' : billingCycle === 'yearly' ? '/ year' : '/ month';

                return (
                  <article
                    key={plan.id}
                    data-reveal
                    className={`lp-plan-card${plan.highlighted ? ' lp-plan-highlighted' : ''}`}
                  >
                    <div className="lp-plan-top">
                      <div className="lp-plan-head-row">
                        <h3>{plan.name}</h3>
                        {plan.highlighted ? <span className="lp-pill-blue">Most Popular</span> : null}
                      </div>
                      <p className="lp-plan-tagline">{plan.tagline}</p>

                      <div className="lp-plan-price">
                        <strong className="tabular-nums">{formatInrFromPaise(pricePaise)}</strong>
                        <span>{intervalLabel}</span>
                      </div>
                      <div className="lp-plan-meta mono">
                        {plan.trial_days > 0 ? `${plan.trial_days}d trial` : 'Free start'} ·{' '}
                        {plan.max_members ? `${plan.max_members} members` : 'Unlimited'} ·{' '}
                        {plan.max_branches} {plan.max_branches === 1 ? 'branch' : 'branches'}
                      </div>
                    </div>

                    <ul className="lp-plan-features">
                      {plan.features.map((feat) => (
                        <li key={feat}>
                          <IconCheck width="15" height="15" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      className={plan.highlighted ? 'btn btn-primary' : 'btn btn-secondary'}
                      onClick={() => {
                        if (pricePaise === 0) {
                          onNavigate(`/register?plan=${encodeURIComponent(plan.slug)}`);
                        } else {
                          setCheckoutPlan(plan);
                        }
                      }}
                    >
                      {pricePaise === 0 ? `Start ${plan.name}` : `Choose ${plan.name}`}
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ABOUT & DIRECT SALES SUPPORT */}
        <section id="section-about" className="lp-section" aria-labelledby="about-heading">
          <div className="lp-container lp-about-contact-grid">
            <div className="lp-about-block" data-reveal>
              <span className="lp-section-eyebrow">Why Studios Trust GYM OS</span>
              <h2 id="about-heading" className="lp-section-title">
                Dependable multi-tenant craft without bloat.
              </h2>
              <p className="lp-about-text">
                Every workspace on GYM OS enforces database-level Row Level Security, role-scoped
                staff permissions (Owner, Branch Manager, Receptionist, Floor Trainer), integer-paise
                accounting, and IST attendance rules.
              </p>

              <dl className="lp-about-highlights">
                <div>
                  <dt>100% Tenant Isolated</dt>
                  <dd>Your member list, cash register, and staff records remain strictly scoped to your club.</dd>
                </div>
                <div>
                  <dt>Transparent Payment Logs</dt>
                  <dd>Cash, UPI, Card, and Bank entries are recorded verbatim with printable receipt IDs.</dd>
                </div>
              </dl>
            </div>

            <div id="section-contact" className="lp-contact-card">
              <h3>Talk with our onboarding team</h3>
              <p>
                Running multiple branches or importing historical spreadsheets? Write to{' '}
                <a href={`mailto:${supportEmail}`}>{supportEmail}</a> or leave your inquiry below.
              </p>

              {contactError ? (
                <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.75rem' }}>
                  <span>{contactError}</span>
                </div>
              ) : null}

              {contactTicketNum ? (
                <div className="alert alert-success" role="status">
                  <span>
                    Ticket <strong className="mono">{contactTicketNum}</strong> logged. Our team will respond shortly.
                  </span>
                </div>
              ) : (
                <form className="form-stack" onSubmit={handleContactSubmit} noValidate>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="lp-c-name" className="field-label">
                        Your name *
                      </label>
                      <input
                        id="lp-c-name"
                        name="name"
                        type="text"
                        className="field-input"
                        autoComplete="name"
                        placeholder="e.g. Rohan Sharma"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="lp-c-email" className="field-label">
                        Email *
                      </label>
                      <input
                        id="lp-c-email"
                        name="email"
                        type="email"
                        className="field-input"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="owner@yourgym.com"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="lp-c-subject" className="field-label">
                      Subject *
                    </label>
                    <input
                      id="lp-c-subject"
                      name="subject"
                      type="text"
                      className="field-input"
                      placeholder="Multi-branch rollout or spreadsheet migration"
                      required
                      value={contactSubject}
                      onChange={(e) => setContactSubject(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="lp-c-message" className="field-label">
                      Message *
                    </label>
                    <textarea
                      id="lp-c-message"
                      name="message"
                      rows={3}
                      className="field-textarea"
                      placeholder="Branch count, active members, or migration requirements…"
                      required
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={contactSubmitting}>
                    {contactSubmitting ? 'Submitting…' : 'Send Inquiry'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* BOTTOM SECTION: AUTHENTIC WEB APP WORKSPACE SCREENSHOTS */}
        <section
          id="section-desk-preview"
          className="lp-section lp-section-alt"
          aria-labelledby="desk-preview-heading"
        >
          <div className="lp-container">
            <div className="lp-section-head-center" data-reveal>
              <span className="lp-section-eyebrow">Inside the Web App</span>
              <h2 id="desk-preview-heading" className="lp-section-title">
                Exactly how your reception desk looks every day.
              </h2>
              <p className="lp-section-sub">
                Actual screenshots of the GYM OS dashboard and searchable member directory—with KPI
                totals, 14-day attendance chart, quick actions, and side-by-side dues tracking.
              </p>
            </div>

            <div className="lp-desk-showcase-stack" data-reveal>
              <figure className="lp-shot-card lp-shot-card-featured">
                <div className="lp-shot-chrome" aria-hidden="true">
                  <span className="lp-shot-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="mono lp-shot-url">thegymsaas.vercel.app/desk · Dashboard Overview</span>
                </div>
                <div className="lp-shot-stage">
                  <img
                    src="/images/app-dashboard-light.png"
                    alt="GYM OS Dashboard overview screenshot showing sidebar navigation, global search bar, four KPI metric cards, 7-day attendance line chart, quick actions panel, check-ins list, and membership status donut"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-light"
                  />
                  <img
                    src="/images/app-dashboard-dark.png"
                    alt="GYM OS Dashboard overview screenshot in dark mode showing sidebar navigation, KPI metric cards, attendance line chart, quick actions panel, check-ins list, and membership status donut"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-dark"
                  />
                </div>
                <figcaption className="lp-shot-caption lp-shot-caption-split">
                  <div>
                    <span className="lp-shot-kicker">Owner &amp; Desk Overview</span>
                    <h3>Real-time metrics, attendance chart &amp; rapid counter actions</h3>
                  </div>
                  <p>
                    Monitor active members, daily footfall, INR revenue, and 7-day renewals at a
                    glance with instant Ctrl+K member lookup across every screen.
                  </p>
                </figcaption>
              </figure>

              <figure className="lp-shot-card lp-shot-card-featured">
                <div className="lp-shot-chrome" aria-hidden="true">
                  <span className="lp-shot-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="mono lp-shot-url">thegymsaas.vercel.app/desk · Members Directory</span>
                </div>
                <div className="lp-shot-stage">
                  <img
                    src="/images/app-members-light.png"
                    alt="GYM OS Members Directory screenshot showing search toolbar, status filter pills, Excel import, WhatsApp broadcast, validity badges, and INR dues balances"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-light"
                  />
                  <img
                    src="/images/app-members-dark.png"
                    alt="GYM OS Members Directory screenshot in dark mode showing search toolbar, status filter pills, validity badges, and INR dues balances"
                    width={1400}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="lp-shot-img lp-shot-img-dark"
                  />
                </div>
                <figcaption className="lp-shot-caption lp-shot-caption-split">
                  <div>
                    <span className="lp-shot-kicker">Members Directory</span>
                    <h3>Plan validity, partial dues &amp; one-tap check-in together</h3>
                  </div>
                  <p>
                    Filter active, expiring, expired, and trial visitors instantly, import rosters
                    from Excel/CSV, or nudge expiring plans via WhatsApp.
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* STUDIO CHARCOAL FINAL CTA */}
        <section className="lp-final-cta" aria-labelledby="cta-heading">
          <div className="lp-container lp-final-cta-card">
            <div>
              <span className="mono lp-final-kicker">READY FOR MORNING CHECK-INS</span>
              <h2 id="cta-heading">Set up your gym desk in ten minutes.</h2>
              <p>Create your owner account, load starter plans, and print your entrance QR code.</p>
            </div>
            <div className="lp-final-actions">
              <button
                type="button"
                className="btn btn-on-dark btn-lg"
                onClick={() => onNavigate('/register')}
              >
                Create Gym Workspace →
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ARCHITECTURAL FOOTER */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-grid">
          <div>
            <div className="lp-logo" style={{ marginBlockEnd: '0.65rem' }}>
              <span className="brand-badge" aria-hidden="true">
                <img src="/images/fitsync-logo.png" alt="" className="brand-logo-img" />
              </span>
              <span>{brandName}</span>
            </div>
            <p className="lp-footer-copy">
              Reception check-ins, INR paise receipts, and plan renewal tracking for fitness clubs.
            </p>
          </div>

          <div className="lp-footer-col">
            <h4>Product</h4>
            <a href="/features" onClick={(e) => { e.preventDefault(); handleNavClick('/features', 'section-features'); }}>
              Features
            </a>
            <a href="/pricing" onClick={(e) => { e.preventDefault(); handleNavClick('/pricing', 'section-pricing'); }}>
              Pricing
            </a>
            <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate('/login'); }}>
              Gym Login
            </a>
          </div>

          <div className="lp-footer-col">
            <h4>Company</h4>
            <a href="/about" onClick={(e) => { e.preventDefault(); handleNavClick('/about', 'section-about'); }}>
              About
            </a>
            <a href="/contact" onClick={(e) => { e.preventDefault(); handleNavClick('/contact', 'section-contact'); }}>
              Contact
            </a>
          </div>

          <div className="lp-footer-col">
            <h4>Legal</h4>
            <button type="button" className="lp-footer-link-btn" onClick={() => setLegalDialog('privacy')}>
              Privacy Policy
            </button>
            <button type="button" className="lp-footer-link-btn" onClick={() => setLegalDialog('terms')}>
              Terms of Service
            </button>
          </div>
        </div>
        <div className="lp-container lp-footer-bottom">
          <span>© {new Date().getUTCFullYear()} {brandName}. Built for modern fitness studios.</span>
          <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
        </div>
      </footer>

      <div className="theme-floating-bottom-right">
        <ThemeToggle compact />
      </div>

      <ModalDialog
        open={Boolean(legalDialog)}
        title={legalDialog === 'privacy' ? 'GYM OS — Privacy Policy' : 'GYM OS — Terms of Service'}
        wide
        onClose={() => setLegalDialog(null)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setLegalDialog(null)}>
            Close
          </button>
        }
      >
        {legalDialog === 'privacy' ? (
          <div className="form-stack">
            <p style={{ margin: 0 }}>
              <strong>Tenant Isolation:</strong> Each gym workspace stores member profiles,
              attendance logs, plans, and receipts under database-level Row Level Security scoped
              strictly to that gym tenant.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Contact &amp; Inquiries:</strong> Support inquiries submitted on `/contact` are
              routed solely to authorized GYM OS support personnel for assistance.
            </p>
          </div>
        ) : (
          <div className="form-stack">
            <p style={{ margin: 0 }}>
              <strong>Platform Usage:</strong> Gym Owners are responsible for the accuracy of local
              cash/UPI/card receipt entries and staff account assignments inside their workspace.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Subscriptions &amp; Status:</strong> Plan limits, trial windows, and account
              suspension rules follow the platform subscription configured for your gym tenant.
            </p>
          </div>
        )}
      </ModalDialog>

      <RazorpayCheckoutDialog
        open={Boolean(checkoutPlan)}
        plan={checkoutPlan}
        billingCycle={billingCycle}
        onClose={() => setCheckoutPlan(null)}
        onProceedToRegister={({ planSlug, cycle, paymentId }) => {
          setCheckoutPlan(null);
          onNavigate(
            `/register?plan=${encodeURIComponent(planSlug)}&cycle=${encodeURIComponent(cycle)}&payment_id=${encodeURIComponent(paymentId)}`,
          );
        }}
      />

      <ModalDialog
        open={installHelpOpen}
        title={`${brandName} Desktop App`}
        wide
        onClose={() => setInstallHelpOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                downloadShortcutFile();
              }}
            >
              <IconDownload width="16" height="16" />
              <span>Download Shortcut Again</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setInstallHelpOpen(false)}
            >
              Close
            </button>
            <button
              type="button"
              className={installPrompt ? 'btn btn-secondary' : 'btn btn-primary'}
              onClick={() => {
                setInstallHelpOpen(false);
                onNavigate(hasGymSession ? '/desk' : '/login');
              }}
            >
              Open Login Desk →
            </button>
            {installPrompt ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void triggerNativeInstall()}
              >
                <IconDownload width="17" height="17" />
                <span>Install Now</span>
              </button>
            ) : null}
          </>
        }
      >
        <div className="lp-app-modal">
          {/* Dark-Cobalt Showcase Card */}
          <div className="lp-app-hero-banner">
            <div className="lp-app-icon-tile" aria-hidden="true">
              <img src="/images/fitsync-logo.png" alt="" className="lp-app-icon-img" />
            </div>
            <div className="lp-app-banner-copy">
              <span className={`lp-app-status-pill${installPrompt || downloadedShortcut ? ' is-ready' : ''}`}>
                <i aria-hidden="true" />
                {installPrompt
                  ? 'One-Click Install Ready'
                  : downloadedShortcut
                    ? `Downloaded ${downloadedShortcut.filename}`
                    : 'Desktop Window • Windows & macOS'}
              </span>
              <h3>Pin {brandName} to your Desktop</h3>
              <p>
                Run your reception counter in a clean standalone app window—direct desk access, zero
                browser tabs, and instant cloud sync.
              </p>
              <div className="lp-app-chips">
                <span>
                  <IconCheck width="13" height="13" /> Standalone Window
                </span>
                <span>
                  <IconBolt width="13" height="13" /> Ctrl+K Desk Search
                </span>
                <span>
                  <IconShield width="13" height="13" /> Auto Cloud Sync
                </span>
              </div>
            </div>
          </div>

          {downloadedShortcut ? (
            <div className="lp-app-downloaded-card" role="status">
              <div className="lp-app-downloaded-icon" aria-hidden="true">
                <IconCheck width="18" height="18" />
              </div>
              <div>
                <strong>
                  Desktop shortcut saved as <code className="mono">{downloadedShortcut.filename}</code>
                </strong>
                <span>
                  Move it to your Desktop and double-click to open {brandName}. If Chrome/Brave asks in Downloads, click <strong>Keep</strong>—or use 1-click app mode below for a frameless window.
                </span>
              </div>
            </div>
          ) : null}

          {installPrompt ? (
            <div className="lp-app-oneclick-bar">
              <div>
                <strong>Your browser is ready for direct installation</strong>
                <span>Install {brandName} immediately with a Desktop icon and Start Menu pin.</span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void triggerNativeInstall()}
              >
                <IconDownload width="17" height="17" />
                <span>Install {brandName}</span>
              </button>
            </div>
          ) : null}

          {/* Browser / OS Install Guide Selector */}
          <div className="lp-app-guide-section">
            <div className="lp-app-guide-head">
              <strong>3-Step Desktop Shortcut Setup</strong>
              <div className="lp-app-os-tabs" role="tablist" aria-label="Choose browser guide">
                {(
                  [
                    { id: 'chromium', label: 'Chrome & Brave' },
                    { id: 'edge', label: 'Microsoft Edge' },
                    { id: 'safari', label: 'Mac Safari' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={desktopGuideTab === tab.id}
                    className="filter-pill filter-pill-sm"
                    onClick={() => setDesktopGuideTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {desktopGuideTab === 'chromium' ? (
              <ol className="lp-app-steps">
                <li>
                  <span className="lp-app-step-num mono">01</span>
                  <div>
                    <strong>Open browser app menu</strong>
                    <p>
                      Click the <strong>Install icon</strong> on the right of the address bar—or
                      open <strong>Menu (⋮ / ☰)</strong> at the top right.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">02</span>
                  <div>
                    <strong>Choose Save &amp; share → Install {brandName}</strong>
                    <p>
                      In Brave, open <strong>Save and share → Install {brandName}</strong> or{' '}
                      <strong>Create shortcut</strong> with <strong>Open as window</strong> checked.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">03</span>
                  <div>
                    <strong>Launch directly from your Desktop</strong>
                    <p>
                      Click <strong>Install</strong>—your FitSync Desktop shortcut and standalone
                      app window are ready right away.
                    </p>
                  </div>
                </li>
              </ol>
            ) : null}

            {desktopGuideTab === 'edge' ? (
              <ol className="lp-app-steps">
                <li>
                  <span className="lp-app-step-num mono">01</span>
                  <div>
                    <strong>Click the App icon or Settings (⋯)</strong>
                    <p>
                      Click the <strong>App available</strong> icon in Edge&apos;s address bar, or
                      open the top-right <strong>Settings &amp; more (⋯)</strong> menu.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">02</span>
                  <div>
                    <strong>Click Apps → Install this site as an app</strong>
                    <p>
                      Confirm the app title as <strong>{brandName}</strong> and click{' '}
                      <strong>Install</strong>.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">03</span>
                  <div>
                    <strong>Check Pin to Desktop / Taskbar</strong>
                    <p>
                      Tick <strong>Create Desktop shortcut</strong> in Edge&apos;s confirmation card
                      for one-click morning opening.
                    </p>
                  </div>
                </li>
              </ol>
            ) : null}

            {desktopGuideTab === 'safari' ? (
              <ol className="lp-app-steps">
                <li>
                  <span className="lp-app-step-num mono">01</span>
                  <div>
                    <strong>Open Safari&apos;s File menu</strong>
                    <p>
                      With <strong>{brandName}</strong> open in Safari, click <strong>File</strong>{' '}
                      in the top macOS menu bar.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">02</span>
                  <div>
                    <strong>Click &quot;Add to Dock…&quot;</strong>
                    <p>
                      Confirm the name <strong>{brandName}</strong> and click <strong>Add</strong>.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lp-app-step-num mono">03</span>
                  <div>
                    <strong>Open from macOS Dock or Spotlight</strong>
                    <p>
                      Click the {brandName} icon in your Dock anytime for a dedicated app window.
                    </p>
                  </div>
                </li>
              </ol>
            ) : null}
          </div>

          {/* Windows Direct Shortcut URL Copy Strip */}
          <div className="lp-app-link-card">
            <label htmlFor={shortcutUrlInputId} className="lp-app-link-label">
              Direct Desktop Shortcut URL (Windows Right-click Desktop → New → Shortcut)
            </label>
            <div className="lp-app-link-row">
              <input
                id={shortcutUrlInputId}
                type="text"
                readOnly
                className="field-input mono"
                value={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${hasGymSession ? '/desk' : '/login'}`
                    : '/login'
                }
                onFocus={(e) => e.currentTarget.select()}
              />
              <CopyButton targetId={shortcutUrlInputId} label="Copy Link" compactLabel="Copy" />
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
