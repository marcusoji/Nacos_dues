import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as duesService from "../services/dues.service";
import { actorScopeFromUser } from "../utils/scope";
import { AppError } from "../utils/AppError";

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}
function naira(n: number): bigint {
  return BigInt(Math.round(n * 100));
}

export const listDues = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.listDues(req.query.sessionId as string | undefined, actorScopeFromUser(req.user));
  res.status(200).json({ dues });
});

export const createDues = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.createDues({
    sessionId: req.body.sessionId,
    title: req.body.title,
    description: req.body.description,
    amountKobo: naira(req.body.amountNaira),
    contactRole: req.body.contactRole,
    contactName: req.body.contactName,
    contactWhatsapp: req.body.contactWhatsapp,
    createdByUserId: req.user!.sub,
    actorScope: actorScopeFromUser(req.user),
    scope: req.body.scope,
    ctx: requestCtx(req),
  });
  res.status(201).json({ dues });
});

export const updateDuesAmount = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.updateDuesAmount({
    duesId: req.params.id,
    newAmountKobo: naira(req.body.amountNaira),
    actorUserId: req.user!.sub,
    actorScope: actorScopeFromUser(req.user),
    reason: req.body.reason,
    ctx: requestCtx(req),
  });
  res.status(200).json({ dues });
});

export const updateDuesContact = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.updateDuesContact({
    duesId: req.params.id,
    contactRole: req.body.contactRole,
    contactName: req.body.contactName,
    contactWhatsapp: req.body.contactWhatsapp,
    actorUserId: req.user!.sub,
    actorScope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(200).json({ dues });
});

export const listSessions = asyncHandler(async (_req: Request, res: Response) => {
  const sessions = await duesService.listSessions();
  res.status(200).json({ sessions });
});

export const createSession = asyncHandler(async (req: Request, res: Response) => {
  if (actorScopeFromUser(req.user).scopeType !== "ALL") {
    throw AppError.forbidden("Only an all-scope administrator can create academic sessions.", "SCOPE_FORBIDDEN");
  }
  const session = await duesService.createSession({ ...req.body, actorUserId: req.user!.sub });
  res.status(201).json({ session });
});

export const setCurrentSession = asyncHandler(async (req: Request, res: Response) => {
  if (actorScopeFromUser(req.user).scopeType !== "ALL") {
    throw AppError.forbidden("Only an all-scope administrator can change the current session.", "SCOPE_FORBIDDEN");
  }
  const session = await duesService.setCurrentSession(req.params.id, req.user!.sub);
  res.status(200).json({ session });
});

export const listFaculties = asyncHandler(async (_req: Request, res: Response) => {
  const faculties = await duesService.listFaculties();
  res.status(200).json({ faculties });
});

export const createFaculty = asyncHandler(async (req: Request, res: Response) => {
  if (actorScopeFromUser(req.user).scopeType !== "ALL") {
    throw AppError.forbidden("Only an all-scope administrator can create faculties.", "SCOPE_FORBIDDEN");
  }
  const faculty = await duesService.createFaculty(req.body.name, req.body.code, req.user!.sub);
  res.status(201).json({ faculty });
});

export const createDepartment = asyncHandler(async (req: Request, res: Response) => {
  const scope = actorScopeFromUser(req.user);
  if (scope.scopeType === "DEPARTMENT" || (scope.scopeType === "FACULTY" && scope.facultyId !== req.body.facultyId)) {
    throw AppError.forbidden("You can only create departments inside your own faculty.", "SCOPE_FORBIDDEN");
  }
  const department = await duesService.createDepartment(req.body.facultyId, req.body.name, req.body.code, req.user!.sub);
  res.status(201).json({ department });
});
