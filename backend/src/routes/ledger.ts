// Owner: Gautham. Khata, bills and reminders.
import { Router } from "express";
import { z } from "zod";
import { id, time } from "../lib/schemas";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { dashboardService } from "../services/dashboard.service";
import { ledgerService } from "../services/ledgerService";

export const ledgerRouter = Router();

const withFarmer = validate({ params: z.object({ farmerId: id }) });
const withToken = validate({ params: z.object({ token: id }) });

const khataQuery = z.object({ villageId: id.optional() });
ledgerRouter.get("/khata", requireStaff, validate({ query: khataQuery }), async (req, res) => {
  res.json(await ledgerService.getKhata((req.query as z.infer<typeof khataQuery>).villageId));
});

ledgerRouter.get("/khata/reminders", requireStaff, async (_req, res) => {
  res.json(await ledgerService.getReminders());
});

const reminderBody = z.object({ farmerIds: z.array(id).min(1).max(500) });
ledgerRouter.post("/khata/reminders", requireStaff, validate({ body: reminderBody }), async (req, res) => {
  res.json(await ledgerService.sendReminders(req.body.farmerIds));
});

ledgerRouter.get("/khata/:farmerId", requireStaff, withFarmer, async (req, res) => {
  res.json(await ledgerService.getBill(req.params.farmerId as string));
});

const paymentBody = z
  .object({
    amount: z.number().int().positive().default(0),
    method: z.enum(["CASH", "UPI", "AFTER_MANDI"]),
    expectedMandiDate: time.optional(),
    note: z.string().trim().max(255).optional(),
  })
  .refine((b) => b.method === "AFTER_MANDI" || b.amount, { path: ["amount"], message: "Required" })
  .refine((b) => b.method !== "AFTER_MANDI" || b.expectedMandiDate, { path: ["expectedMandiDate"], message: "Required" });
ledgerRouter.post("/khata/:farmerId/payments", requireStaff, withFarmer, validate({ body: paymentBody }), async (req, res) => {
  res.status(201).json(await ledgerService.payment({ ...req.body, farmerId: req.params.farmerId as string }));
});

// Public: the token in the link is the key.
ledgerRouter.get("/public/bill/:token", withToken, async (req, res) => {
  res.json(await ledgerService.getPublicBillByToken(req.params.token as string));
});

ledgerRouter.get("/public/passbook/:token", withToken, async (req, res) => {
  res.json(await dashboardService.getPublicPassbook(req.params.token as string));
});
