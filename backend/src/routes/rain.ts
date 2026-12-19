import { Router } from "express";
import { z } from "zod";
import { id } from "../lib/schemas";
import { requireAuth, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { delayVillage, previewDelay } from "../services/rainDelayService";
import { rainLog, rainTotals, waitingCounts } from "../services/rainService";
import { addReading, previewRain } from "../services/rainTriggerService";

export const rainRouter = Router();

rainRouter.get("/rain", requireAuth, async (_req, res) => {
  res.json(await rainTotals());
});

rainRouter.get("/rain/log", requireStaff, async (_req, res) => {
  res.json(await rainLog());
});

rainRouter.get("/rain/waiting", requireStaff, async (_req, res) => {
  res.json(await waitingCounts());
});

const previewQuery = z.object({ districtId: id, mm: z.coerce.number().min(0).max(5000) });
rainRouter.get("/rain/preview", requireStaff, validate({ query: previewQuery }), async (req, res) => {
  const { districtId, mm } = req.query as unknown as z.infer<typeof previewQuery>;
  res.json(await previewRain(districtId, mm));
});

const readingBody = z.object({ districtId: id, mm: z.number().positive().max(1000), date: z.iso.date().optional() });
rainRouter.post("/rain", requireStaff, validate({ body: readingBody }), async (req, res) => {
  res.status(201).json(await addReading(req.body));
});

const days = z.number().int().min(1).max(14);
const delayQuery = z.object({ villageId: id, days: z.coerce.number().pipe(days) });
rainRouter.get("/rain-delay/preview", requireStaff, validate({ query: delayQuery }), async (req, res) => {
  res.json(await previewDelay(req.query as unknown as z.infer<typeof delayQuery>));
});

rainRouter.post("/rain-delay", requireStaff, validate({ body: z.object({ villageId: id, days }) }), async (req, res) => {
  res.json(await delayVillage(req.body));
});
