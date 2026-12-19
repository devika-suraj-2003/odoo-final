// Owner: Athul. Endpoints are listed in API.md under "File: auth.ts".
import { Role } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { name, phone } from "../lib/schemas";
import { requireAuth, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import * as authService from "../services/authService";

export const authRouter = Router();

const credentials = z.object({ phone, password: z.string().min(1) });
authRouter.post("/auth/login", validate({ body: credentials }), async (req, res) => {
  res.json(await authService.login(req.body.phone, req.body.password));
});

authRouter.get("/auth/me", requireAuth, async (req, res) => {
  res.json(await authService.me(req.user!.id));
});

const userQuery = z.object({ role: z.enum(Role).optional() });
authRouter.get("/users", requireStaff, validate({ query: userQuery }), async (req, res) => {
  const { role } = req.query as z.infer<typeof userQuery>;
  res.json(await authService.listUsers(role));
});

const newUser = z.object({
  name,
  phone,
  role: z.enum(Role),
  password: z.string().min(6).max(72),
  hourlyPay: z.number().int().min(0).optional(),
});
authRouter.post("/users", requireStaff, validate({ body: newUser }), async (req, res) => {
  res.status(201).json(await authService.createUser(req.user!.role, req.body));
});

authRouter.get("/operators", requireAuth, async (_req, res) => {
  res.json(await authService.listOperators());
});
