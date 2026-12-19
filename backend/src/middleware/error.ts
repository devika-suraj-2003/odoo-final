import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { zodDetails } from "../lib/errors";

// Four parameters are required: that is how Express recognises error middleware.
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    res.status(400).json({ error: "Validation failed", details: zodDetails(err) });
    return;
  }

  const status = typeof err?.status === "number" ? err.status : 500;
  if (status >= 500) {
    console.error(err);
    res.status(status).json({ error: "Internal server error", details: {} });
    return;
  }
  res.status(status).json({ error: err.message, details: err.details ?? {} });
};
