import { Role } from "@prisma/client";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { HttpError } from "../lib/errors";

const authUser = z.object({ id: z.string(), role: z.enum(Role), name: z.string() });
export type AuthUser = z.infer<typeof authUser>;

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      user?: AuthUser;
    }
  }
}

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not set");
  return value;
}

export function signToken({ id, role, name }: AuthUser) {
  return jwt.sign({ id, role, name }, secret(), { algorithm: "HS256", expiresIn: "8h" });
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const [scheme, token] = req.headers.authorization?.split(" ") ?? [];
  if (scheme !== "Bearer" || !token) throw new HttpError(401, "Please log in");

  const key = secret();
  try {
    req.user = authUser.parse(jwt.verify(token, key, { algorithms: ["HS256"] }));
  } catch {
    throw new HttpError(401, "Session expired, please log in again");
  }
  next();
};

/** Use after requireAuth: router.post("/x", requireAuth, requireRole("OWNER", "MANAGER"), handler) */
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw new HttpError(401, "Please log in");
    if (!roles.includes(req.user.role)) throw new HttpError(403, "You are not allowed to do this");
    next();
  };

const ownerOrManager = requireRole("OWNER", "MANAGER");

/** Logged in as OWNER or MANAGER: "Staff" in API.md. */
export const requireStaff: RequestHandler = (req, res, next) =>
  requireAuth(req, res, (err?: unknown) => (err ? next(err) : ownerOrManager(req, res, next)));
