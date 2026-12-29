# Backend Engineer Handover

## A. Project overview

NACOS Dues is a React frontend for Delta State University NACOS dues and payment administration. Its intended users are students and NACOS administrators. Student routes cover account access, dashboard, profile, bank payment tickets, receipts, and public receipt verification. Admin routes cover dashboard, student and transaction views, bank payments, dues/sessions, reconciliation, reports, audit/security, administrators/settings, and import.

The app uses React 18, TypeScript, Vite, and React Router. `src/App.tsx` declares direct routes; route components are lazy loaded in groups. Student and admin layouts are separate. There is no route guard, auth provider, backend request from a page, or real payment flow. This is intentional: the routes remain inspectable during frontend development. Read [API_ARCHITECTURE.md](./API_ARCHITECTURE.md) for the client and service design; this handover maps that architecture to the actual UI.

The API client and service factories are integration scaffolding only. No endpoint paths or request/response contracts are configured, and page components do not call the services. Current student/admin data views therefore show unavailable states. The former `src/mock/` modules now only re-export UI types.

## B. Feature requirements

“Existing need” below describes fields/actions visible in the current UI. “Backend work” and outcome behavior describe what an integration must support; they are not implemented endpoint contracts.

| Feature and current UI | Existing information / action | Backend processing needed | Suggested UI outcomes after integration | Current limitation |
|---|---|---|---|---|
| Student login — `StudentLoginPage.tsx` | Required matric number and password; optional Google sign-in button. | Authenticate the student, establish the agreed session, distinguish rejected credentials and operational failures. Google sign-in only if confirmed. | On success, establish session and navigate to student dashboard; show safe validation/auth/network errors without exposing credential details. | Submit currently displays “unavailable”; Google button also reports unavailable. No authentication occurs. |
| Admin login — `AuthPagesRoute.tsx` | Required email and password. | Authenticate administrator and determine server-authorized role/permissions. | On success, establish session and navigate to admin area; reject unauthorized credentials/roles and handle service errors. | Submit reports unavailable; the “restricted” page is not secured by a backend. |
| Account registration — `CreateAccountPage` | Required full name, matric number, department, level, email, password and confirmation; optional phone. Department and level options are hardcoded in the component. | Validate registration eligibility and credentials; decide whether catalog values should be loaded from `studentService`. | Show field-level/eligibility errors; navigate only after confirmed account creation/session policy. | Submit and Google option report unavailable. Browser `required` and email input validation exist; there is no password-match check or authoritative catalog source. |
| Password recovery — `ForgotPasswordPage` | Required email; `role=admin` query selects the return-login link. | Request recovery and support the eventual reset flow, delivery, token expiry and anti-enumeration behavior. | Show a neutral request result and actionable invalid/expired-token state when a reset flow is specified. | Submit reports unavailable; no reset-token route/form exists. |
| Student profile — `EditProfilePage` | UI fields: full name, matric, department, level, email, optional phone, password. | Retrieve current student profile and authorize/update allowed fields. Confirm whether profile edits require review. Credential changes should be a separate operation if that is the agreed design. | Show loaded values; keep edits local until server confirmation; report validation/authorization failures and refresh saved data. | Inputs and save/revert controls are disabled. `StudentProfile` still has a legacy `password` property; it must not imply that credentials belong in a profile response. |
| Student dashboard — `StudentDashboardPage` | Sections for active dues and payment history; mobile links to dashboard/bank payments. Earlier presentation contracts describe due status, history status/action, greeting and receipt data. | Retrieve identity summary, current obligations, statuses and history for the authenticated student. | Show loading/empty/error states separately; display amounts/statuses only from authoritative responses. | Current page only reports dashboard, dues and history unavailable. No payment/receipt action is active. |
| Dues and sessions — admin resource page | Session and due management navigation; intended fields include session label/current flag and due name/amount/active. | Read configured sessions/dues; support authorized session and due changes. | Confirm changes only after backend response; display conflicts/validation errors. | Service factory has list/create/update operation slots; page action is disabled and no form exists. Amount rules/effective dates are undecided. |
| Online payments — dashboard/service boundary | UI describes paying dues and the former receipt/dashboard contract has amount, due, method, reference and status. There is no active checkout UI currently. | Create a payable obligation, initiate provider checkout, persist transaction, and confirm provider result server-side. | Only show success after backend/provider confirmation; represent pending, failed, reversed/refunded states when contract defines them. | No payment initiation form, provider SDK or payment request is connected. Public copy is being held at “requires backend integration.” |
| Payment history and transactions | Student history section; admin transaction cards are intended to show student, amount, status, matric, date, method, reference. Search/filter controls are disabled. | List records under the correct student/admin scope; define pagination/search/filter and authoritative amount/status/reference. | Empty list differs from load/error; display server-owned status and transaction details. | No records or search results are loaded. Existing UI types are presentation contracts, not final API schemas. |
| Receipt retrieval/printing — `StudentReceiptPage`, `ReceiptPrint` | Receipt presentation contract contains state, amount, reference, due, student, matric, department, faculty, method, date/time and signatures. Browser print is available on the current unavailable page. | Retrieve a receipt tied to a confirmed transaction and enforce ownership/privacy. Decide whether downloads are required. | Render the existing receipt design only with validated data; distinguish loading/not found/unavailable; print/download only a real receipt. | `ReceiptPrint` is retained but is not currently rendered by the receipt page. The page says receipt data is unavailable and its Print button prints that page, not a receipt. |
| Public receipt verification | Receipt code input and verification route. Landing-page form navigates with code in a query string. | Verify a public identifier server-side and return a privacy-limited result. | Clearly distinguish valid, pending, invalid, revoked, and service-unavailable results according to agreed states. | Verification form only reports unavailable after submit; it never checks code. The verification page does not read the query code passed by the landing form. |
| Bank payment tickets | Form labels: full name, matric number, dues, session and optional notes; ticket list section. | Submit ticket and list tickets in student scope. Decide if evidence upload is needed; current form has no file field. | Show confirmation only after acceptance; show ticket status from server and validation/retry errors. | Inputs and create button are disabled; ticket list is unavailable. No ticket submission occurs. |
| Admin bank payment review | Search, status selector, ticket list/review area. Prior UI had approve/reject/view receipt actions. | List tickets, retrieve review details/evidence if defined, authorize decisions, audit transitions. | Show server-confirmed new status and errors; prevent duplicate/conflicting reviews. | Search/status are disabled and list is unavailable. No approval/rejection buttons are currently rendered. |
| Student management | Students route and table headers Name, Matric Number, Department, Level, Status; search/filter/import navigation. | Admin-authorized list, filtering/search/pagination and catalog-consistent display. | Render empty/loading/error states and server results; preserve access checks. | Search/filter disabled; no actual student data. |
| Administrator management and settings | Administrators route, add-admin action label, settings/profile-request table headers and 2FA action label. | Admin list/invitation/role operations if approved; profile change requests if retained; 2FA setup only with agreed provider and flow. | Show role and operation result from server; audit privileged actions. | Actions are disabled. Current `adminService` covers administrator list/create/update but has no profile-request or 2FA operation. Those are undecided/gaps. |
| Reports and reconciliation | Report page shows session selector, payment summary/student information/student list sections. Reconciliation route is present. | Query/report aggregates, generate/export if required, reconcile provider/bank data for an agreed range. | Show selected scope, empty/error/result states; distinguish report generation completion from page display. | Report controls/data are unavailable; no export/download interaction exists. Reconciliation action is disabled. |
| Audit logs and security | Audit and security routes; intended audit columns time/admin/action/target/result and security columns time/event/user/IP/status. | Server-side append-only/audit records and security event source; access-controlled query and resolution if supported. | Show immutable records and explicit no-results/error state; do not claim a frontend event is an audit record. | No logs/security monitoring are connected; displayed sections are unavailable. |
| CSV student import | Admin import route text states expected columns: `matricNumber, fullName, departmentCode, facultyCode, level, email`. | Define upload acceptance, preview/confirmation, validation, duplicates, partial success, transaction limits and result reporting. | Preview before commit if agreed; return row-level errors and counts; make retry/idempotency behavior clear. | Current import page has explanatory text and a disabled “Choose CSV File” action, but no file input, preview, parser or upload. Column names are the only present expectation, not a full import contract. |

