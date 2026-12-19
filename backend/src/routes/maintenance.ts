import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { MachineType } from '@prisma/client';
import { maintenanceService } from '../services/maintenance.service';
import { AppError } from '../services/ledger.service';
import { requireRole } from '../middleware/auth';

const router = Router();

const machineTypeEnum = z.enum(['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']);

const serviceSchema = z.object({
  atHours: z.number().nonnegative(),
  notes: z.string().max(500).optional(),
  parts: z
    .array(
      z.object({
        partId: z.number().int().positive(),
        qty: z.number().int().positive(),
      })
    )
    .default([]),
});

const createPartSchema = z.object({
  name: z.string().min(1).max(120),
  machineType: machineTypeEnum,
  stock: z.number().int().min(0),
  minStock: z.number().int().min(0),
});

const updatePartSchema = createPartSchema.partial();

const fixBreakdownSchema = z.object({
  parts: z
    .array(
      z.object({
        partId: z.number().int().positive(),
        qty: z.number().int().positive(),
      })
    )
    .optional(),
});

function handleError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// GET /api/maintenance/due
router.get('/maintenance/due', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (_req: Request, res: Response) => {
  try {
    return res.json(await maintenanceService.getServiceDue());
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/machines/:id/service
router.post('/machines/:id/service', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  const machineId = Number(req.params.id);
  if (!Number.isInteger(machineId) || machineId <= 0) {
    return res.status(400).json({ error: 'Invalid machine id' });
  }
  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    return res.status(201).json(await maintenanceService.recordService(machineId, parsed.data));
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/parts
router.get('/parts', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  try {
    const mt = req.query.machineType as MachineType | undefined;
    if (mt && !machineTypeEnum.safeParse(mt).success) {
      return res.status(400).json({ error: 'Invalid machineType' });
    }
    return res.json(await maintenanceService.listParts(mt));
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/parts/preseason?machineType=
router.get('/parts/preseason', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  try {
    const mt = req.query.machineType as MachineType | undefined;
    if (mt && !machineTypeEnum.safeParse(mt).success) {
      return res.status(400).json({ error: 'Invalid machineType' });
    }
    return res.json(await maintenanceService.getPreseasonParts(mt));
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/parts
router.post('/parts', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  const parsed = createPartSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    return res.status(201).json(await maintenanceService.createPart(parsed.data));
  } catch (err) {
    return handleError(res, err);
  }
});

// PATCH /api/parts/:id
router.patch('/parts/:id', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid part id' });
  }
  const parsed = updatePartSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    return res.json(await maintenanceService.updatePart(id, parsed.data));
  } catch (err) {
    return handleError(res, err);
  }
});

// DELETE /api/parts/:id
router.delete('/parts/:id', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid part id' });
  }
  try {
    return res.json(await maintenanceService.deletePart(id));
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/mechanic/alerts
router.get('/mechanic/alerts', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (_req: Request, res: Response) => {
  try {
    return res.json(await maintenanceService.getMechanicAlerts());
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/breakdowns/:id/fix
router.post('/breakdowns/:id/fix', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid breakdown id' });
  }
  const parsed = fixBreakdownSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    return res.json(await maintenanceService.fixBreakdown(id, parsed.data));
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;