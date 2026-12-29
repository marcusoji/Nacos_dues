# Frontend API Architecture

## Scope

This project now has an API integration boundary, but no backend contract has been assumed. No endpoint path, request payload, response envelope, authentication mechanism, or payment-provider flow is configured. The existing frontend routes remain directly accessible for development, with no fake session and no route guards.

## API client

- `src/api/config.ts` reads `VITE_API_BASE_URL` and exposes `getApiBaseUrl()` / `hasApiBaseUrl()`.
- `src/api/client.ts` provides `ApiClient` using native `fetch`. It joins an explicitly supplied endpoint path to the configured base URL, supports default and per-request headers, JSON request bodies, JSON or text responses, query parameters, and `AbortSignal` cancellation. A caller-supplied `unsuccessfulResponseMessage` check can recognize an HTTP 2xx body the agreed backend contract marks unsuccessful without hardcoding an envelope.
- `src/api/errors.ts` defines consistent errors for unconfigured API URL, network failure, HTTP failure, and malformed JSON. HTTP errors retain the status and parsed response body where available. Abort errors are passed through so callers can treat cancellation separately.
- `apiClient` is a default client instance. It does not make a request or require configuration at application startup. Calls fail with `ApiNotConfiguredError` until a base URL is supplied.
- The client does not assume an API success envelope. `TResponse` is chosen by the caller after the backend response contract is agreed. It returns the decoded response body as-is.

## Environment configuration

Copy `.env.example` to a local Vite environment file and set:

```env
VITE_API_BASE_URL=
```

The value is the public backend base URL, not a credential. Vite variables are bundled into browser code; payment secrets, private API keys, and other secrets must remain server-side. The app can start with this value blank. Calls through the client will report that the API URL is not configured.

## Service modules

`src/services/index.ts` composes the service factories and currently exports `services` with empty endpoint maps. Each service method rejects with an `ApiError` explaining that its API contract is not configured until the matching operation is supplied.

| Module | Current operation responsibilities |
| --- | --- |
| `authService.ts` | Student/admin login, registration, password recovery, logout |
| `studentService.ts` | Current student, profile read/update, department and faculty lists |
| `paymentService.ts` | Payment initiation/status/history/verification, bank tickets, receipt retrieval/verification |
| `adminService.ts` | Student and transaction records, bank payment review, administrator management, reconciliation, student import |
| `reportService.ts` | Dashboard overview, report retrieval and generation |
| `duesService.ts` | Academic sessions and dues read/update/create operations |
| `auditService.ts` | Audit log/security event reads and security event resolution |

Every operation uses an `ApiEndpoint` supplied by the integration layer. An endpoint contains only a backend-provided `path` and `method`. `EndpointCallOptions` allows an agreed request body, query parameters, headers, and cancellation signal. No service has an endpoint default. The generic request and response types must be supplied at the integration call site once schemas are known.

Example wiring shape (replace the illustrative path/method values with the real backend specification; these values are not configured in this repository):

```ts
const configuredServices = createServices({
  auth: {
    studentLogin: { path: backendDefinedStudentLoginPath, method: backendDefinedMethod },
  },
});
```

## Type organization

- `src/types/student.ts`, `payment.ts`, `admin.ts`, and `receipt.ts` hold the existing UI-facing data contracts in one discoverable location.
- The old `src/mock/**` modules now only re-export those types for compatibility. They contain no fixtures and should not be used as a service layer.
- These types describe current frontend presentation needs; they are not claims about database tables or the final API schema. API call bodies and responses stay generic until backend contracts are supplied.
- Existing money fields are string-formatted UI values and statuses are inconsistent across legacy presentation contracts. The backend engineer should agree a canonical amount/currency representation and status vocabulary before connecting these views. Do not treat a formatted UI string as an authoritative amount.
- The legacy `StudentProfile` view contract includes a password field because the old edit form did. Do not return credentials in a profile response; confirm whether credential changes belong in a separate authentication operation before mapping this field.
- `src/types/api.ts` provides generic request/response aliases and the resource state union. It intentionally does not define a success envelope.

## Data fetching conventions

`src/hooks/useApiResource.ts` provides a small cancellable read pattern with `idle`, `loading`, `success`, and `error` states plus `refresh()`. It makes no request unless a loader is passed. Callers should keep the loader stable (for example with `useCallback`) to avoid restarting it on every render. Components should render the returned state explicitly; no fixture fallback is provided.

For mutations, call a configured service method from the form submit handler, pass an `AbortSignal` when a request can be abandoned, and display success only after the backend returns a successful response. Handle `ApiNotConfiguredError` distinctly from HTTP/network errors. No global state library is introduced.

## Authentication integration points

`authService` names the operations needed by current forms, but does not choose session storage, token format, cookie behavior, CSRF policy, refresh behavior, or role claims. There is no auth context/provider yet because these decisions and the response/session contract are unknown. Do not infer auth from client navigation or hardcoded identities. Student/admin routes intentionally remain accessible for frontend development; add authorization gates only after the backend session contract is agreed.

Backend decisions needed:

- Student and admin login credentials and response types; whether the operations share an endpoint.
- Registration eligibility, required fields, department/faculty catalog source, and password policy.
- Password recovery flow and reset-link lifecycle.
- Session transport and lifetime: secure cookie, bearer token, or another agreed mechanism; CSRF, refresh, and logout behavior.
- Role model and authorization error behavior.
- Whether Google sign-in is supported and its OAuth ownership/configuration.

## Payment and receipt integration points

`paymentService` names initiation, status lookup, history, server/provider verification, bank ticket, and receipt operations. It does not mark a payment successful or create a receipt. The client must render success only from the agreed backend/provider-confirmed response. Payment secrets and provider credentials must never be placed in Vite environment variables.

The existing receipt presentation remains in `src/components/receipt/ReceiptPrint.tsx`, with `DashboardReceipt` in `src/types/receipt.ts`. It is not currently populated with data. Define receipt ownership and public verification behavior before connecting it, and preserve browser print behavior once real receipt data is available.

Backend decisions needed:

- Payment initiation/provider redirect or checkout response, callback/webhook confirmation source, and status vocabulary.
- Query shape for status/history and idempotency/retry behavior.
- Bank ticket required fields, evidence handling (if any), review permissions, and transition results.
- Receipt response fields, public verification response and privacy limits, and invalid/pending/revoked states.
- Currency units, currency code, rounding, dates/time zones, and transaction identifiers.

## Other API decisions

Agree request/response and access rules for student/profile changes, faculties/departments, dues/session administration, student import, administrator lifecycle, report generation/download, reconciliation, audit logs, and security event resolution. Agree pagination, filtering, sorting, validation errors, and empty-list conventions where those operations support them. None are inferred from the former fixture shapes.

## Connecting actual endpoints

1. Obtain the backend API specification, including each operation's HTTP method, path, auth requirements, request body/query, response body, and error format.
2. Add those endpoint definitions to the relevant `createServices` configuration. Do not add example paths as defaults.
3. Define concrete request and response types from the agreed API contract, separate from UI models where their shapes differ, and map responses into presentation models at the feature boundary.
4. Use the shared `apiClient` or inject a configured `ApiClient` for tests/custom headers. Keep credentials out of source and Vite variables.
5. Connect a page to a service only when that operation's contract is known; handle idle/loading/empty/error/success states and cancellation.
6. Add auth/session context and route authorization only after the session and role decisions above are confirmed. Routes currently remain open for development.