## C. API requirements and proposed endpoint mapping

**All paths, methods, payload details, and response descriptions in this table are proposals for discussion only. None are configured or known to exist.** The service factories accept backend-supplied `{ path, method }` definitions and generic bodies/responses, so the backend team can choose different conventions. Use “undecided” where the current UI does not establish a contract.

| Feature | Required operation | Suggested method (proposal) | Proposed path (proposal) | Request information visible/needed | Expected response information needed | Auth / priority |
|---|---|---:|---|---|---|---|
| Student auth | Login | POST | `/api/v1/auth/students/login` | Matric number and password; exact names/format undecided. | Session result, student identity/role or equivalent; transport undecided. | Public request; establish student identity. P0 |
| Admin auth | Login | POST | `/api/v1/auth/admins/login` | Email and password. | Authorized admin/session result and role; exact contract undecided. | Public request; server validates admin role. P0 |
| Registration | Create student account | POST | `/api/v1/students/registration` | Form fields listed in section B, including password confirmation handling; eligibility rules undecided. | Created account and next-step/session state; undecided. | Public request with server eligibility validation. P1 |
| Recovery | Request password recovery | POST | `/api/v1/auth/password-recovery` | Email and role context (whether role is sent is undecided). | Neutral acknowledgement and recovery state; undecided. | Public, rate limited by backend policy. P1 |
| Auth | Logout | POST (proposal) | `/api/v1/auth/logout` | Session context according to agreed session transport; body undecided. | Session invalidation acknowledgement; exact semantics undecided. | Authenticated. P0 |
| Student | Get current profile/summary | GET | `/api/v1/students/me` | No form body; identity from agreed session. | Profile, dashboard summary or separate operations; exact response undecided. | Student. P1 |
| Profile | Update profile | PATCH | `/api/v1/students/me` | Allowed changed fields; credential changes excluded unless specifically agreed. | Updated profile or review-request result; policy undecided. | Student; field permissions undecided. P2 |
| Catalog | List departments/faculties | GET | `/api/v1/catalog/departments`, `/api/v1/catalog/faculties` | Filters/session scope undecided. | IDs/codes and display names; structure undecided. | Public for registration or student/admin; decide. P1 |
| Dues | List active dues/obligations | GET | `/api/v1/dues` | Student/session scope and filters undecided. | Due labels, amount/currency, status/deadlines; schema undecided. | Student/admin scope. P1 |
| Sessions | List/update academic sessions | GET / PATCH (proposal) | `/api/v1/academic-sessions` | List query or selected session/update fields; exact payload undecided. | Session records/current selection; rules undecided. | Admin for changes; read scope undecided. P2 |
| Payments | Initiate online payment | POST | `/api/v1/payments` | Due/obligation identifier and provider-required intent fields; exact payload undecided. | Provider checkout/redirect information and pending transaction reference; undecided. | Student, server validates amount/ownership. P1 |
| Payments | Get status/history/verify | GET / POST (proposal) | `/api/v1/payments/{reference}`, `/api/v1/payments`, `/api/v1/payments/verification` | Reference/query scope; distinction between status lookup and verification undecided. | Authoritative status, amount/currency, method, timestamp, reference; states undecided. | Student ownership or admin. P1 |
| Receipts | Retrieve receipt | GET | `/api/v1/receipts/{reference}` | Receipt/transaction identifier; ownership rules undecided. | Existing receipt presentation fields; server schema/privacy undecided. | Student owner/admin. P1 |
| Public verify | Verify receipt code | POST (proposal) | `/api/v1/receipts/verification` | User-entered code. | Privacy-safe valid/pending/invalid/revoked result; exact fields undecided. | Public, abuse controls and data minimization needed. P1 |
| Bank tickets | Submit/list/review | POST / GET / PATCH (proposal) | `/api/v1/bank-payment-tickets` | Student form fields; evidence upload undecided. Review payload/status rules undecided. | Ticket identity/status and review result; schema undecided. | Student submit/list; admin review. P1 |
| Admin records | Students/transactions/admins | GET / POST / PATCH (proposal) | `/api/v1/admin/students`, `/api/v1/admin/transactions`, `/api/v1/admin/administrators` | Search/filter/page fields and admin create/update payloads undecided. | Rows, totals, paging and action result undecided. | Admin roles/permissions to be agreed. P1 |
| Reports | Overview/report/reconciliation | GET / POST (proposal) | `/api/v1/admin/reports`, `/api/v1/admin/reconciliation` | Session/date range/report type as UI suggests; exact filters undecided. | Aggregates, row data and export format if supported; calculations undecided. | Admin. P2 |
| Audit/security | List logs/events and resolve event | GET / PATCH (proposal) | `/api/v1/admin/audit-logs`, `/api/v1/admin/security-events` | Filters/pagination; resolution reason if applicable undecided. | Audit/security rows and resolution state; source/retention undecided. | Admin permission; sensitive fields protected. P2 |
| Import | Import students | POST (proposal) | `/api/v1/admin/students/import` | CSV/file transport and exact six-column contract listed in section G; row limits undecided. | Preview/result counts and row errors; contract undecided. | Admin. P2 |

