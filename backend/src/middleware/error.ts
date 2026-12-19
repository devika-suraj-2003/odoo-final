import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { zodDetails } from "../lib/errors";

// Four parameters are required: that is how Express recognises error middleware.
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    res.status(400).json({ error: "Validation failed", details: zodDetails(err) });
    return;
  }

  // Say plainly when the database is the problem, so "server error" never hides it.
  if (err instanceof Prisma.PrismaClientInitializationError || /Can't reach database server/i.test(String(err?.message))) {
    console.error("[db] PostgreSQL is not reachable. Is it running, and is DATABASE_URL in backend/.env right?");
    res.status(503).json({ error: "The database is not running. Start PostgreSQL, check DATABASE_URL in backend/.env, then try again.", details: { db: "unreachable" } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2021" || err.code === "P2022")) {
    console.error("[db] The database is missing a table or column. Run: npx prisma migrate deploy");
    res.status(500).json({ error: "The database is out of date. In the backend folder run: npx prisma migrate deploy", details: { db: "migrate" } });
    return;
  }

  // A query names a column the generated client does not know: the schema changed, but `prisma generate` did not run
  // (on Windows it fails while the backend is running, because the engine file is locked).
  if (err instanceof Prisma.PrismaClientValidationError && /Unknown (field|argument)/i.test(err.message)) {
    console.error("[db] The Prisma client is older than schema.prisma. Stop the backend (Ctrl+C), run: npx prisma generate, then npm run dev");
    console.error(err.message.split("\n").slice(-3).join("\n"));
    res.status(500).json({
      error: "The backend's database code is out of date. Stop the backend with Ctrl+C, run npx prisma migrate deploy and npx prisma generate in the backend folder, then npm run dev.",
      details: { db: "generate" },
    });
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
