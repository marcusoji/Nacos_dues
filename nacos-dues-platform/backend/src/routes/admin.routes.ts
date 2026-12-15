import { Router } from "express";
import * as adminController from "../controllers/admin.controller";
import { authenticate, requireAnyRole, requirePermission } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { validate } from "../middleware/validate";
import { PERMISSIONS, ROLES } from "../constants/permissions";
import {
  optionalSessionQuerySchema,
  requiredSessionQuerySchema,
  paymentsOverTimeQuerySchema,
  createAdminSchema,
  changeAdminRoleSchema,
  runReconciliationSchema,
  listAuditLogsQuerySchema,
  listSecurityEventsQuerySchema,
  updateAdminScopeSchema,
  setAdminPermissionsSchema,
} from "../validators/admin.validators";

const router = Router();

router.get(
  "/stats",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate({ query: optionalSessionQuerySchema }),
  adminController.getDashboardStats
);
router.get(
  "/stats/payments-over-time",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate({ query: paymentsOverTimeQuerySchema }),
  adminController.getPaymentsOverTime
);
router.get(
  "/stats/department-breakdown",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate({ query: requiredSessionQuerySchema }),
  adminController.getDepartmentBreakdown
);
router.get(
  "/stats/channel-breakdown",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_VIEW),
  validate({ query: requiredSessionQuerySchema }),
  adminController.getChannelBreakdown
);
router.get(
  "/statement",
  authenticate,
  requirePermission(PERMISSIONS.STATEMENTS_VIEW),
  validate({ query: requiredSessionQuerySchema }),
  adminController.getStatementOfAccount
);

// SUPER_ADMIN only — managing who has admin power over the system at all.
router.get("/admins", authenticate, requireAnyRole(ROLES.SUPER_ADMIN), adminController.listAdmins);
router.post(
  "/admins",
  authenticate,
  requireAnyRole(ROLES.SUPER_ADMIN),
  requireStepUp("ADMIN_CREATE"),
  validate({ body: createAdminSchema }),
  adminController.createAdmin
);
router.patch(
  "/admins/:id/role",
  authenticate,
  requireAnyRole(ROLES.SUPER_ADMIN),
  requireStepUp("ADMIN_ROLE_CHANGE"),
  validate({ body: changeAdminRoleSchema }),
  adminController.changeAdminRole
);
router.patch(
  "/admins/:id/scope",
  authenticate,
  requireAnyRole(ROLES.SUPER_ADMIN),
  requireStepUp("ADMIN_PERMISSION_CHANGE"),
  validate({ body: updateAdminScopeSchema }),
  adminController.updateAdminScope
);
router.put(
  "/admins/:id/permissions",
  authenticate,
  requireAnyRole(ROLES.SUPER_ADMIN),
  requireStepUp("ADMIN_PERMISSION_CHANGE"),
  validate({ body: setAdminPermissionsSchema }),
  adminController.setAdminPermissions
);
router.post("/admins/:id/suspend", authenticate, requireAnyRole(ROLES.SUPER_ADMIN), adminController.suspendAdmin);

router.post(
  "/reconciliation/run",
  authenticate,
  requirePermission(PERMISSIONS.TRANSACTIONS_RECONCILE),
  validate({ body: runReconciliationSchema }),
  adminController.runReconciliation
);

router.get(
  "/audit-logs",
  authenticate,
  requirePermission(PERMISSIONS.AUDIT_VIEW),
  validate({ query: listAuditLogsQuerySchema }),
  adminController.listAuditLogs
);
router.get(
  "/security-events",
  authenticate,
  requirePermission(PERMISSIONS.SECURITY_VIEW),
  validate({ query: listSecurityEventsQuerySchema }),
  adminController.listSecurityEvents
);
router.post("/security-events/:id/resolve", authenticate, requirePermission(PERMISSIONS.SECURITY_VIEW), adminController.resolveSecurityEvent);

export default router;
