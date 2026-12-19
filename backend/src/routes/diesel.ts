// Owner: Gautham. Diesel.
import { Router } from "express";
import { z } from "zod";
import { id, photo, time } from "../lib/schemas";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { addFill, listFills, listLeaks } from "../services/diesel.service";
import { storePhoto } from "../services/photoService";

export const dieselRouter = Router();

const dieselBody = z.object({
  machineId: id,
  jobId: id.nullish(),
  litres: z.number().positive().max(10_000),
  amount: z.number().int().positive().max(10_000_000),
  engineHours: z.number().positive().max(1_000_000).optional(),
  photoUrl: photo,
  at: time.optional(),
});
const operatorOrStaff = requireRole("OPERATOR", "MANAGER", "OWNER");
dieselRouter.post("/op/diesel", requireAuth, operatorOrStaff, validate({ body: dieselBody }), async (req, res) => {
  const photoUrl = await storePhoto(req.body.photoUrl);
  res.status(201).json(await addFill({ ...req.body, photoUrl }));
});

const dieselQuery = z.object({ machineId: id.optional() });
dieselRouter.get("/diesel", requireStaff, validate({ query: dieselQuery }), async (req, res) => {
  res.json(await listFills((req.query as z.infer<typeof dieselQuery>).machineId));
});

dieselRouter.get("/diesel/leaks", requireStaff, async (_req, res) => {
  res.json(await listLeaks());
});
