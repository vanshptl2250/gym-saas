# Gym OS — Status & Next Tasks

## Completed (Session 1 — Shell, Dashboard & Demo MVP Workflows)
- Starter React + Vite + TypeScript setup (`package.json`, `tsconfig.json`, `vite.config.ts`)
- Exact integer-paise INR helpers (`src/lib/money.ts`), IST calendar date/expiry helpers (`src/lib/date.ts`), and Indian mobile validation (`src/lib/phone.ts`)
- Replaceable service interface (`src/services/gymService.ts`) and clearly labelled local demo implementation (`src/services/demoService.ts`)
- Responsive app shell (`src/components/AppShell.tsx`) with desktop sidebar, native `<dialog>` mobile swipe drawer, demo banner, and role switcher (`owner` / `receptionist`)
- Login screen (`src/components/LoginView.tsx`) with demo credentials and one-click demo sign-in
- Operational Dashboard (`src/components/DashboardView.tsx`) with live KPIs, quick reception check-in, expiring/expired list, and separate outstanding dues list
- Core MVP views: Members list & profile (`MembersView`, `MemberDetailView`), Membership plans & renewals (`PlansView`, `AssignMembershipDialog`), Manual payments, auditable reversals & printable receipt (`PaymentsView`, `RecordPaymentDialog`, `ReceiptDialog`), Daily attendance (`AttendanceView`), Operational reports (`ReportsView`), and Gym settings/staff (`SettingsView`)

## Remaining / Demo-Only
- Authentication, gym tenant records, and data persistence are **demo-only** (`localStorage`)
- Supabase PostgreSQL schema, Auth, RLS tenant policies, and cross-tenant isolation tests (Gym A vs Gym B) are not implemented yet
- Service-layer integration tests covering `DemoGymService` reversal/role/duplicate-check-in constraints can be expanded once `.ts` import path setup for Node test runner is finalized

## Next Concrete Task
1. Create Supabase SQL schema + Row Level Security (RLS) policies for `gyms`, `user_profiles`, `members`, `membership_plans`, `member_memberships`, `payments`, and `attendance`, plus `supabaseService.ts` implementing `GymDataService` and automated cross-tenant isolation verification.
