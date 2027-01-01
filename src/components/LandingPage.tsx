import {
  MotionConfig,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { triggerOsShortcutDownload } from '../lib/desktopShortcut';
import { getPlanTierEntitlements } from '../lib/planFeatures';
import type { PublicMarketingSection } from '../lib/router';
import { DEFAULT_PUBLIC_PLANS, publicCatalogService } from '../services/publicCatalogService';
import type { BillingCycle, PublicBranding, SaasPlan } from '../types/platform';
import {
  IconAttendance,
  IconCheck,
  IconClose,
  IconDownload,
  IconMail,
  IconMapPin,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPhone,
  IconReports,
} from './Icons';
import { ModalDialog } from './ModalDialog';
import { AnimatedInrPrice, MotionPlanCard, PricingBillingSwitch } from './PricingMotion';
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

const SECTION_ORDER: ReadonlyArray<{ section: PublicMarketingSection; id: string; path: string }> = [
  { section: 'home', id: 'section-home', path: '/' },
  { section: 'features', id: 'section-features', path: '/features' },
  { section: 'screenshots', id: 'section-desk-preview', path: '/screenshots' },
  { section: 'pricing', id: 'section-pricing', path: '/pricing' },
  { section: 'about', id: 'section-about', path: '/about' },
  { section: 'contact', id: 'section-contact', path: '/contact' },
];

const SECTION_ID_MAP: Record<PublicMarketingSection, string> = {
  home: 'section-home',
  features: 'section-features',
  screenshots: 'section-desk-preview',
  pricing: 'section-pricing',
  about: 'section-about',
  contact: 'section-contact',
};

const SCROLL_VIEWPORT = { once: true, amount: 0.16 } as const;
const SCROLL_EASE = [0.22, 1, 0.36, 1] as const;

export function LandingPage({
  activeSection,
  hasGymSession,
  hasPendingSetup,
  onNavigate,
}: LandingPageProps) {
  const [plans, setPlans] = useState<SaasPlan[]>(DEFAULT_PUBLIC_PLANS);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogFromDb, setCatalogFromDb] = useState(false);
  const [branding, setBranding] = useState<PublicBranding | null>(null);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [legalDialog, setLegalDialog] = useState<'privacy' | 'terms' | null>(null);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactWebsite, setContactWebsite] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSent, setContactSent] = useState(false);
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
  const heroRef = useRef<HTMLElement>(null);
  const [isWideNav, setIsWideNav] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [spySection, setSpySection] = useState<PublicMarketingSection>(activeSection);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 32,
    restDelta: 0.001,
  });
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroPhotoY = useTransform(heroScrollProgress, [0, 1], [0, 46]);
  const heroPhotoScale = useTransform(heroScrollProgress, [0, 1], [1, 1.05]);
  const heroCopyY = useTransform(heroScrollProgress, [0, 1], [0, -24]);

  const menuId = useId();
  const installTitleId = useId();
  const laptopScreenGradId = useId();

  useEffect(() => {
    let cancelled = false;
    const loadCatalog = async (force = false) => {
      const { catalog, fromDatabase } = await publicCatalogService.getPublicCatalog({ force });
      if (cancelled) return;
      const globalTrialEnabled = catalog.branding?.trial_enabled === true;
      setPlans(
        catalog.plans.filter((p) => {
          if (!p.active) return false;
          if (!globalTrialEnabled && p.monthly_price_paise === 0) return false;
          return true;
        }),
      );
      setBranding(catalog.branding);
      setCatalogFromDb(fromDatabase);
      setCatalogLoaded(true);
    };

    void loadCatalog(activeSection === 'pricing');

    const unsubscribe = publicCatalogService.subscribeCatalogChanged(() => {
      void loadCatalog(true);
    });
    const onFocus = () => {
      void loadCatalog(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadCatalog(true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeSection]);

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
    setSpySection(activeSection);
    const targetId = SECTION_ID_MAP[activeSection];
    if (activeSection === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const timer = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeSection]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const elements = SECTION_ORDER.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (elements.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length === 0) return;
        const matched = SECTION_ORDER.find((item) => item.id === visible[0].target.id);
        if (matched) {
          setSpySection(matched.section);
        }
      },
      {
        rootMargin: '-28% 0px -52% 0px',
        threshold: [0.05, 0.2, 0.4, 0.6],
      },
    );
    elements.forEach((el) => io.observe(el));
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

  function scrollToSection(section: PublicMarketingSection, path: string) {
    closeAllPopovers();
    setSpySection(section);
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.replaceState(null, '', path);
    }
    if (section === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(SECTION_ID_MAP[section]);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onNavigate(path);
    }
  }

  function handleNavClick(path: string) {
    const matched = SECTION_ORDER.find((item) => item.path === path);
    if (matched) {
      scrollToSection(matched.section, matched.path);
      return;
    }
    closeAllPopovers();
    onNavigate(path);
  }

  async function handleContactSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setContactError(null);
    setContactSent(false);
    // Silent honeypot anti-bot field (real visitors leave this empty).
    if (contactWebsite.trim().length > 0) {
      return;
    }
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
      await publicCatalogService.submitContactInquiry({
        name: contactName,
        email: contactEmail,
        subject: contactSubject,
        message: contactMessage,
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch {
      setContactError('Unable to send message right now. Please try again.');
    } finally {
      setContactSubmitting(false);
    }
  }

  const brandName = branding?.platform_name || 'GYM OS';
  const supportEmail = branding?.support_email || '4tech.support222@gmail.com';

  return (
    <MotionConfig reducedMotion="user">
    <div className="lp-page">
      <motion.div
        className="lp-scroll-progress"
        style={{ scaleX: smoothProgress }}
        aria-hidden="true"
      />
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
                  aria-current={spySection === 'features' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/features');
                  }}
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="/screenshots"
                  aria-current={spySection === 'screenshots' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/screenshots');
                  }}
                >
                  Screenshots
                </a>
              </li>
              <li>
                <a
                  href="/pricing"
                  aria-current={spySection === 'pricing' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/pricing');
                  }}
                >
                  Pricing
                </a>
              </li>
              <li>
                <a
                  href="/about"
                  aria-current={spySection === 'about' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/about');
                  }}
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  aria-current={spySection === 'contact' ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/contact');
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

      <main id="lp-main" className="lp-main-stage">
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

        {/* HERO SECTION */}
        <section
          ref={heroRef}
          id="section-home"
          className="lp-hero lp-scroll-section"
          aria-labelledby="hero-heading"
        >
          <div className="lp-hero-glow" aria-hidden="true" />
          <div className="lp-container lp-hero-grid">
            <motion.div
              className="lp-hero-copy"
              style={{ y: heroCopyY }}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: SCROLL_EASE }}
            >
              <h1 id="hero-heading" className="lp-hero-title">
                Run your gym in one place.
              </h1>

              <p className="lp-hero-desc">
                Manage members, daily QR check-ins, and INR billing from a single clean desk.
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
                  <dt>Members &amp; Plans</dt>
                  <dd>Renewals &amp; dues</dd>
                </div>
                <div>
                  <dt>Daily Check-ins</dt>
                  <dd>Desk &amp; entrance QR</dd>
                </div>
                <div>
                  <dt>INR Receipts</dt>
                  <dd>Cash, UPI &amp; card PDFs</dd>
                </div>
              </dl>
            </motion.div>

            <motion.div
              className="lp-hero-photo-stage"
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.75, delay: 0.1, ease: SCROLL_EASE }}
            >
              <motion.img
                src="/images/hero-gym-equipment.jpg"
                alt="Modern strength rack, barbell lifting platform, and kettlebells inside a fitness studio"
                width={960}
                height={540}
                fetchPriority="high"
                loading="eager"
                decoding="async"
                className="lp-hero-photo-img"
                style={{ y: heroPhotoY, scale: heroPhotoScale }}
              />
            </motion.div>
          </div>
        </section>

        {/* FEATURES SECTION */}
        <section
          id="section-features"
          className="lp-section lp-scroll-section lp-band-surface"
          aria-labelledby="features-heading"
        >
          <div className="lp-container">
            <motion.div
              className="lp-section-head-left"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.55, ease: SCROLL_EASE }}
            >
              <h2 id="features-heading" className="lp-section-title">
                Everything your front desk needs
              </h2>
              <p className="lp-section-sub">
                Built around daily gym work—members, attendance, payments, and staff.
              </p>
            </motion.div>

            <div className="lp-bento-frame">
              {CORE_FEATURES.map((feat, idx) => (
                <motion.article
                  key={feat.id}
                  className="lp-bento-cell lp-bento-compact"
                  initial={{ opacity: 0, y: 22 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={SCROLL_VIEWPORT}
                  transition={{ duration: 0.48, delay: idx * 0.08, ease: SCROLL_EASE }}
                  whileHover={{ y: -3 }}
                >
                  <div className="lp-bento-meta">
                    <span className="lp-bento-icon-box" aria-hidden="true">
                      {feat.icon}
                    </span>
                  </div>
                  <h3>{feat.title}</h3>
                  <p>{feat.description}</p>
                </motion.article>
              ))}
            </div>

            <motion.div
              className="lp-subpage-cta-row"
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.45, delay: 0.16, ease: SCROLL_EASE }}
            >
              <button type="button" className="btn btn-primary" onClick={() => handleNavClick('/screenshots')}>
                View App Screenshots ↓
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => handleNavClick('/pricing')}>
                See Pricing
              </button>
            </motion.div>
          </div>
        </section>

        {/* SCREENSHOTS SECTION */}
        <section
          id="section-desk-preview"
          className="lp-section lp-scroll-section"
          aria-labelledby="desk-preview-heading"
        >
          <div className="lp-container">
            <motion.div
              className="lp-section-head-left"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.55, ease: SCROLL_EASE }}
            >
              <h2 id="desk-preview-heading" className="lp-section-title">
                Inside {brandName}
              </h2>
              <p className="lp-section-sub">
                Clean reception views in light and dark mode.
              </p>
            </motion.div>

            <div className="lp-screenshots-grid">
              {APP_SCREENS.map((screen, idx) => (
                <motion.figure
                  key={screen.id}
                  className="lp-shot-card"
                  initial={{ opacity: 0, y: 28, scale: 0.97 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={SCROLL_VIEWPORT}
                  transition={{ duration: 0.58, delay: (idx % 2) * 0.1, ease: SCROLL_EASE }}
                  whileHover={{ y: -4 }}
                >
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
                </motion.figure>
              ))}
            </div>
          </div>
        </section>

        {/* PRICING SECTION */}
        <section
          id="section-pricing"
          className="lp-section lp-scroll-section lp-band-surface"
          aria-labelledby="pricing-heading"
        >
          <div className="lp-container">
            <motion.div
              className="lp-pricing-top"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.55, ease: SCROLL_EASE }}
            >
              <div>
                <h2 id="pricing-heading" className="lp-section-title">
                  Simple pricing for your gym
                </h2>
                <p className="lp-section-sub">
                  {!catalogLoaded
                    ? 'Loading current plans…'
                    : branding?.trial_enabled === true
                      ? `Includes a ${branding?.default_trial_days ?? 14}-day free trial on the Basic plan.`
                      : 'Choose an active plan to get your gym workspace online.'}
                </p>
              </div>

                <PricingBillingSwitch
                  billingCycle={billingCycle}
                  onChange={setBillingCycle}
                  saveLabel={(() => {
                    const pcts = plans
                      .map((p) => {
                        const annualFull = p.monthly_price_paise * 12;
                        if (annualFull <= 0 || p.yearly_price_paise >= annualFull) return 0;
                        return Math.round(((annualFull - p.yearly_price_paise) / annualFull) * 100);
                      })
                      .filter((pct) => pct > 0);
                    if (pcts.length === 0) return 'Save';
                    const maxPct = Math.max(...pcts);
                    const minPct = Math.min(...pcts);
                    return minPct === maxPct ? `Save ${maxPct}%` : `Up to ${maxPct}% off`;
                  })()}
                />
              </motion.div>

              {catalogLoaded && branding?.trial_enabled === true ? (
                <div
                  className="card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '1rem',
                    flexWrap: 'wrap',
                    padding: '1.15rem 1.4rem',
                    marginBlockEnd: '1.25rem',
                    borderColor: 'var(--accent-border)',
                    background: 'var(--accent-soft)',
                  }}
                >
                  <div style={{ minInlineSize: 0 }}>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: 'var(--accent-text)',
                        marginBlockEnd: '0.2rem',
                      }}
                    >
                      {branding?.default_trial_days ?? 14}-Day Free Trial Active
                    </div>
                    <div style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Try GYM OS Basic free for {branding?.default_trial_days ?? 14} days
                    </div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBlockStart: '0.15rem' }}>
                      No payment required today. Create your gym workspace and start managing members immediately.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate('/register?plan=basic')}
                  >
                    Start {branding?.default_trial_days ?? 14}-Day Free Trial →
                  </button>
                </div>
              ) : null}

              {catalogLoaded && plans.length === 0 ? (
                <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
                  <h2 className="card-title" style={{ marginBlockEnd: '0.45rem' }}>
                    {catalogFromDb
                      ? 'Plans are currently paused'
                      : 'Pricing is temporarily unavailable'}
                  </h2>
                  <p style={{ margin: '0 auto 1.15rem', maxInlineSize: '46ch', color: 'var(--text-secondary)' }}>
                    {catalogFromDb
                      ? 'Free trial and new plan activations are temporarily disabled. Please contact support for onboarding.'
                      : 'Could not load live plans from the server right now. Please refresh in a moment or contact support.'}
                  </p>
                  <button type="button" className="btn btn-primary" onClick={() => onNavigate('/contact')}>
                    Contact Support
                  </button>
                </div>
              ) : (
              <div className="lp-pricing-grid">
                {plans.map((plan, index) => {
                  const pricePaise =
                    billingCycle === 'yearly' ? plan.yearly_price_paise : plan.monthly_price_paise;
                  const intervalLabel =
                    pricePaise === 0 ? 'free' : billingCycle === 'yearly' ? '/ year' : '/ month';
                  const trialEnabled = branding?.trial_enabled !== false;
                  const trialDays = branding?.default_trial_days ?? 14;
                  const isBasicTrialCard = trialEnabled && plan.slug.toLowerCase() === 'basic';

                  return (
                    <MotionPlanCard
                      key={plan.id}
                      index={index}
                      total={plans.length}
                      highlighted={Boolean(plan.highlighted)}
                      className={`lp-plan-card${plan.highlighted ? ' lp-plan-highlighted' : ''}`}
                    >
                      <div className="lp-plan-top">
                        <div className="lp-plan-head-row">
                          <h3>{plan.name}</h3>
                          {plan.highlighted ? <span className="lp-pill-blue">Popular</span> : null}
                        </div>
                        <p className="lp-plan-tagline">{plan.tagline}</p>

                        <div className="lp-plan-price">
                          <AnimatedInrPrice paise={pricePaise} />
                          <span>{intervalLabel}</span>
                        </div>
                        {billingCycle === 'yearly' &&
                        plan.monthly_price_paise > 0 &&
                        plan.yearly_price_paise < plan.monthly_price_paise * 12 ? (
                          <div
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              color: 'var(--success)',
                              marginBlockStart: '0.25rem',
                            }}
                          >
                            {Math.round(
                              ((plan.monthly_price_paise * 12 - plan.yearly_price_paise) /
                                (plan.monthly_price_paise * 12)) *
                                1000,
                            ) / 10}
                            % off annual billing
                          </div>
                        ) : null}
                        <div className="lp-plan-meta mono">
                          {plan.max_members ? `${plan.max_members} members` : 'Unlimited members'} ·{' '}
                          {plan.max_trainers ? `${plan.max_trainers} staff` : 'Unlimited staff'} ·{' '}
                          {plan.max_branches} {plan.max_branches === 1 ? 'branch' : 'branches'}
                        </div>
                      </div>

                      <ul className="lp-plan-features">
                        {(() => {
                          const cardEnt = getPlanTierEntitlements(plan.slug);
                          const matrix = [
                            { label: 'QR Attendance', on: cardEnt.qrAttendance },
                            { label: 'Custom Gym Logo', on: cardEnt.customLogo },
                            { label: 'WhatsApp Broadcast', on: cardEnt.whatsappBroadcast },
                            { label: 'Branch Logins', on: cardEnt.multiBranch },
                            { label: 'Reports & Analytics', on: cardEnt.reports },
                            { label: 'Excel Bulk Import', on: cardEnt.excelImport },
                          ];
                          return matrix.map((item) => (
                            <li key={item.label} className={item.on ? undefined : 'is-locked'}>
                              {item.on ? (
                                <IconCheck width="15" height="15" />
                              ) : (
                                <IconClose width="15" height="15" />
                              )}
                              <span>
                                {item.label}:{' '}
                                <strong style={{ color: item.on ? 'var(--success)' : 'var(--danger)' }}>
                                  {item.on ? 'Included' : 'Locked'}
                                </strong>
                              </span>
                            </li>
                          ));
                        })()}
                        {plan.features
                          .filter(
                            (f) =>
                              !/qr doorway attendance|custom gym logo|whatsapp broadcast|operational revenue reports|excel \/ csv bulk/i.test(
                                f,
                              ),
                          )
                          .map((feat) => (
                            <li key={feat}>
                              <IconCheck width="15" height="15" />
                              <span>{feat}</span>
                            </li>
                          ))}
                      </ul>

                      {isBasicTrialCard ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => onNavigate('/register?plan=basic')}
                          >
                            Start {trialDays}-Day Free Trial
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setCheckoutPlan(plan)}
                          >
                            Or buy {plan.name} now
                          </button>
                        </div>
                      ) : (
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
                      )}
                    </MotionPlanCard>
                  );
                })}
              </div>
              )}
            </div>
          </section>

        {/* ABOUT SECTION */}
        <section
          id="section-about"
          className="lp-section lp-scroll-section"
          aria-labelledby="about-heading"
        >
          <div className="lp-container">
            <motion.div
              className="lp-about-block lp-about-solo"
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.58, ease: SCROLL_EASE }}
            >
              <h2 id="about-heading" className="lp-section-title">
                Practical software for gyms and fitness clubs.
              </h2>
              <p className="lp-about-text">
                {brandName} keeps your member roster, daily attendance, plan expiries, and payment
                receipts organized cleanly without spreadsheets.
              </p>

              <dl className="lp-about-highlights">
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={SCROLL_VIEWPORT}
                  transition={{ duration: 0.45, delay: 0.08, ease: SCROLL_EASE }}
                >
                  <dt>Private Gym Workspace</dt>
                  <dd>
                    Each gym&apos;s members, staff accounts, and financial records stay strictly
                    separated to your own workspace.
                  </dd>
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={SCROLL_VIEWPORT}
                  transition={{ duration: 0.45, delay: 0.16, ease: SCROLL_EASE }}
                >
                  <dt>Clear Payment History</dt>
                  <dd>
                    Record Cash, UPI, Card, and Bank transfers with printable PDF receipts for
                    members.
                  </dd>
                </motion.div>
              </dl>

              <div className="lp-subpage-cta-row">
                <button type="button" className="btn btn-primary" onClick={() => onNavigate('/register')}>
                  Get Started →
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => handleNavClick('/contact')}>
                  Contact Us
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* CONTACT SECTION */}
        <section
          id="section-contact"
          className="lp-section lp-scroll-section lp-band-surface"
          aria-labelledby="contact-heading"
        >
          <div className="lp-container">
            <div className="lp-about-contact-grid">
              <motion.div
                className="lp-contact-info"
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={SCROLL_VIEWPORT}
                transition={{ duration: 0.56, ease: SCROLL_EASE }}
              >
                <div className="lp-contact-brand-row">
                  <div className="lp-contact-logo-box">
                    <img src="/images/fitsync-logo.png" alt={`${brandName} logo`} />
                  </div>
                  <div>
                    <div className="lp-contact-eyebrow">Contact</div>
                    <h2 id="contact-heading" className="lp-contact-title">
                      Talk to our team
                    </h2>
                  </div>
                </div>

                  <p className="lp-contact-lead">
                    Questions about setup, member imports, or multi-branch accounts? Reach out
                    directly.
                  </p>

                  <ul className="lp-contact-list">
                    <li className="lp-contact-item">
                      <span className="lp-contact-item-icon" aria-hidden="true">
                        <IconMail width="20" height="20" />
                      </span>
                      <div className="lp-contact-item-body">
                        <a href={`mailto:${supportEmail}`} className="lp-contact-item-title">
                          {supportEmail}
                        </a>
                        <span className="lp-contact-item-sub">
                          Replies within 2–4 business hours
                        </span>
                      </div>
                    </li>

                    <li className="lp-contact-item">
                      <span className="lp-contact-item-icon" aria-hidden="true">
                        <IconPhone width="20" height="20" />
                      </span>
                      <div className="lp-contact-item-body">
                        <a href="tel:+919510126362" className="lp-contact-item-title tabular-nums">
                          +91 9510126362
                        </a>
                        <span className="lp-contact-item-sub">
                          Mon – Sat, 9:00 AM – 8:00 PM IST (24/7 SLA for Enterprise).
                        </span>
                      </div>
                    </li>

                    <li className="lp-contact-item">
                      <span className="lp-contact-item-icon" aria-hidden="true">
                        <IconMapPin width="20" height="20" />
                      </span>
                      <div className="lp-contact-item-body">
                        <span className="lp-contact-item-title">4Tech</span>
                        <span className="lp-contact-item-sub">Office No. 222</span>
                        <a
                          href="https://maps.app.goo.gl/HQCg6KmMmoDo1uxR9?g_st=aw"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="lp-contact-map-link"
                        >
                          Open in Google Maps →
                        </a>
                      </div>
                    </li>
                  </ul>
              </motion.div>

              <motion.div
                className="lp-contact-card"
                initial={{ opacity: 0, x: 20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={SCROLL_VIEWPORT}
                transition={{ duration: 0.56, delay: 0.08, ease: SCROLL_EASE }}
              >
                <h3>Send a message</h3>
                  <p>Leave your inquiry below and our team will get back to you shortly.</p>

                {contactError ? (
                  <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.75rem' }}>
                    <span>{contactError}</span>
                  </div>
                ) : null}

                {contactSent ? (
                  <div className="alert alert-success" role="status">
                    <span>Message received. Our team will get back to you shortly.</span>
                  </div>
                ) : (
                  <form className="form-stack" onSubmit={handleContactSubmit} noValidate>
                    <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: '1px', height: '1px', overflow: 'hidden' }}>
                      <label htmlFor="lp-c-website">Website</label>
                      <input
                        id="lp-c-website"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={contactWebsite}
                        onChange={(e) => setContactWebsite(e.target.value)}
                      />
                    </div>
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
                        rows={4}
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
              </motion.div>
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="lp-final-cta" aria-labelledby="final-cta-heading">
          <div className="lp-container">
            <motion.div
              className="lp-final-cta-card"
              initial={{ opacity: 0, y: 24, scale: 0.985 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={SCROLL_VIEWPORT}
              transition={{ duration: 0.58, ease: SCROLL_EASE }}
            >
              <div>
                <span className="lp-final-kicker mono">READY TO SIMPLIFY</span>
                <h2 id="final-cta-heading">Run your front desk without spreadsheets.</h2>
                <p>Set up your gym workspace in minutes and invite your reception staff.</p>
              </div>
              <div className="lp-hero-ctas" style={{ margin: 0 }}>
                <button
                  type="button"
                  className="btn btn-on-dark btn-lg"
                  onClick={() => onNavigate(hasGymSession ? '/desk' : '/register')}
                >
                  {hasGymSession ? 'Open Gym Desk →' : 'Get Started →'}
                </button>
              </div>
            </motion.div>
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
            <a href="/features" onClick={(e) => { e.preventDefault(); handleNavClick('/features'); }}>
              Features
            </a>
            <a href="/screenshots" onClick={(e) => { e.preventDefault(); handleNavClick('/screenshots'); }}>
              Screenshots
            </a>
            <a href="/pricing" onClick={(e) => { e.preventDefault(); handleNavClick('/pricing'); }}>
              Pricing
            </a>
            <a href="/login" onClick={(e) => { e.preventDefault(); onNavigate('/login'); }}>
              Gym Login
            </a>
          </div>

          <div className="lp-footer-col">
            <h4>Company</h4>
            <a href="/about" onClick={(e) => { e.preventDefault(); handleNavClick('/about'); }}>
              About
            </a>
            <a href="/contact" onClick={(e) => { e.preventDefault(); handleNavClick('/contact'); }}>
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
        title={legalDialog === 'privacy' ? `${brandName} — Privacy Policy` : `${brandName} — Terms of Service`}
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
                  <stop offset="100%" stopColor="#f4f4f5" />
                </linearGradient>
              </defs>
              <line x1="10" y1="77" x2="118" y2="77" stroke="#d4d4d8" strokeWidth="2.5" strokeLinecap="round" />
              <rect x="26" y="8" width="76" height="58" rx="6" fill="#18181b" stroke="#3f3f46" strokeWidth="1.5" />
              <rect x="30" y="12" width="68" height="50" rx="3" fill={`url(#${laptopScreenGradId})`} />
              <rect x="35" y="49" width="58" height="10" rx="2.5" fill="#f4f4f5" />
              <rect x="41" y="51.5" width="5" height="5" rx="1.2" fill="#a1a1aa" />
              <rect x="50" y="51.5" width="5" height="5" rx="1.2" fill="#71717a" />
              <rect x="61" y="51" width="6" height="6" rx="1.5" fill="#09090b" />
              <rect x="71" y="51.5" width="5" height="5" rx="1.2" fill="#71717a" />
              <rect x="80" y="51.5" width="5" height="5" rx="1.2" fill="#a1a1aa" />
              <path
                d="M64 26v16m0 0-5-5m5 5 5-5"
                fill="none"
                stroke="#09090b"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M18 68h92a2 2 0 0 1 2 2.2l-.7 3.8H16.7l-.7-3.8A2 2 0 0 1 18 68Z" fill="#52525b" />
            </svg>
          </div>

          <h1 id={installTitleId} className="lp-install-title">
            Install app
          </h1>
          <p className="lp-install-desc">
            Access this site in a dedicated window on your computer.
          </p>

          <div className="lp-install-app-row">
            <img src="/images/fitsync-logo.png" alt="" className="lp-install-app-icon" />
            <div className="lp-install-app-meta">
              <strong>{brandName}</strong>
              <span>{typeof window !== 'undefined' ? window.location.host : 'thegymsaas.vercel.app'}</span>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
    </MotionConfig>
  );
}
