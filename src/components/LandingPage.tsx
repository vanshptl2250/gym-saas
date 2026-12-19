import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { triggerOsShortcutDownload } from '../lib/desktopShortcut';
import { formatInrFromPaise } from '../lib/money';
import type { PublicMarketingSection } from '../lib/router';
import { DEFAULT_PUBLIC_PLANS, publicCatalogService } from '../services/publicCatalogService';
import type { BillingCycle, PublicBranding, SaasPlan } from '../types/platform';
import {
  IconAttendance,
  IconCheck,
  IconDownload,
  IconMembers,
  IconMenu,
  IconPayments,
  IconReports,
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

const CORE_FEATURES = [
  {
    id: 'members',
    title: 'Members & Renewals',
    description: 'Search members quickly, check plan dates, and follow up on upcoming renewals.',
    icon: <IconMembers width="18" height="18" />,
  },
  {
    id: 'attendance',
    title: 'Attendance & QR',
    description: 'Mark daily check-ins from reception or let members scan the entrance QR code.',
    icon: <IconAttendance width="18" height="18" />,
  },
  {
    id: 'payments',
    title: 'Payments & Receipts',
    description: 'Record Cash, UPI, and Card payments, track partial dues, and print PDF receipts.',
    icon: <IconPayments width="18" height="18" />,
  },
  {
    id: 'staff',
    title: 'Staff & Reports',
    description: 'Set separate logins for owners, managers, receptionists, and trainers.',
    icon: <IconReports width="18" height="18" />,
  },
];

const APP_SCREENS = [
  {
    id: 'dashboard',
    kicker: 'Overview',
    title: 'Daily numbers, check-ins, and renewals at a glance',
    lightSrc: '/images/app-dashboard-light.png',
    darkSrc: '/images/app-dashboard-dark.png',
    alt: 'GYM OS dashboard showing active members, daily check-ins, monthly revenue, and renewal summary',
  },
  {
    id: 'members',
    kicker: 'Members',
    title: 'Filter active, expiring, and overdue accounts together',
    lightSrc: '/images/app-members-light.png',
    darkSrc: '/images/app-members-dark.png',
    alt: 'GYM OS members directory showing search, status filters, plan expiry, and dues balance',
  },
  {
    id: 'attendance',
    kicker: 'Attendance',
    title: 'Daily check-ins, monthly calendar, and QR entrance mode',
    lightSrc: '/images/app-attendance-light.png',
    darkSrc: '/images/app-attendance-dark.png',
    alt: 'GYM OS attendance desk showing quick check-in lookup and monthly attendance calendar',
  },
  {
    id: 'payments',
    kicker: 'Payments',
    title: 'Track Cash, UPI, Card, and printable member receipts',
    lightSrc: '/images/app-payments-light.png',
    darkSrc: '/images/app-payments-dark.png',
    alt: 'GYM OS payments view showing filtered collection totals and printable receipts',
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
  const [installConfirmOpen, setInstallConfirmOpen] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const headerInnerRef = useRef<HTMLDivElement>(null);
  const navListRef = useRef<HTMLUListElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [isWideNav, setIsWideNav] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);

  const menuId = useId();
  const installTitleId = useId();
  const laptopScreenGradId = useId();

  useEffect(() => {
    let cancelled = false;
    publicCatalogService.getPublicCatalog().then(({ catalog }) => {
      if (cancelled) return;
      setPlans(catalog.plans.filter((p) => p.active));
      setBranding(catalog.branding);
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
    const onPromptReady = () => {
      if (window.__gymOsDeferredPrompt) {
        setInstallPrompt(window.__gymOsDeferredPrompt);
      }
    };
    const onInstalled = () => {
      setAppInstalled(true);
      window.__gymOsDeferredPrompt = null;
      setInstallPrompt(null);
      setInstallConfirmOpen(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('gymos:installpromptready', onPromptReady);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('gymos:installpromptready', onPromptReady);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function triggerNativeInstall(): Promise<boolean> {
    const pendingPrompt = installPrompt ?? window.__gymOsDeferredPrompt ?? null;
    if (!pendingPrompt) return false;
    await pendingPrompt.prompt();
    const choice = await pendingPrompt.userChoice.catch(() => null);
    window.__gymOsDeferredPrompt = null;
    setInstallPrompt(null);
    if (choice?.outcome === 'accepted') {
      setAppInstalled(true);
    }
    setInstallConfirmOpen(false);
    return true;
  }

  async function handleDesktopInstallClick() {
    if (appInstalled) {
      onNavigate(hasGymSession ? '/desk' : '/login');
      return;
    }
    const promptedNatively = await triggerNativeInstall();
    if (promptedNatively) {
      return;
    }
    setInstallConfirmOpen(true);
  }

  async function handleConfirmDesktopDownload() {
    const promptedNatively = await triggerNativeInstall();
    if (promptedNatively) {
      return;
    }
    const origin = window.location.origin;
    const launchPath = hasGymSession ? '/desk' : '/login';
    triggerOsShortcutDownload({
      appName: brandName,
      launchUrl: `${origin}${launchPath}`,
    });
    setInstallConfirmOpen(false);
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
                    Get Started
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
                  Get Started
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="lp-main">
        {hasPendingSetup ? (
          <div className="lp-setup-banner">
            <div className="lp-container lp-setup-banner-inner">
              <span>Finish setting up your gym branch.</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/setup')}>
                Complete Setup →
              </button>
            </div>
          </div>
        ) : null}

        {/* HERO */}
        <section className="lp-hero" aria-labelledby="hero-heading">
          <div className="lp-hero-glow" aria-hidden="true" />
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <h1 id="hero-heading" className="lp-hero-title">
                Run your gym floor, attendance, and billing in one place.
              </h1>

              <p className="lp-hero-desc">
                Manage members, scan daily QR check-ins, and issue INR receipts without messy
                spreadsheets.
              </p>

              <div className="lp-hero-ctas">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigate('/register')}
                >
                  Get Started →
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
                  <dt>Member Tracking</dt>
                  <dd>Active plans, renewals &amp; dues</dd>
                </div>
                <div>
                  <dt>Daily Check-ins</dt>
                  <dd>Desk lookup &amp; entrance QR</dd>
                </div>
                <div>
                  <dt>INR Receipts</dt>
                  <dd>Cash, UPI, card &amp; printable PDFs</dd>
                </div>
              </dl>
            </div>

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
            </div>
          </div>
        </section>

        {/* CORE FEATURES */}
        <section id="section-features" className="lp-section lp-section-alt" aria-labelledby="features-heading">
          <div className="lp-container">
            <div className="lp-section-head-left" data-reveal>
              <h2 id="features-heading" className="lp-section-title">
                Everything your front desk needs
              </h2>
              <p className="lp-section-sub">
                Built around everyday gym routines—no clutter or extra steps.
              </p>
            </div>

            <div className="lp-bento-frame">
              {CORE_FEATURES.map((feat) => (
                <article key={feat.id} className="lp-bento-cell lp-bento-compact" data-reveal>
                  <div className="lp-bento-meta">
                    <span className="lp-bento-icon-box" aria-hidden="true">
                      {feat.icon}
                    </span>
                  </div>
                  <h3>{feat.title}</h3>
                  <p>{feat.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PRODUCT PREVIEW SCREENSHOTS */}
        <section id="section-desk-preview" className="lp-section" aria-labelledby="desk-preview-heading">
          <div className="lp-container">
            <div className="lp-section-head-left" data-reveal>
              <h2 id="desk-preview-heading" className="lp-section-title">
                Inside {brandName}
              </h2>
              <p className="lp-section-sub">
                Real views from the reception desk in light and dark mode.
              </p>
            </div>

            <div className="lp-screenshots-grid" data-reveal>
              {APP_SCREENS.map((screen) => (
                <figure key={screen.id} className="lp-shot-card">
                  <div className="lp-shot-stage">
                    <img
                      src={screen.lightSrc}
                      alt={screen.alt}
                      width={1400}
                      height={900}
                      loading="lazy"
                      decoding="async"
                      className="lp-shot-img lp-shot-img-light"
                    />
                    <img
                      src={screen.darkSrc}
                      alt={`${screen.alt} (dark theme)`}
                      width={1400}
                      height={900}
                      loading="lazy"
                      decoding="async"
                      className="lp-shot-img lp-shot-img-dark"
                    />
                  </div>
                  <figcaption className="lp-shot-caption">
                    <span className="lp-shot-kicker">{screen.kicker}</span>
                    <h3>{screen.title}</h3>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="section-pricing" className="lp-section lp-section-alt" aria-labelledby="pricing-heading">
          <div className="lp-container">
            <div className="lp-pricing-top" data-reveal>
              <div>
                <h2 id="pricing-heading" className="lp-section-title">
                  Simple pricing for your gym
                </h2>
                <p className="lp-section-sub">
                  Start free on your first branch and upgrade as your club grows.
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
                  Annual <span className="lp-save-pill">Save</span>
                </button>
              </div>
            </div>

            <div className="lp-pricing-grid">
              {plans.map((plan) => {
                const pricePaise =
                  billingCycle === 'yearly' ? plan.yearly_price_paise : plan.monthly_price_paise;
                const intervalLabel =
                  pricePaise === 0 ? 'free' : billingCycle === 'yearly' ? '/ year' : '/ month';

                return (
                  <article
                    key={plan.id}
                    data-reveal
                    className={`lp-plan-card${plan.highlighted ? ' lp-plan-highlighted' : ''}`}
                  >
                    <div className="lp-plan-top">
                      <div className="lp-plan-head-row">
                        <h3>{plan.name}</h3>
                        {plan.highlighted ? <span className="lp-pill-blue">Popular</span> : null}
                      </div>
                      <p className="lp-plan-tagline">{plan.tagline}</p>

                      <div className="lp-plan-price">
                        <strong className="tabular-nums">{formatInrFromPaise(pricePaise)}</strong>
                        <span>{intervalLabel}</span>
                      </div>
                      <div className="lp-plan-meta mono">
                        {plan.trial_days > 0 ? `${plan.trial_days}d trial` : 'Free plan'} ·{' '}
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
                      {pricePaise === 0 ? 'Start Free' : `Choose ${plan.name}`}
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ABOUT & CONTACT */}
        <section id="section-about" className="lp-section" aria-labelledby="about-heading">
          <div className="lp-container lp-about-contact-grid">
            <div className="lp-about-block" data-reveal>
              <h2 id="about-heading" className="lp-section-title">
                Practical software for everyday fitness clubs.
              </h2>
              <p className="lp-about-text">
                {brandName} helps gym owners, receptionists, and trainers manage daily check-ins,
                track member renewals, and keep clean payment records across every branch.
              </p>

              <dl className="lp-about-highlights">
                <div>
                  <dt>Private Gym Workspace</dt>
                  <dd>Your members, staff logins, and payment records stay separate to your club.</dd>
                </div>
                <div>
                  <dt>Clear Payment History</dt>
                  <dd>Every Cash, UPI, and Card payment includes a printable receipt for your member.</dd>
                </div>
              </dl>
            </div>

            <div id="section-contact" className="lp-contact-card">
              <h3>Contact our team</h3>
              <p>
                Have questions or migrating existing member data? Email{' '}
                <a href={`mailto:${supportEmail}`}>{supportEmail}</a> or send a message below.
              </p>

              {contactError ? (
                <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.75rem' }}>
                  <span>{contactError}</span>
                </div>
              ) : null}

              {contactTicketNum ? (
                <div className="alert alert-success" role="status">
                  <span>
                    Message received (<strong className="mono">{contactTicketNum}</strong>). We will reply shortly.
                  </span>
                </div>
              ) : (
                <form className="form-stack" onSubmit={handleContactSubmit} noValidate>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="lp-c-name" className="field-label">
                        Name *
                      </label>
                      <input
                        id="lp-c-name"
                        name="name"
                        type="text"
                        className="field-input"
                        autoComplete="name"
                        placeholder="Your name"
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
                        placeholder="you@yourgym.com"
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
                      placeholder="How can we help?"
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
                      placeholder="Tell us about your gym or question…"
                      required
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={contactSubmitting}>
                    {contactSubmitting ? 'Sending…' : 'Send Message'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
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
              Memberships, daily attendance, and INR receipts for gyms.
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
          <span>© {new Date().getUTCFullYear()} {brandName}</span>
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
              <strong>Private Gym Data:</strong> Your member profiles, attendance logs, and
              payment receipts belong solely to your gym workspace.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Contact Inquiries:</strong> Messages submitted on this site are used only to
              respond to your support request.
            </p>
          </div>
        ) : (
          <div className="form-stack">
            <p style={{ margin: 0 }}>
              <strong>Workspace Use:</strong> Gym owners are responsible for managing staff accounts
              and recording member payment entries accurately.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Subscriptions:</strong> Plan limits and account status follow the active
              subscription chosen for your gym.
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
        open={installConfirmOpen}
        title="Install app"
        compact
        hideHeader
        ariaLabelledBy={installTitleId}
        onClose={() => setInstallConfirmOpen(false)}
        footer={
          <div className="lp-install-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setInstallConfirmOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => void handleConfirmDesktopDownload()}
            >
              Download App
            </button>
          </div>
        }
      >
        <div className="lp-install-confirm">
          <div className="lp-install-art-wrap" aria-hidden="true">
            <svg viewBox="0 0 128 82" width="128" height="82" className="lp-install-artwork">
              <defs>
                <linearGradient id={laptopScreenGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#f1f5f9" />
                </linearGradient>
              </defs>
              <line x1="10" y1="77" x2="118" y2="77" stroke="#93c5fd" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="26" y="8" width="76" height="58" rx="6" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
              <rect x="30" y="12" width="68" height="50" rx="3" fill={`url(#${laptopScreenGradId})`} />
              <rect x="35" y="49" width="58" height="10" rx="2.5" fill="#dbeafe" />
              <rect x="41" y="51.5" width="5" height="5" rx="1.2" fill="#94a3b8" />
              <rect x="50" y="51.5" width="5" height="5" rx="1.2" fill="#64748b" />
              <rect x="61" y="51" width="6" height="6" rx="1.5" fill="#1366f1" />
              <rect x="71" y="51.5" width="5" height="5" rx="1.2" fill="#64748b" />
              <rect x="80" y="51.5" width="5" height="5" rx="1.2" fill="#94a3b8" />
              <path
                d="M64 26v16m0 0-5-5m5 5 5-5"
                fill="none"
                stroke="#1366f1"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M18 68h92a2 2 0 0 1 2 2.2l-.7 3.8H16.7l-.7-3.8A2 2 0 0 1 18 68Z" fill="#60a5fa" />
            </svg>
          </div>

          <h1 id={installTitleId} className="lp-install-title">
            Install app
          </h1>
          <p className="lp-install-desc">
            Access this site in a dedicated window on your computer.
          </p>

          <div className="lp-install-app-row">
            <img src="/icons/icon-192.png" alt="" className="lp-install-app-icon" />
            <div className="lp-install-app-meta">
              <strong>{brandName}</strong>
              <span>{typeof window !== 'undefined' ? window.location.host : 'thegymsaas.vercel.app'}</span>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
