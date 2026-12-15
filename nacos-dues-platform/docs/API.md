# API Reference

Base URL: `{API_URL}/api`. All authenticated routes read the session from an `httpOnly` cookie (`access_token`) — never a bearer header. All request bodies are JSON and validated with Zod; unknown fields are silently stripped, not rejected.

Standard error shape:
```json
{ "error": { "code": "SOME_CODE", "message": "Human-readable, safe to display.", "requestId": "..." } }
```

## Auth — `/api/auth`

| Method & Path | Auth | Notes |
|---|---|---|
| `POST /register` | Public | Rate-limited. Fallback for a student who is not on an imported list. Imported students already have accounts and should sign in with their matric number and default password. |
| `POST /login` | Public | Rate-limited. Students send `{ matricNumber, password }`; admins send `{ email, password }`. An imported student with no account is provisioned on first login using `DEFAULT_STUDENT_PASSWORD`. Returns `{ mfaRequired: true, userId }` if MFA is enabled, otherwise sets session cookies. |
| `POST /mfa/verify` | Public (requires `userId` from the login step) | Completes login after an MFA challenge. |
| `POST /refresh` | Cookie (`refresh_token`) | Rotates the refresh token; reused tokens revoke all sessions for the user. |
| `POST /logout` | Cookie | Revokes the current refresh token. |
| `GET /me` | Session | Current user + roles + permissions. |
| `POST /forgot-password` / `POST /reset-password` | Public | Always returns a generic success message regardless of whether the email exists. |
| `POST /mfa/enroll/start` / `POST /mfa/enroll/confirm` | Session | TOTP enrollment; not active until confirmed with a valid code. |

## Students — `/api/students`

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /me` / `GET /me/dashboard` / `GET /me/history` | Student | Scoped to `req.user.studentId` — never accepts a student ID from the client. |
| `GET /` | `students:view` | Search/filter/paginate, narrowed to the admin's faculty/department scope. |
| `GET /graduates` | `graduates:view` | Graduated students, with extension status, narrowed to the admin's scope. |
| `POST /:id/extension` | `graduates:manage` + step-up | Grants a graduate a spill-over session so they can keep paying dues. |
| `DELETE /:id/extension` | `graduates:manage` | Revokes an extension. |
| `POST /import/validate` | `students:import` | Dry-run — returns a row-level error report, writes nothing. |
| `POST /import/commit` | `students:import` + step-up password | Only succeeds if validation is clean. Creates a login account for every imported student, linked to their matric number, with the configured default password. |

## Dues — `/api/dues`

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /` | `dues:view` | Scoped to the admin's faculty/department; students resolve their own dues through `/students/me/dashboard`. |
| `GET /sessions`, `GET /faculties` | Session | Reference data needed by admin screens and registration. |
| `POST /` | `dues:manage` | Server trusts nothing about amount except what's in the request — this endpoint is the *only* place a dues amount is set. Scoped admins may only target their own department/faculty. |
| `PATCH /:id/amount` | `dues:manage` + step-up | Requires a written reason; fully audited with before/after values. |
| `PATCH /:id/contact` | `dues:manage` | Sets the treasurer/financial secretary role, name, and WhatsApp number students are told to send offline evidence to. Scoped admins can only edit their own dues. |
| `POST /sessions` / `POST /sessions/:id/set-current` | `sessions:manage` | Only one session can be current; setting a new one unsets the rest atomically. |

## Payments — `/api/payments`

| Method & Path | Auth | Notes |
|---|---|---|
| `POST /initialize` | Student, rate-limited (6/min) | **No amount, dues ID, or student ID in the body.** Everything is server-resolved. Returns a Paystack `authorization_url`. |
| `GET /verify/:reference` | Student | The polling endpoint the "Verifying your payment…" screen calls. Re-verifies against Paystack directly. |
| `GET /admin/transactions` | `transactions:view` | Search/filter/paginate. |
| `GET /admin/transactions/:id` | `transactions:view` | Full detail including the payment event timeline. |
| `POST /admin/transactions/:id/correct` | `transactions:correct` + step-up | Requires `newStatus` + `reason` (10+ chars); goes through the same state-machine legality check as every other write. |

