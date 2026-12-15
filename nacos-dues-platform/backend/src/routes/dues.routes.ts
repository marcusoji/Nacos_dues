import { Router } from "express";
import * as duesController from "../controllers/dues.controller";
import { authenticate, requirePermission } from "../middleware/auth";
import { requireStepUp } from "../middleware/stepUpAuth";
import { validate } from "../middleware/validate";
import { PERMISSIONS } from "../constants/permissions";
import {
  createDuesSchema,
  updateDuesAmountSchema,
  updateDuesContactSchema,
  createSessionSchema,
} from "../validators/dues.validators";
import { createFacultySchema, createDepartmentSchema } from "../validators/student.validators";

const router = Router();

// Admin dues register, scoped by the caller's faculty/department. Students
// resolve their own dues through /students/me/dashboard instead.
router.get("/", authenticate, requirePermission(PERMISSIONS.DUES_VIEW), duesController.listDues);
router.post("/", authenticate, requirePermission(PERMISSIONS.DUES_MANAGE), validate({ body: createDuesSchema }), duesController.createDues);
router.patch(
  "/:id/amount",
  authenticate,
  requirePermission(PERMISSIONS.DUES_MANAGE),
  requireStepUp("DUES_AMOUNT_CHANGE"),
  validate({ body: updateDuesAmountSchema }),
  duesController.updateDuesAmount
);

router.patch(
  "/:id/contact",
  authenticate,
  requirePermission(PERMISSIONS.DUES_MANAGE),
  validate({ body: updateDuesContactSchema }),
  duesController.updateDuesContact
);

router.get("/sessions", authenticate, duesController.listSessions);
router.post("/sessions", authenticate, requirePermission(PERMISSIONS.SESSIONS_MANAGE), validate({ body: createSessionSchema }), duesController.createSession);
router.post("/sessions/:id/set-current", authenticate, requirePermission(PERMISSIONS.SESSIONS_MANAGE), duesController.setCurrentSession);

router.get("/faculties", authenticate, duesController.listFaculties);
router.post("/faculties", authenticate, requirePermission(PERMISSIONS.FACULTIES_MANAGE), validate({ body: createFacultySchema }), duesController.createFaculty);
router.post("/departments", authenticate, requirePermission(PERMISSIONS.FACULTIES_MANAGE), validate({ body: createDepartmentSchema }), duesController.createDepartment);

export default router;
