# Gym OS (MVP)

Commercial gym management SaaS for gyms in India — built with React, Vite, TypeScript, plain CSS, and Supabase (PostgreSQL, Auth, Row Level Security).

## Backend & Security Status

- **Supabase client wired:** Configured via `.env.local` (`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; see [`.env.example`](file:///e:/GYM%20Saas/.env.example)). Service-role keys and DB passwords are **never** stored in browser code or committed.
- **Database migration:** Apply [`supabase/migrations/001_initial_schema.sql`](file:///e:/GYM%20Saas/supabase/migrations/001_initial_schema.sql) once in the Supabase Dashboard SQL Editor (or `psql`).
- **Demo fallback:** Local browser demo mode remains selectable on the sign-in screen for prototype exploration before applying the schema or signing up.

## Local Development

```bash
npm install
npm run dev
```

Additional commands:
- `npm run typecheck` — TypeScript strict check
- `npm run build` — Typecheck + Vite production bundle
- `npm test` — Unit tests for INR integer money, Indian phone validation, and plan date math
- `node --env-file=.env.local tests/rls_isolation_test.mjs` — Cross-tenant RLS & payment immutability verification (after running the SQL migration)

## Provisional MVP Assumptions

- Single branch per gym
- Currency: `INR` (`₹`), stored strictly as integer paise (`bigint` in Postgres, integer paise in TypeScript)
- Timezone: `Asia/Kolkata` (IST), India-friendly dates (`DD MMM YYYY`) and `+91` 10-digit phones
- Staff roles: `owner` (Owner/Admin) and `receptionist`
- Manual payment entries are immutable, marked **not gateway verified**, and corrections use owner-authorized auditable reversals
