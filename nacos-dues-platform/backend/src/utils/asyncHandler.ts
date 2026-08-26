import { NextFunction, Request, Response } from "express";

// Wraps an async route handler so a rejected promise is forwarded to
// Express's error middleware instead of crashing the process or hanging
// the request. Every controller in this codebase is wrapped in this.
type AsyncFn = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export const asyncHandler = (fn: AsyncFn) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
