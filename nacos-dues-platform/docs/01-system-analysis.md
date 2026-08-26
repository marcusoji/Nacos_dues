# Document 1 — System Analysis

## 1.1 Executive Summary

**Problem.** Departmental NACOS chapters currently collect dues in cash or via ad-hoc bank transfers tracked in spreadsheets. This produces no verifiable audit trail, makes reconciliation manual and error-prone, gives students no proof of payment beyond a screenshot, and gives executives no real-time visibility into collection performance.

**Solution.** A web platform where students verify their identity once, view what they owe, and pay through Paystack using whichever channel they have available (card, bank transfer, USSD — with OPay users routed through bank transfer or card, see §2.3 of Document 2). Every payment is verified server-side against Paystack directly — never trusted from the browser — before dues are marked paid and a receipt is issued. Administrators get a real-time dashboard, exportable records, and a reconciliation tool that catches drift between NACOS's database and Paystack's own records.

**Target users.** Undergraduate computing students paying departmental dues (primarily on mobile, on Nigerian mobile networks), and a small NACOS executive committee (financial secretary, treasurer/finance officer, president/super admin) managing collection.

**Business objectives.** Increase dues collection rate, eliminate cash handling, produce audit-ready financial records for handover between executive committees each session, and give every student a receipt they can independently prove is genuine.

**Security objectives.** Treat this as a financial system, not a form: server-side authority over money and status, verified webhooks, immutable audit trail, RBAC instead of a boolean admin flag, and no payment credentials ever touching NACOS's servers (Paystack handles all of that).

**Payment objectives.** Support Paystack's card, bank transfer, and USSD channels without hardcoding the platform around any single one; treat the transaction reference and Paystack's own verification response as the only source of truth for payment status.

**Operational objectives.** Run on infrastructure a student-run committee can actually maintain (a single Postgres database, a single Node process, standard hosting), with clear handover documentation for when the executive committee changes every year.

## 1.2 Scope

**In scope:** student registration/verification, dues configuration, Paystack-backed payment collection across multiple channels, receipts with public verification, admin dashboard/reporting/reconciliation, RBAC, audit logging, notifications.

**Out of scope (see `docs/06-implementation-plan.md` and root `PROGRESS.md` for what's a near-term roadmap item vs. a deliberate non-goal):** in-house card processing of any kind (Paystack owns this entirely), a native mobile app, multi-organization/multi-tenant support beyond one NACOS chapter per deployment, SMS notifications (email only for this build).

## 1.3 Actors

| Actor | Summary |
|---|---|
| Student | Pays their own dues, views their own history/receipts. Cannot see or affect any other student's data. |
| Finance Officer | Read/reconcile/report access to transactions. Cannot change student records or system config. |
| Administrator | Manages students, dues, sessions. Cannot manage other admins or system-wide security settings. |
| Super Administrator | Everything, including managing other admins, role changes, and financial corrections. MFA strongly enforced. |

Full permission grants are defined in code, not prose — see `backend/src/constants/permissions.ts`, which is the single source of truth both the seed script and every route's authorization check read from.

## 1.4 Functional Requirements

### Student
- Register with matric number, department, and password; claim a pre-imported record if the admin bulk-imported the student list first (§18 of the original brief — a student cannot claim someone else's matric number: claiming requires an exact, unclaimed match).
- View current dues amount and payment status on a dashboard.
- Initiate payment; the amount is always resolved server-side from the active dues + session (§13).
- Pay via Paystack Checkout (card, bank transfer, USSD).
- See an honest "Verifying your payment…" state after returning from Paystack — never an immediate, unverified "Success" (§20).
- View payment history and download/view receipts.
- Verify any receipt (their own or someone else's) via a public link, with only masked information shown to the public.

### Administrator
- Authenticate (with MFA for Super Admins).
- Manage students (view, bulk import via CSV with a validate-then-commit flow).
- Manage dues and academic sessions (only one session is "current" at a time).
- View/search/filter/export transactions.
- Manually correct a transaction's status — only with a reason, password re-confirmation, and a permanent audit entry (§25/51).
- Run reconciliation against Paystack's own transaction list for a date range.
- View the immutable audit log and flagged security events.
- Manage other administrators and their roles (Super Admin only).

## 1.5 Non-Functional Requirements

| Category | Requirement | How it's addressed |
|---|---|---|
| Security | OWASP ASVS L2 baseline | See `docs/05-security-specification.md` |
| Reliability | No double-charging, no lost payments | Idempotent webhook + poll reconciliation, DB-enforced unique constraints (`docs/03-database-design.md` §"Idempotency") |
| Availability | Tolerates Paystack being temporarily unreachable | Payment init failures land in a terminal `FAILED` state with a clear retry path, not a hang |
| Performance | Thousands of students without redesign | Server-side pagination everywhere; no unbounded queries to the browser (§32) |
| Scalability | Horizontal-scaling-ready | Stateless API (session in JWT + DB-backed refresh tokens, not in-memory); the one in-process cron (abandoned-transaction sweep) is explicitly flagged as needing a distributed-safe replacement before running >1 instance — see `backend/src/jobs/sweepAbandonedTransactions.ts` |
| Maintainability | Small departmental team can operate it | TypeScript everywhere, Prisma schema as single source of DB truth, clear service/controller/route layering |
| Accessibility | Usable on low-end Android + slow networks | Mobile-first Tailwind layout, no heavy client-side dependencies, code-split admin bundle |
| Auditability | Every sensitive action traceable | Append-only `audit_logs` (DB-trigger-enforced immutability) + per-transaction `payment_events` |
| Data integrity | Money is never wrong | `amount_kobo` as `BigInt`, server-resolved, validated against Paystack's response before any status write |
| Disaster recovery | Recoverable after failure | See `docs/06-implementation-plan.md` §Backup/DR |

## 1.6 Key User Stories

- *As a student*, I want to pay my dues from my phone using my bank's transfer app, so that I don't need a debit card.
- *As a student*, I want to see "still verifying" instead of a scary error when my transfer takes a minute to confirm, so I don't panic and pay twice.
- *As a graduating executive*, I want to export every transaction from my tenure to Excel, so I can hand over clean records to the next committee.
- *As a finance officer*, I want to run a reconciliation and see exactly which transactions don't match Paystack, so nothing falls through the cracks at the end of the session.
- *As an employer verifying a student's credentials*, I want to check a receipt number is genuine without needing an account.

## 1.7 Assumptions & Constraints

- The deploying NACOS chapter has (or can create) a Paystack business account and can supply API keys — this platform is an integration layer, not a payment processor itself.
- One deployment serves one chapter/session context at a time (single-tenant).
- Students have an email address and access to a browser capable of reaching Paystack's checkout.

## 1.8 Risks

| Risk | Mitigation |
|---|---|
| Paystack webhook delivery delay or failure | Student-triggered polling calls the same verification path; admin reconciliation is a batch-level safety net |
| A student pays twice by accident | Active-transaction check blocks a second `initialize` call while one is already in flight for the same dues |
| An admin fat-fingers a manual correction | Reason + step-up password + full audit trail required; no status change bypasses the state machine |
| Executive committee turnover loses institutional knowledge | This document set + inline code comments explaining *why*, not just *what* |
