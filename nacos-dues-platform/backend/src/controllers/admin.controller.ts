import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as adminService from "../services/admin.service";
import { actorScopeFromUser } from "../utils/scope";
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

// req.query/req.body have already been validated AND replaced with the
// parsed, type-coerced result by middleware/validate.ts (see
// admin.routes.ts) — these type aliases describe that real runtime shape,
// not an unchecked assertion over raw request data.
type OptionalSessionQuery = z.infer<typeof optionalSessionQuerySchema>;
type RequiredSessionQuery = z.infer<typeof requiredSessionQuerySchema>;
type PaymentsOverTimeQuery = z.infer<typeof paymentsOverTimeQuerySchema>;
type CreateAdminBody = z.infer<typeof createAdminSchema>;
type ChangeAdminRoleBody = z.infer<typeof changeAdminRoleSchema>;
type RunReconciliationBody = z.infer<typeof runReconciliationSchema>;
type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
type ListSecurityEventsQuery = z.infer<typeof listSecurityEventsQuerySchema>;
type UpdateAdminScopeBody = z.infer<typeof updateAdminScopeSchema>;
type SetAdminPermissionsBody = z.infer<typeof setAdminPermissionsSchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

export const getDashboardStats = asyncHandler(async (req: Request, res: Response) => {
  const { sessionId } = req.query as unknown as OptionalSessionQuery;
  const stats = await adminService.getDashboardStats(actorScopeFromUser(req.user), sessionId);
  res.status(200).json(stats);
});

export const getPaymentsOverTime = asyncHandler(async (req: Request, res: Response) => {
  const { sessionId, days } = req.query as unknown as PaymentsOverTimeQuery;
  const data = await adminService.getPaymentsOverTime(actorScopeFromUser(req.user), sessionId, days);
  res.status(200).json({ data });
});

export const getDepartmentBreakdown = asyncHandler(async (req: Request, res: Response) => {
  const { sessionId } = req.query as unknown as RequiredSessionQuery;
  const data = await adminService.getDepartmentBreakdown(actorScopeFromUser(req.user), sessionId);
  res.status(200).json({ data });
});

export const getChannelBreakdown = asyncHandler(async (req: Request, res: Response) => {
  const { sessionId } = req.query as unknown as RequiredSessionQuery;
  const data = await adminService.getChannelBreakdown(actorScopeFromUser(req.user), sessionId);
  res.status(200).json({ data });
});

export const getStatementOfAccount = asyncHandler(async (req: Request, res: Response) => {
  const { sessionId } = req.query as unknown as RequiredSessionQuery;
  const statement = await adminService.getStatementOfAccount(actorScopeFromUser(req.user), sessionId);
  res.status(200).json({ statement });
});

export const listAdmins = asyncHandler(async (_req: Request, res: Response) => {
  const admins = await adminService.listAdmins();
  res.status(200).json({ admins });
});

export const createAdmin = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as CreateAdminBody;
  const user = await adminService.createAdminUser({
    email: body.email,
    temporaryPassword: body.temporaryPassword,
    role: body.role,
    scope: body.scope,
    actorUserId: req.user!.sub,
    ctx: requestCtx(req),
  });
  res.status(201).json({ user: { id: user.id, email: user.email } });
});

export const updateAdminScope = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as UpdateAdminScopeBody;
  await adminService.updateAdminScope({
    targetUserId: req.params.id,
    scopeType: body.scopeType,
    facultyId: body.scopeType === "FACULTY" ? body.facultyId : undefined,
    departmentId: body.scopeType === "DEPARTMENT" ? body.departmentId : undefined,
    actorUserId: req.user!.sub,
    ctx: requestCtx(req),
  });
  res.status(200).json({ message: "Scope updated." });
});

export const setAdminPermissions = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as SetAdminPermissionsBody;
  await adminService.setAdminDirectPermissions({
    targetUserId: req.params.id,
    permissionCodes: body.permissionCodes,
    actorUserId: req.user!.sub,
    ctx: requestCtx(req),
  });
  res.status(200).json({ message: "Permissions updated." });
});

export const changeAdminRole = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as ChangeAdminRoleBody;
  await adminService.changeAdminRole({
    targetUserId: req.params.id,
    newRole: body.role,
    actorUserId: req.user!.sub,
    ctx: requestCtx(req),
  });
  res.status(200).json({ message: "Role updated." });
});

export const suspendAdmin = asyncHandler(async (req: Request, res: Response) => {
  await adminService.suspendAdmin(req.params.id, req.user!.sub);
  res.status(200).json({ message: "Admin suspended." });
});

export const runReconciliation = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.body as RunReconciliationBody;
  const run = await adminService.runReconciliation({ from, to, initiatedById: req.user!.sub });
  res.status(200).json({ run });
});

export const listAuditLogs = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListAuditLogsQuery;
  const result = await adminService.listAuditLogs(query);
  res.status(200).json(result);
});

export const listSecurityEvents = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListSecurityEventsQuery;
  const result = await adminService.listSecurityEvents(query);
  res.status(200).json(result);
});

export const resolveSecurityEvent = asyncHandler(async (req: Request, res: Response) => {
  await adminService.resolveSecurityEvent(req.params.id, req.user!.sub);
  res.status(200).json({ message: "Marked as resolved." });
});
