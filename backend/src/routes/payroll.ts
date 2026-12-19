// Owner: Gautham. Operator pay.
// TODO Gautham: GET /op/pay and GET /payroll/week, see API.md.
import { Router } from "express";
import { z } from "zod";
import { id, time } from "../lib/schemas";
import { istDate, istWeek } from "../lib/time";
import { requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { payrollService } from "../services/payroll.service";

export const payrollRouter = Router();

// GET /payroll and POST /payroll/generate are not in API.md.
const payrollQuery = z.object({ operatorId: id.optional() });
payrollRouter.get("/payroll", requireStaff, validate({ query: payrollQuery }), async (req, res) => {
  res.json(await payrollService.list((req.query as z.infer<typeof payrollQuery>).operatorId));
});

const generateBody = z.object({ operatorId: id, periodFrom: time, periodTo: time });
payrollRouter.post("/payroll/generate", requireStaff, validate({ body: generateBody }), async (req, res) => {
  const { operatorId, periodFrom, periodTo } = req.body as z.infer<typeof generateBody>;
  const period = { periodFrom: periodFrom.toISOString(), periodTo: periodTo.toISOString() };
  res.status(201).json(await payrollService.generate({ operatorId, ...period }));
});

const payBody = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .partial()
  .refine((b) => !b.from === !b.to, "Send both dates or none")
  .prefault({});
payrollRouter.post(
  "/payroll/:operatorId/pay", requireStaff, validate({ params: z.object({ operatorId: id }), body: payBody }),
  async (req, res) => {
    const week = istWeek();
    const from = req.body.from ? istDate(req.body.from).start : week.start;
    const to = req.body.to ? istDate(req.body.to).end : week.end;
    await payrollService.payPeriod(req.params.operatorId as string, from, to);
    res.status(204).end();
  },
);
