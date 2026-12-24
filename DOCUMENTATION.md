# GYM OS (FitSync) — Complete Project Documentation

> **Live User Website:** `https://thegymsaas.vercel.app`  
> **Repository:** `https://github.com/vanshptl2250/gym-saas` (`main`)  
> **Database / Backend:** Supabase (`vpsqkqvkdofllkjdyzxv`, `ap-northeast-1`)  
> **Version:** `0.1.0`  
> **Last Updated:** 24 December 2026

---

## 1. Project Overview

**GYM OS** (branded with **FitSync**) is a multi-tenant **Gym Management SaaS** built for Indian gyms and fitness clubs. It splits cleanly into **two isolated web applications** sharing one Supabase backend:

1. **User & Gym Desk Website** (`index.html`, `dist/`)
   - Public marketing pages (`/`, `/features`, `/screenshots`, `/pricing`, `/about`, `/contact`)
   - Authentication & onboarding (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/setup`)
   - Multi-role gym management desk (`/desk` / `/app`)
   - Public doorway QR self check-in & walk-in trial registration (`/?checkin=<gymId>`)
   - PWA / OS desktop shortcut download support
2. **Standalone Platform Admin Website** (`platform-admin/index.html`, `dist-admin/` or `/platform-admin`)
   - Completely isolated SaaS operator console for managing gyms, plans, pricing, trials, billing records, users, analytics, support tickets, announcements, audit logs, and platform settings.

### Key Design Principles
- **Strict Tenant Isolation:** Every gym workspace (`public.gyms`) is isolated via PostgreSQL Row Level Security (RLS).
- **Exact Integer INR Math:** All monetary values are stored and calculated in **paise** (`bigint` / integer math) to eliminate floating-point drift.
- **IST Timezone Consistency:** Attendance check-in locks, daily summaries, and dashboard greetings use **`Asia/Kolkata` (IST)**.
- **Zero Default Membership Plans:** Newly created gyms and Enterprise branches start with `0` default membership plans so owners configure their own pricing.
- **Cross-Tab & Live Sync:** Real-time Supabase subscriptions, `BroadcastChannel`, and `localStorage` signals keep attendance, gym logo/settings, and public SaaS pricing in sync.

---

## 2. System Architecture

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
    DB["PostgreSQL + RLS + Triggers + SECURITY DEFINER RPCs"]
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
  A --> AUTH
  A --> DB
  A --> RT
  Q --> DB
```

---

## 3. Tech Stack & Dependencies

| Layer | Technology | Version / Notes |
|---|---|---|
| Frontend Framework | React + TypeScript | `react@^19.3.1`, `react-dom@^19.3.1`, `typescript@^5.9.3` |
| Build Tool | Vite | `vite@^6.4.6`, `@vitejs/plugin-react@^4.7.0` |
| Styling | Custom CSS + CSS Variables | `src/styles/tokens.css`, `src/styles/app.css`, `src/styles/saas.css` (dark & light themes) |
| Backend / Database | Supabase JS | `@supabase/supabase-js@^2.120.0` (PostgreSQL, Auth, RLS, Storage, Realtime, Edge Functions) |
| QR Generation | `qrcode` | `^1.5.4` (generates branded QR PNGs with gym logo + `errorCorrectionLevel: 'H'`) |
| Excel / CSV Import & Export | `read-excel-file`, `write-excel-file` | `^9.3.20` / `^4.1.1` |
| Pricing Motion & Animations | `framer-motion`, `canvas-confetti`, `@number-flow/react` | `^15.0.3`, `^1.9.4`, `^0.6.2` |
| Testing | Node built-in test runner | `node --test tests/*.test.ts` (`24` unit tests) |
| Hosting | Vercel | `vercel.json` (user app), `vercel.admin.json` (standalone admin app) |

---

## 4. Folder Structure

```text
e:\GYM Saas\
├── api/
│   └── health.ts                          # Real Vercel JSON health endpoint (/api/health)
├── platform-admin/
│   └── index.html                         # Standalone Platform Admin HTML entry
├── public/
│   ├── 404.html                           # Static HTTP 404 page served for unknown routes
│   ├── manifest.webmanifest               # PWA web app manifest
│   ├── robots.txt                         # Search engine crawler directives
│   ├── sitemap.xml                        # Public pages sitemap
│   ├── sw.js                              # Pass-through service worker
│   └── images/                            # FitSync logo, hero gym photos, light/dark app screenshots
├── src/
│   ├── App.tsx                            # Main user website & desk app shell/router
│   ├── main.tsx                           # User app entrypoint
│   ├── platformAdminMain.tsx              # Standalone Platform Admin entrypoint
│   ├── components/
│   │   ├── AppShell.tsx                   # Desk sidebar, drawer, search, alerts, account popover
│   │   ├── AssignPlanDialog.tsx           # Assign/renew plan + auto PDF receipt + Gmail compose
│   │   ├── AttendanceCalendarBoard.tsx    # Monthly IST attendance calendar grid
│   │   ├── AttendanceView.tsx             # Manual check-in, backfill, QR poster trigger, trial visitors
│   │   ├── Badges.tsx                     # Validity & payment status pills
│   │   ├── BranchesView.tsx               # Enterprise-only multi-branch workspace & login manager
│   │   ├── DashboardCharts.tsx            # Attendance trend line chart & membership donut chart
│   │   ├── DashboardView.tsx              # KPIs, Quick Actions (member limit lock), check-in queues
│   │   ├── ExcelImportDialog.tsx          # Bulk Excel/CSV member importer
│   │   ├── ForgotPasswordView.tsx         # Password reset request & recovery page
│   │   ├── Icons.tsx                      # Shared SVG icon components
│   │   ├── LandingPage.tsx                # Public marketing site (home/features/screenshots/pricing/about/contact)
│   │   ├── LocationFields.tsx             # Country -> State -> City cascading selector
│   │   ├── LoginView.tsx                  # Sign in / Register (Email + Google OAuth)
│   │   ├── MemberDetailView.tsx           # Member profile, memberships, payments, attendance, WhatsApp
│   │   ├── MemberFormDialog.tsx           # Add / edit member modal (email mandatory)
│   │   ├── MembersView.tsx                # Directory with pagination (25/50/100), filters, Excel & WhatsApp locks
│   │   ├── ModalDialog.tsx                # Accessible dialog wrapper
│   │   ├── MyPlanView.tsx                 # Owner active plan usage, feature matrix & upgrade requests
│   │   ├── PaymentsView.tsx               # INR ledger, dues, audit reversals, receipts
│   │   ├── PlansView.tsx                  # Gym membership plans CRUD
│   │   ├── PricingMotion.tsx              # Animated billing switch, confetti, NumberFlow INR prices, spring cards
│   │   ├── QrCheckinView.tsx              # Public member self check-in & trial visitor form (with honeypot)
│   │   ├── QrPosterDialog.tsx             # Printable reception QR standee with centered gym logo
│   │   ├── RazorpayCheckoutDialog.tsx     # Client-side Razorpay checkout modal (server verification pending)
│   │   ├── ReceiptDialog.tsx              # A4 business-table invoice preview, PDF download, print, Gmail draft
│   │   ├── RecordPaymentDialog.tsx        # Manual INR payment recording
│   │   ├── ReportsView.tsx                # Date-range revenue, payment mode & attendance analytics
│   │   ├── SettingsView.tsx               # Gym profile, duplicate rule & Pro+ custom logo upload
│   │   ├── StaffView.tsx                  # Staff CRUD, roles, active toggle & direct password reset
│   │   ├── ThemeToggle.tsx                # Persistent dark/light theme switch
│   │   ├── WhatsAppBroadcastDialog.tsx    # Enterprise-only WhatsApp bulk outreach helper
│   │   ├── WorkspaceSetupView.tsx         # First-time gym workspace creation flow
│   │   └── superadmin/                    # Platform Admin Console sections
│   │       ├── SuperAdminApp.tsx
│   │       ├── SuperAdminShell.tsx
│   │       ├── PlatformAdminLoginView.tsx
│   │       ├── OverviewSection.tsx
│   │       ├── GymsSection.tsx
│   │       ├── PlansSection.tsx
│   │       ├── BillingSection.tsx
│   │       ├── UsersSection.tsx
│   │       ├── AnalyticsSection.tsx
│   │       ├── SupportSection.tsx
│   │       ├── NotificationsSection.tsx
│   │       ├── AuditLogsSection.tsx
│   │       └── PlatformSettingsSection.tsx
│   ├── lib/                               # Pure domain logic & helpers
│   │   ├── adminRouter.ts                 # Standalone Platform Admin routing
│   │   ├── calendar.ts                    # Monthly IST calendar grid builder
│   │   ├── date.ts                        # IST date/time validation & formatting
│   │   ├── desktopShortcut.ts             # Windows .url / macOS .webloc / Linux .desktop generator
│   │   ├── locations.ts                   # Country/State/City catalog (India default)
│   │   ├── memberImport.ts                # Excel/CSV parsing, column mapping, dedupe
│   │   ├── memberLifecycle.ts             # Active/expiring/expired status & Member ID matching
│   │   ├── money.ts                       # Exact INR paise parsing & formatting
│   │   ├── paymentMethod.ts               # Cash/UPI/Card/Bank labels
│   │   ├── permissions.ts                 # Role capabilities & route allowlists
│   │   ├── phone.ts                       # Country-aware 10-digit phone normalization
│   │   ├── planFeatures.ts                # Tier entitlements (Free/Basic/Pro/Enterprise)
│   │   ├── platformAnalytics.ts           # MRR/ARR, KPIs, CSV serialization
│   │   ├── qrUrl.ts                       # Tenant-isolated reception QR URL builder
│   │   ├── receiptEmail.ts                # Gmail Compose & mailto receipt/renewal drafts
│   │   ├── receiptPdf.ts                  # A4 invoice HTML/canvas PDF generator & clean print frame
│   │   ├── router.ts                      # User website SPA router (with explicit not-found)
│   │   ├── sync.ts                        # Cross-tab BroadcastChannel sync helper
│   │   └── whatsapp.ts                    # WhatsApp reminder message builder & deep link
│   ├── services/
│   │   ├── gymService.ts                  # Service interface contract
│   │   ├── projections.ts                 # Linear O(n) dashboard, member, payment & report projections
│   │   ├── publicCatalogService.ts        # Fail-closed live catalog fetcher + cross-tab/Realtime sync
│   │   ├── razorpayService.ts             # Client-side Razorpay SDK loader
│   │   ├── serviceManager.ts              # Active data service proxy
│   │   ├── supabaseClient.ts              # Singleton & ephemeral Supabase clients
│   │   ├── supabaseService.ts             # Full Supabase data/auth/storage/realtime implementation
│   │   └── superAdminService.ts           # Platform Admin RPC client
│   ├── styles/
│   │   ├── tokens.css                     # Color, spacing, radius, typography tokens
│   │   ├── app.css                        # Desk, forms, tables, invoices, QR styles
│   │   └── saas.css                       # Landing, pricing motion, contact, Platform Admin styles
│   └── types/
│       ├── domain.ts                      # Gym workspace domain types
│       └── platform.ts                    # SaaS platform & billing types
├── supabase/
│   ├── functions/
│   │   ├── resolve-staff-login/index.ts   # Rate-limited, audited multi-gym staff login resolver
│   │   └── send-receipt-email/index.ts    # Hardened optional Resend receipt email sender
│   └── migrations/
│       └── 001_*.sql … 032_*.sql          # Sequential idempotent PostgreSQL migrations
├── tests/                                 # Automated unit & RLS test suites
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
├── vercel.json
├── vercel.admin.json
├── vite.config.ts
├── vite.user.config.ts
└── vite.admin.config.ts
```

---

## 5. Routing Map

### User & Gym Desk Website (`src/lib/router.ts`, `vercel.json`)

| Route | Area | Purpose |
|---|---|---|
| `/` | Public | Minimal landing page with hero, FitSync logo, Desktop App install button |
| `/features` | Public | Core product capabilities overview |
| `/screenshots` (`/preview`) | Public | Dedicated light/dark app screenshot gallery |
| `/pricing` | Public | Live Supabase plans, animated Monthly/Annual switch (confetti + NumberFlow INR), feature matrix (`✓` / `×`), discount % badge |
| `/about` | Public | Product overview & tenant privacy summary |
| `/contact` | Public | Two-column Contact page: GYM OS logo, `support@gymos.in`, `+91 9510126362`, **4Tech Office No. 222** + Google Maps link, inquiry form (with honeypot) |
| `/login` | Auth | Email/Password + Google OAuth sign-in |
| `/register` | Auth | Account registration (supports `?plan=<slug>`) |
| `/forgot-password`, `/reset-password` | Auth | Password recovery request & new password setter |
| `/setup` | Onboarding | First-time gym workspace creation |
| `/desk`, `/app` | Desk | Authenticated multi-role gym management dashboard |
| `/?checkin=<gymId>` | Public QR | Reception self check-in & walk-in trial visitor registration |
| `/api/health` | Serverless | Real JSON health check (`{ ok, service, timestamp }`) |
| `/robots.txt`, `/sitemap.xml` | Static SEO | Crawler directives and sitemap |
| Any unknown route | 404 | Client 404 screen + `public/404.html` served with real HTTP `404` |

### Standalone Platform Admin Website (`src/lib/adminRouter.ts`, `vercel.admin.json`)

Supports both dedicated domain root (`/`) and subpath (`/platform-admin/*`):
- `overview`, `gyms`, `gyms/:gymId`, `plans`, `billing`, `users`, `analytics`, `support`, `notifications`, `audit-logs`, `settings`, `forgot-password`

---

## 6. SaaS Subscription Plans & Feature Matrix

Existing `max_members`, `max_trainers`, `max_branches`, and plan prices are managed live inside **Platform Admin → Plans** and synced immediately to `/pricing` and **`My Plan`** via cache invalidation, `BroadcastChannel`, `localStorage`, focus listeners, and Supabase Realtime.

### Feature Entitlements (`src/lib/planFeatures.ts`)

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

- **Locked Features UI:** Plan cards across `/pricing`, `My Plan`, and Platform Admin render a **checkmark** for included features and a **red cross mark (`×`)** for locked features.
- **Global Free Trial Toggle:** Controlled from a single toggle below `+ Create Plan` in Platform Admin. When enabled, new trial signups automatically receive the **Basic** plan for `default_trial_days` (14 days) and auto-deactivate upon expiry if unpaid.
- **Dynamic Limit Enforcement:** PostgreSQL triggers + `get_my_gym_plan_limits()` enforce `max_members`, `max_trainers`, and `max_branches` dynamically (UI buttons lock to **`Limit Reached`** on `Dashboard`, `Members`, `Staff`, and `Branches`).
- **Fail-Closed Catalog:** If `get_public_saas_catalog` fails, `DEFAULT_PUBLIC_PLANS` is `[]` and `trial_enabled` defaults to `false` (no stale fallback prices or false trial banners).

---

## 7. Role-Based Access Control (RBAC)

Defined in `src/lib/permissions.ts` and enforced in PostgreSQL RLS / RPCs:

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

## 8. Core Features Guide

### Members & Directory
- Sequential Member IDs per gym (`1`, `2`, `3`, …)
- Pagination (`25 / 50 / 100` rows per page) for fast loading on large gyms
- Mandatory member email for receipt & renewal delivery
- Status filters: `All`, `Active`, `Expiring 7d`, `Expired`, `No plan`, `Trial Visitors`
- Excel/CSV bulk import with auto column mapping & duplicate detection (Basic+)

### Attendance & QR Check-in
- Manual desk check-in updates UI immediately without hard refresh (optimistic local patch + Realtime sync)
- Monthly IST attendance calendar grid
- Printable reception QR standee (`src/components/QrPosterDialog.tsx`):
  - Always displays the gym's custom logo (`Pro`/`Enterprise`) or default FitSync logo both above the QR and centered inside the QR code (`errorCorrectionLevel: 'H'`, CORS-safe fallback)
  - Clean isolated iframe print preview
- Public QR check-in page (`src/components/QrCheckinView.tsx`):
  - Masked member confirmation names, generic error messages, rate limiting, and honeypot anti-bot protection

### Payments, Receipts & Emails
- Exact integer paise INR ledger (`Cash`, `UPI`, `Card`, `Bank`)
- Immutable payment entries — corrections use auditable reversals
- Crisp A4 business-table invoice PDF download & clean iframe print (`src/lib/receiptPdf.ts`)
- Auto-downloads PDF receipt when assigning/renewing a plan with initial payment
- Pre-filled Gmail Compose draft with member's email, subject, and summary

### Staff Management (Per-Gym Isolation)
- Owners can add/edit/enable/disable/remove `manager`, `receptionist`, and `trainer` accounts
- Direct password reset RPC (no email required)
- Same email can be registered independently across different gym profiles (and re-added after removal) via `024_per_gym_staff_accounts.sql` + `resolve-staff-login` Edge Function

### Enterprise Branches (`BranchesView.tsx`)
- Enterprise HQ owners can create separate, fully isolated branch gym workspaces (up to `max_branches`)
- Each branch starts with `0` default membership plans and has its own owner email & password at `/login`
- Owners can view branch list, copy login email, reset branch password, and enable/disable branch logins

### Platform Super Admin Console
- Gym list with soft-delete (`archived_at`), `Trial · Xd left` / `Active` / `Trial Expired` / `Deactivated` badges, manual gym creation (0 default plans)
- Subscription Plans editor with 2-way percentage-wise yearly discount calculator, per-plan active toggle, and single global 14-day free trial toggle
- Billing overview, Users directory, Analytics (MRR/ARR), Support tickets, Announcements, Audit Logs, and Platform Settings

### Theme & Desktop App
- Persistent dark/light theme (`src/components/ThemeToggle.tsx`) saves `'light'` / `'dark'` explicitly in `localStorage` (`color-scheme`) across all pages & tabs
- Desktop App button triggers native PWA install when available, or downloads an OS-specific shortcut (`.url` / `.webloc` / `.desktop`)

---

## 9. Database Migrations Index (`supabase/migrations/`)

Run sequentially and idempotently in **Supabase SQL Editor** (`vpsqkqvkdofllkjdyzxv`):

| Migration | Purpose |
|---|---|
| `001_initial_schema.sql` | Core tables (`gyms`, `user_profiles`, `members`, `membership_plans`, `member_memberships`, `payments`, `attendance`), RLS policies, `create_gym_workspace` |
| `002_grant_authenticated_privileges.sql` | Least-privilege role grants, helper functions, immutability triggers, indexes |
| `003_enforce_single_daily_attendance.sql` | Once-per-day IST attendance lock |
| `004_qr_attendance_and_member_lifecycle.sql` | Public QR check-in RPCs & membership expiry lifecycle |
| `005_sequential_member_ids.sql` | Per-gym sequential Member IDs (`1`, `2`, `3`, …) |
| `006_phone_country_and_receptionist.sql` | Country dialing codes & receptionist role |
| `007_role_based_access.sql` | Server-side RBAC enforcement |
| `008_receptionist_plan_assignment_and_lifecycle.sql` | Receptionist plan assignment & member reactivation |
| `009_staff_management.sql` | Staff provisioning & management |
| `010_staff_edit_email.sql` | Staff email editing RPC |
| `011_staff_direct_password_reset.sql` | Direct owner password reset for staff (`pgcrypto`) |
| `012_platform_super_admin.sql` | SaaS tables (`saas_plans`, `platform_admins`, `platform_settings`, `support_tickets`, `platform_audit_logs`), admin RPCs, public catalog RPC, contact RPC |
| `013_super_admin_delete_gym.sql` | Super Admin gym removal helper |
| `014_trial_visitors.sql` | Walk-in trial visitor records table & RPC |
| `015_enable_realtime_tables.sql` | Supabase Realtime for core desk tables |
| `016_gym_logo.sql` | `gyms.logo_url` + `gym-logos` Storage bucket & policies |
| `017_plan_toggle_and_trial_expiry.sql` | Per-plan active toggle & expired trial auto-deactivation |
| `018_global_trial_toggle.sql` | Global `platform_settings.trial_enabled` toggle |
| `019_trial_assigns_basic_plan.sql` | Auto-assign Basic plan on 14-day free trial |
| `020_enforce_plan_limits.sql` | Dynamic `max_members` & `max_trainers` triggers + `get_my_gym_plan_limits()` |
| `021_gym_soft_delete_and_trial_status.sql` | Non-destructive soft-delete (`archived_at`) |
| `022_lock_qr_attendance_to_pro.sql` | Restrict QR check-in & trial QR to Pro & Enterprise |
| `023_lock_custom_logo_to_pro.sql` | Restrict custom gym logo upload/update to Pro & Enterprise |
| `024_per_gym_staff_accounts.sql` | Independent per-gym staff accounts (same email across gyms) |
| `025_plan_feature_restrictions.sql` | Feature entitlement flags & `saas_plans.features` text sync |
| `026_no_default_starter_plans.sql` | Stop seeding default starter membership plans for new gyms |
| `027_enable_reports_on_basic.sql` | Enable Reports & Analytics on Basic plan |
| `028_whatsapp_enterprise_only.sql` | Restrict WhatsApp Broadcast strictly to Enterprise |
| `029_enterprise_branches.sql` | `gyms.parent_gym_id` + 4 Enterprise branch management RPCs |
| `030_realtime_public_catalog.sql` | Realtime publication for `saas_plans` & `platform_settings` |
| `031_security_audit_hardening.sql` | Lock `gyms` billing columns, QR error scrubbing, revoke `resolve_staff_auth_email` & `gym_plan_slug` from `anon` |
| `032_retest_security_fixes.sql` | Per-`(email+IP)` & per-IP resolver throttling + cleanup, validate gym before QR rate-limit writes, masked QR names, contact priority lock & rate limit |

---

## 10. Edge Functions & API Endpoints

| Endpoint | File | Auth / Config | Purpose |
|---|---|---|---|
| `GET /api/health` | `api/health.ts` | Public (Vercel) | Returns HTTP `200` JSON health status |
| `POST /functions/v1/resolve-staff-login` | `supabase/functions/resolve-staff-login/index.ts` | **Verify JWT: OFF** (pre-auth), uses `SUPABASE_SERVICE_ROLE_KEY` | Rate-limited, audited resolver for multi-gym staff accounts sharing the same email |
| `POST /functions/v1/send-receipt-email` | `supabase/functions/send-receipt-email/index.ts` | Authenticated staff; disabled (`503`) until `RESEND_API_KEY` & `RECEIPT_FROM_EMAIL` are set | Hardened receipt email relay (restricted CORS, validates member email in caller's gym, server-escaped HTML) |

---

## 11. Security Posture & Known Pending Items

### Implemented & Verified
- Anonymous REST reads denied (`401`) on all tenant and platform tables.
- Direct owner `UPDATE` revoked on `public.gyms` billing/status columns + guard trigger (`031`).
- `resolve_staff_auth_email` and `gym_plan_slug` revoked from `anon` (`401` confirmed live).
- Public QR errors hide member PII; confirmed names are masked (`032`); rate limits validate gym existence first and auto-prune stale buckets.
- Contact form forces `priority = 'medium'` for anonymous callers, enforces rate limits (`3/hr` per email, `60/hr` global), and includes a honeypot field.
- Stale hardcoded fallback prices removed; catalog fails closed (`plans: []`, `trial_enabled: false`).
- Unknown SPA URLs return real HTTP `404` via explicit `vercel.json` rewrites + `public/404.html`.
- Auth pages probe `get_public_saas_catalog` (no `401` console errors).

### Pending Items (Action Required)
1. **Razorpay Server-Side Integration (Intentionally Left Unmodified):**
   - Currently `RazorpayCheckoutDialog.tsx` and `MyPlanView.tsx` operate client-side only without server-side order creation, webhook/signature verification, or atomic workspace/plan provisioning. **Do not rely on live Razorpay charges until server-side verification is implemented.**
2. **Deploy `resolve-staff-login` Edge Function:**
   - Deploy `supabase/functions/resolve-staff-login/index.ts` with **Verify JWT OFF** (`--no-verify-jwt`) so duplicate-email multi-gym staff logins work in production.
3. **Run Latest SQL Migrations (if not yet applied):**
   - Verify `027`–`030` and run `032_retest_security_fixes.sql` in Supabase SQL Editor.
4. **Future QR Upgrade (Optional):**
   - To make QR attendance cryptographically non-forgeable against sequential ID guessing, consider adding a per-member PIN or rotating poster token in a future update.

---

## 12. Environment Variables

Copy `.env.example` to `.env.local` (never commit secrets or `service_role` keys):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
VITE_RAZORPAY_KEY_ID=rzp_test_your_key_here
# Optional: override public QR check-in origin
# VITE_PUBLIC_APP_URL=https://thegymsaas.vercel.app
```

---

## 13. Commands (Development, Testing & Builds)

```bash
# Install dependencies
npm install

# Run User & Gym Desk dev server (http://localhost:5173)
npm run dev

# Run Standalone Platform Admin dev server (http://localhost:5174)
npm run dev:admin

# Type-check only
npm run typecheck

# Run automated unit tests (24 tests)
npm test

# Production builds
npm run build         # Combined build (dist/ + dist/platform-admin/)
npm run build:user    # User website only (dist/)
npm run build:admin   # Standalone Platform Admin only (dist-admin/)

# Preview production build
npm run preview
```

### Automated Test Suites (`tests/`)
- `businessRules.test.ts` — INR paise math, phone normalization, date/renewal math, IST attendance, QR URL isolation, RBAC, locations, Excel import/export, user/admin routers, platform analytics
- `desktopShortcut.test.ts` — Windows `.url`, macOS `.webloc`, Linux `.desktop` generators
- `performanceAndSync.test.ts` — Cross-tab echo suppression, linear O(n) projections, instant attendance patching
- `planFeatures.test.ts` — Tier entitlements matrix (Free / Basic / Pro / Enterprise) & backend override behavior
- `receiptEmail.test.ts` — Receipt & renewal email draft formatting & HTML escaping
- `receiptPdf.test.ts` — Receipt data formatting & valid PDF 1.4 binary generation
- `rls_isolation_test.mjs` — Multi-tenant RLS isolation verification script (requires test credentials)

---

## 14. Deployment Guide

### User Website (Vercel)
- Uses [vercel.json](./vercel.json)
- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_RAZORPAY_KEY_ID` in Vercel Project Settings → Environment Variables.

### Standalone Platform Admin (Vercel — Separate Project)
- Uses [vercel.admin.json](./vercel.admin.json)
- Build command: `npm run build:admin`
- Output directory: `dist-admin`
- Configure the same Supabase env vars.

### Supabase Auth URL Configuration
In **Supabase Dashboard → Authentication → URL Configuration**:
- Add production Site URL: `https://thegymsaas.vercel.app`
- Add Redirect URLs:
  - `https://thegymsaas.vercel.app/desk`
  - `https://thegymsaas.vercel.app/reset-password`
  - `https://thegymsaas.vercel.app/platform-admin/reset-password`
  - (Plus your standalone Admin domain reset URL if deployed separately)

---

## 15. Troubleshooting Quick Reference

| Issue | Fix |
|---|---|
| `User already registered` when adding same staff email in another gym | Ensure `024_per_gym_staff_accounts.sql` is applied and `resolve-staff-login` Edge Function is deployed with **Verify JWT OFF**. |
| Landing page doesn't show 14-day free trial | Check **Platform Admin → Plans → Global Free Trial Toggle** (if OFF, trial banner is intentionally hidden). |
| QR attendance or custom logo upload locked | Both features require **Pro** or **Enterprise** plan. |
| WhatsApp Broadcast or `Branches` page locked | Both features require **Enterprise** plan. |
| New gym still shows starter plans | Run `026_no_default_starter_plans.sql` in Supabase SQL Editor. |
| Cross-device pricing changes take time | Run `030_realtime_public_catalog.sql` to enable Supabase Realtime on `saas_plans` & `platform_settings`. |
