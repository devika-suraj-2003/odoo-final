// Owner: Gautham. Service, parts and the mechanic's side of breakdowns.
import { BreakdownStatus, MachineType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { id, idParams, photo } from "../lib/schemas";
import { requireAuth, requireRole, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  adjustStock, createPart, deletePart, getMachine, listBreakdowns, listParts, listPreseason, listServiceDue, logService,
  reportBreakdown, updateBreakdown, updatePart,
} from "../services/maintenance.service";
import { storePhoto } from "../services/photoService";
import { strawReaperService } from "../services/strawReaperService";

export const maintenanceRouter = Router();

const mechanicOrStaff = requireRole("MECHANIC", "MANAGER", "OWNER");
const withId = validate({ params: idParams });

// ---------- Service ----------

maintenanceRouter.get("/machines/:id", requireAuth, withId, async (req, res) => {
  res.json(await getMachine(req.params.id as string));
});

maintenanceRouter.get("/maintenance/due", requireAuth, mechanicOrStaff, async (_req, res) => {
  res.json(await listServiceDue());
});

const serviceBody = z
  .object({
    atHours: z.number().nonnegative().max(1_000_000).optional(),
    notes: z.string().trim().max(500).optional(),
    parts: z.array(z.object({ partId: id, qty: z.number().int().positive().max(1000) })).max(50).optional(),
  })
  .prefault({});
maintenanceRouter.post(
  "/machines/:id/service", requireAuth, mechanicOrStaff, withId, validate({ body: serviceBody }),
  async (req, res) => {
    res.json(await logService(req.params.id as string, req.body));
  },
);

// ---------- Parts ----------

const partsQuery = z.object({ lowStock: z.enum(["true", "false"]).optional() });
maintenanceRouter.get("/parts", requireAuth, validate({ query: partsQuery }), async (req, res) => {
  res.json(await listParts(req.query.lowStock === "true"));
});

const preseasonQuery = z.object({ machineType: z.enum(MachineType).optional() });
maintenanceRouter.get(
  "/parts/preseason", requireAuth, mechanicOrStaff, validate({ query: preseasonQuery }),
  async (req, res) => {
    res.json(await listPreseason((req.query as z.infer<typeof preseasonQuery>).machineType));
  },
);

const stock = z.number().int().nonnegative().max(100_000);
const partBody = z.object({
  name: z.string().trim().min(1).max(100),
  machineType: z.enum(MachineType).nullish(),
  stock,
  minStock: stock,
});
maintenanceRouter.post("/parts", requireAuth, mechanicOrStaff, validate({ body: partBody }), async (req, res) => {
  res.status(201).json(await createPart(req.body));
});

const partChange = partBody.omit({ stock: true }).partial().refine((b) => Object.keys(b).length, "Nothing to change");
maintenanceRouter.patch("/parts/:id", requireAuth, mechanicOrStaff, withId, validate({ body: partChange }), async (req, res) => {
  res.json(await updatePart(req.params.id as string, req.body));
});

const adjustBody = z.object({ delta: z.number().int().min(-100_000).max(100_000) });
maintenanceRouter.post(
  "/parts/:id/adjust", requireAuth, mechanicOrStaff, withId, validate({ body: adjustBody }),
  async (req, res) => {
    res.json(await adjustStock(req.params.id as string, req.body.delta));
  },
);

maintenanceRouter.delete("/parts/:id", requireAuth, mechanicOrStaff, withId, async (req, res) => {
  await deletePart(req.params.id as string);
  res.status(204).end();
});

// ---------- Breakdowns ----------

const breakdownsQuery = z.object({ status: z.enum(BreakdownStatus).optional() });
maintenanceRouter.get("/breakdowns", requireAuth, mechanicOrStaff, validate({ query: breakdownsQuery }), async (req, res) => {
  res.json(await listBreakdowns((req.query as z.infer<typeof breakdownsQuery>).status));
});

// To be replaced by POST /op/breakdown, which also moves the bookings of the machine.
const breakdownBody = z.object({
  machineId: id,
  description: z.string().trim().min(1).max(500),
  partId: id.optional(),
  photoUrl: photo.optional(),
});
maintenanceRouter.post("/breakdowns", requireAuth, validate({ body: breakdownBody }), async (req, res) => {
  const photoUrl = req.body.photoUrl && (await storePhoto(req.body.photoUrl));
  res.status(201).json(await reportBreakdown({ ...req.body, photoUrl, reportedBy: req.user!.id }));
});

const repairBody = z.union(
  [z.object({ repairStarted: z.literal(true) }), z.object({ status: z.literal("FIXED") })],
  "Send repairStarted: true, or status: FIXED",
);
maintenanceRouter.patch(
  "/breakdowns/:id", requireAuth, mechanicOrStaff, withId, validate({ body: repairBody }),
  async (req, res) => {
    res.json(await updateBreakdown(req.params.id as string, "status" in req.body ? "FIXED" : "STARTED"));
  },
);

// ---------- Straw reaper ----------

maintenanceRouter.get("/reaper/suggestions", requireStaff, async (_req, res) => {
  res.json(await strawReaperService.listSuggestions());
});
