import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ledgerService } from '../services/ledger.service';

const router = Router();

const paymentSchema = z.object({
  farmerId: z.string().min(1),
  amount: z.number().int().positive(),
  method: z.enum(['CASH', 'UPI', 'AFTER_MANDI']),
  expectedMandiDate: z.string().datetime().optional(),
  note: z.string().max(255).optional(),
});

// GET /api/farmers/:id/bill
router.get('/farmers/:id/bill', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bill = await ledgerService.getBill(String(req.params.id));
    return res.json(bill);
  } catch (err) {
    return next(err);
  }
});

// GET /api/bill/:token (public)
router.get('/bill/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bill = await ledgerService.getPublicBillByToken(String(req.params.token));
    return res.json(bill);
  } catch (err) {
    return next(err);
  }
});

// POST /api/payments
router.post('/payments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = paymentSchema.parse(req.body);
    const result = await ledgerService.payment(data);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

// GET /api/khata?villageId=
router.get('/khata', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const villageId = typeof req.query.villageId === 'string' ? req.query.villageId : undefined;
    const data = await ledgerService.getKhata(villageId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

// GET /api/reminders
router.get('/reminders', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await ledgerService.getReminders();
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

// POST /api/reminders/:farmerId/send
router.post('/reminders/:farmerId/send', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await ledgerService.sendReminder(String(req.params.farmerId));
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

export default router;