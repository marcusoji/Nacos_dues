# Document 6 — Implementation Plan

Phases as ordered in the original brief (§52), with what's actually been built against each. Status legend: ✅ Done · 🟡 Functional, room to extend · ⬜ Not started.

| Phase | Scope | Status |
|---|---|---|
| 1. System analysis | `docs/01-system-analysis.md` | ✅ |
| 2. Architecture | `docs/02-architecture.md` | ✅ |
| 3. Database design | `backend/prisma/schema.prisma`, `docs/03-database-design.md` | ✅ |
| 4. Security architecture | `docs/05-security-specification.md` + implemented middleware | ✅ |
| 5. UI/UX design | `docs/04-ux-ui-specification.md` + Tailwind design system | ✅ |
| 6. Authentication | Register/login/MFA/refresh-rotation/password reset — `auth.service.ts`, `auth.controller.ts` | ✅ |
| 7. Student management | Profile, dashboard, CSV bulk import (validate→commit) — `student.service.ts` | ✅ backend · 🟡 frontend (see below) |
| 8. Dues management | Sessions, faculties, departments, dues + scoped assignments — `dues.service.ts` | ✅ |
| 9. Paystack integration | `paystack.service.ts`, `payment.service.ts` initialize/verify | ✅ |
| 10. Webhook + verification | Signature check, idempotency, re-verification, state machine — `payment.service.ts` | ✅ |
| 11. Receipt system | Exactly-once issuance, public masked verification — `receipt.service.ts` | ✅ |
| 12. Admin dashboard | Stats, charts, breakdowns — `admin.service.ts` + `AdminDashboardPage.tsx` | ✅ |
| 13. Reports/reconciliation | CSV/Excel export, paid/unpaid report, Paystack reconciliation run — `report.service.ts`, `admin.service.ts` | ✅ |
| 14. Notifications | Payment success/pending email via Resend, retry-safe logging — `notification.service.ts` | 🟡 — success + pending templates implemented; reminder/failure templates not yet written (see below) |
| 15. Testing | Unit tests for state machine, webhook signature, RBAC, reference generation | 🟡 — see coverage note below |
| 16. Security testing | Threat model + control mapping done; automated adversarial test suite (SQLi/XSS/CSRF/session-attack scripts) not yet written | 🟡 |
| 17. Deployment | Env var docs, `.env.example`, deployment instructions in root `README.md` | 🟡 — instructions written, not executed against live infrastructure from this environment |
| 18. Production readiness review | Root `PROGRESS.md` | ✅ as a living document |

## What's fully real vs. what's a thinner slice

**Fully implemented, both backend and frontend, exercising real endpoints (not mocked):** authentication + MFA, student dashboard, the entire payment flow (initialize → Paystack redirect → verify/poll → success/pending/failed states), receipts + public verification, admin dashboard with live charts, transactions list/detail/manual-correction, dues & session management, reconciliation, reports + exports, audit logs, security events, admin user management.

**Backend-complete, frontend intentionally thinner:**
- **Bulk student import** — the backend's two-phase validate→commit flow, error reporting, and audit trail are fully built; the frontend page does simple client-side CSV parsing (`StudentImportPage.tsx`) rather than a more forgiving parser (quoted fields with embedded commas, different encodings) — fine for a straightforward export from a school's student information system, but worth swapping for a small library (e.g. `papaparse`) before a real bulk import of an unfamiliar CSV.
- **System settings UI** — `system_settings` and `payment_method_configs` are fully functional tables with sensible seeded defaults and are read correctly by the payment flow; there is no admin UI yet to edit them without touching the database directly (see Doc 4 §4.5).

**Notification templates** — the retry-safe send/log infrastructure (`notification.service.ts`) is complete and used for payment success emails today. Payment-pending and payment-failure templates exist as functions but are not yet wired into every relevant trigger point (e.g. proactively emailing on a `FAILED` webhook result, rather than only on success) — a small, mechanical addition once product copy is finalized.

## Test Coverage Note

Given limited time, unit tests were prioritized for the highest-consequence logic — the exact places where a bug would mean either a student getting charged twice or a payment silently not counting:

- `paymentStateMachine.test.ts` — every legal/illegal transition, including the specific "can INITIATED jump straight to SUCCESS" case (it cannot — structurally, not just by convention).
- `webhookSignature.test.ts` — valid signature, wrong secret, tampered body, missing/empty header, no throw on length mismatch.
- `rbac.test.ts` — STUDENT holds zero admin permissions, SUPER_ADMIN holds exactly the full permission set with no drift, FINANCE_OFFICER/ADMIN can't reach destructive permissions.
- `reference.test.ts` — reference format Paystack will accept, practical uniqueness, receipt number formatting.

**Not yet written, and the honest next priority in this order:** integration tests that exercise the full initialize→webhook→receipt path against a real (test) Postgres database and a mocked Paystack HTTP layer; a concurrency test that fires two simultaneous `initialize` calls for the same student+dues and asserts only one transaction row results (the Serializable-isolation + retry logic in `createInitiatedTransactionSafely` is written specifically to make this safe, but it deserves a test that actually races it); and admin API authorization tests that assert every permission-gated route 403s for a role that shouldn't have it.

## Backup & Disaster Recovery (brief §43)

- **Database:** any managed Postgres (Supabase, RDS, Neon) provides automated daily backups and point-in-time recovery out of the box — this is an infrastructure choice at deployment time, not application code, and is the recommended path over self-managing `pg_dump` cron jobs for a small departmental team.
- **Transaction recovery:** because the webhook and polling paths share one reconciliation function and Paystack remains the source of truth for "did this payment actually happen," a full database restore to an earlier point in time is safely followed by running the admin reconciliation job for the affected date range to catch anything the restore missed.
- **Webhook replay:** Paystack's dashboard allows manually resending a webhook event for a given transaction, which this system handles correctly whether it's the 1st or 10th delivery, by design (idempotency, Doc 3 §3.2).

## Near-Term Hardening Roadmap

Flagged inline in code comments at the exact relevant spot, collected here for visibility:

1. **Rate limiting** currently uses `express-rate-limit`'s in-memory store — correct for one instance, needs a Redis-backed store the moment this runs on more than one server process.
2. **The abandoned-transaction sweep** (`jobs/sweepAbandonedTransactions.ts`) is an in-process `setInterval` — fine for one instance, would double-run on two. Needs either a `SELECT ... FOR UPDATE SKIP LOCKED`-based claim table or an external scheduler hitting a protected endpoint before horizontal scaling.
3. **Receipt enumeration** is slowed by rate limiting but not architecturally prevented — a non-sequential public verification token alongside the human-readable receipt number would close this fully.
4. **Frontend/backend type sharing** — types are currently hand-mirrored (`frontend/src/types/index.ts`, `frontend/src/constants/permissions.ts` vs. their backend counterparts). A shared package or a generated client from the Zod schemas would remove the chance of silent drift.
