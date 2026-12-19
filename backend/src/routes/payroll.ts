import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { payrollService } from '../services/payroll.service';

const router = Router();

const generatePayrollSchema = z.object({
  operatorId: z.string().min(1),
  periodFrom: z.string().datetime(),
  periodTo: z.string().datetime(),
});

// GET /api/payroll?operatorId=
router.get('/payroll', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const operatorId = typeof req.query.operatorId === 'string' ? req.query.operatorId : undefined;
    return res.json(await payrollService.list(operatorId));
  } catch (err) {
    return next(err);
  }
});

// POST /api/payroll/generate
router.post('/payroll/generate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = generatePayrollSchema.parse(req.body);
    return res.status(201).json(await payrollService.generate(data));
  } catch (err) {
    return next(err);
  }
});

// POST /api/payroll/:id/pay
router.post('/payroll/:id/pay', async (req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await payrollService.markPaid(String(req.params.id)));
  } catch (err) {
    return next(err);
  }
});

export default router;