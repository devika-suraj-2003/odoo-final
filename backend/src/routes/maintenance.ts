import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { BreakdownStatus } from '@prisma/client';
import { maintenanceService } from '../services/maintenance.service';

const router = Router();

const partUsageItem = z.object({
  partId: z.string().min(1),
  qty: z.number().int().positive(),
});

const logServiceSchema = z.object({
  machineId: z.string().min(1),
  atHours: z.number().nonnegative().optional(),
  date: z.string().datetime().optional(),
  notes: z.string().max(500).optional(),
  parts: z.array(partUsageItem).optional(),
});

const createPartSchema = z.object({
  name: z.string().min(1).max(100),
  machineType: z.enum(['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']).nullable().optional(),
  stock: z.number().int().nonnegative(),
  minStock: z.number().int().nonnegative(),
});

const adjustStockSchema = z.object({
  delta: z.number().int(),
});

const reportBreakdownSchema = z.object({
  machineId: z.string().min(1),
  reportedBy: z.string().min(1),
  description: z.string().min(1).max(500),
  partId: z.string().min(1).optional(),
  photoUrl: z.string().optional(),
});

const fixBreakdownSchema = z.object({
  parts: z.array(partUsageItem).optional(),
});

// GET /api/maintenance/service-board
router.get('/maintenance/service-board', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await maintenanceService.getServiceBoard());
  } catch (err) {
    return next(err);
  }
});

// POST /api/maintenance/service
router.post('/maintenance/service', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = logServiceSchema.parse(req.body);
    return res.status(201).json(await maintenanceService.logService(data));
  } catch (err) {
    return next(err);
  }
});

// GET /api/parts?lowStock=true
router.get('/parts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lowStock = req.query.lowStock === 'true';
    return res.json(await maintenanceService.listParts(lowStock));
  } catch (err) {
    return next(err);
  }
});

// POST /api/parts
router.post('/parts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createPartSchema.parse(req.body);
    return res.status(201).json(await maintenanceService.createPart(data));
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/parts/:id/stock
router.patch('/parts/:id/stock', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { delta } = adjustStockSchema.parse(req.body);
    return res.json(await maintenanceService.adjustPartStock(String(req.params.id), delta));
  } catch (err) {
    return next(err);
  }
});

// GET /api/breakdowns?status=OPEN|FIXED
router.get('/breakdowns', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status =
      typeof req.query.status === 'string' ? (req.query.status as BreakdownStatus) : undefined;
    return res.json(await maintenanceService.listBreakdowns(status));
  } catch (err) {
    return next(err);
  }
});

// POST /api/breakdowns
router.post('/breakdowns', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = reportBreakdownSchema.parse(req.body);
    return res.status(201).json(await maintenanceService.reportBreakdown(data));
  } catch (err) {
    return next(err);
  }
});

// POST /api/breakdowns/:id/fix
router.post('/breakdowns/:id/fix', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = fixBreakdownSchema.parse(req.body ?? {});
    return res.json(await maintenanceService.fixBreakdown(String(req.params.id), data));
  } catch (err) {
    return next(err);
  }
});

export default router;