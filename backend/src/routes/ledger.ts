// Owner: Gautham. Khata, bills, reminders and the farmer's public pages.
import { Router } from "express";
import { z } from "zod";
import { id, paging, time } from "../lib/schemas";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  getBill, getPassbook, getPublicBill, listKhata, listReminders, recordPayment, sendReminders,
} from "../services/khataService";

export const ledgerRouter = Router();

const withFarmer = validate({ params: z.object({ farmerId: id }) });
const withToken = validate({ params: z.object({ token: id }) });

const khataQuery = z.object({ villageId: id.optional(), search: paging.search });
ledgerRouter.get("/khata", requireStaff, validate({ query: khataQuery }), async (req, res) => {
  res.json(await listKhata(req.query as z.infer<typeof khataQuery>));
});

ledgerRouter.get("/khata/reminders", requireStaff, async (_req, res) => {
  res.json(await listReminders());
});

const reminderBody = z.object({ farmerIds: z.array(id).min(1).max(500) });
ledgerRouter.post("/khata/reminders", requireStaff, validate({ body: reminderBody }), async (req, res) => {
  res.json(await sendReminders(req.body.farmerIds));
});

ledgerRouter.get("/khata/:farmerId", requireStaff, withFarmer, async (req, res) => {
  res.json(await getBill(req.params.farmerId as string));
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
  res.status(201).json(await recordPayment({ ...req.body, farmerId: req.params.farmerId as string }));
});

// Public: the token in the link is the key.
ledgerRouter.get("/public/bill/:token", withToken, async (req, res) => {
  res.json(await getPublicBill(req.params.token as string));
});

ledgerRouter.get("/public/passbook/:token", withToken, async (req, res) => {
  res.json(await getPassbook(req.params.token as string));
});
