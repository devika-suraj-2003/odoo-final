// Owner: Gautham. Dashboards and the message log.
// TODO Gautham: GET /dashboard/today, GET /messages, POST /messages/:id/resend, see API.md.
import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import { dashboardService } from "../services/dashboard.service";

export const dashboardRouter = Router();

const owner = requireRole("OWNER");

dashboardRouter.get("/dashboard/owner", requireAuth, owner, async (_req, res) => {
  res.json(await dashboardService.getOwnerDashboard());
});

dashboardRouter.get("/dashboard/lost-demand", requireAuth, owner, async (_req, res) => {
  res.json(await dashboardService.getLostDemand());
});
