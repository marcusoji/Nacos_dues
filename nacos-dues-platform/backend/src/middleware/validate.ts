import { NextFunction, Request, Response } from "express";
import { AnyZodObject, ZodEffects } from "zod";

type Schema = AnyZodObject | ZodEffects<AnyZodObject>;

/**
 * Validates and REPLACES req.body/query/params with the parsed, typed,
 * stripped-of-unknown-keys result. This is what stops mass assignment
 * (Section 26) — a request body with an extra `{ isAdmin: true }` or
 * `{ status: "SUCCESS" }` field is silently dropped because it was never in
 * the schema, not because we remembered to check for it.
 */
export function validate(schema: { body?: Schema; query?: Schema; params?: Schema }) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schema.body) req.body = schema.body.parse(req.body);
      if (schema.query) req.query = schema.query.parse(req.query) as typeof req.query;
      if (schema.params) req.params = schema.params.parse(req.params) as typeof req.params;
      next();
    } catch (err) {
      next(err); // ZodError — handled centrally in errorHandler.ts
    }
  };
}
