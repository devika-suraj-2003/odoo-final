import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { toolsService } from '../services/tools.service';
import { AppError } from '../services/ledger.service';
import { requireRole } from '../middleware/auth';

const router = Router();

const checkoutSchema = z.object({
  toolId: z.number().int().positive(),
  farmerId: z.number().int().positive(),
  days: z.number().int().positive(),
  condition: z.string().min(1).max(255),
  photo: z.string().min(1),
});

const checkinSchema = z.object({
  condition: z.string().min(1).max(255),
  photo: z.string().min(1),
  damage: z.number().int().min(0),
});

function handleError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// GET /api/tools
router.get('/tools', requireRole(['OWNER', 'MANAGER']), async (_req: Request, res: Response) => {
  try {
    const data = await toolsService.listTools();
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/tools/overdue
router.get('/tools/overdue', requireRole(['OWNER', 'MANAGER']), async (_req: Request, res: Response) => {
  try {
    const data = await toolsService.listOverdue();
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/tools/checkout
router.post('/tools/checkout', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    const rental = await toolsService.checkout(parsed.data);
    return res.status(201).json(rental);
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/tools/:rentalId/checkin
router.post('/tools/:rentalId/checkin', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  const rentalId = Number(req.params.rentalId);
  if (!Number.isInteger(rentalId) || rentalId <= 0) {
    return res.status(400).json({ error: 'Invalid rentalId' });
  }
  const parsed = checkinSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    const result = await toolsService.checkin(rentalId, parsed.data);
    return res.json(result);
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;