The `{reference}` notation and grouped path examples above are proposals, not current route definitions. Confirm method, paths, versioning, identifiers, and authorization with the backend owner before wiring `createServices`.

## D. Data requirements

These are UI information needs, not a database schema.

| Data area | Directly required by current UI/types | Potentially useful, confirm first | Backend-owned/authoritative decisions |
|---|---|---|---|
| Students | Full name, matric number, department, level, email, optional phone; student list also status. Dashboard needs identity plus dues/history sections. | Student ID, faculty, cohort/session, eligibility flags. | Unique identity key, matric normalization, source of truth, allowed profile edits, personal-data access. Never return password. |
| Administrators | Email/name display, role, status, last-active display; admin table intended to show name/email/role/status. | Admin ID, permissions, invitation state. | Role/permission model, status lifecycle, last-active meaning and privacy. |
| Faculties/departments | Department options are currently static names; receipt display includes faculty and department; import text names department/faculty codes. | Stable IDs/codes, faculty association, active status. | Authoritative catalog, code/name format, whether lists are public or session-specific. |
| Academic sessions/levels | Session label/current flag in admin data contract; registration shows 100/200/300/400 Level and Extension Student. | Start/end dates, registration window. | Canonical session value, exactly-one-current rules, valid levels and extension-student treatment. |
| Dues/obligations | Due label/name, amount display, session, active flag and student status/action areas. | Due dates, eligibility, installment/waiver policy. | Currency, units, precision, status transitions, amount source and who may change it. |
| Transactions | Student name/matric, amount, status, date, method, reference; report aggregate needs expected/collected/outstanding. | Provider transaction ID, fee/tax, reversal metadata. | Currency precision, authoritative status, reference uniqueness, timestamps/time zones, idempotency and reconciliation rules. |
| Receipts | State, amount, reference, due, student/matric, department/faculty, method, date/time, signature labels. | Download format, QR payload, signer display. | Receipt issuance only after confirmed payment, stable identifier, ownership, public verification detail/privacy, revocation policy. |
| Bank tickets | Student name/matric, due, session, notes; ticket list contract has amount/status/id/date/receipt flag. | Evidence or attachment, reviewer, decision reason. | Whether evidence is required, transfer matching process, status transitions and duplicate prevention. Current form has no attachment control. |
| Reports | Session, expected/total/online/offline payments, department aggregate and student rows are represented in UI contracts. | Export/download formats, date range. | Definitions and calculation rules; current frontend contracts do not establish reliable aggregates. |
| Audit/security | Audit time/admin/action/target/result; security time/event/user/IP/status. | Correlation IDs, severity, resolution details. | Server-side source, append-only guarantees, retention, timezone, IP treatment, access and resolution permissions. |

