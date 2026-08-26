import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import * as duesService from "../services/dues.service";

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}
function naira(n: number): bigint {
  return BigInt(Math.round(n * 100));
}

export const listDues = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.listDues(req.query.sessionId as string | undefined);
  res.status(200).json({ dues });
});

export const createDues = asyncHandler(async (req: Request, res: Response) => {
  const dues = await duesService.createDues({
    sessionId: req.body.sessionId,
    title: req.body.title,
    description: req.body.description,
    amountKobo: naira(req.body.amountNaira),
    createdByUserId: req.user!.sub,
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
    reason: req.body.reason,
    ctx: requestCtx(req),
  });
  res.status(200).json({ dues });
});

export const listSessions = asyncHandler(async (_req: Request, res: Response) => {
  const sessions = await duesService.listSessions();
  res.status(200).json({ sessions });
});

export const createSession = asyncHandler(async (req: Request, res: Response) => {
  const session = await duesService.createSession({ ...req.body, actorUserId: req.user!.sub });
  res.status(201).json({ session });
});

export const setCurrentSession = asyncHandler(async (req: Request, res: Response) => {
  const session = await duesService.setCurrentSession(req.params.id, req.user!.sub);
  res.status(200).json({ session });
});

export const listFaculties = asyncHandler(async (_req: Request, res: Response) => {
  const faculties = await duesService.listFaculties();
  res.status(200).json({ faculties });
});

export const createFaculty = asyncHandler(async (req: Request, res: Response) => {
  const faculty = await duesService.createFaculty(req.body.name, req.body.code, req.user!.sub);
  res.status(201).json({ faculty });
});

export const createDepartment = asyncHandler(async (req: Request, res: Response) => {
  const department = await duesService.createDepartment(req.body.facultyId, req.body.name, req.body.code, req.user!.sub);
  res.status(201).json({ department });
});
