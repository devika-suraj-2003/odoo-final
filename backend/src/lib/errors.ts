import { Prisma } from "@prisma/client";
import type { ZodError } from "zod";

/** Throw this anywhere in a route or service; the error middleware turns it into { error, details }. */
export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 423 | 429,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** { "lines.0.acres": "Too small" }, so forms can show each message under its field. */
export function zodDetails(err: ZodError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of err.issues) {
    details[issue.path.join(".") || "_"] ??= issue.message;
  }
  return details;
}

/** Runs a write and turns a unique-constraint failure into the given 409. */
export async function orConflict<T>(write: Promise<T>, conflict: HttpError): Promise<T> {
  try {
    return await write;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw conflict;
    throw err;
  }
}
