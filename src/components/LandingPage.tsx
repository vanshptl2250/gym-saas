import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { formatInrFromPaise } from '../lib/money';
import type { PublicMarketingSection } from '../lib/router';
import { DEFAULT_PUBLIC_PLANS, publicCatalogService } from '../services/publicCatalogService';
import type { BillingCycle, PublicBranding, SaasPlan } from '../types/platform';
import {
  IconAttendance,
  IconCheck,
  IconDumbbell,
  IconMembers,
  IconMenu,
  IconPayments,
  IconPlans,
  IconReports,
  IconShield,
} from './Icons';
import { InteractiveDashboardPreview } from './InteractiveDashboardPreview';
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

const FEATURES_LIST = [
  {
    id: 'members',
    title: 'Member Management',
    description:
      'Onboard members in seconds, search by name, mobile, or numeric ID, and bulk import spreadsheets with validation.',
    icon: <IconMembers />,
  },
  {
    id: 'tracking',
    title: 'Membership Tracking',
    description:
      'Track active, upcoming, expiring, and expired plans separately with automated status transitions on every expiry.',
    icon: <IconPlans />,
  },
  {
    id: 'billing',
    title: 'Payments & Billing',
    description:
      'Exact integer-paise INR receipt ledger for cash, UPI, cards, and bank transfers with owner-authorized reversals.',
    icon: <IconPayments />,
  },
  {
    id: 'attendance',
    title: 'Attendance Management',
    description:
      'Once-per-day IST check-in protection, Reception QR self-scan poster, interactive monthly calendar & backfill.',
    icon: <IconAttendance />,
  },
  {
    id: 'trainers',
    title: 'Trainer Management',
    description:
      'Isolate permissions across Gym Owners, Branch Managers, Receptionists, and Floor Trainers from one staff hub.',
    icon: <IconShield />,
  },
  {
    id: 'reports',
    title: 'Analytics & Reports',
    description:
      'Monitor monthly collections, outstanding member dues, retention trends, and daily floor attendance at a glance.',
    icon: <IconReports />,
  },
];

