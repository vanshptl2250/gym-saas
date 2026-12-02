# Gym OS — Status & Next Tasks

## Completed
- React + Vite + TypeScript responsive app shell, login, onboarding, dashboard, and all core reception workflows
- Exact integer-paise INR helpers (`src/lib/money.ts`), IST calendar date/expiry helpers (`src/lib/date.ts`), and Indian mobile validation (`src/lib/phone.ts`)
- Multi-tenant PostgreSQL schema, triggers, onboarding RPC (`create_gym_workspace`), strict RLS policies, and least-privilege role grants (`supabase/migrations/001_initial_schema.sql`, `supabase/migrations/002_grant_authenticated_privileges.sql`) applied to live Supabase project
- Supabase client (`src/services/supabaseClient.ts`), `SupabaseGymService` (`src/services/supabaseService.ts`), shared projections (`src/services/projections.ts`), and mode switcher (`src/services/serviceManager.ts`)
- Cross-tenant RLS & payment immutability test suite (`tests/rls_isolation_test.mjs`) verified passing against live Supabase

## Remaining / Production Hardening
- Add staff invitation flow (Edge Function / server invite) for adding receptionists to an existing gym without exposing service-role keys
- Enable Leaked Password Protection (HaveIBeenPwned) in Supabase Auth settings and add Vercel deployment URL to Auth Redirect URLs before onboarding real gyms