`src/types/*` models current presentation needs. It does not define final API or database shapes. Several list/metric types use strings and tuple rows; map agreed API DTOs into clearer view models if appropriate rather than copying fixture-era shapes as the backend schema.

## E. Authentication and authorization

- The student login form collects matric number/password; admin login collects email/password. Registration and password recovery are present but currently unavailable. Google sign-in buttons exist but do not start OAuth.
- Intended protected areas are all `/student/*` routes and all `/admin/*` routes, with separate student/admin role checks. Public routes include `/`, `/log-in`, `/admin-login`, `/create-account`, `/forgot-password`, and `/receipt-verification`.
- `src/App.tsx` currently has no guards. Keep that behavior during development; add guards only after identity, session, and role contracts exist.
- Agree whether student/admin login share a session, how account roles are represented, how registration creates/activates identity, and how recovery tokens are validated.
- Session persistence/expiry, refresh, concurrent sessions, CSRF protections, and logout invalidation are undecided. The API client can set headers, but currently has no `credentials` option for cookie sessions. If cookies are chosen, client support and CORS/CSRF behavior must be added deliberately; if tokens are chosen, specify secure in-memory/persistence policy. Do not put secrets in Vite variables.
- The existing UI does not define login lockout, MFA, password policy, account verification, or Google OAuth ownership. Decide these before claiming them in product copy.