const PAIN_POINTS = [
  {
    problem: 'Too much paperwork',
    solution: 'Register members in seconds or bulk import your existing Excel register cleanly.',
  },
  {
    problem: 'Missed renewals',
    solution: 'Automatic expiry tracking flags memberships ending in 7 days before revenue slips.',
  },
  {
    problem: 'Confusing payments',
    solution: 'Separate plan validity from INR dues with numbered receipts and clear partial balances.',
  },
  {
    problem: 'Disorganized operations',
    solution: 'Give receptionists & trainers only the desk tools they need while locking down financials.',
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
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  });
  const [installHelpOpen, setInstallHelpOpen] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const headerInnerRef = useRef<HTMLDivElement>(null);
  const navListRef = useRef<HTMLUListElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [isWideNav, setIsWideNav] = useState(true);

  const menuId = useId();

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
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setAppInstalled(true);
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

  async function handleDesktopInstallClick() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') {
        setAppInstalled(true);
      }
      setInstallPrompt(null);
      return;
    }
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
    const navList = navListRef.current;
    if (!navList) return;
    if (isWideNav) {
      navList.removeAttribute('popover');
    } else {
      navList.setAttribute('popover', 'auto');
    }
  }, [isWideNav]);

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

  function closeMobilePopover() {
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
    closeMobilePopover();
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

      {/* Sticky SaaS Header (Single Responsive Navigation Landmark) */}
      <header ref={headerRef} className={`lp-header${isWideNav ? ' is-wide' : ''}`}>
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
            <span>{brandName}</span>
          </a>

          <nav className="lp-nav" aria-label="Primary">
            <button
              ref={menuBtnRef}
              type="button"
              className="btn btn-secondary btn-sm lp-menu-btn"
              popoverTarget={menuId}
              popoverTargetAction="toggle"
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
                  href="/#how-it-works"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick('/', 'how-it-works');
                  }}
                >
                  How It Works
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
                    Login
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
                  Login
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
              <span>Your owner account is signed in and ready for workspace setup.</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/setup')}>
                Complete Gym Setup →
              </button>
            </div>
          </div>
        ) : null}

        {/* HERO SECTION */}
        <section className="lp-hero" aria-labelledby="hero-heading">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <div className="lp-eyebrow-badge">
                <span className="lp-lime-dot" aria-hidden="true" />
                <span>THE SMARTER WAY TO RUN YOUR GYM</span>
              </div>

              <h1 id="hero-heading" className="lp-hero-title">
                Your Gym. Your Business. Under Control.
              </h1>

              <p className="lp-hero-desc">
                Manage members, memberships, payments, trainers, and daily operations — all from
                one simple platform.
              </p>

              <div className="lp-hero-ctas">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => onNavigate('/register')}
                >
                  Get Started
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-lg"
                  onClick={() => handleNavClick('/features', 'section-features')}
                >
                  Explore Features
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-lg"
                  onClick={() => void handleDesktopInstallClick()}
                >
                  {appInstalled ? 'Desktop App Installed ✓' : 'Download Desktop App'}
                </button>
              </div>

              <div className="lp-hero-photo-strip">
                <img
                  src="/images/hero-gym-banner.jpg"
                  alt="Modern fitness club training floor managed with GYM OS"
                  width={76}
                  height={54}
                  loading="eager"
                  decoding="async"
                />
                <div className="lp-hero-photo-caption">
                  <strong>Built for real reception desks</strong>
                  <span>Multi-role access · INR paise precision · Live QR check-in</span>
                </div>
              </div>
            </div>

            {/* Interactive Live Hero Dashboard Preview */}
            <InteractiveDashboardPreview />
          </div>
        </section>

        {/* TRUST / CAPABILITIES STRIP */}
        <section className="lp-trust-strip" aria-label="Core capabilities">
          <div className="lp-container lp-trust-items">
            <span>
              <IconCheck width="16" height="16" /> Member Management
            </span>
            <span>
              <IconCheck width="16" height="16" /> Smart Billing
            </span>
            <span>
              <IconCheck width="16" height="16" /> Attendance Tracking
            </span>
            <span>
              <IconCheck width="16" height="16" /> Trainer Management
            </span>
            <span>
              <IconCheck width="16" height="16" /> Business Analytics
            </span>
          </div>
        </section>

        {/* PROBLEM AND SOLUTION */}
        <section className="lp-section lp-section-alt" aria-labelledby="problem-heading">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-section-kicker">Why gyms switch</span>
              <h2 id="problem-heading" className="lp-section-title">
                Running a gym shouldn&apos;t feel like a workout.
              </h2>
              <p className="lp-section-sub">
                Spreadsheets and paper registers break the moment your member count grows. GYM OS
                replaces every loose notebook with one predictable system.
              </p>
            </div>

            <div className="lp-problem-grid">
              {PAIN_POINTS.map((item) => (
                <article key={item.problem} className="lp-problem-card">
                  <div className="lp-problem-tag">Problem · {item.problem}</div>
                  <h3>GYM OS Solution</h3>
                  <p>{item.solution}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FEATURES SECTION */}
        <section id="section-features" className="lp-section" aria-labelledby="features-heading">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-section-kicker">Features</span>
              <h2 id="features-heading" className="lp-section-title">
                Everything a modern fitness studio runs on.
              </h2>
              <p className="lp-section-sub">
                Built cleanly for fast front-desk speed without complex bloat.
              </p>
            </div>

            <div className="lp-features-grid">
              {FEATURES_LIST.map((feat) => (
                <article key={feat.id} className="lp-feature-card">
                  <div className="lp-feature-icon" aria-hidden="true">
                    {feat.icon}
                  </div>
                  <h3>{feat.title}</h3>
                  <p>{feat.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PRODUCT SHOWCASE */}
        <section className="lp-section lp-section-alt" aria-labelledby="showcase-heading">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-section-kicker">Product Showcase</span>
              <h2 id="showcase-heading" className="lp-section-title">
                Meet your gym&apos;s new command center.
              </h2>
              <p className="lp-section-sub">
                Revenue clarity, daily floor check-ins, and renewal alerts side by side.
              </p>
            </div>

            <div className="lp-showcase-shell">
              <div className="lp-showcase-sidebar" aria-hidden="true">
                <div className="lp-showcase-brand">
                  <span className="lp-lime-dot" /> GYM OS
                </div>
                <span className="lp-showcase-nav-active">Dashboard</span>
                <span>Members</span>
                <span>Attendance</span>
                <span>Payments</span>
                <span>Plans</span>
                <span>Staff</span>
              </div>

              <div className="lp-showcase-body">
                <div className="lp-showcase-top">
                  <div>
                    <div className="lp-showcase-label">Revenue Analytics (Sample)</div>
                    <div className="lp-showcase-big-num tabular-nums">₹14,82,000</div>
                  </div>
                  <div className="lp-showcase-pills">
                    <span>92% Renewal Rate</span>
                    <span className="lp-pill-lime">+24% vs last quarter</span>
                  </div>
                </div>

                <div className="lp-showcase-grid">
                  <div className="lp-showcase-panel">
                    <div className="lp-subcard-title">Monthly Attendance &amp; Revenue Trend</div>
                    <svg viewBox="0 0 360 110" className="lp-chart-svg" role="img" aria-label="Sample attendance and revenue bar chart">
                      {[42, 58, 66, 61, 82, 95].map((height, idx) => {
                        const x = 18 + idx * 56;
                        const y = 96 - height * 0.85;
                        return (
                          <g key={x}>
                            <rect
                              x={x}
                              y={y}
                              width="34"
                              height={height * 0.85}
                              rx="6"
                              fill={idx === 5 ? '#1366f1' : '#2563eb'}
                              opacity={idx === 5 ? 1 : 0.22 + idx * 0.12}
                            />
                          </g>
                        );
                      })}
                    </svg>
                    <div className="lp-chart-caption">
                      <span>Member Statistics: 248 Active · 19 Inactive · 14 Expiring in 7d</span>
                    </div>
                  </div>

                  <div className="lp-showcase-panel">
                    <div className="lp-subcard-title">Upcoming Renewals &amp; Recent Ledger</div>
                    <ul className="lp-preview-list">
                      <li>
                        <span>REC-908 · Vikram Nair (UPI)</span>
                        <strong className="tabular-nums">₹6,500</strong>
                      </li>
                      <li>
                        <span>REC-907 · Ananya Roy (Card)</span>
                        <strong className="tabular-nums">₹2,500</strong>
                      </li>
                      <li>
                        <span>Upcoming · Kabir S. ends in 2 days</span>
                        <span className="lp-pill-warn">Due ₹0</span>
                      </li>
                      <li>
                        <span>Upcoming · Meera P. ends in 5 days</span>
                        <span className="lp-pill-warn">Due ₹1,000</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="lp-section" aria-labelledby="how-heading">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-section-kicker">How It Works</span>
              <h2 id="how-heading" className="lp-section-title">
                Live at your front desk in three steps.
              </h2>
            </div>

            <div className="lp-steps-grid">
              <div className="lp-step-card">
                <span className="lp-step-num">01</span>
                <h3>Set up your gym.</h3>
                <p>
                  Create your private multi-tenant workspace with starter plans, currency, and role
                  separation configured automatically.
                </p>
              </div>
              <div className="lp-step-card">
                <span className="lp-step-num">02</span>
                <h3>Add your members and memberships.</h3>
                <p>
                  Register walk-in signups cleanly or bulk import your existing member Excel sheet
                  in a single upload.
                </p>
              </div>
              <div className="lp-step-card">
                <span className="lp-step-num">03</span>
                <h3>Manage everything from one dashboard.</h3>
                <p>
                  Print your reception QR code, log payments with exact INR receipts, and track real
                  renewals daily.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING SECTION (DRIVEN BY PLATFORM SUBSCRIPTION PLANS) */}
        <section id="section-pricing" className="lp-section lp-section-alt" aria-labelledby="pricing-heading">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-section-kicker">Pricing</span>
              <h2 id="pricing-heading" className="lp-section-title">
                Simple plans that scale with every branch.
              </h2>
              <p className="lp-section-sub">
                Transparent platform subscriptions{catalogLoadedFromDb ? ' loaded live from platform plan configuration' : ''}. Start free or launch with a trial.
              </p>

              <div className="lp-billing-toggle" role="group" aria-label="Billing interval">
                <button
                  type="button"
                  aria-pressed={billingCycle === 'monthly'}
                  onClick={() => setBillingCycle('monthly')}
                >
                  Monthly billing
                </button>
                <button
                  type="button"
                  aria-pressed={billingCycle === 'yearly'}
                  onClick={() => setBillingCycle('yearly')}
                >
                  Yearly billing <span className="lp-save-pill">Best value</span>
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
                    className={`lp-plan-card${plan.highlighted ? ' lp-plan-highlighted' : ''}`}
                  >
                    <div className="lp-plan-top">
                      <div>
                        <div className="lp-plan-head-row">
                          <h3>{plan.name}</h3>
                          {plan.highlighted ? <span className="lp-pill-lime">Most Popular</span> : null}
                        </div>
                        <p className="lp-plan-tagline">{plan.tagline}</p>
                      </div>

                      <div className="lp-plan-price">
                        <strong className="tabular-nums">{formatInrFromPaise(pricePaise)}</strong>
                        <span>{intervalLabel}</span>
                      </div>
                      <div className="lp-plan-meta">
                        {plan.trial_days > 0 ? `${plan.trial_days}-day free trial` : 'No credit card required'} ·{' '}
                        {plan.max_members ? `Up to ${plan.max_members} members` : 'Unlimited members'} ·{' '}
                        {plan.max_branches} {plan.max_branches === 1 ? 'branch' : 'branches'}
                      </div>
                    </div>

                    <ul className="lp-plan-features">
                      {plan.features.map((feat) => (
                        <li key={feat}>
                          <IconCheck width="16" height="16" />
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

        {/* ABOUT & CONTACT SECTION */}
        <section id="section-about" className="lp-section" aria-labelledby="about-heading">
          <div className="lp-container lp-about-contact-grid">
            <div className="lp-about-block">
              <span className="lp-section-kicker">About GYM OS</span>
              <h2 id="about-heading" className="lp-section-title" style={{ textAlign: 'start' }}>
                Built for calm reception desks and strict tenant isolation.
              </h2>
              <p className="lp-about-text">
                Every gym running on GYM OS gets database-enforced Row Level Security, role-scoped
                staff logins (`Owner`, `Branch Manager`, `Receptionist`, `Floor Trainer`), exact
                integer-paise INR calculations, and IST attendance tracking.
              </p>
              <div className="lp-about-highlights">
                <div>
                  <strong>100% Tenant Isolated</strong>
                  <span>Each studio accesses only its own members, receipts, and daily logs.</span>
                </div>
                <div>
                  <strong>No Gateway Guesswork</strong>
                  <span>Manual UPI, cash, and card receipts are tracked cleanly without false claims.</span>
                </div>
              </div>
            </div>

            <div id="section-contact" className="lp-contact-card">
              <h3>Contact &amp; Sales Support</h3>
              <p>
                Need onboarding help or multi-branch pricing? Reach our team at{' '}
                <a href={`mailto:${supportEmail}`}>{supportEmail}</a> or send an inquiry below.
              </p>

              {contactError ? (
                <div className="alert alert-error" role="alert" style={{ marginBlockEnd: '0.75rem' }}>
                  <span>{contactError}</span>
                </div>
              ) : null}

              {contactTicketNum ? (
                <div className="alert alert-success" role="status">
                  <span>
                    Ticket <strong>{contactTicketNum}</strong> received! Our team will respond shortly.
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
                      placeholder="Onboarding demo or plan inquiry"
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
                      placeholder="Tell us about your gym, branch count, or requirements…"
                      required
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={contactSubmitting}>
                    {contactSubmitting ? 'Submitting…' : 'Send Message'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="lp-final-cta" aria-labelledby="cta-heading">
          <div className="lp-container lp-final-cta-card">
            <div>
              <h2 id="cta-heading">Ready to run your gym smarter?</h2>
              <p>Bring your gym operations together with GYM OS.</p>
            </div>
            <button
              type="button"
              className="btn btn-on-blue btn-lg"
              onClick={() => onNavigate('/register')}
            >
              Get Started Today
            </button>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-grid">
          <div>
            <div className="lp-logo" style={{ marginBlockEnd: '0.6rem' }}>
              <span className="brand-badge" aria-hidden="true">
                <IconDumbbell />
              </span>
              <span>{brandName}</span>
            </div>
            <p className="lp-footer-copy">
              Modern multi-tenant gym reception, billing ledger, and SaaS operations platform.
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
          <span>© {new Date().getUTCFullYear()} {brandName}. Built for modern fitness clubs.</span>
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
        title="Install GYM OS Desktop App"
        onClose={() => setInstallHelpOpen(false)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setInstallHelpOpen(false)}>
            Got it
          </button>
        }
      >
        <div className="form-stack">
          <p style={{ margin: 0 }}>
            {appInstalled
              ? 'GYM OS is already installed as a Desktop App on this device. You can launch it directly from your Start Menu, Desktop, or Applications folder.'
              : 'Install GYM OS as a standalone desktop web app (runs in its own window with live cloud sync):'}
          </p>
          {!appInstalled ? (
            <ul style={{ margin: 0, paddingInlineStart: '1.2rem', display: 'grid', gap: '0.4rem' }}>
              <li>
                <strong>Chrome / Edge (Windows &amp; Mac):</strong> Click the{' '}
                <strong>Install icon</strong> in the right side of the address bar, or open{' '}
                <strong>Menu (⋮) → Cast, save, and share → Install GYM OS</strong>.
              </li>
              <li>
                <strong>Safari (Mac):</strong> Click <strong>File → Add to Dock…</strong>
              </li>
            </ul>
          ) : null}
        </div>
      </ModalDialog>
    </div>
  );
}
