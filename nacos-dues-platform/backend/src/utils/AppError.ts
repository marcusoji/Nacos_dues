/**
 * Every intentional error thrown in a service/controller should be an
 * AppError. The global error handler (middleware/errorHandler.ts) knows how
 * to turn these into safe client responses; anything that is NOT an
 * AppError is treated as unexpected and is logged in full but returned to
 * the client as a generic message — see Section 30 of the brief.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(message: string, statusCode: number, code: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, code = "BAD_REQUEST", details?: unknown) {
    return new AppError(message, 400, code, details);
  }
  static unauthorized(message = "Authentication required", code = "UNAUTHORIZED") {
    return new AppError(message, 401, code);
  }
  static forbidden(message = "You do not have permission to do this", code = "FORBIDDEN") {
    return new AppError(message, 403, code);
  }
  static notFound(message = "Resource not found", code = "NOT_FOUND") {
    return new AppError(message, 404, code);
  }
  static conflict(message: string, code = "CONFLICT") {
    return new AppError(message, 409, code);
  }
  static tooManyRequests(message = "Too many requests. Please slow down.", code = "RATE_LIMITED") {
    return new AppError(message, 429, code);
  }
  static internal(message = "Something went wrong on our end.", code = "INTERNAL_ERROR") {
    return new AppError(message, 500, code);
  }
}
