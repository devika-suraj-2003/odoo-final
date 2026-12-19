import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { dashboardService } from '../services/dashboard.service';
import { strawReaperService } from '../services/strawReaper.service';

const router = Router();

const createStrawReaperSchema = z.object({
  jobId: z.string().min(1),
  createdBy: z.string().min(1),
  start: z.string().datetime().optional(),
});

// GET /api/dashboard
router.get('/dashboard', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await dashboardService.getOwnerDashboard());
  } catch (err) {
    return next(err);
  }
});

// GET /api/lost-demand
router.get('/lost-demand', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await dashboardService.getLostDemand());
  } catch (err) {
    return next(err);
  }
});

// GET /api/f/:passbookToken (public digital passbook)
router.get('/f/:passbookToken', async (req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await dashboardService.getPublicPassbook(String(req.params.passbookToken)));
  } catch (err) {
    return next(err);
  }
});

// GET /api/straw-reaper/suggestions
router.get('/straw-reaper/suggestions', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    return res.json(await strawReaperService.listSuggestions());
  } catch (err) {
    return next(err);
  }
});

// POST /api/straw-reaper/suggestions
router.post('/straw-reaper/suggestions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createStrawReaperSchema.parse(req.body);
    return res.status(201).json(await strawReaperService.createFromHarvesterJob(data));
  } catch (err) {
    return next(err);
  }
});

export default router;