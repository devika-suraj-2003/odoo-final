import type { RequestHandler } from "express";
import { ZodError, type ZodType } from "zod";

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

/** Replaces req.body / req.query / req.params with the parsed values, or fails with 400. */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    const issues: ZodError["issues"] = [];
    for (const part of ["body", "query", "params"] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) issues.push(...result.error.issues);
      // Express 5 makes req.query a getter, so a plain assignment would not work.
      else Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true, enumerable: true });
    }
    if (issues.length) throw new ZodError(issues);
    next();
  };
