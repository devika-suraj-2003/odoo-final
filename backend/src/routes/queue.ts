import { Router } from "express";
import { z } from "zod";
import { idParams } from "../lib/schemas";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { moveInQueue, publicQueue } from "../services/queueService";

export const queueRouter = Router();

// Public: the board in the office and on farmers' phones has no login.
queueRouter.get("/queue", async (_req, res) => {
  res.json(await publicQueue());
});

const moveBody = z.object({
  direction: z.enum(["UP", "DOWN"]),
  reason: z.string().trim().min(3, "Give a reason").max(300),
});
queueRouter.post("/queue/:id/move", requireStaff, validate({ params: idParams, body: moveBody }), async (req, res) => {
  res.json(await moveInQueue(req.params.id as string, req.body, req.user!.id));
});
