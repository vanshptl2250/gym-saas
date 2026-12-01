# Gym OS (MVP)

Commercial gym management SaaS for gyms in India — built with React, Vite, TypeScript, and plain CSS behind a replaceable data service layer (`src/services/gymService.ts`).

## Prototype / Security Boundary

- **Current mode:** Local browser demo (`src/services/demoService.ts`) backed by `localStorage`.
- **Not production-ready yet:** No Supabase Auth, PostgreSQL database, or Row Level Security (RLS) policies are wired yet. Do **not** onboard real gyms or store real member/payment PII until backend auth and tenant isolation tests are verified.

## Local Development

```bash
npm install
npm run dev
```

Additional commands:
- `npm run typecheck` — TypeScript strict check
- `npm run build` — Typecheck + Vite production bundle
- `npm test` — Unit tests for INR integer money, Indian phone validation, and plan date math

## Provisional MVP Assumptions

- Single branch per gym
- Currency: `INR` (`₹`), stored strictly as integer paise (no floating-point arithmetic)
- Timezone: `Asia/Kolkata` (IST), India-friendly dates (`DD MMM YYYY`) and `+91` 10-digit phones
- Staff roles: `owner` (Owner/Admin) and `receptionist`
- Manual payment entries are explicitly marked **not gateway verified**, and corrections use auditable reversals
