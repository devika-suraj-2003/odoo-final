import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { dieselService } from '../services/diesel.service';
import { AppError } from '../services/ledger.service';
import { requireRole } from '../middleware/auth';

const router = Router();

const dieselLogSchema = z.object({
  machineId: z.number().int().positive(),
  jobId: z.number().int().positive().optional(),
  litres: z.number().positive(),
  amount: z.number().int().positive(),
  photo: z.string().min(1),
});

function handleError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// POST /api/diesel
router.post('/diesel', requireRole(['OWNER', 'MANAGER', 'OPERATOR']), async (req: Request, res: Response) => {
  const parsed = dieselLogSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    const log = await dieselService.logFill(parsed.data);
    return res.status(201).json(log);
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/diesel/leaks
router.get('/diesel/leaks', requireRole(['OWNER', 'MANAGER', 'MECHANIC']), async (_req: Request, res: Response) => {
  try {
    return res.json(await dieselService.detectLeaks());
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;