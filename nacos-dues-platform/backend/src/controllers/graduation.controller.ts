import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as graduationService from "../services/graduation.service";
import { actorScopeFromUser, studentScopeWhere } from "../utils/scope";
import { grantExtensionSchema, listGraduatesQuerySchema } from "../validators/graduation.validators";

type ListGraduatesQuery = z.infer<typeof listGraduatesQuerySchema>;
type GrantExtensionBody = z.infer<typeof grantExtensionSchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

export const listGraduates = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListGraduatesQuery;
  const result = await graduationService.listGraduates(studentScopeWhere(actorScopeFromUser(req.user)), query);
  res.status(200).json(result);
});

export const grantExtension = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as GrantExtensionBody;
  const student = await graduationService.grantGraduateExtension({
    studentId: req.params.id,
    sessionId: body.sessionId,
    note: body.note,
    actorUserId: req.user!.sub,
    scope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(200).json({ student });
});

export const revokeExtension = asyncHandler(async (req: Request, res: Response) => {
  const student = await graduationService.revokeGraduateExtension({
    studentId: req.params.id,
    actorUserId: req.user!.sub,
    scope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(200).json({ student });
});
