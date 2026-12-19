// Owner: Gautham. Dashboards and the message log.
import { MessageStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, paging } from "../lib/schemas";
import { templates, type MessageEvent } from "../messages/templates";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { lostDemand, ownerDashboard, todayBoard } from "../services/dashboard.service";
import { listMessages, resendMessage } from "../services/messageService";

export const dashboardRouter = Router();

const owner = requireRole("OWNER");

dashboardRouter.get("/dashboard/today", requireStaff, async (_req, res) => {
  res.json(await todayBoard());
});

const periodQuery = z.object({ period: z.enum(["today", "week", "season"]).default("season") });
const withPeriod = validate({ query: periodQuery });
dashboardRouter.get("/dashboard/owner", requireAuth, owner, withPeriod, async (req, res) => {
  res.json(await ownerDashboard((req.query as z.infer<typeof periodQuery>).period));
});

dashboardRouter.get("/dashboard/lost-demand", requireAuth, owner, withPeriod, async (req, res) => {
  res.json(await lostDemand((req.query as z.infer<typeof periodQuery>).period));
});

const messagesQuery = z.object({
  ...paging,
  farmerId: id.optional(),
  event: z.enum(Object.keys(templates) as MessageEvent[]).optional(),
  status: z.enum(MessageStatus).optional(),
});
dashboardRouter.get("/messages", requireStaff, validate({ query: messagesQuery }), async (req, res) => {
  res.json(await listMessages(req.query as unknown as z.infer<typeof messagesQuery>));
});

dashboardRouter.post("/messages/:id/resend", requireStaff, validate({ params: idParams }), async (req, res) => {
  res.json(await resendMessage(req.params.id as string));
});
