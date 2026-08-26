# NACOS Dues Platform

A production-grade student dues payment platform for NACOS departmental chapters — React + TypeScript frontend, Node.js/Express + TypeScript backend, PostgreSQL (via Prisma, portable to Supabase), Paystack for payment processing.

**Start here if you're picking this project up:** read `PROGRESS.md` in this folder first — it says exactly what's done, what's partially done, and what to build next.

Full design documentation is in `docs/`:
- `01-system-analysis.md` — problem, objectives, requirements
- `02-architecture.md` — stack decision, diagrams, **the OPay/Paystack channel finding you should read before touching payment code**
- `03-database-design.md` — ERD and schema rationale
- `04-ux-ui-specification.md` — design system and page inventory
- `05-security-specification.md` — threat model and controls
- `06-implementation-plan.md` — phase-by-phase status
- `API.md` — endpoint reference

## Prerequisites

- Node.js ≥ 18.18
- A PostgreSQL database (local Postgres, Supabase, Neon, RDS — any works)
- A [Paystack](https://paystack.com) account with **test mode** API keys to start

## 1. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env: at minimum set DATABASE_URL, ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET,
# MFA_ENCRYPTION_KEY, and your Paystack TEST keys.

npm install
npx prisma generate
npx prisma migrate dev --name init      # creates every table from schema.prisma
psql "$DATABASE_URL" -f ../database/post_migration/immutable_audit_log.sql
npm run seed                             # roles, permissions, a super admin, sample data

npm run dev                              # http://localhost:4000
```

Generate real secrets rather than leaving the placeholders:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # run 3x for the 3 secrets
```

The seed script prints a super admin email/password to the console — **log in and change it immediately**, and enable MFA on that account before doing anything else (`Settings → Two-Factor Authentication` once logged in, or `POST /api/auth/mfa/enroll/start`).

## 2. Frontend Setup

```bash
cd frontend
cp .env.example .env    # only needed if your backend isn't on localhost:4000
npm install
npm run dev              # http://localhost:5173, proxies /api to the backend automatically
```

## 3. Paystack Configuration

1. Get your **test** secret/public keys from the Paystack dashboard (`Settings → API Keys & Webhooks`) and put them in `backend/.env`.
2. **Webhook URL:** Paystack needs to reach your backend's `/api/webhooks/paystack` endpoint. Locally, your machine isn't reachable from the internet, so use a tunnel:
   ```bash
   ngrok http 4000
   ```
   Then set the webhook URL in the Paystack dashboard to `https://<your-ngrok-subdomain>.ngrok-free.app/api/webhooks/paystack`.
3. Paystack signs every webhook with your secret key — nothing further to configure on the NACOS side; signature verification is automatic.
4. Test card/bank/USSD numbers for Paystack's test mode are in [their documentation](https://paystack.com/docs/payments/test-payments/) — do not use real payment details against test keys.
5. When ready for production, swap in live keys, update the webhook URL to your production domain, and set `NODE_ENV=production`.

## 4. First-Time Admin Setup

The seed script creates one `SUPER_ADMIN`. From there, use `/admin/admins` in the app (once logged in as that super admin) to create additional `ADMIN` / `FINANCE_OFFICER` accounts — creating an admin requires step-up password confirmation by design.

## 5. Running Tests

```bash
cd backend
npm test
```

Covers the payment state machine, webhook signature verification, RBAC permission grants, and reference/receipt-number generation. See `docs/06-implementation-plan.md` for what's covered vs. still needed.

## 6. Deployment Overview

- **Frontend:** `npm run build` in `frontend/` produces a static `dist/` — deploy to Vercel, Netlify, Cloudflare Pages, or any static host. Set `VITE_API_URL` to your deployed backend's URL at build time.
- **Backend:** `npm run build` in `backend/` produces `dist/` — run with `npm start` on any Node host that supports a long-running process (Render, Railway, Fly.io, a plain VPS with a process manager). This is **not** designed as a serverless function — it holds a database connection pool and an in-process background job.
- **Database:** point `DATABASE_URL` at your managed Postgres. Run `npx prisma migrate deploy` (not `migrate dev`) as part of your deploy pipeline, then the `immutable_audit_log.sql` script once.
- Set `NODE_ENV=production`, real (not test) Paystack keys, a locked-down `CORS_ALLOWED_ORIGINS`, and `COOKIE_DOMAIN` matching your actual domain.

## Project Structure

```
backend/
  prisma/schema.prisma      # single source of truth for the database
  src/
    config/                 # env validation, Prisma client, logger
    constants/               # RBAC catalog, payment state machine, Paystack channel map
    middleware/              # auth, RBAC, step-up auth, rate limiting, validation, security headers
    services/                 # business logic — this is where the real work happens
    controllers/ routes/      # thin HTTP layer over services
    jobs/                     # background sweep for abandoned payment intents
  tests/unit/                 # see docs/06-implementation-plan.md for coverage notes

frontend/
  src/
    pages/{auth,student,admin,public}/
    components/{ui,layout}/   # design system primitives + app shells
    contexts/AuthContext.tsx  # session/roles/permissions
    lib/api.ts                # axios client, cookie-based auth, auto token refresh

docs/                         # the six documents + API reference described above
database/post_migration/      # the one hand-written SQL migration (audit log immutability)
```
