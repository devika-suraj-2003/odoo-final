// Bookings, the day schedule and operator leave. The rules are in services/bookingService.ts and services/calendar.ts.
import { BookingStatus, MachineStatus, MachineType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { id, idParams, paging, time } from "../lib/schemas";
import { requireAuth, requireStaff } from "../middleware/auth";
import { validate } from "../middleware/validate";
import * as bookingService from "../services/bookingService";
import * as leaveService from "../services/leaveService";
import { reorderJobs } from "../services/rescheduleService";
import { freeNow, schedule } from "../services/scheduleService";

export const bookingsRouter = Router();

const withId = validate({ params: idParams });
const reason = z.string().trim().min(3, "Give a reason").max(300);
const line = z.object({ farmerId: id, fieldId: id, estQty: z.number().positive().max(1000).optional() });

// ---------- Bookings ----------

const common = {
  lines: z.array(line).min(1).max(50),
  machineType: z.enum(MachineType),
  groupId: id.nullish(),
  rate: z.number().int().positive().nullish(),
  priceOverrideReason: z.string().trim().max(300).nullish(),
};
const bookingBody = z.object({
  ...common,
  machineId: id.nullish(),
  tractorId: id.nullish(),
  operatorId: id.nullish(),
  start: time.nullable(),
  end: time.nullish(),
  requestId: id.nullish(),
});
const bulkBody = z.object({ ...common, start: time });

bookingsRouter.post("/bookings", requireStaff, validate({ body: bookingBody }), async (req, res) => {
  res.status(201).json(await bookingService.createBooking(req.body, req.user!.id));
});

bookingsRouter.post("/bookings/check", requireStaff, validate({ body: bookingBody }), async (req, res) => {
  res.json(await bookingService.checkBooking(req.body));
});

bookingsRouter.post("/bookings/bulk", requireStaff, validate({ body: bulkBody }), async (req, res) => {
  res.status(201).json(await bookingService.createGroupBookings(req.body, req.user!.id));
});

const bookingsLimit = z.coerce.number().int().min(1).max(1000).optional();
const bookingsQuery = z
  .object({
    ...paging,
    limit: bookingsLimit,
    /** Same as limit. */
    pageSize: bookingsLimit,
    date: z.iso.date().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    status: z.enum(BookingStatus).optional(),
    machineType: z.enum(MachineType).optional(),
    farmerId: id.optional(),
  })
  .transform(({ pageSize, limit, ...query }) => ({ ...query, limit: limit ?? pageSize ?? 50 }));
bookingsRouter.get("/bookings", requireStaff, validate({ query: bookingsQuery }), async (req, res) => {
  res.json(await bookingService.listBookings(req.query as unknown as z.infer<typeof bookingsQuery>));
});

const nextFreeQuery = z.object({
  machineType: z.enum(MachineType),
  from: time,
  villageId: id,
  estQty: z.coerce.number().positive().max(1000),
});
const freeSlotsQuery = z.object({
  machineType: z.enum(MachineType),
  date: z.iso.date(),
  villageId: id,
  estQty: z.coerce.number().positive().max(1000),
});
/** Only the start times that are free on that day: the booking form offers nothing else. */
bookingsRouter.get("/bookings/free-slots", requireStaff, validate({ query: freeSlotsQuery }), async (req, res) => {
  res.json(await bookingService.freeSlots(req.query as unknown as z.infer<typeof freeSlotsQuery>));
});

bookingsRouter.get("/bookings/next-free", requireStaff, validate({ query: nextFreeQuery }), async (req, res) => {
  res.json(await bookingService.nextFree(req.query as unknown as z.infer<typeof nextFreeQuery>));
});

bookingsRouter.get("/bookings/:id", requireStaff, withId, async (req, res) => {
  res.json(await bookingService.getBooking(req.params.id as string));
});

const moveBody = z
  .object({
    status: z.literal("CONFIRMED"),
    start: time,
    machineId: id.nullable(),
    tractorId: id.nullable(),
    operatorId: id.nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Nothing to change");
bookingsRouter.patch("/bookings/:id", requireStaff, withId, validate({ body: moveBody }), async (req, res) => {
  const { status: _status, ...change } = req.body as z.infer<typeof moveBody>;
  res.json(await bookingService.moveBooking(req.params.id as string, change));
});

const cancelBody = z.object({ reason });
bookingsRouter.post("/bookings/:id/cancel", requireStaff, withId, validate({ body: cancelBody }), async (req, res) => {
  res.json(await bookingService.cancelBooking(req.params.id as string, req.body.reason, req.user!.id));
});

// ---------- Machines and the day board ----------

const machinesQuery = z.object({ type: z.enum(MachineType).optional(), status: z.enum(MachineStatus).optional() });
bookingsRouter.get("/machines", requireAuth, validate({ query: machinesQuery }), async (req, res) => {
  const machines = await prisma.machine.findMany({
    where: req.query as z.infer<typeof machinesQuery>,
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  res.json(machines);
});

const scheduleQuery = z.object({ date: z.iso.date(), view: z.enum(["machine", "operator"]) });
bookingsRouter.get("/schedule", requireStaff, validate({ query: scheduleQuery }), async (req, res) => {
  const { date, view } = req.query as z.infer<typeof scheduleQuery>;
  res.json(await schedule(date, view));
});

const freeQuery = z.object({ at: time.optional() });
bookingsRouter.get("/schedule/free", requireStaff, validate({ query: freeQuery }), async (req, res) => {
  res.json(await freeNow((req.query as z.infer<typeof freeQuery>).at));
});

const reorderBody = z.object({
  orderedIds: z.array(id).min(1).max(50).refine((ids) => new Set(ids).size === ids.length, "The same booking is in the list twice"),
});
bookingsRouter.post("/schedule/reorder", requireStaff, validate({ body: reorderBody }), async (req, res) => {
  await reorderJobs(req.body.orderedIds);
  res.status(204).end();
});

// ---------- Operator leave ----------

const leavesQuery = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), operatorId: id.optional() });
bookingsRouter.get("/leaves", requireStaff, validate({ query: leavesQuery }), async (req, res) => {
  res.json(await leaveService.listLeaves(req.query as z.infer<typeof leavesQuery>));
});

const leaveBody = z.object({ operatorId: id, from: time, to: time, reason });
bookingsRouter.post("/leaves", requireStaff, validate({ body: leaveBody }), async (req, res) => {
  res.status(201).json(await leaveService.createLeave(req.body));
});

const leavePatch = leaveBody.omit({ operatorId: true }).partial();
bookingsRouter.patch("/leaves/:id", requireStaff, withId, validate({ body: leavePatch }), async (req, res) => {
  res.json(await leaveService.updateLeave(req.params.id as string, req.body));
});

bookingsRouter.delete("/leaves/:id", requireStaff, withId, async (req, res) => {
  await leaveService.deleteLeave(req.params.id as string);
  res.status(204).end();
});
