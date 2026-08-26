# Document 3 — Database Design

The full schema lives in `backend/prisma/schema.prisma` — that file is the single source of truth (field types, constraints, indexes, relations, and extensive inline comments explaining *why* each modeling decision was made). This document explains the entity relationships and the handful of decisions that deserve more room than a code comment.

## 3.1 Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o| Student : "has profile"
    User ||--o{ UserRole : has
    Role ||--o{ UserRole : "assigned to"
    Role ||--o{ RolePermission : grants
    Permission ||--o{ RolePermission : "granted via"
    User ||--o{ RefreshToken : owns
    User ||--o{ PasswordResetToken : requests

    Faculty ||--o{ Department : contains
    Faculty ||--o{ Student : "students in"
    Department ||--o{ Student : "students in"

    AcademicSession ||--o{ Dues : defines
    Dues ||--o{ DuesAssignment : "scoped by"
    Dues ||--o{ Transaction : "paid via"

    Student ||--o{ Transaction : makes
    Transaction ||--o{ PaymentEvent : "history of"
    Transaction ||--o| Receipt : "issues (at most one)"
    Transaction ||--o{ WebhookEvent : "confirmed by"

    User ||--o{ AuditLog : performs
    User ||--o{ SecurityEvent : triggers
    User ||--o{ ReconciliationRun : initiates

    StudentImportBatch ||--o{ Student : imports
```

## 3.2 Notable Design Decisions

### `payment_intents` + `transactions` → one `transactions` table

The brief's suggested entity list includes both. They were deliberately merged: a Paystack transaction is one record whose `status` evolves (`INITIATED → PENDING → ... → SUCCESS`), not two rows that need to be kept in sync. Two tables for one real-world object is a common source of "which one is the truth" bugs (this is the same reasoning behind how Stripe's own `PaymentIntent` object works). The full *history* of that one row's life — which the two-table design was presumably trying to capture — is instead preserved losslessly in the append-only `payment_events` table.

### Money as `BigInt` kobo, always server-derived

`amount_kobo` is an integer count of kobo (Paystack's own unit), never a float. It is copied from `dues.amount_kobo` into `transaction.amount_kobo` at transaction-creation time and is never accepted from a request body (see `initializePayment` in `backend/src/services/payment.service.ts` — the Zod schema for that endpoint has no `amount` field at all, so there is nothing to strip or validate; the field structurally does not exist on the wire).

### Idempotency, concretely

Three independent database-level guarantees, not just application discipline:

1. **`transactions.reference` is `@unique`.** Two attempts to create a transaction with the same reference collide at the database, not in application logic.
2. **`webhook_events` has a composite unique constraint on `(event_type, paystack_transaction_id)`.** Paystack does not send a distinct webhook event ID (unlike Stripe), and retries the same delivery for up to 72 hours — so the idempotency key has to be built from data Paystack *does* send. A retried `charge.success` webhook for the same Paystack transaction ID hits this constraint and is a guaranteed no-op.
3. **`receipts.transaction_id` is `@unique`.** A receipt can only ever be issued once per transaction, enforced by the database, not just by application-level "check if one already exists" logic (which is also done first, as a fast path — see `issueReceiptForTransaction` in `backend/src/services/receipt.service.ts` — but the unique constraint is the actual guarantee under concurrent access).

### Receipt numbering without a race condition

`receipt_counters` is a one-row-per-year table incremented via `UPSERT ... value = value + 1 RETURNING value` inside the *same* database transaction that creates the `Receipt` row. Two payments completing at the exact same millisecond still get sequential, non-colliding numbers, because Postgres serializes the row-level update.

### Audit log immutability, enforced twice

`audit_logs` has no `updated_at` and the application code never updates or deletes a row — but relying on "the application code just doesn't do that" is not a real guarantee for a financial audit trail. `database/post_migration/immutable_audit_log.sql` adds `BEFORE UPDATE` / `BEFORE DELETE` triggers that raise an exception unconditionally, so even a bug (or a future contributor who doesn't know better) cannot mutate history — the database itself refuses.

### RBAC as real tables, not `is_admin`

`roles` / `permissions` / `role_permissions` / `user_roles`. The full permission catalog and role→permission mapping live in `backend/src/constants/permissions.ts` as the readable source of truth that seeds these tables — see that file rather than this document for the exact grants, so there's only one place it can drift out of date.

### `dues_assignments` — targeting without a schema change

Most sessions have one flat fee for everyone, so a `Dues` row with zero `DuesAssignment` rows is treated as "applies to all active students" — the common case needs zero extra setup. When a chapter needs to charge different amounts to different departments/faculties in the same session, `DuesAssignment` rows scope a `Dues` record to `ALL` / `FACULTY` / `DEPARTMENT`, with department-level scoping taking priority over faculty-level over all-students (`resolveApplicableDues` in `backend/src/services/dues.service.ts`).

### Soft deletes where history matters, hard constraints where correctness matters

`students`, `faculties`, `departments`, and `dues` all carry `deleted_at` — removing a department a graduated cohort belonged to shouldn't orphan five years of transaction history. `transactions`, `receipts`, and `audit_logs` are never deleted at all.

## 3.3 Indexing

Every foreign key used in a hot-path query has an accompanying index (`studentId`, `duesId`, `sessionId` + `status` composite on `transactions`; `actorUserId` and `action` on `audit_logs`; `eventType` and `severity+resolved` on `security_events`). See `schema.prisma` `@@index` declarations for the exhaustive list — duplicating it here would just be a second place for it to go stale.

## 3.4 Migrations

Generated via `npx prisma migrate dev` against a real database connection (not run in this build environment — see root `PROGRESS.md`). The one deliberately-manual migration is `database/post_migration/immutable_audit_log.sql`, run once after the first Prisma migration.
