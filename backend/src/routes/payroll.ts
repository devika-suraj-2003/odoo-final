// Owner: Gautham. Operator pay.
import { Router } from "express";
import { z } from "zod";
import { id, paging } from "../lib/schemas";
import { istDate, istWeek } from "../lib/time";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { generatePayment, listPayments, myWeek, payPeriod, payrollWeek } from "../services/payroll.service";

export const payrollRouter = Router();

const dates = { from: z.iso.date().optional(), to: z.iso.date().optional() };
type Dates = { from?: string; to?: string };
const bothOrNone = ({ from, to }: Dates) => !from === !to;
const inOrder = ({ from, to }: Dates) => !from || !to || from <= to;

/** Both days count. Without dates it is this week, Monday to Sunday. */
const periodOf = ({ from, to }: Dates) => (from && to ? { start: istDate(from).start, end: istDate(to).end } : istWeek());

payrollRouter.get("/op/pay", requireAuth, requireRole("OPERATOR"), async (req, res) => {
  res.json(await myWeek(req.user!.id));
});

const weekQuery = z.object(dates).refine(bothOrNone, "Send both dates or none").refine(inOrder, "from must be before to");
payrollRouter.get("/payroll/week", requireStaff, validate({ query: weekQuery }), async (req, res) => {
  res.json(await payrollWeek(periodOf(req.query as Dates)));
});

const payrollQuery = z.object({ operatorId: id.optional(), page: paging.page, limit: paging.limit });
payrollRouter.get("/payroll", requireStaff, validate({ query: payrollQuery }), async (req, res) => {
  res.json(await listPayments(req.query as unknown as z.infer<typeof payrollQuery>));
});

const generateBody = z
  .object({ operatorId: id, ...dates })
  .refine(bothOrNone, "Send both dates or none")
  .refine(inOrder, "from must be before to");
payrollRouter.post("/payroll/generate", requireStaff, validate({ body: generateBody }), async (req, res) => {
  res.status(201).json(await generatePayment(req.body.operatorId, periodOf(req.body)));
});

const payBody = weekQuery.prefault({});
payrollRouter.post(
  "/payroll/:operatorId/pay", requireStaff, validate({ params: z.object({ operatorId: id }), body: payBody }),
  async (req, res) => {
    await payPeriod(req.params.operatorId as string, periodOf(req.body));
    res.status(204).end();
  },
);