## Webhooks — `/api/webhooks`

| Method & Path | Auth | Notes |
|---|---|---|
| `POST /paystack` | Signature-verified, not session-authenticated | This is the URL to configure in the Paystack dashboard. Always responds 200 once the signature is valid, even if internal processing hits an unexpected error, so Paystack doesn't hammer retries for a problem on NACOS's side — see `webhook.controller.ts` for the reasoning. |

## Receipts & Verification

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /api/receipts` / `GET /api/receipts/:id` | Student | Own receipts only. |
| `GET /api/receipts/admin/pending` | `receipts:issue` | Successful payments in scope that still have no receipt. |
| `GET /api/receipts/admin/issued` | `receipts:view` | Receipt register, scoped to the admin's body. |
| `POST /api/receipts/admin/issue` | `receipts:issue` + step-up | Manual issuance. `receiptYear` is the backdating control; a future year is rejected. Only SUPER_ADMIN and admins directly granted `receipts:issue` can call it. |
| `GET /api/verify/receipt/:receiptNumber` | **Public**, rate-limited (15/min) | Masked info only — no email, phone, or internal IDs. |

## Offline Payments — `/api/offline-payments`

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /options` | Student | Sessions and dues the student can open an offline ticket for, with already-paid/pending flags and the treasurer/financial-secretary contact for each dues. |
| `POST /` | Student | Body: `{ sessionId, duesId, notes? }`. Opens a PENDING ticket from the authenticated student's matric number; the server copies the amount from the selected dues. No amount or matric number is accepted from the client. Returns the ticket and the WhatsApp contact. |
| `GET /me` | Student | Own tickets, their screening status, and the contact to send evidence to. |
| `GET /admin` | `offline-payments:view` | Screening queue, scoped to the admin's faculty/department. |
| `POST /admin/:id/review` | `offline-payments:review` + step-up | `APPROVE` creates a real `SUCCESS` transaction with provider `OFFLINE`; the receipt is then issued separately by a `receipts:issue` admin. |

## Admin — `/api/admin`

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /stats`, `/stats/payments-over-time`, `/stats/department-breakdown`, `/stats/channel-breakdown` | `transactions:view` | Powers the admin dashboard charts; all figures are narrowed to the admin's scope. |
| `GET /statement` | `statements:view` | Per-body statement of account (expected vs collected, online vs offline). |
| `GET /admins`, `POST /admins`, `PATCH /admins/:id/role`, `PATCH /admins/:id/scope`, `PUT /admins/:id/permissions`, `POST /admins/:id/suspend` | `SUPER_ADMIN` role | Creating an admin, changing a role/scope, or granting `receipts:issue` requires step-up. |
| `POST /reconciliation/run` | `transactions:reconcile` | Body: `{ from, to }` ISO dates. Auto-fixes status drift where local lags Paystack; reports everything else. |
| `GET /audit-logs` | `audit:view` | Read-only by design — there is no update/delete endpoint for this resource, matching the DB-level immutability. |
| `GET /security-events`, `POST /security-events/:id/resolve` | `security:view` | |

## Reports — `/api/reports`

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /collection` | `reports:view` | Time-bucketed collection totals. |
| `GET /paid-unpaid` | `reports:view` | Every active student with PAID/UNPAID status for a session. |
| `GET /export/csv`, `GET /export/xlsx` | `reports:export` | Streams a file download; capped at 50,000 rows per export (narrow the date range for more). |

## Step-Up Authentication

Routes marked "+ step-up" above require the request body to include `confirmPassword` — the caller's *current* password, re-entered, even though their session is already valid. See `docs/05-security-specification.md` §5.4.
