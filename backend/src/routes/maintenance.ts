// Owner: Gautham. Service, parts and the mechanic's side of breakdowns.
// TODO Gautham: GET /machines/:id, GET /parts/preseason, PATCH and DELETE /parts/:id, see API.md.
import { BreakdownStatus, MachineType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, photo, time } from "../lib/schemas";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { maintenanceService } from "../services/maintenance.service";
import { storePhoto } from "../services/photoService";
import { strawReaperService } from "../services/strawReaperService";

export const maintenanceRouter = Router();

const mechanicOrStaff = requireRole("MECHANIC", "MANAGER", "OWNER");
const withId = validate({ params: idParams });

// ---------- Service ----------

maintenanceRouter.get("/maintenance/due", requireAuth, mechanicOrStaff, async (_req, res) => {
  res.json(await maintenanceService.getServiceBoard());
});

const serviceBody = z
  .object({
    atHours: z.number().nonnegative().optional(),
    date: time.optional(),
    notes: z.string().trim().max(500).optional(),
    parts: z.array(z.object({ partId: id, qty: z.number().int().positive() })).optional(),
  })
  .prefault({});
maintenanceRouter.post(
  "/machines/:id/service", requireAuth, mechanicOrStaff, withId, validate({ body: serviceBody }),
  async (req, res) => {
    res.json(await maintenanceService.logService({ ...req.body, machineId: req.params.id as string }));
  },
);

// ---------- Parts ----------

const partsQuery = z.object({ lowStock: z.enum(["true", "false"]).optional() });
maintenanceRouter.get("/parts", requireAuth, validate({ query: partsQuery }), async (req, res) => {
  res.json(await maintenanceService.listParts(req.query.lowStock === "true"));
});

const partBody = z.object({
  name: z.string().trim().min(1).max(100),
  machineType: z.enum(MachineType).nullish(),
  stock: z.number().int().nonnegative(),
  minStock: z.number().int().nonnegative(),
});
maintenanceRouter.post("/parts", requireAuth, mechanicOrStaff, validate({ body: partBody }), async (req, res) => {
  res.status(201).json(await maintenanceService.createPart(req.body));
});

const adjustBody = z.object({ delta: z.number().int() });
maintenanceRouter.post(
  "/parts/:id/adjust", requireAuth, mechanicOrStaff, withId, validate({ body: adjustBody }),
  async (req, res) => {
    res.json(await maintenanceService.adjustPartStock(req.params.id as string, req.body.delta));
  },
);

// ---------- Breakdowns ----------

const breakdownsQuery = z.object({ status: z.enum(BreakdownStatus).optional() });
maintenanceRouter.get("/breakdowns", requireAuth, mechanicOrStaff, validate({ query: breakdownsQuery }), async (req, res) => {
  res.json(await maintenanceService.listBreakdowns((req.query as z.infer<typeof breakdownsQuery>).status));
});

// Not in API.md: POST /op/breakdown will replace it, which also moves the bookings of the machine.
const breakdownBody = z.object({
  machineId: id,
  description: z.string().trim().min(1).max(500),
  partId: id.optional(),
  photoUrl: photo.optional(),
});
maintenanceRouter.post("/breakdowns", requireAuth, validate({ body: breakdownBody }), async (req, res) => {
  const photoUrl = req.body.photoUrl && (await storePhoto(req.body.photoUrl));
  res.status(201).json(await maintenanceService.reportBreakdown({ ...req.body, photoUrl, reportedBy: req.user!.id }));
});

const repairBody = z.union(
  [z.object({ repairStarted: z.literal(true) }), z.object({ status: z.literal("FIXED") })],
  "Send repairStarted: true, or status: FIXED",
);
maintenanceRouter.patch(
  "/breakdowns/:id", requireAuth, mechanicOrStaff, withId, validate({ body: repairBody }),
  async (req, res) => {
    const breakdownId = req.params.id as string;
    res.json(await ("status" in req.body ? maintenanceService.fixBreakdown(breakdownId) : maintenanceService.startRepair(breakdownId)));
  },
);

// ---------- Straw reaper ----------

maintenanceRouter.get("/reaper/suggestions", requireStaff, async (_req, res) => {
  res.json(await strawReaperService.listSuggestions());
});