## F. Payment and receipt lifecycle

Expected future lifecycle (agreement required at each boundary):

1. Backend returns the student's payable dues and authoritative amount/session.
2. Student requests payment initiation for an identified obligation. Server validates ownership, amount, currency and eligibility and creates an idempotent pending transaction.
3. Server returns provider checkout instructions/reference. Provider credentials remain server-side.
4. Provider webhook/callback or server-side verification confirms the result. A browser redirect alone must not mark a payment successful.
5. Backend records the final transaction state and prevents duplicate charges/receipts for retries. Define pending, successful, failed, reversed/refunded and reconciliation outcomes.
6. Backend exposes payment history and issues a receipt only under the agreed confirmed state. Receipt values and verification result come from backend data.
7. Student can print the real receipt; public verification accepts a code and returns only agreed privacy-safe information.

Reference uniqueness scope, idempotency key source, webhook signature verification, provider reconciliation, retry policy, currency precision, terminal states, refund/reversal handling, receipt numbering, and public privacy are all backend decisions. Bank transfer tickets are a separate manual review flow: student submission, admin list/detail, fund confirmation outside the browser as defined by NACOS, authorized decision, and auditable resulting status. Current ticket UI has no evidence upload input, so do not assume file upload until agreed.

## G. CSV import requirements

**Existing frontend text:** the import page states these columns: `matricNumber`, `fullName`, `departmentCode`, `facultyCode`, `level`, `email`.

**Not currently implemented:** the page has no file input, CSV parsing, preview, confirmation, upload, or result display. The current action is disabled. `adminService.importStudents` is only an unconfigured service slot; `ApiClient` currently serializes request bodies as JSON and does not implement multipart/file upload or downloads.

Before implementing, agree file encoding/delimiter/header casing, required/optional columns, max file/row size, code validation, duplicate identity rules, update-vs-skip behavior, partial vs atomic import, preview/confirmation, row-numbered errors, result counts, authorization, and audit trail. These are proposed requirements, not existing frontend behavior.

## H. Integration requirements

