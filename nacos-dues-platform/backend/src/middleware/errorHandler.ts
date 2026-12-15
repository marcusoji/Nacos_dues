import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";
import { InvalidTransitionError } from "../constants/paymentStates";
import { logger } from "../config/logger";

/**
 * Single place responsible for turning ANY thrown error into a client-safe
 * response. Section 30 of the brief: never leak "PostgresError: duplicate
 * key value violates..." — always a generic, safe message, with the real
 * detail going only to the server log.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = req.requestId;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId }, "Operational 5xx error");
    } else {
      logger.warn({ code: err.code, statusCode: err.statusCode, requestId }, err.message);
    }
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, requestId },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Some fields were invalid.",
        details: err.flatten().fieldErrors,
        requestId,
      },
    });
    return;
  }

  if (err instanceof InvalidTransitionError) {
    logger.error({ err, requestId }, "Illegal payment state transition attempted");
    res.status(409).json({
      error: { code: "INVALID_STATE_TRANSITION", message: "This payment cannot be updated that way.", requestId },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    logger.error({ err, requestId }, "Database error");
    if (err.code === "P2002") {
      res.status(409).json({
        error: { code: "DUPLICATE_RECORD", message: "This record already exists.", requestId },
      });
      return;
    }
    res.status(500).json({
      error: { code: "DATABASE_ERROR", message: "Unable to complete this request. Please try again.", requestId },
    });
    return;
  }

  // Anything unrecognized: log full detail server-side, tell the client
  // nothing beyond "something went wrong".
  logger.error({ err, requestId }, "Unhandled error");
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Something went wrong on our end. Please try again.", requestId },
  });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: `No route for ${req.method} ${req.path}` },
  });
}
