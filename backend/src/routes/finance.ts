import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SubsidyStatus } from '@prisma/client';
import { financeService } from '../services/finance.service';

const router = Router();

const createEmiSchema = z.object({
  machineId: z.string().min(1),
  dueDate: z.string().datetime(),
  amount: z.number().int().positive(),
});

const createSubsidySchema = z.object({
  machineId: z.string().min(1),
  amount: z.number().int().positive().optional(),
  appliedAt: z.string().datetime().optional(),
});

const updateSubsidyStatusSchema = z.object({
  status: z.enum(['APPLIED', 'APPROVED', 'RECEIVED']),
});

// GET /api/emis?machineId=&unpaid=true
router.get('/emis', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const machineId = typeof req.query.machineId === 'string' ? req.query.machineId : undefined;
    const unpaidOnly = req.query.unpaid === 'true';
    return res.json(await financeService.listEmis(machineId, unpaidOnly));
  } catch (err) {
    return next(err);
  }
});

// POST /api/emis
router.post('/emis', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createEmiSchema.parse(req.body);
    return res.status(201).json(await financeService.createEmi(data));
  } catch (err) {
    return next(err);
  }
});

// POST /api/emis/:id/pay
router.post('/emis/:id/pay', async (req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await financeService.payEmi(String(req.params.id)));
  } catch (err) {
    return next(err);
  }
});

// GET /api/subsidies?status=APPLIED|APPROVED|RECEIVED
router.get('/subsidies', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status =
      typeof req.query.status === 'string' ? (req.query.status as SubsidyStatus) : undefined;
    return res.json(await financeService.listSubsidies(status));
  } catch (err) {
    return next(err);
  }
});

// POST /api/subsidies
router.post('/subsidies', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createSubsidySchema.parse(req.body);
    return res.status(201).json(await financeService.createSubsidy(data));
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/subsidies/:id/status
router.patch('/subsidies/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = updateSubsidyStatusSchema.parse(req.body);
    return res.json(await financeService.updateSubsidyStatus(String(req.params.id), status));
  } catch (err) {
    return next(err);
  }
});

export default router;