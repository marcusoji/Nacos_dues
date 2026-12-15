import { Request, Response } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import * as offlineService from "../services/offlinePayment.service";
import { AppError } from "../utils/AppError";
import { actorScopeFromUser } from "../utils/scope";
import {
  submitOfflineClaimSchema,
  listOfflineClaimsQuerySchema,
  reviewOfflineClaimSchema,
} from "../validators/offline.validators";

type SubmitClaimBody = z.infer<typeof submitOfflineClaimSchema>;
type ListClaimsQuery = z.infer<typeof listOfflineClaimsQuerySchema>;
type ReviewClaimBody = z.infer<typeof reviewOfflineClaimSchema>;

function requestCtx(req: Request) {
  return { ipAddress: req.ip, userAgent: req.get("user-agent") ?? undefined };
}

function studentId(req: Request): string {
  if (!req.user?.studentId) throw AppError.forbidden("A student profile is required.", "STUDENT_ONLY");
  return req.user.studentId;
}

export const listOptions = asyncHandler(async (req: Request, res: Response) => {
  const options = await offlineService.listOfflineOptions(studentId(req));
  res.status(200).json(options);
});

export const submitClaim = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as SubmitClaimBody;
  const result = await offlineService.submitOfflineClaim({
    studentId: studentId(req),
    sessionId: body.sessionId,
    duesId: body.duesId,
    notes: body.notes,
    ctx: requestCtx(req),
  });
  res.status(201).json(result);
});

export const listOwnClaims = asyncHandler(async (req: Request, res: Response) => {
  const claims = await offlineService.listOwnClaims(studentId(req));
  res.status(200).json({ claims });
});

export const listClaims = asyncHandler(async (req: Request, res: Response) => {
  const result = await offlineService.listClaims(
    actorScopeFromUser(req.user),
    req.query as unknown as ListClaimsQuery
  );
  res.status(200).json(result);
});

export const reviewClaim = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body as ReviewClaimBody;
  const result = await offlineService.reviewClaim({
    claimId: req.params.id,
    decision: body.decision,
    reviewNotes: body.reviewNotes,
    paidAt: body.paidAt,
    actorUserId: req.user!.sub,
    scope: actorScopeFromUser(req.user),
    ctx: requestCtx(req),
  });
  res.status(200).json(result);
});
