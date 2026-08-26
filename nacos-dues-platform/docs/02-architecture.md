# Document 2 — System Architecture

## 2.1 Architecture Decision

| | **Option A: React + Express + Postgres** (selected) | Option B: Next.js full-stack | Option C: React + Express + Supabase (client-heavy) |
|---|---|---|---|
| Payment secrets | Clean separation — secret key never near frontend code, not even at build time | Server Actions/API routes keep secrets server-side too, but co-locating payment logic in the same framework as the UI makes it easier to accidentally leak server-only logic into a client bundle | Risk: tempting to call Paystack or write "verified" status from the client using a Supabase key, which reintroduces the exact "frontend as authority" problem the brief forbids |
| Backend as source of truth | Explicit: a separate process, its own deploy, its own scaling | Implicit — API routes live inside the same app as pages; still enforceable but requires discipline | Weak unless *all* privileged logic is pushed into Postgres functions/RLS, which is a much heavier lift for a state machine this stateful |
| Team hiring/maintainability | Most Nigerian dev-community-familiar stack; huge hiring pool for handover between student executive committees | Also popular, but conflates two deploy targets (edge + node) that complicate a simple VPS/PaaS deployment | Good DX, but React Native-style over-reliance on client SDKs increases the chance of a future contributor building UI-trusted logic |
| Portability | Runs on any Postgres, self-hosted or managed | Same | Ties reconciliation/webhook logic to Supabase Edge Functions unless carefully abstracted |
| Fit for this brief's explicit requirement ("React frontend, Node.js/Express backend, PostgreSQL/Supabase") | **Exact match** | Deviates from the requested stack without a compelling reason to | Technically uses the requested pieces, but invites the client-authority anti-pattern the brief explicitly prohibits |

**Decision:** React + TypeScript + Vite (frontend) / Node.js + TypeScript + Express (backend) / PostgreSQL via Prisma, portable to Supabase's Postgres. This is what's implemented in `frontend/` and `backend/`.

