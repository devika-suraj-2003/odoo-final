import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { dieselService } from '../services/diesel.service';

const router = Router();

const logDieselSchema = z.object({
  machineId: z.string().min(1),
  jobId: z.string().min(1).optional(),
  litres: z.number().positive(),
  amount: z.number().int().positive(),
  photoUrl: z.string().optional(),
  at: z.string().datetime().optional(),
});

// GET /api/diesel?machineId=
router.get('/diesel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const machineId = typeof req.query.machineId === 'string' ? req.query.machineId : undefined;
    return res.json(await dieselService.list(machineId));
  } catch (err) {
    return next(err);
  }
});

// POST /api/diesel
router.post('/diesel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = logDieselSchema.parse(req.body);
    return res.status(201).json(await dieselService.log(data));
  } catch (err) {
    return next(err);
  }
});

export default router;