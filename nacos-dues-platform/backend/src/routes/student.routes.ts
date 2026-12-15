import { Router } from "express";
import * as studentController from "../controllers/student.controller";
import * as graduationController from "../controllers/graduation.controller";
import { authenticate, requirePermission, requireStudent } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import { listStudentsQuerySchema, paginationQuerySchema, importCommitSchema, importValidateSchema } from "../validators/student.validators";
import { listGraduatesQuerySchema, grantExtensionSchema } from "../validators/graduation.validators";

const router = Router();

// Self-service
router.get("/me", authenticate, requireStudent, studentController.getOwnProfile);
router.get("/me/dashboard", authenticate, requireStudent, studentController.getDashboard);
router.get(
  "/me/history",
  authenticate,
  requireStudent,
  validate({ query: paginationQuerySchema }),
  studentController.getOwnHistory
);

// Admin
router.get(
  "/",
  authenticate,
  requirePermission(PERMISSIONS.STUDENTS_VIEW),
  validate({ query: listStudentsQuerySchema }),
  studentController.listStudents
);
router.get(
  "/graduates",
  authenticate,
  requirePermission(PERMISSIONS.GRADUATES_VIEW),
  validate({ query: listGraduatesQuerySchema }),
  graduationController.listGraduates
);
router.post(
  "/:id/extension",
  authenticate,
  requirePermission(PERMISSIONS.GRADUATES_MANAGE),
  requireStepUp("GRADUATE_EXTENSION_GRANT"),
  validate({ body: grantExtensionSchema }),
  graduationController.grantExtension
);
router.delete(
  "/:id/extension",
  authenticate,
  requirePermission(PERMISSIONS.GRADUATES_MANAGE),
  graduationController.revokeExtension
);
router.post(
  "/import/validate",
  authenticate,
  requirePermission(PERMISSIONS.STUDENTS_IMPORT),
  validate({ body: importValidateSchema }),
  studentController.validateImport
);
router.post(
  "/import/commit",
  authenticate,
  requirePermission(PERMISSIONS.STUDENTS_IMPORT),
  requireStepUp("STUDENT_BULK_IMPORT"),
  validate({ body: importCommitSchema }),
  studentController.commitImport
);

export default router;
