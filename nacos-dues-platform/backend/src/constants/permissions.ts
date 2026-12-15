// Central catalog of every permission code in the system. Controllers never
// check `role === "ADMIN"` — they check `hasPermission(user, "dues:manage")`.
// This is what lets a Finance Officer be created with exactly the rights a
// finance officer needs, no more, no less, without new code.

export const PERMISSIONS = {
  STUDENTS_VIEW: "students:view",
  STUDENTS_MANAGE: "students:manage",
  STUDENTS_IMPORT: "students:import",

  DUES_VIEW: "dues:view",
  DUES_MANAGE: "dues:manage",

  SESSIONS_MANAGE: "sessions:manage",
  FACULTIES_MANAGE: "faculties:manage",

  TRANSACTIONS_VIEW: "transactions:view",
  TRANSACTIONS_RECONCILE: "transactions:reconcile",
  TRANSACTIONS_CORRECT: "transactions:correct",

  RECEIPTS_VIEW: "receipts:view",
  RECEIPTS_MANAGE: "receipts:manage",
  /// Issue (and deliberately backdate) receipts. NOT granted to a role by
  /// default — SUPER_ADMIN grants it to named people via user_permissions,
  /// because backdated receipts are a financial control, not a routine right.
  RECEIPTS_ISSUE: "receipts:issue",

  OFFLINE_PAYMENTS_VIEW: "offline-payments:view",
  OFFLINE_PAYMENTS_REVIEW: "offline-payments:review",

  GRADUATES_VIEW: "graduates:view",
  GRADUATES_MANAGE: "graduates:manage",

  REPORTS_VIEW: "reports:view",
  REPORTS_EXPORT: "reports:export",
  STATEMENTS_VIEW: "statements:view",

  AUDIT_VIEW: "audit:view",
  SECURITY_VIEW: "security:view",

  ADMINS_MANAGE: "admins:manage",
  SETTINGS_MANAGE: "settings:manage",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLES = {
  STUDENT: "STUDENT",
  FINANCE_OFFICER: "FINANCE_OFFICER",
  ADMIN: "ADMIN",
  SUPER_ADMIN: "SUPER_ADMIN",
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

// Used by prisma/seed.ts to build the role_permissions join table. This is
// the single readable source of truth for "what can each role do" — see
// docs/05-security-specification.md for the rationale behind each grant.
export const ROLE_PERMISSIONS: Record<RoleName, PermissionCode[]> = {
  STUDENT: [
    // Students never hit permission-gated admin routes at all — their own
    // data access is scoped by `req.user.studentId` in dedicated /api/students,
    // /api/payments and /api/receipts routes, not by permission grants. Kept
    // here (empty) so the mapping stays exhaustive and self-documenting.
  ],

  FINANCE_OFFICER: [
    PERMISSIONS.TRANSACTIONS_VIEW,
    PERMISSIONS.TRANSACTIONS_RECONCILE,
    PERMISSIONS.RECEIPTS_VIEW,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.STATEMENTS_VIEW,
    PERMISSIONS.DUES_VIEW,
    PERMISSIONS.STUDENTS_VIEW,
    PERMISSIONS.OFFLINE_PAYMENTS_VIEW,
    PERMISSIONS.OFFLINE_PAYMENTS_REVIEW,
    PERMISSIONS.GRADUATES_VIEW,
  ],

  ADMIN: [
    PERMISSIONS.STUDENTS_VIEW,
    PERMISSIONS.STUDENTS_MANAGE,
    PERMISSIONS.STUDENTS_IMPORT,
    PERMISSIONS.DUES_VIEW,
    PERMISSIONS.DUES_MANAGE,
    PERMISSIONS.SESSIONS_MANAGE,
    PERMISSIONS.FACULTIES_MANAGE,
    PERMISSIONS.TRANSACTIONS_VIEW,
    PERMISSIONS.RECEIPTS_VIEW,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.STATEMENTS_VIEW,
    PERMISSIONS.OFFLINE_PAYMENTS_VIEW,
    PERMISSIONS.OFFLINE_PAYMENTS_REVIEW,
    PERMISSIONS.GRADUATES_VIEW,
    PERMISSIONS.GRADUATES_MANAGE,
  ],

  SUPER_ADMIN: [
    // Every permission. Computed at seed time so this list can't drift.
    ...Object.values(PERMISSIONS),
  ],
};

// Sensitive actions that require the caller to re-assert their password
// (step-up auth) even though they already hold a valid session — Section 27.
export const STEP_UP_REQUIRED_ACTIONS = new Set([
  "DUES_AMOUNT_CHANGE",
  "STUDENT_DELETE",
  "STUDENT_BULK_IMPORT",
  "PAYMENT_CONFIG_CHANGE",
  "TRANSACTION_MANUAL_CORRECTION",
  "ADMIN_ROLE_CHANGE",
  "ADMIN_CREATE",
  "ADMIN_PERMISSION_CHANGE",
  "RECEIPT_ISSUE",
  "OFFLINE_CLAIM_REVIEW",
  "GRADUATE_EXTENSION_GRANT",
]);
