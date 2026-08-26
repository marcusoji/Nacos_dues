# Document 4 — UX/UI Specification

## 4.1 Design System

**Direction:** modern, trustworthy, academic, financial, premium — deliberately avoiding generic Bootstrap defaults, glassmorphism, and template-shop gradients (brief §50). The visual identity ties two things together honestly: NACOS is a *computing* society, and this is a *financial receipt* system.

- **Color** — `frontend/tailwind.config.js`
  - `ink` (institutional navy, `#0E1530`) — primary text, admin shell, trust anchor.
  - `accent` (`#2F6FED`) — every pay/confirm/link affordance.
  - `seal` (muted gold, `#B07F1D`) — reserved *only* for verification/receipt moments, so it keeps its meaning instead of becoming decoration.
  - `success` / `danger` / `warn` — muted, not neon; status communication, not alarm.
- **Typography** — Space Grotesk (display/headings, slightly technical character), Inter (body, dense-data-friendly at small sizes for mobile), JetBrains Mono (every reference number, matric number, and amount — a deliberate, repeated signature that also has real UX value: monospace figures are easier to scan and compare).
- **Signature motif: the "ledger row"** (`frontend/src/components/ui/LedgerRow.tsx`, `.ledger-row` in `index.css`) — a label / dotted-leader / value line lifted from paper receipts and financial statements. Used consistently across the payment summary, the receipt itself, and transaction detail views, which is what makes the app feel like one coherent product rather than a set of disconnected screens.
- **Motion** — kept minimal and purposeful: a subtle `fade-up` on state transitions, and a `check-pop` animation reserved for the one moment that deserves it — a confirmed successful payment.

## 4.2 Page Inventory

Every page below is a real, implemented route — this table doubles as a map from the brief's required screen list to the actual file.

| # | Screen (brief) | Route | File |
|---|---|---|---|
| 1 | Landing | `/` | `pages/LandingPage.tsx` |
| 2 | Login | `/login` | `pages/auth/LoginPage.tsx` |
| 3 | Student registration | `/register` | `pages/auth/RegisterPage.tsx` |
| 4 | Student verification | *(part of registration — matric claim)* | `auth.service.ts registerStudent()` |
| 5 | Forgot password | `/forgot-password` | `pages/auth/ForgotPasswordPage.tsx` |
| 6 | Student dashboard | `/dashboard` | `pages/student/DashboardPage.tsx` |
| 7 | Dues details | *(integrated into dashboard hero card)* | `pages/student/DashboardPage.tsx` |
| 8 | Payment confirmation | *(Paystack Checkout itself — by design, see Doc 2 §2.3)* | — |
| 9 | Payment processing | `/payment/callback` (verifying state) | `pages/student/PaymentCallbackPage.tsx` |
| 10 | Payment success | `/payment/callback` (success state) | same file, state-driven |
| 11 | Payment pending | `/payment/callback` (pending state) | same file, state-driven |
| 12 | Payment failed | `/payment/callback` (failed state) | same file, state-driven |
| 13 | Payment history | `/history` | `pages/student/PaymentHistoryPage.tsx` |
| 14 | Receipt | `/receipts/:id` | `pages/student/ReceiptPage.tsx` |
| 15 | Receipt verification | `/verify/receipt/:receiptNumber` | `pages/public/ReceiptVerifyPage.tsx` |
| 16 | Admin login | `/admin/login` | `pages/auth/AdminLoginPage.tsx` |
| 17 | Admin dashboard | `/admin` | `pages/admin/AdminDashboardPage.tsx` |
| 18 | Student management | `/admin/students` (+ `/import`) | `pages/admin/StudentsPage.tsx`, `StudentImportPage.tsx` |
| 19 | Dues management | `/admin/dues` | `pages/admin/DuesManagementPage.tsx` |
| 20 | Transactions | `/admin/transactions` | `pages/admin/TransactionsPage.tsx` |
| 21 | Transaction details | `/admin/transactions/:id` | `pages/admin/TransactionDetailPage.tsx` |
| 22 | Reconciliation | `/admin/reconciliation` | `pages/admin/ReconciliationPage.tsx` |
| 23 | Reports | `/admin/reports` | `pages/admin/ReportsPage.tsx` |
| 24 | Audit logs | `/admin/audit-logs` | `pages/admin/AuditLogsPage.tsx` |
| 25 | Admin management | `/admin/admins` | `pages/admin/AdminManagementPage.tsx` |
| 26 | System settings | `/admin/settings` | `pages/admin/SettingsPage.tsx` *(see §4.5 — partial)* |
| — | Security events *(added — not in original 26, but required by §26/45)* | `/admin/security` | `pages/admin/SecurityEventsPage.tsx` |
| — | MFA setup *(added)* | `/settings/mfa` | `pages/student/MfaSetupPage.tsx` |

Item 8 ("Payment confirmation") is intentionally *not* a NACOS-built screen: Paystack Checkout itself is the payment-method-selection and card/transfer/USSD entry UI. Rebuilding that surface would mean re-collecting sensitive payment details outside Paystack's PCI-compliant flow, which the brief explicitly prohibits (§2, §55). What NACOS builds instead is the payment *summary* immediately before redirecting (on the dashboard) and the *outcome* handling immediately after (the callback page).

## 4.3 Key User Journeys

**Payment (happy path):** Dashboard → see amount + "Pay Dues" → redirected to Paystack → choose channel → complete payment → redirected back → "Verifying your payment…" → poll confirms `SUCCESS` → success screen with a check-pop animation → receipt.

**Payment (bank transfer, delayed confirmation):** same, but the poll settles into a calm "still confirming" resting state after ~40 seconds of active polling rather than spinning indefinitely — with an explicit "please don't pay again" and a manual "Check Payment Status" action, per brief §16/21.

**Admin manual correction:** Transaction detail → "Manually Correct Status" → select new status + write a reason (10-char minimum, enforced) + re-enter password → submit → immediately reflected, with the correction visibly flagged on that transaction going forward (never a silent overwrite, brief §51).

## 4.4 States

Every data-bearing page implements, at minimum: **loading** (skeleton components — `components/ui/Skeleton.tsx` — not a bare spinner, so the layout doesn't jump), **empty** (`components/ui/EmptyState.tsx`, contextual icon + copy + optional action), **error** (inline, non-blocking where possible — e.g. a failed payment-init shows an error banner without discarding the dashboard underneath it), and **success**.

## 4.5 Honest Gaps

`SettingsPage.tsx` currently surfaces personal MFA management but does **not** yet provide a UI for editing `system_settings` / `payment_method_configs` directly (org name, receipt prefix, which channels are enabled) — those are fully functional on the backend and seeded with sensible defaults, but today require a direct database edit or a new small admin endpoint + form to expose in the UI. This is the single largest intentionally-deferred UI surface; see root `PROGRESS.md`.
