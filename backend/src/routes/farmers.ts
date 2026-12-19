// Owner: Athul. Endpoints are listed in API.md under "File: farmers.ts".
import { AreaUnit, Crop, Language, MachineType, RequestSource, RequestStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { id, idParams, name, paging, phone } from "../lib/schemas";
import { istDate } from "../lib/time";
import { requireAuth, requireStaff } from "../middleware/auth";
import { receiveFile } from "../middleware/upload";
import { validate } from "../middleware/validate";
import * as farmerService from "../services/farmerService";
import * as fieldService from "../services/fieldService";
import * as groupService from "../services/groupService";
import * as placeService from "../services/placeService";
import { cropSeason, getRate, seasonFor } from "../services/pricingService";
import * as requestService from "../services/requestService";

export const farmersRouter = Router();

const withId = validate({ params: idParams });

// ---------- Farmers ----------

const farmerBody = z.object({
  name,
  phone,
  villageId: id,
  language: z.enum(Language).optional(),
  groupId: id.nullish(),
});

// The farmers page and voice booking ask for everyone at once.
const farmerQuery = z.object({ ...paging, limit: z.coerce.number().int().min(1).max(5000).default(50), villageId: id.optional() });
farmersRouter.get("/farmers", requireStaff, validate({ query: farmerQuery }), async (req, res) => {
  res.json(await farmerService.listFarmers(req.query as unknown as z.infer<typeof farmerQuery>));
});

farmersRouter.get("/farmers/by-phone/:phone", requireStaff, validate({ params: z.object({ phone }) }), async (req, res) => {
  res.json(await farmerService.farmerByPhone(req.params.phone as string));
});

farmersRouter.get("/farmers/:id", requireStaff, withId, async (req, res) => {
  res.json(await farmerService.getFarmer(req.params.id as string));
});

farmersRouter.post("/farmers", requireStaff, validate({ body: farmerBody }), async (req, res) => {
  res.status(201).json(await farmerService.createFarmer(req.body));
});

farmersRouter.patch("/farmers/:id", requireStaff, withId, validate({ body: farmerBody.partial() }), async (req, res) => {
  res.json(await farmerService.updateFarmer(req.params.id as string, req.body));
});

// ---------- Fields ----------

const fieldBody = z.object({
  farmerId: id,
  name,
  villageId: id,
  districtId: id,
  enteredValue: z.number().positive().max(10_000),
  enteredUnit: z.enum(AreaUnit),
  crop: z.enum(Crop),
});
const fieldPatch = fieldBody.omit({ farmerId: true }).partial();

farmersRouter.post("/fields", requireStaff, validate({ body: fieldBody }), async (req, res) => {
  res.status(201).json(await fieldService.createField(req.body));
});

farmersRouter.patch("/fields/:id", requireStaff, withId, validate({ body: fieldPatch }), async (req, res) => {
  res.json(await fieldService.updateField(req.params.id as string, req.body));
});

// ---------- Groups and rates ----------

const groupBody = z.object({
  name,
  leaderFarmerId: id,
  memberIds: z.array(id).optional(),
  rates: z.partialRecord(z.enum(MachineType), z.number().int().positive()).optional(),
});

farmersRouter.get("/groups", requireStaff, async (_req, res) => {
  res.json(await groupService.listGroups());
});

farmersRouter.get("/groups/:id/members", requireStaff, withId, async (req, res) => {
  res.json(await groupService.groupMembers(req.params.id as string));
});

farmersRouter.post("/groups", requireStaff, validate({ body: groupBody }), async (req, res) => {
  res.status(201).json(await groupService.createGroup(req.body));
});

farmersRouter.patch("/groups/:id", requireStaff, withId, validate({ body: groupBody.partial() }), async (req, res) => {
  res.json(await groupService.updateGroup(req.params.id as string, req.body));
});

farmersRouter.delete("/groups/:id", requireStaff, withId, async (req, res) => {
  await groupService.deleteGroup(req.params.id as string);
  res.status(204).end();
});

const quoteQuery = z.object({
  farmerId: id,
  machineType: z.enum(MachineType),
  date: z.iso.date().optional(),
  crop: z.enum(Crop).optional(),
  estQty: z.coerce.number().positive(),
});
farmersRouter.get("/rates/quote", requireStaff, validate({ query: quoteQuery }), async (req, res) => {
  const q = req.query as unknown as z.infer<typeof quoteQuery>;
  const farmer = await prisma.farmer.findUnique({ where: { id: q.farmerId } });
  if (!farmer) throw new HttpError(404, "Farmer not found");
  const season = q.date ? seasonFor(istDate(q.date).start) : cropSeason(q.crop ?? "OTHER");
  const rate = await getRate(q.machineType, season, farmer.groupId);
  res.json({ ...rate, season, amount: Math.round(rate.rate * q.estQty) });
});

// ---------- Requests inbox ----------

const requestsQuery = z.object({
  ...paging,
  status: z.enum(RequestStatus).optional(),
  source: z.enum(RequestSource).optional(),
});
farmersRouter.get("/requests", requireStaff, validate({ query: requestsQuery }), async (req, res) => {
  res.json(await requestService.listRequests(req.query as unknown as z.infer<typeof requestsQuery>));
});

const requestBody = z.object({
  source: z.enum(RequestSource),
  phone,
  note: z.string().trim().max(1000).nullish(),
  machineType: z.enum(MachineType).nullish(),
  audioUrl: z.string().regex(/^\/uploads\/[\w.-]+$/, "Upload the file first with POST /uploads").nullish(),
});
farmersRouter.post("/requests", requireStaff, validate({ body: requestBody }), async (req, res) => {
  res.status(201).json(await requestService.createRequest(req.body));
});

const requestPatch = z
  .object({
    // BOOKED is set by the booking itself, through requestId.
    status: z.enum(["CALLED_BACK", "CLOSED"]),
    closedReason: z.string().trim().min(3, "Give a reason").max(300).nullish(),
    lostDemand: z.boolean().optional(),
    machineType: z.enum(MachineType).nullish(),
  })
  .refine((r) => r.status !== "CLOSED" || r.closedReason, { path: ["closedReason"], message: "Required to close a request" });
farmersRouter.patch("/requests/:id", requireStaff, withId, validate({ body: requestPatch }), async (req, res) => {
  res.json(await requestService.updateRequest(req.params.id as string, req.body));
});

farmersRouter.post("/uploads", requireAuth, receiveFile, (req, res) => {
  res.status(201).json({ url: `/uploads/${req.file!.filename}` });
});

// ---------- Places ----------

farmersRouter.get("/districts", requireAuth, async (_req, res) => {
  res.json(await placeService.listDistricts());
});

const villageQuery = z.object({ districtId: id.optional() });
farmersRouter.get("/villages", requireAuth, validate({ query: villageQuery }), async (req, res) => {
  res.json(await placeService.listVillages((req.query as z.infer<typeof villageQuery>).districtId));
});

const distanceQuery = z.object({ from: id, to: id });
farmersRouter.get("/villages/distance", requireAuth, validate({ query: distanceQuery }), async (req, res) => {
  const { from, to } = req.query as z.infer<typeof distanceQuery>;
  res.json(await placeService.distance(from, to));
});
