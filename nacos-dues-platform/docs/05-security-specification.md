# Document 5 — Security Specification

Baseline target: OWASP ASVS Level 2, treating this as a financial application rather than a typical CRUD app.

## 5.1 Threat Model (STRIDE)

| Threat | Vector | Mitigation | Residual Risk |
|---|---|---|---|
| **Spoofing** | Forged Paystack webhook | HMAC-SHA512 signature verification against the raw request body (`payment.service.ts verifyWebhookSignature`); invalid signatures are rejected and logged as a `CRITICAL` security event, never processed | Low — depends on `PAYSTACK_SECRET_KEY` remaining secret |
| **Spoofing** | Session hijacking via stolen JWT | Short-lived (15 min) access token; `httpOnly`/`Secure`/`SameSite` cookies; refresh rotation with reuse detection revokes all sessions on replay | Low |
| **Tampering** | Client sends a different payment amount | Amount is never accepted from the client — resolved server-side from `dues.amount_kobo`, and independently re-validated against Paystack's own response before any status write | Very low |
| **Tampering** | Admin silently edits a transaction | All status changes go through `assertValidTransition()`; manual corrections require a reason, step-up password, and are fully audited — no direct-write path exists in the codebase | Low |
| **Repudiation** | Admin denies performing an action | Immutable, DB-trigger-enforced `audit_logs` with actor, IP, timestamp, before/after values | Low |
| **Information Disclosure** | Public receipt page leaks PII | Name/matric number masked, no email/phone/internal IDs exposed (`receipt.service.ts verifyReceiptPublic`) | Low |
| **Information Disclosure** | Stack traces / SQL errors leak to client | Central `errorHandler` returns only generic messages for 5xx and unrecognized errors; full detail logged server-side only | Low |
| **Denial of Service** | Brute-force login | Per-IP rate limiting + progressive account lockout after N failed attempts, with a `BRUTE_FORCE_SUSPECTED` security event | Medium — a single-instance in-memory rate limiter is a known scaling limit, flagged in Doc 6 |
| **Denial of Service** | Receipt number enumeration | Aggressive rate limiting on the public verify endpoint; masked response either way | Medium — enumeration is slowed, not architecturally impossible; full mitigation would need CAPTCHA or a non-sequential public token, noted as a roadmap item |
| **Elevation of Privilege** | Student calls an admin API | Every admin route requires a specific `permission:code`, checked server-side on every request; students hold zero permissions and use ownership-scoped routes instead | Low |
| **Elevation of Privilege** | IDOR — student views another student's transaction | Every student-facing query is scoped by `req.user.studentId` from the verified JWT, never a client-supplied ID | Low |

## 5.2 OWASP ASVS-Aligned Controls Implemented

- **V2 Authentication:** Argon2id password hashing (OWASP-recommended parameters), account lockout with progressive delay, TOTP MFA for admin accounts, generic error messages that don't reveal whether an email is registered.
- **V3 Session Management:** httpOnly/Secure/SameSite cookies, short-lived access tokens, rotated + reuse-detected refresh tokens, explicit logout revocation.
- **V4 Access Control:** Real RBAC (§2.5 of Doc 2), deny-by-default (`requirePermission`/`requireStudent` on every non-public route), step-up re-authentication for high-impact actions (§5.4 below).
- **V5 Validation:** Every request body/query/params parsed through a Zod schema that *replaces* `req.body` with only the fields the schema defines — unknown fields (e.g. an injected `{ isAdmin: true }` or `{ status: "SUCCESS" }`) are silently dropped, which is what actually prevents mass assignment, not just a code comment promising to check for it.
- **V7 Error Handling & Logging:** centralized error handler, structured logging (`pino`) with automatic redaction of password/token/secret-shaped fields even if a field is accidentally logged wholesale.
- **V8 Data Protection:** money as integer kobo (no float rounding drift), MFA secrets encrypted at rest (AES-256-GCM), refresh tokens hashed at rest.
- **V9 Communications:** HSTS + a real Content-Security-Policy via `helmet` (`backend/src/middleware/security.ts`) — no `unsafe-inline` scripts, no wildcard origins.
- **V10 Malicious Code / SSRF:** the only outbound HTTP calls the backend makes are to `PAYSTACK_BASE_URL`, from exactly two files (`paystack.service.ts`, `admin.service.ts`'s reconciliation fetch) — there is no general-purpose "fetch this URL" capability anywhere in the API surface.
- **V13 API Security:** consistent REST conventions, rate limiting tiered by sensitivity (`middleware/rateLimiter.ts` — 6/min on payment init, 15/min on public receipt verify, 10/15min on auth), CORS allowlist rather than a wildcard.

## 5.3 Webhook Security in Detail

1. Raw request body captured via `express.json()`'s `verify` hook (not re-serialized JSON — see the extensive comment in `backend/src/app.ts` explaining why re-serializing before hashing is a real, documented footgun).
2. HMAC-SHA512 computed with `PAYSTACK_SECRET_KEY`, compared with `crypto.timingSafeEqual` (constant-time, not vulnerable to a timing side-channel), length-checked first so mismatched-length inputs don't throw.
3. Invalid signatures are logged as `CRITICAL` and the raw payload is still recorded (for forensics) but never processed.
4. Idempotency via the `webhook_events` unique constraint (Doc 3 §3.2) — Paystack's documented retry behavior (up to 72 hours) is handled correctly, not just "hopefully fine".
5. Even after signature verification, the webhook handler **re-verifies the transaction against Paystack's `GET /transaction/verify` endpoint** rather than trusting the webhook body's fields directly — this is Paystack's own documented recommendation and means a webhook payload is only ever used to *trigger* a check, never to *be* the check.

## 5.4 Step-Up Authentication

Certain actions require the caller to re-submit their current password in the request body, even with a valid session (`backend/src/middleware/stepUpAuth.ts`), gated per §27 of the brief: changing a dues amount, bulk student import, creating/role-changing an admin, and manually correcting a transaction. A failed step-up attempt is logged as a `HIGH` severity security event.

## 5.5 Secrets Management

- `PAYSTACK_SECRET_KEY`, JWT secrets, and the MFA encryption key are read exclusively from environment variables, validated at boot (`src/config/env.ts` — the process refuses to start with a missing/short secret rather than silently running insecurely).
- `.env` is git-ignored in both `frontend/` and `backend/`; `.env.example` documents every required variable with no real values.
- Nothing resembling a secret appears in frontend code or the frontend bundle — the only key the frontend ever needs is `VITE_API_URL`.

## 5.6 What Is Explicitly Not Stored

Per brief §2/§28: no card PIN, OTP, banking password, OPay PIN, CVV, or full card number ever reaches NACOS's servers — Paystack Checkout collects all of that directly. Audit logs never contain passwords, API secrets, full card data, or authentication tokens (`audit.service.ts` callers are responsible for only passing safe fields, and the logger's redaction list is a second, independent backstop).

## 5.7 Security Testing Plan

See `backend/tests/unit/` for what's implemented today (state machine transition legality, webhook signature verification including tamper detection, RBAC grant correctness, reference/receipt-number generation) and root `PROGRESS.md` for the full test plan status against brief §39/40, including which categories (SQL injection, XSS, CSRF, session attacks, race-condition load testing) are architecturally mitigated but not yet covered by an automated test in this build.
