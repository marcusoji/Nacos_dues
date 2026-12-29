# API Integration Checklist

Use `[Backend]`, `[Frontend]`, and `[Shared]` to show ownership. A checkbox is complete only when its acceptance criteria are met and recorded by both engineers where marked shared.

## Backend contract agreement

- [ ] [Shared] Publish API base URLs by environment; confirm versioning and CORS origins/methods/headers.
- [ ] [Shared] Agree endpoint paths and HTTP methods for each operation before adding `ApiEndpoint` definitions. **Accept:** no guessed route is used as a production contract.
- [ ] [Backend] Document request/response DTOs, validation errors, unsuccessful responses, status codes and empty-list behavior. **Accept:** frontend can map every success and failure state without parsing undocumented strings.
- [ ] [Shared] Agree money representation, currency, precision, status vocabulary, date/timezone format and pagination/search conventions.
- [ ] [Shared] Decide which API responses are public and which require student/admin identity and permissions.
- [ ] [Frontend] Configure `VITE_API_BASE_URL` in local/deploy environment without placing credentials in Vite variables.

## Authentication and authorization

- [ ] [Shared] Agree student/admin login input and response/session contract; confirm whether login operations differ.
- [ ] [Backend] Implement server-side role and permission checks for student/admin resources and mutations.
- [ ] [Shared] Decide cookie vs token transport, persistence, expiry, refresh, CSRF, logout invalidation and concurrent session behavior.
- [ ] [Backend] Define registration eligibility, required fields, password rules, account activation and password recovery/reset lifecycle.
- [ ] [Shared] Decide whether Google OAuth is supported, and who owns provider configuration/callbacks.
- [ ] [Frontend] Add auth provider/session handling only after agreed contract; keep routes inspectable until then.
- [ ] [Shared] **Accept:** direct student/admin route requests are authorized server-side after integration; client navigation alone cannot grant access.

## Core student data

- [ ] [Backend] Define authoritative student identity key and matric normalization/uniqueness rules.
- [ ] [Backend] Provide agreed student profile/dashboard fields and ownership rules; never include credential secrets in profile responses.
- [ ] [Backend] Define profile edit permissions and whether changes need approval.
- [ ] [Backend] Define department/faculty/level/session catalogs and stable identifiers.
- [ ] [Frontend] Map agreed DTOs to existing student/profile/dashboard view models; remove legacy display-only password property from profile mapping.
- [ ] [Frontend] Add loading, empty, error, and successful profile/dashboard rendering using `useApiResource` or an agreed pattern.
- [ ] [Shared] **Accept:** displayed identity and catalog choices are backend sourced and no fixture fallback appears.

## Dues and sessions

- [ ] [Backend] Define session current-state rules and due lifecycle, amount/currency, eligibility, and effective dates.
- [ ] [Backend] Define authorized create/update/current-session operations and conflict responses.
- [ ] [Frontend] Configure `duesService` endpoint definitions and map results to the student/admin views.
- [ ] [Frontend] Show successful mutation state only after server confirmation; preserve validation/conflict details.
- [ ] [Shared] **Accept:** student obligations and admin configuration show consistent session/due state.

## Payments and receipts

- [ ] [Shared] Choose provider flow and agree initiation request/response, redirect handling, callback/webhook ownership, and verification responsibility.
- [ ] [Backend] Verify provider outcomes server-side; implement unique references, idempotency, duplicate prevention, and pending/success/failure/reversal/refund rules.
- [ ] [Backend] Define payment status/history queries, currency/precision, timestamps and reconciliation source.
- [ ] [Backend] Define receipt issuance after confirmed payment, receipt identifiers, ownership and public verification response/privacy.
- [ ] [Frontend] Connect `paymentService` only after these contracts are published; never set success from a browser redirect alone.
- [ ] [Frontend] Render payment/receipt pending, confirmed, invalid, unavailable and error states from backend responses.
- [ ] [Frontend] Render real receipt data in `ReceiptPrint`; verify browser print styling and decide whether a downloadable file is required.
- [ ] [Shared] **Accept:** no receipt or paid status is shown without authoritative server/provider confirmation.

