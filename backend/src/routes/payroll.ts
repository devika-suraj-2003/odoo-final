import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { payrollService } from '../services/payroll.service';
import { AppError } from '../services/ledger.service';
import { requireRole } from '../middleware/auth';

const router = Router();

const paySchema = z.object({
  operatorId: z.number().int().positive(),
  periodFrom: z.string().datetime(),
  periodTo: z.string().datetime(),
  hours: z.number().nonnegative(),
  amount: z.number().int().positive(),
});

function handleError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// GET /api/payroll?from=&to=
router.get('/payroll', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  const fromStr = req.query.from as string | undefined;
  const toStr = req.query.to as string | undefined;

  if (!fromStr || !toStr || isNaN(Date.parse(fromStr)) || isNaN(Date.parse(toStr))) {
    return res.status(400).json({ error: 'Valid ISO "from" and "to" query params are required' });
  }

  try {
    const data = await payrollService.getPayroll(new Date(fromStr), new Date(toStr));
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/payroll/pay
router.post('/payroll/pay', requireRole(['OWNER']), async (req: Request, res: Response) => {
  const parsed = paySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    const record = await payrollService.markPaid(parsed.data);
    return res.status(201).json(record);
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;