- **Base URL:** `VITE_API_BASE_URL` in `.env.local`, documented by `.env.example`. It is public configuration only. App starts without it; calls return `ApiNotConfiguredError`.
- **CORS:** backend must allow the deployed frontend origins and agreed methods/headers. If cookie credentials are selected, configure credentialed CORS and CSRF protections consistently; current client has no `credentials` option.
- **Errors:** client handles non-2xx status, network failures, malformed JSON, aborts, and an optional backend-specific unsuccessful-2xx predicate. Agree error body format and validation-field representation; no envelope is assumed.
- **Dates:** agree ISO format, timezone/UTC rules, date-only fields vs timestamps, and display localization. Current UI fixtures previously used formatted dates but do not establish an API format.
- **Money:** agree numeric units (major/minor), currency code, decimal precision, rounding, and formatting. Existing presentation types use strings; do not send display strings as authoritative payment values.
- **Search/pagination:** current student/transaction/bank search and filters are disabled. Agree query syntax, page/cursor model, sort keys, totals, limits and empty-list responses before connecting.
- **Uploads/downloads:** CSV file upload is absent; client supports JSON bodies only. Receipt/report downloads are not implemented (receipt browser print is available). Agree multipart/blob requirements before adding client capabilities.
- **Security/auditability:** server validates permissions and all payment amounts/status transitions. Audit sensitive admin operations server-side. Do not trust route visibility, client-supplied role, receipt code, or provider redirect as proof.

## I. Outstanding decisions

Priority order:

- [ ] **P0 — Auth/session:** credential formats; role model; cookie/token mechanism; expiry/refresh/logout; CSRF; route authorization and error behavior.
- [ ] **P0 — API contract:** base URL by environment, versioning, endpoint paths/methods, success/error body, validation error format, CORS, and cancellation/retry conventions.
- [ ] **P0 — Payments:** provider/checkout flow, server confirmation/webhook, idempotency and duplicate prevention, canonical status lifecycle, currency precision and reversal/refund rules.
- [ ] **P1 — Receipt:** receipt creation trigger, fields, identifier uniqueness, public verify states, privacy, ownership, print/download scope.
- [ ] **P1 — Student catalog/profile:** identity key, eligibility, authoritative department/faculty/level/session catalogs, editable fields, profile approval and credential update process.
- [ ] **P1 — Bank tickets:** required input/evidence, review rules, reviewer permissions, statuses and audit reason.
- [ ] **P2 — Admin operations:** admin invitation/role policy, profile edit requests, 2FA provider/operation, reconciliation source, security-event resolution and audit retention.
- [ ] **P2 — Reports/import:** report formulas, filters/export format; CSV validation, duplicate and partial-failure behavior, limits, preview and results.
- [ ] **P2 — Shared formats:** amount/date/status types, pagination/filtering, empty states and file transport/download.

## J. Suggested implementation order

1. **Agree transport and API conventions** (base URL, CORS, endpoint versioning, errors, date/money formats). This lets both teams implement compatible contracts before page wiring.
2. **Agree identity, student catalogs, and session/auth design.** Registration, profile, and protected student/admin data depend on identity and catalog authority.
3. **Implement auth and core student reads.** Verify session behavior and dashboard/profile loading/error states before mutations.
4. **Implement dues/sessions and student obligations.** Payment initiation must reference authoritative amounts and active obligations.
5. **Implement payment provider initiation and server verification.** Persist idempotent transaction outcomes before exposing history or receipts.
6. **Implement receipt retrieval/public verification.** Receipts depend on confirmed transactions and privacy rules.
7. **Implement bank ticket submission/review and admin student/admin operations.** These depend on authorization and agreed audit/status behavior.
8. **Implement reports, reconciliation, security/audit, and CSV import.** These depend on stable records, transaction lifecycle, and admin permissions; imports additionally need a clear validation/result contract.
9. **Connect frontend services feature by feature**, adding concrete DTOs and UI state mapping only after each contract is agreed. Test direct route access during development, then verify authorization in an integrated environment.

