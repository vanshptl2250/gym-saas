# GYM OS (FitSync) — Complete Project Documentation

![FitSync Brand Logo](./public/images/fitsync-logo.png)

> **Live User Website:** https://thegymsaas.vercel.app  
> **Repository:** https://github.com/vanshptl2250/gym-saas (`main`)  
> **Database / Backend:** Supabase (`vpsqkqvkdofllkjdyzxv`, `ap-northeast-1`, Postgres 17)  
> **Design System:** Option D (Soft Nordic Bento Layout) × Option C (Swiss Monochrome Palette)  
> **Contact / Office:** `4tech.support222@gmail.com` · `+91 9510126362` · **4Tech, Office No. 222** ([Google Maps](https://maps.app.goo.gl/HQCg6KmMmoDo1uxR9?g_st=aw))  
> **Version:** `0.1.0` · **Last Updated:** 29 December 2026

---

## 1. Project Overview

**GYM OS** (branded with **FitSync**) is a multi-tenant **Gym Management SaaS** engineered for Indian gyms, fitness studios, and multi-branch club operators. It consists of **two isolated web applications** sharing one Supabase backend:

1. **User & Gym Desk Website** (`index.html`, `dist/`)
   - Single continuous **scrollable animated landing page** (`/`, with smooth deep-links `/features`, `/screenshots`, `/pricing`, `/about`, `/contact`)
   - Modern split-bento Authentication & Onboarding (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/setup`)
   - Multi-role Gym Desk (`/desk` / `/app`)
   - Public doorway QR self check-in & walk-in trial registration (`/?checkin=<gymId>`)
   - PWA / OS desktop shortcut download support (`.url`, `.webloc`, `.desktop`)
2. **Standalone Platform Admin Website** (`platform-admin/index.html`, `dist-admin/`)
   - Completely isolated SaaS operator console for managing gyms, plans, pricing, trials, billing records, users, analytics, support tickets, announcements, audit logs, and platform settings.

### Key Engineering Principles
- **Strict Tenant Isolation:** Every gym workspace (`public.gyms`) is isolated via PostgreSQL Row Level Security (RLS).
- **Exact Integer INR Math:** All monetary values are stored and calculated in **paise** (`bigint` / integer math) to eliminate floating-point drift.
- **IST Timezone Consistency:** Attendance check-in locks, daily summaries, and dashboard greetings use **`Asia/Kolkata` (IST)**.
- **Zero Default Membership Plans:** Newly created gyms and Enterprise branches start with `0` default starter plans (`026_no_default_starter_plans.sql`).
- **Fail-Closed Catalog:** If `get_public_saas_catalog` fails, plans return `[]` and `trial_enabled` defaults to `false`.
- **Instant Live Sync:** Real-time Supabase subscriptions, `BroadcastChannel`, `localStorage`, and window-focus signals sync attendance, logos, settings, and SaaS pricing immediately.

---

## 2. Visual Design System (Option D × Option C)

Implemented in [tokens.css](./src/styles/tokens.css), [app.css](./src/styles/app.css), and [saas.css](./src/styles/saas.css):

| Token / Role | Light Mode | Dark Mode |
|---|---|---|
| Canvas (`--bg-canvas`) | `#f2f3f5` | `#09090b` |
| Surface (`--bg-surface`) | `#ffffff` | `#121215` |
| Subtle Surface (`--bg-subtle`) | `#f4f4f5` | `#1a1a1f` |
| Primary Ink (`--text-primary`) | `#09090b` | `#fafafa` |
| Secondary Ink (`--text-secondary`) | `#52525b` | `#c4c4cc` |
| Hairline Border (`--border-subtle`) | `#e4e4e7` | `#27272a` |
| Primary Button (`--ink-btn-bg` / `--ink-btn-fg`) | `#09090b` / `#ffffff` | `#fafafa` / `#09090b` |
| Success / Warning / Danger (Semantic) | `#047857` / `#b45309` / `#dc2626` | `#34d399` / `#fbbf24` / `#f87171` |

- **Shape:** `20px` bento cards, `22px` floating desktop sidebar rail, `999px` pill buttons & navigation, diffuse shadows, zero legacy blue glows.
- **Typography:** `Bricolage Grotesque` (display), `Plus Jakarta Sans` (body), `JetBrains Mono` (amounts, IDs, refs).
- **Theme Persistence:** [ThemeToggle.tsx](./src/components/ThemeToggle.tsx) persists `'light'` or `'dark'` explicitly in `localStorage.getItem('color-scheme')` across all pages and reloads.
- **Logo Color Adaptation:** Default `/images/fitsync-logo.png` stays monochrome (`brightness(0)` in Light/print, `brightness(0) invert(1)` in Dark/auth photo panels), while **custom uploaded Pro/Enterprise gym logos** (`.brand-logo-img-custom`) stay untouched in full original color.

---

## 3. Screenshots & Media Gallery

### Brand & Hero Photography
| FitSync Logo | Hero Gym Equipment | Platform Admin Banner |
|:---:|:---:|:---:|
| ![FitSync Logo](./public/images/fitsync-logo.png) | ![Hero Gym Equipment](./public/images/hero-gym-equipment.jpg) | ![Hero Gym Banner](./public/images/hero-gym-banner.jpg) |

### Application Screenshots (Light & Dark Mode — Regenerated Dec 2026)

| View | Light Mode | Dark Mode |
|---|---|---|
| **Dashboard** | ![Dashboard Light](./public/images/app-dashboard-light.png) | ![Dashboard Dark](./public/images/app-dashboard-dark.png) |
| **Members Directory** | ![Members Light](./public/images/app-members-light.png) | ![Members Dark](./public/images/app-members-dark.png) |
| **Attendance Desk** | ![Attendance Light](./public/images/app-attendance-light.png) | ![Attendance Dark](./public/images/app-attendance-dark.png) |
| **Payments & Receipts** | ![Payments Light](./public/images/app-payments-light.png) | ![Payments Dark](./public/images/app-payments-dark.png) |

---

## 4. System Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend Applications (Vercel)"]
    U["User & Gym Desk App (React 19 + Vite)"]
    A["Standalone Platform Admin (React 19 + Vite)"]
    Q["Public QR Check-in (/?checkin=gymId)"]
    H["Vercel Health Endpoint (/api/health)"]
  end

  subgraph Supabase["Supabase Platform (vpsqkqvkdofllkjdyzxv)"]
    AUTH["Supabase Auth (Email/Password + Google OAuth)"]
    DB["PostgreSQL 17 + RLS + Triggers + SECURITY DEFINER RPCs"]
    RT["Supabase Realtime"]
    ST["Supabase Storage (gym-logos bucket)"]
    EF1["Edge Function: resolve-staff-login"]
    EF2["Edge Function: send-receipt-email (optional)"]
  end

  U --> AUTH
  U --> DB
  U --> RT
  U --> ST
  U --> EF1
  U --> EF2
  A --> AUTH
  A --> DB
  A --> RT
  Q --> DB
```

---

## 5. Tech Stack & Dependencies

| Layer | Technology | Version / Notes |
|---|---|---|
| Frontend Framework | React + TypeScript | `react@^19.3.1`, `react-dom@^19.3.1`, `typescript@^5.9.3` |
| Build Tool | Vite | `vite@^6.4.6`, `@vitejs/plugin-react@^4.7.0` |
| Styling | Custom CSS + CSS Variables | `src/styles/tokens.css`, `src/styles/app.css`, `src/styles/saas.css` |
| Motion & Pricing | `framer-motion`, `canvas-confetti`, `@number-flow/react` | `^15.0.3`, `^1.9.4`, `^0.6.2` |
| Backend / Database | Supabase JS | `@supabase/supabase-js@^2.120.0` |
| QR Generation | `qrcode` | `^1.5.4` (branded QR PNGs, `errorCorrectionLevel: 'H'`) |
| Excel / CSV | `read-excel-file`, `write-excel-file` | `^9.3.20` / `^4.1.1` |
| Testing | Node built-in test runner | `node --test tests/*.test.ts` (`24/24` passing) |
| Hosting | Vercel | `vercel.json` (user app), `vercel.admin.json` (admin app) |

---

## 6. Single Scrollable Animated Landing Page

[LandingPage.tsx](./src/components/LandingPage.tsx) renders all sections continuously in one scrollable flow wrapped in `<MotionConfig reducedMotion="user">`:
- **Scroll Progress Bar:** Fixed top monochrome indicator (`useScroll` + `useSpring`).
- **Scroll-Spy Header:** `IntersectionObserver` highlights the active nav pill smoothly as the user scrolls; direct routes (`/features`, `/screenshots`, `/pricing`, `/about`, `/contact`) scroll right to their section with `scroll-margin-top: 76px`.
- **Hero (`#section-home`):** Staggered entrance, Desktop App install/shortcut CTA, and scroll parallax (`useTransform`).
- **Features (`#section-features`):** 4-card bento grid with staggered `whileInView` reveals.
- **Screenshots (`#section-desk-preview`):** 2×2 Light/Dark aware gallery with hover zoom.
- **Pricing (`#section-pricing`):** Live Supabase catalog, animated Monthly↔Annual switch with confetti burst, rolling INR prices, `✓` / `×` matrix, annual `% off` badge, and global free trial banner.
- **About (`#section-about`)** & **Contact (`#section-contact`):** Two-column contact panel (`4tech.support222@gmail.com`, `+91 9510126362`, **4Tech Office No. 222**, Google Maps link, honeypot inquiry form).
- **Final CTA & Footer:** Monochrome dark slab CTA + Product / Company / Legal links & modals.

---

## 7. Routing Map

### User & Gym Desk Website ([router.ts](./src/lib/router.ts), [vercel.json](./vercel.json))

| Route | Area | Purpose |
|---|---|---|
| `/` | Public | Top of scrollable animated landing page |
| `/features`, `/screenshots` (`/preview`), `/pricing`, `/about`, `/contact` | Public | Smooth deep-link scroll to corresponding section |
| `/login`, `/register` | Auth | Split-bento Sign In / Register (Email + Google OAuth) |
| `/forgot-password`, `/reset-password` | Auth | Password recovery flow |
| `/setup` | Onboarding | First-time gym workspace creation (`0` default plans) |
| `/desk`, `/app` | Desk | Multi-role gym management dashboard |
| `/?checkin=<gymId>` | Public QR | Reception self check-in & walk-in trial visitor registration |
| `/api/health` | Serverless | JSON health check (`200 OK`) |
| Any unknown route | `404` | Monochrome [404.html](./public/404.html) served with real HTTP `404` |

### Standalone Platform Admin ([adminRouter.ts](./src/lib/adminRouter.ts), [vercel.admin.json](./vercel.admin.json))
`overview`, `gyms`, `gyms/:gymId`, `plans`, `billing`, `users`, `analytics`, `support`, `notifications`, `audit-logs`, `settings`, `forgot-password`

---

## 8. SaaS Plans & Feature Matrix ([planFeatures.ts](./src/lib/planFeatures.ts))

| Feature | Free | Basic | Pro | Enterprise |
|---|:---:|:---:|:---:|:---:|
| Manual Reception Attendance | `✓` | `✓` | `✓` | `✓` |
| Member Profiles & Payments Ledger | `✓` | `✓` | `✓` | `✓` |
| A4 PDF Receipts & Gmail Drafts | `✓` | `✓` | `✓` | `✓` |
| Excel / CSV Bulk Import | `×` | `✓` | `✓` | `✓` |
| Operational Reports & Analytics | `×` | `✓` | `✓` | `✓` |
| QR Doorway Attendance & Trial QR | `×` | `×` | `✓` | `✓` |
| Custom Gym Logo (Desk, Invoice, QR) | `×` | `×` | `✓` | `✓` |
| WhatsApp Broadcast & Reminders | `×` | `×` | `×` | `✓` |
| Multi-Branch Logins (`Branches` page) | `×` | `×` | `×` | `✓` |

- Locked features show red cross marks (`×`) across `/pricing`, `My Plan`, and Platform Admin.
- Member/staff/branch limits are enforced dynamically via PostgreSQL triggers (`020_enforce_plan_limits.sql`).

---

## 9. Role-Based Access Control (RBAC — [permissions.ts](./src/lib/permissions.ts))

| Capability / Route | Owner | Branch Manager | Receptionist | Floor Trainer |
|---|:---:|:---:|:---:|:---:|
| Dashboard | `✓` | `✓` | `✓` | `✓` |
| Members Directory / Detail | `✓` | `✓` | `✓` | View only |
| Manage Members (add/edit) | `✓` | `✓` | `✓` | `×` |
| Today's Attendance Check-in | `✓` | `✓` | `✓` | `✓` |
| Attendance Backfill | `✓` | `×` | `×` | `×` |
| Reception QR Poster | `✓` | `✓` | `✓` | `×` |
| Assign / Renew Plans | `✓` | `✓` | `✓` | `×` |
| Create / Edit Membership Plans | `✓` | `✓` | `×` | `×` |
| Payments & Financials View | `✓` | `✓` | `×` | `×` |
| Payment Reversals | `✓` | `×` | `×` | `×` |
| Operational Reports | `✓` | `✓` | `×` | `×` |
| Staff Management | `✓` | `×` | `×` | `×` |
| Enterprise `Branches` Page | `✓` | `×` | `×` | `×` |
| `My Plan` & Upgrade | `✓` | `×` | `×` | `×` |
| Gym Settings & Logo Upload | `✓` | `×` | `×` | `×` |

---

## 10. Database Migrations (`supabase/migrations/001` – `032`)

- **001–005:** Core schema, least-privilege grants, single daily IST attendance lock, public QR RPCs, per-gym sequential Member IDs
- **006–011:** Country dialing codes, receptionist role, server-side RBAC, plan assignment/reactivation, staff CRUD, email edit, direct password reset
- **012–016:** Platform Super Admin schema & RPCs, gym deletion, trial visitors, Realtime tables, `gyms.logo_url` + `gym-logos` Storage bucket
- **017–021:** Per-plan active toggle & trial expiry auto-deactivation, global trial toggle, Basic trial auto-assign, dynamic plan limits, soft-delete (`archived_at`)
- **022–026:** Pro-only QR & custom logo lock, per-gym independent staff accounts, plan feature flags sync, remove default starter plan seeding
- **027–030:** Reports on Basic, Enterprise-only WhatsApp, Enterprise multi-branch `parent_gym_id` + 4 RPCs, Realtime publication for `saas_plans` & `platform_settings`
- **031–032:** Security audit hardening & retest fixes (locked billing columns, revoked `anon` access to internal helpers, rate limiting & cleanup, masked QR names, contact priority lock & rate limit)

### Edge Functions & Current DB Baseline
- **`resolve-staff-login`** (`ACTIVE`, `verify_jwt: false`) — Rate-limited, audited multi-gym staff login resolver.
- **`send-receipt-email`** (`ACTIVE`, `verify_jwt: true`) — Optional Resend email relay (returns `503 EMAIL_NOT_CONFIGURED` until `RESEND_API_KEY` & `RECEIPT_FROM_EMAIL` are configured; Gmail Compose drafts remain default).
- **DB Baseline:** Truncated cleanly to **only** `admin@gymsaas.in` (`super_admin`), `saas_plans=4`, `platform_settings=1` (all tenant/operational tables at `0` rows).

---

## 11. Deferred / Pending Items
1. **Razorpay Server-Side Integration:** Intentionally untouched until server-side order creation, webhook/signature verification, and atomic plan provisioning are scheduled.
2. **Optional Resend Email Secrets:** Required only if replacing Gmail Compose drafts with direct server-sent emails.
3. **Storage Cleanup:** 1 legacy logo object remains in `storage.objects` (`bucket_id = 'gym-logos'`).
4. **Live Migration Verification:** Confirm `027`–`030` and `032` are applied in Supabase SQL Editor (`031` verified live).

---

## 12. Commands, Environment & Testing

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
VITE_RAZORPAY_KEY_ID=rzp_test_your_key_here
# VITE_PUBLIC_APP_URL=https://thegymsaas.vercel.app
```

```bash
npm install          # Install packages
npm run dev          # User website & Desk (localhost:5173)
npm run dev:admin    # Standalone Platform Admin (localhost:5174)
npm run typecheck    # TypeScript check
npm test             # 24/24 unit tests passing
npm run build        # Combined build (dist/ + dist/platform-admin/)
npm run build:user   # User app only (dist/)
npm run build:admin  # Platform Admin only (dist-admin/)
```

### Recent Git Milestones
- `f10978a` — Single scrollable landing page with scroll-spy, progress bar & `framer-motion` animations
- `a2f31b4` — Full Option C monochrome palette upgrade & 8 regenerated Light/Dark app screenshots
- `c1cc541` — Aligned splashes, manifest, PDFs, emails, QR standee, laptop SVG & 404 to Option C monochrome
- `3902949` — Removed landing menu/toggle blue glow & adapted default FitSync logo to monochrome
- `9450510` — Removed 133 legacy blue glow halos & redesigned auth pages into split-bento cards
- `8ff603d` — Option D Soft Nordic Bento layout × Option C Swiss Monochrome tokens
