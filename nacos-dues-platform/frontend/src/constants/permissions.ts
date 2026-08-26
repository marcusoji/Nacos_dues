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
  REPORTS_VIEW: "reports:view",
  REPORTS_EXPORT: "reports:export",
  AUDIT_VIEW: "audit:view",
  SECURITY_VIEW: "security:view",
  ADMINS_MANAGE: "admins:manage",
  SETTINGS_MANAGE: "settings:manage",
} as const;
