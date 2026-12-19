import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { ledgerService, AppError } from '../services/ledger.service';
import { requireRole } from '../middleware/auth';

const router = Router();

const paymentSchema = z.object({
  farmerId: z.number().int().positive(),
  amount: z.number().int().positive(),
  method: z.enum(['CASH', 'UPI', 'AFTER_MANDI']),
  expectedMandiDate: z.string().datetime().optional(),
  note: z.string().max(255).optional(),
});

function handleError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}

// GET /api/farmers/:id/bill
router.get('/farmers/:id/bill', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  try {
    const farmerId = Number(req.params.id);
    if (!Number.isInteger(farmerId) || farmerId <= 0) {
      return res.status(400).json({ error: 'Invalid farmer id' });
    }
    const bill = await ledgerService.getBill(farmerId);
    return res.json(bill);
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/bill/:token (public)
router.get('/bill/:token', async (req: Request, res: Response) => {
  try {
    const bill = await ledgerService.getPublicBillByToken(req.params.token);
    return res.json(bill);
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/payments
router.post('/payments', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
  }
  try {
    const result = await ledgerService.payment(parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/khata?villageId=
router.get('/khata', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  try {
    const villageId = req.query.villageId ? Number(req.query.villageId) : undefined;
    if (req.query.villageId && (!Number.isInteger(villageId) || (villageId as number) <= 0)) {
      return res.status(400).json({ error: 'Invalid villageId' });
    }
    const data = await ledgerService.getKhata(villageId);
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

// GET /api/reminders
router.get('/reminders', requireRole(['OWNER', 'MANAGER']), async (_req: Request, res: Response) => {
  try {
    const data = await ledgerService.getReminders();
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

// POST /api/reminders/:farmerId/send
router.post('/reminders/:farmerId/send', requireRole(['OWNER', 'MANAGER']), async (req: Request, res: Response) => {
  try {
    const farmerId = Number(req.params.farmerId);
    if (!Number.isInteger(farmerId) || farmerId <= 0) {
      return res.status(400).json({ error: 'Invalid farmer id' });
    }
    const data = await ledgerService.sendReminder(farmerId);
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;