## Bank payment tickets

- [ ] [Shared] Decide required ticket fields, status lifecycle, evidence/attachment requirements, duplicate rules and student ownership.
- [ ] [Backend] Define admin review permissions, decision payload/reason, conflict handling and audit behavior.
- [ ] [Backend] Implement list/submit/review operations and evidence storage only if agreed.
- [ ] [Frontend] Restore active ticket form and admin review controls after contracts are available; add upload support only if specified.
- [ ] [Shared] **Accept:** ticket creation/review confirmation appears only after backend success and list state refreshes from backend.

## Admin operations

- [ ] [Backend] Define student, transaction and administrator search/filter/pagination contracts and authorization.
- [ ] [Backend] Decide admin invitation/creation, role update and deactivation lifecycle.
- [ ] [Shared] Decide whether profile edit requests and 2FA setup are in scope; define operations/provider if retained.
- [ ] [Backend] Define reconciliation source, date-range rules and output; make admin mutations auditable.
- [ ] [Frontend] Configure admin services and activate disabled actions with loading, success, error and conflict states.
- [ ] [Shared] **Accept:** list filters operate against real data and privileged actions are authorized server-side.

## Reports and audit logs

- [ ] [Backend] Agree definitions/calculations for totals, online/offline payments, department breakdowns and outstanding amounts.
- [ ] [Backend] Specify report filters, pagination, generation/export and download format if required.
- [ ] [Backend] Define audit/security event fields, source, retention, immutable guarantees, access and resolution behavior.
- [ ] [Frontend] Map agreed report/audit DTOs and remove unavailable states only when data is supplied.
- [ ] [Shared] **Accept:** all totals can be reconciled to authoritative transactions; audit/security views do not claim frontend-only events are server logs.

## CSV import

- [ ] [Shared] Confirm whether expected headers remain `matricNumber, fullName, departmentCode, facultyCode, level, email` and define exact casing/encoding/delimiter.
- [ ] [Backend] Agree file size/row limits, validation, duplicate handling, partial vs atomic behavior, preview/confirmation and error/result schema.
- [ ] [Backend] Enforce admin authorization and record import activity in the audit trail.
- [ ] [Frontend] Add file selection, preview/confirmation, multipart transport if specified, progress and row-level result UI.
- [ ] [Shared] **Accept:** a test CSV produces documented imported/skipped/invalid counts and actionable row errors without silent partial loss.

## Frontend integration

- [ ] [Frontend] Add backend endpoint maps to `createServices`; do not add guessed defaults to service modules.
- [ ] [Frontend] Define concrete API DTO types from the agreed contract, separate from current UI presentation types where they differ.
- [ ] [Frontend] Handle `ApiNotConfiguredError`, HTTP/network/validation errors and aborts consistently.
- [ ] [Frontend] Keep resource loaders stable and use cancellation/refresh behavior for read views.
- [ ] [Frontend] Implement `credentials` handling only if cookie sessions are agreed; keep credentials out of Vite config.
- [ ] [Frontend] Add `FormData`/blob support only when file upload/download contracts require it.
- [ ] [Shared] **Accept:** each connected feature has no mock fallback and displays explicit idle/loading/empty/error/success state.

## Testing and production readiness

- [ ] [Backend] Verify auth/authorization, payment verification, idempotency, validation, import, and audit behavior with integration tests.
- [ ] [Frontend] Add tests for service error mapping and feature state transitions once contracts exist.
- [ ] [Shared] Verify CORS, environment URL, secure transport, cookie/CSRF behavior if applicable, and no secret exposure in built assets.
- [ ] [Shared] Verify direct nested route refresh and role authorization in deployed integration environment.
- [ ] [Shared] Verify payment/receipt amounts, status transitions, timezones, print output and public verification privacy.
- [ ] [Shared] Run `npm run typecheck` and `npm run build`; record the tested backend environment and contract revision.

