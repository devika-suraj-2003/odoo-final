// Farmer app login. A separate token from the staff one, with role FARMER:
// staff routes answer it with 403, and staff tokens are refused here.
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { HttpError } from "../lib/errors";

const AUDIENCE = "dharti-farmer";
const farmerClaims = z.object({ role: z.literal("FARMER"), farmerId: z.string(), name: z.string() });
export type AuthFarmer = z.infer<typeof farmerClaims>;

declare global {
  namespace Express {
    interface Request {
      /** Set by requireFarmer. */
      farmer?: AuthFarmer;
    }
  }
}

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not set");
  return value;
}

export function signFarmerToken({ farmerId, name }: Omit<AuthFarmer, "role">) {
  return jwt.sign({ role: "FARMER", farmerId, name }, secret(), { algorithm: "HS256", audience: AUDIENCE, expiresIn: "30d" });
}

export const requireFarmer: RequestHandler = (req, _res, next) => {
  const [scheme, token] = req.headers.authorization?.split(" ") ?? [];
  if (scheme !== "Bearer" || !token) throw new HttpError(401, "Please log in");
  try {
    req.farmer = farmerClaims.parse(jwt.verify(token, secret(), { algorithms: ["HS256"], audience: AUDIENCE }));
  } catch {
    throw new HttpError(401, "Session expired, please log in again");
  }
  next();
};
