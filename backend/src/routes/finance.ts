// Owner: Gautham. Loans and subsidy, for the owner only.
// TODO Gautham: GET and POST /settings, see API.md.
import { SubsidyStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, time } from "../lib/schemas";
import { requireAuth, requireRole } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { financeService } from "../services/finance.service";

export const financeRouter = Router();

const owner = requireRole("OWNER");

const loansQuery = z.object({ machineId: id.optional(), unpaid: z.enum(["true", "false"]).optional() });
financeRouter.get("/finance/loans", requireAuth, owner, validate({ query: loansQuery }), async (req, res) => {
  const { machineId, unpaid } = req.query as z.infer<typeof loansQuery>;
  res.json(await financeService.listEmis(machineId, unpaid === "true"));
});

const withMachine = validate({ params: z.object({ machineId: id }) });
financeRouter.post("/finance/loans/:machineId/pay", requireAuth, owner, withMachine, async (req, res) => {
  res.json(await financeService.payOldestEmi(req.params.machineId as string));
});

// Not in API.md.
const emiBody = z.object({ machineId: id, dueDate: time, amount: z.number().int().positive() });
financeRouter.post("/emis", requireAuth, owner, validate({ body: emiBody }), async (req, res) => {
  const { dueDate, ...emi } = req.body as z.infer<typeof emiBody>;
  res.status(201).json(await financeService.createEmi({ ...emi, dueDate: dueDate.toISOString() }));
});

const subsidiesQuery = z.object({ status: z.enum(SubsidyStatus).optional() });
financeRouter.get("/finance/subsidies", requireAuth, owner, validate({ query: subsidiesQuery }), async (req, res) => {
  res.json(await financeService.listSubsidies((req.query as z.infer<typeof subsidiesQuery>).status));
});

const subsidyBody = z.object({ machineId: id, amount: z.number().int().positive().optional(), appliedAt: time.optional() });
financeRouter.post("/finance/subsidies", requireAuth, owner, validate({ body: subsidyBody }), async (req, res) => {
  const { appliedAt, ...claim } = req.body as z.infer<typeof subsidyBody>;
  res.status(201).json(await financeService.createSubsidy({ ...claim, appliedAt: appliedAt?.toISOString() }));
});

const statusBody = z.object({ status: z.enum(SubsidyStatus) });
financeRouter.patch(
  "/finance/subsidies/:id", requireAuth, owner, validate({ params: idParams, body: statusBody }),
  async (req, res) => {
    res.json(await financeService.updateSubsidyStatus(req.params.id as string, req.body.status));
  },
);