**Why Prisma specifically:** the brief also asks for "migrations", "constraints", "indexes", and an ERD as deliverables. Prisma's schema file (`backend/prisma/schema.prisma`) is a single readable source of truth that generates all of that, while still emitting plain SQL migrations — so the project isn't locked into an ORM-only story if a future maintainer wants to run raw SQL against the same database (which is exactly what `database/post_migration/immutable_audit_log.sql` already does, deliberately outside Prisma's migration history).

## 2.2 High-Level Architecture

```mermaid
flowchart LR
    subgraph Client["Student / Admin Browser"]
        SPA["React SPA (Vite)"]
    end

    subgraph Server["Node.js / Express API"]
        MW["Auth + RBAC + Rate Limit + Validation"]
        SVC["Services (payment, dues, student, admin, receipt, audit)"]
    end

    DB[("PostgreSQL\n(Prisma)")]
    PS["Paystack API"]
    EMAIL["Resend (email)"]

    SPA -- "HTTPS, cookies (httpOnly)" --> MW
    MW --> SVC
    SVC <--> DB
    SVC -- "initialize / verify" --> PS
    PS -- "webhook (signed)" --> MW
    SVC -- "payment success" --> EMAIL
```

## 2.3 Payment Architecture — and a Correction to the Brief's Channel List

The brief asks for OPay to be supported as a distinct Paystack payment channel alongside card, bank transfer, and USSD. **This required verifying against Paystack's actual API before implementation, and the finding matters enough to document explicitly:**

Paystack's `channels` parameter on `POST /transaction/initialize` accepts: `card`, `bank`, `bank_transfer`, `ussd`, `qr`, `mobile_money`, `apple_pay`, `eft`. **There is no `opay` value.** OPay is a Nigerian mobile wallet/neobank; a student paying "with OPay" is, from Paystack's perspective, either transferring money from their OPay app to the temporary account Paystack generates for the `bank_transfer` channel, or paying with an OPay-issued debit card via the `card` channel. Building a UI button labeled "Pay with OPay" that secretly maps to a Paystack channel value that doesn't exist would be exactly the kind of fake functionality Section 53 of the brief explicitly forbids.

**What's actually implemented** (`backend/src/constants/paystackChannels.ts`, `payment_method_configs` table): the system enables `card`, `bank_transfer`, `ussd`, and `bank` by default, stores whatever channel Paystack *actually reports back* on `transaction.channel` (never a fabricated value), and the student-facing copy is honest about this ("Bank Transfer — works great with OPay, Kuda, and other Nigerian bank apps") rather than presenting a non-existent distinct option. If Paystack ever adds first-class OPay support as a real channel, enabling it is a one-row change to `payment_method_configs` — the schema was designed for exactly this (§17 of the brief: "allow additional payment methods to be enabled without redesigning the database").

```mermaid
sequenceDiagram
    participant S as Student
    participant F as React Frontend
    participant B as Express Backend
    participant P as Paystack
    participant W as Webhook Handler

    S->>F: Click "Pay Dues"
    F->>B: POST /api/payments/initialize (no amount in body)
    B->>B: Resolve dues + amount server-side
    B->>P: POST /transaction/initialize (amount, reference, channels)
    P-->>B: authorization_url
    B-->>F: authorization_url
    F->>P: Redirect student to Paystack Checkout
    S->>P: Completes payment (card/transfer/USSD)
    P-->>F: Redirect to /payment/callback?reference=...
    F->>F: Show "Verifying your payment..."
    F->>B: GET /api/payments/verify/:reference (poll)
    par Webhook (fast path)
        P->>W: POST /api/webhooks/paystack (signed)
        W->>W: Verify HMAC-SHA512 signature
        W->>P: GET /transaction/verify/:reference (re-check, don't trust webhook body alone)
        W->>B: Reconcile transaction (idempotent)
    and Poll (guaranteed path)
        B->>P: GET /transaction/verify/:reference
        B->>B: Reconcile transaction (same function as webhook path)
    end
    B-->>F: status: SUCCESS
    F-->>S: Success screen + receipt
```

The webhook and the poll call **the same reconciliation function** (`reconcileTransactionWithPaystackData` in `backend/src/services/payment.service.ts`). This is a deliberate architectural choice: there is exactly one code path in the entire system that can ever write a transaction to `SUCCESS`, so there's no way for the webhook path and the polling path to disagree with each other.

## 2.4 Authentication Architecture

- JWT access tokens (15 min) in an `httpOnly`, `Secure` (in production), `SameSite=Lax` cookie — never `localStorage`, never a header the frontend has to manage.
- Opaque refresh tokens (30 days), stored server-side only as a SHA-256 hash — a database leak alone can't be replayed as a session, mirroring how passwords are handled.
- Refresh token **rotation with reuse detection**: every refresh consumes the old token. If an already-used refresh token is ever presented again, every session for that user is revoked immediately — a strong signal of token theft (`backend/src/services/auth.service.ts`).
- MFA via TOTP (`otplib`), encrypted at rest with AES-256-GCM using a key that lives only in the environment.

## 2.5 Authorization Architecture

Real RBAC — `roles`, `permissions`, `role_permissions`, `user_roles` tables — not an `is_admin` boolean. Every admin route declares the exact permission it needs (`requirePermission(PERMISSIONS.DUES_MANAGE)`); students never touch permission-gated routes at all, they use ownership-scoped routes (`requireStudent`) that only ever operate on `req.user.studentId`. See `docs/05-security-specification.md` for the full authorization model.

## 2.6 Deployment Architecture

```mermaid
flowchart TB
    subgraph Internet
        Student[Students] --> CDN
        Admin[Admins] --> CDN
    end
    CDN["Static Host\n(Vercel / Netlify / Cloudflare Pages)\nfrontend/dist"]
    API["Node.js Process\n(Render / Railway / Fly.io / VPS)\nbackend/dist"]
    PG[("Managed Postgres\n(Supabase / RDS / Neon)")]
    PSTACK["Paystack"]

    CDN -- "/api/* proxied or CORS'd" --> API
    API --> PG
    API <-- "webhook" --> PSTACK
```

Frontend and backend are deployed independently: the frontend is a static Vite build served from any static host or CDN; the backend is a standard long-running Node process (not a serverless function, since it holds a Prisma connection pool and an in-process sweep interval — see `docs/06-implementation-plan.md` for the note on moving that sweep to a distributed-safe job runner before scaling beyond one instance).
