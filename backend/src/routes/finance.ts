// Owner: Gautham. Loans, subsidy and settings.
import { MachineType, Season, SubsidyStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, time } from "../lib/schemas";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createEmi, createSubsidy, listLoans, listSubsidies, moveSubsidy, payOldestEmi } from "../services/finance.service";
import { getSettings, saveSettings } from "../services/settingsService";

export const financeRouter = Router();

const owner = requireRole("OWNER");
const rupees = z.number().int().positive().max(1_000_000_000);

financeRouter.get("/finance/loans", requireAuth, owner, async (_req, res) => {
  res.json(await listLoans());
});

const withMachine = validate({ params: z.object({ machineId: id }) });
financeRouter.post("/finance/loans/:machineId/pay", requireAuth, owner, withMachine, async (req, res) => {
  res.json(await payOldestEmi(req.params.machineId as string));
});

const emiBody = z.object({
  machineId: id,
  dueDate: time,
  amount: rupees,
  lender: z.string().trim().min(1).max(100).optional(),
  principal: rupees.optional(),
});
financeRouter.post("/emis", requireAuth, owner, validate({ body: emiBody }), async (req, res) => {
  res.status(201).json(await createEmi(req.body));
});

financeRouter.get("/finance/subsidies", requireAuth, owner, async (_req, res) => {
  res.json(await listSubsidies());
});

const subsidyBody = z.object({ machineId: id, scheme: z.string().trim().min(1).max(100).optional(), appliedAt: time });
financeRouter.post("/finance/subsidies", requireAuth, owner, validate({ body: subsidyBody }), async (req, res) => {
  res.status(201).json(await createSubsidy(req.body));
});

const statusBody = z.object({ status: z.enum(SubsidyStatus) });
financeRouter.patch(
  "/finance/subsidies/:id", requireAuth, owner, validate({ params: idParams, body: statusBody }),
  async (req, res) => {
    res.json(await moveSubsidy(req.params.id as string, req.body.status));
  },
);

financeRouter.get("/settings", requireStaff, async (_req, res) => {
  res.json(await getSettings());
});

const rates = z.partialRecord(z.enum(MachineType), z.number().int().positive().max(1_000_000));
const settingsBody = z
  .object({
    rates: z.partialRecord(z.enum(Season), rates).optional(),
    // Stored with 4 decimals.
    bigha: z.array(z.object({ districtId: id, bighaToAcre: z.number().min(0.0001).max(10) })).optional(),
  })
  .refine((b) => b.rates || b.bigha, "Send rates or bigha");
financeRouter.post("/settings", requireAuth, owner, validate({ body: settingsBody }), async (req, res) => {
  res.json(await saveSettings(req.body));
});
