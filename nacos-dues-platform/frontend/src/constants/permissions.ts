// Mirrors backend/src/constants/permissions.ts PERMISSIONS map — kept in
// sync by hand for this build (see PROGRESS.md re: sharing a types package
// between frontend/backend as a near-term improvement).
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
