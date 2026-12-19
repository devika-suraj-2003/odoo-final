import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ToolStatus } from '@prisma/client';
import { toolService } from '../services/tool.service';

const router = Router();

const createToolSchema = z.object({
  code: z.string().min(1).max(50),
  type: z.enum(['SPRAYER', 'PUMP']),
});

const checkoutSchema = z.object({
  toolId: z.string().min(1),
  farmerId: z.string().min(1),
  days: z.number().int().positive(),
  outCondition: z.string().min(1).max(255),
  outPhoto: z.string().min(1),
  deposit: z.number().int().nonnegative().optional(),
});

const checkinSchema = z.object({
  inCondition: z.string().min(1).max(255),
  inPhoto: z.string().optional(),
  damage: z.number().int().nonnegative().optional(),
  markDamaged: z.boolean().optional(),
});

// GET /api/tools?status=IN_STORE|OUT|DAMAGED
router.get('/tools', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status =
      typeof req.query.status === 'string' ? (req.query.status as ToolStatus) : undefined;
    const data = await toolService.list(status);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

// POST /api/tools
router.post('/tools', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createToolSchema.parse(req.body);
    const tool = await toolService.create(data);
    return res.status(201).json(tool);
  } catch (err) {
    return next(err);
  }
});

// POST /api/tool-rentals/checkout
router.post('/tool-rentals/checkout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = checkoutSchema.parse(req.body);
    const rental = await toolService.checkout(data);
    return res.status(201).json(rental);
  } catch (err) {
    return next(err);
  }
});

// POST /api/tool-rentals/:id/checkin
router.post('/tool-rentals/:id/checkin', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = checkinSchema.parse(req.body);
    const result = await toolService.checkin(String(req.params.id), data);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;