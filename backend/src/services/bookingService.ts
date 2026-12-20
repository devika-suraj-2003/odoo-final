import { Prisma, type BookingStatus, type Crop, type MachineType, type Season, type Unit } from "@prisma/client";
import { WORK_RATE } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { addMinutes, istDate } from "../lib/time";
import { dateText, machineLabel, timeText } from "../messages/format";
import { bookingInclude, toBooking } from "./bookingView";
import { Calendar, inWorkingHours, lockRows, nextOpening, type Choice, type Clash, type Slot, type Team, type Travel } from "./calendar";
import { messageService } from "./messageService";
import { cropSeason, getRate, seasonFor } from "./pricingService";
import { enoughRain } from "./rainService";

export interface BookingLine {
  farmerId: string;
  fieldId: string;
  /** Hours or acres. Left out, an ACRE booking covers the whole field. */
  estQty?: number;
}

interface CommonInput {
  lines: BookingLine[];
  machineType: MachineType;
  groupId?: string | null;
  rate?: number | null;
  priceOverrideReason?: string | null;
}

export interface BookingInput extends CommonInput, Choice {
  /** null only for lines that wait for rain. */
  start: Date | null;
  /** Single line only. Worked out from the quantity when missing. */
  end?: Date | null;
  requestId?: string | null;
}

export interface BulkInput extends CommonInput {
  start: Date;
}

interface PreparedLine {
  farmerId: string;
  fieldId: string;
  villageId: string;
  crop: Crop;
  groupId: string | null;
  season: Season;
  unit: Unit;
  rate: number;
  standardRate: number;
  estQty: number;
  minutes: number;
  waitsForRain: boolean;
}

// ---------- Before the clash check ----------

export const workMinutes = (machineType: MachineType, unit: Unit, qty: number) =>
  Math.ceil((unit === "HOUR" ? qty : qty / WORK_RATE[machineType]) * 60);

async function prepareLines(tx: Db, input: CommonInput, start: Date | null, lock: boolean): Promise<PreparedLine[]> {
  if (input.groupId && !(await tx.farmerGroup.findUnique({ where: { id: input.groupId } }))) {
    throw new HttpError(404, "Group not found", { groupId: "not found" });
  }
  const lines: PreparedLine[] = [];
  for (const [i, line] of input.lines.entries()) {
    const field = await tx.field.findUnique({ where: { id: line.fieldId }, include: { farmer: true } });
    if (!field) throw new HttpError(404, "Field not found", { [`lines.${i}.fieldId`]: "not found" });
    const { farmer } = field;
    if (farmer.id !== line.farmerId) {
      throw new HttpError(400, "This field belongs to another farmer", { [`lines.${i}.fieldId`]: "not this farmer's field" });
    }
    if (input.groupId && farmer.groupId !== input.groupId) {
      throw new HttpError(400, `${farmer.name} is not in this group`, { [`lines.${i}.farmerId`]: "not in the group" });
    }

    const season = start ? seasonFor(start) : cropSeason(field.crop);
    const needsRain = input.machineType === "SEED_DRILL" && field.crop === "SOYBEAN";
    // Waits for a rain reading that is being saved now, which would otherwise miss this booking.
    if (needsRain && lock) await lockRows(tx, "District", [field.districtId]);

    const { rate, unit } = await getRate(input.machineType, season, farmer.groupId, tx);
    const estQty = line.estQty ?? (unit === "ACRE" ? field.acres.toNumber() : undefined);
    if (!estQty) throw new HttpError(400, "Enter the hours", { [`lines.${i}.estQty`]: "Required" });

    lines.push({
      farmerId: farmer.id,
      fieldId: field.id,
      villageId: field.villageId,
      crop: field.crop,
      groupId: farmer.groupId,
      season,
      unit,
      rate: input.rate ?? rate,
      standardRate: rate,
      estQty,
      minutes: workMinutes(input.machineType, unit, estQty),
      waitsForRain: needsRain && !(await enoughRain(field.districtId, start ?? undefined, tx)),
    });
  }
  return lines;
}

function checkPrice(lines: PreparedLine[], reason?: string | null) {
  const changed = lines.find((l) => l.rate !== l.standardRate);
  if (changed && !reason) {
    throw new HttpError(400, `The rate is Rs ${changed.standardRate}. Give a reason to change it.`, {
      priceOverrideReason: "Required when the rate is changed",
    });
  }
}

/** The lines one after another, with travel in between. What does not fit today starts the next morning. */
export const layOut = (lines: Pick<PreparedLine, "minutes" | "villageId">[], travel: Travel) => (start: Date) => {
  const slots: Slot[] = [];
  for (const { minutes, villageId } of lines) {
    const previous = slots.at(-1);
    let at = previous ? addMinutes(previous.end, travel(previous.villageId, villageId)) : start;
    if (previous && !inWorkingHours(at, addMinutes(at, minutes))) at = nextOpening(at);
    slots.push({ start: at, end: addMinutes(at, minutes), villageId });
  }
  return slots;
};

interface Plan {
  calendar: Calendar;
  team: Team | null;
  slots: Slot[];
  clash: (Clash & { nextFree: Date | null }) | null;
}

/** A team for a job that starts at `start`, or the clash and the next free start. */
export function arrange(calendar: Calendar, start: Date, toSlots: (start: Date) => Slot[]): Plan {
  const slots = toSlots(start);
  const { team, clash } = calendar.findTeam(slots);
  if (team) return { calendar, team, slots, clash: null };
  const nextFree = calendar.nextFree(start, toSlots)?.slots[0].start ?? null;
  return { calendar, team: null, slots, clash: { ...clash, nextFree } };
}

/** Finds a team for the lines that can be booked now, or the clash. null when all of them wait for rain. */
async function planJobs(tx: Db, input: BookingInput, lines: PreparedLine[], lock: boolean): Promise<Plan | null> {
  const jobs = lines.filter((l) => !l.waitsForRain);
  if (!jobs.length) return null;

  const { start, end, machineType } = input;
  if (!start) throw new HttpError(400, "Choose a start time", { start: "Required" });
  if (end) {
    if (input.lines.length > 1) throw new HttpError(400, "End time is only for a single booking", { end: "Not allowed" });
    if (end <= start) throw new HttpError(400, "End must be after start", { end: "Must be after start" });
    jobs[0].minutes = (end.getTime() - start.getTime()) / 60_000;
  }

  const villageIds = [...new Set(jobs.map((j) => j.villageId))];
  const calendar = await Calendar.load(tx, { machineType, choice: input, villageIds, from: start, lock });
  return arrange(calendar, start, layOut(jobs, calendar.travel));
}

export function clashError({ nextFree, ...clash }: NonNullable<Plan["clash"]>) {
  const problem = { leave: "is on leave", status: "is broken or in service" };
  const text = clash.what === "leave" || clash.what === "status" ? problem[clash.what] : "is already booked";
  return new HttpError(409, `${clash.name} ${text}`, { clash: { ...clash, nextFree } });
}

// ---------- Saving ----------

/** One transaction at a time may give out or swap these numbers. Released when it ends. */
export async function lockTokens(tx: Db, series: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`token:${series}`}))`;
}

export async function nextToken(tx: Db, machineType: MachineType, season: Season) {
  await lockTokens(tx, `${machineType}:${season}`);
  const { _max } = await tx.booking.aggregate({ where: { machineType, season }, _max: { token: true } });
  return Math.max(_max.token ?? 0, 0) + 1;
}

interface PlacedJob {
  calendar: Calendar;
  team: Team;
  slot: Slot;
}

/** The booking columns that hold a machine, an operator and a time. */
export const placedData = ({ calendar, team, slot }: PlacedJob) => ({
  machineId: team.machine.id,
  tractorId: team.tractor?.id ?? null,
  operatorId: team.operator.id,
  start: slot.start,
  end: slot.end,
  travelMinutesBefore: calendar.travelBefore(team, slot),
});

interface SaveInput {
  input: CommonInput;
  line: PreparedLine;
  userId: string;
  /** Missing when the booking has no time yet. */
  job?: PlacedJob;
}

async function saveLine(tx: Db, { input, line, userId, job }: SaveInput) {
  const { machineType } = input;
  const { villageId: _village, minutes: _minutes, waitsForRain, standardRate, ...data } = line;
  const overridden = line.rate !== standardRate;
  const token = await nextToken(tx, machineType, line.season);

  const booking = toBooking(
    await tx.booking.create({
      data: {
        ...data,
        token,
        machineType,
        status: job ? "CONFIRMED" : waitsForRain ? "WAITING_RAIN" : "REQUESTED",
        priceOverrideReason: overridden ? input.priceOverrideReason : null,
        createdBy: userId,
        ...(job && placedData(job)),
      },
      include: bookingInclude,
    }),
  );
  job?.calendar.add(job.team, job.slot, token);

  if (overridden) {
    await tx.auditLog.create({
      data: {
        userId, action: "PRICE_OVERRIDE", entity: "Booking", entityId: booking.id,
        reason: `Rs ${standardRate} to Rs ${line.rate}: ${input.priceOverrideReason}`,
      },
    });
  }

  const machine = machineLabel[machineType];
  const { textHi, textEn } = job
    ? await messageService.create(
        line.farmerId, "BOOKING_CONFIRMED",
        { machine, token, date: dateText(job.slot.start), time: timeText(job.slot.start) }, tx,
      )
    : await messageService.create(line.farmerId, waitsForRain ? "RAIN_WAITING" : "TOKEN_ISSUED", { machine, token }, tx);

  return { booking, message: { farmerName: booking.farmerName, phone: booking.farmerPhone, token, textHi, textEn } };
}

/** P2002: token taken. P2034 and 40P01: deadlock or write conflict. */
function canRetry(err: unknown) {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    (err.code === "P2002" || err.code === "P2034" || (err.code === "P2010" && err.meta?.code === "40P01"))
  );
}

/** All or nothing. A failed statement ends a Postgres transaction, so a retry has to run the whole thing again. */
export async function inTransaction<T>(run: (tx: Db) => Promise<T>): Promise<T> {
  const attempt = () => prisma.$transaction(run, { maxWait: 10_000, timeout: 20_000 });
  try {
    return await attempt();
  } catch (err) {
    if (!canRetry(err)) throw err;
    return attempt();
  }
}

// ---------- Used by the routes ----------

/** The status is part of the update, so one request can never become two bookings. */
async function markBooked(tx: Db, id: string, farmerId: string) {
  const request = await tx.request.findUnique({ where: { id } });
  if (!request) throw new HttpError(404, "Request not found", { requestId: "not found" });
  const { count } = await tx.request.updateMany({
    where: { id, status: { not: "BOOKED" } },
    data: { status: "BOOKED", farmerId: request.farmerId ?? farmerId, closedReason: null, lostDemand: false },
  });
  if (!count) throw new HttpError(409, "This request is already booked", { requestId: "already booked" });
}

/** Books every line or none. Throws the 409 clash if anything is in the way. */
export const createBooking = (input: BookingInput, userId: string) =>
  inTransaction(async (tx) => {
    const lines = await prepareLines(tx, input, input.start, true);
    checkPrice(lines, input.priceOverrideReason);
    const plan = await planJobs(tx, input, lines, true);
    if (plan?.clash) throw clashError(plan.clash);

    const slots = [...(plan?.slots ?? [])];
    const saved = [];
    for (const line of lines) {
      const job = line.waitsForRain ? undefined : { calendar: plan!.calendar, team: plan!.team!, slot: slots.shift()! };
      saved.push(await saveLine(tx, { input, line, userId, job }));
    }

    if (input.requestId) await markBooked(tx, input.requestId, lines[0].farmerId);
    return { bookings: saved.map((s) => s.booking), messages: saved.map((s) => s.message) };
  });

/** Live check for the form. Saves nothing and locks nothing. */
export async function checkBooking(input: BookingInput) {
  const plan = await planJobs(prisma, input, await prepareLines(prisma, input, input.start, false), false);
  return plan?.clash ?? null;
}

/** Sarpanch group: each line gets the earliest free slot from `start`. Lines without one still get a token. */
export const createGroupBookings = (input: BulkInput, userId: string) =>
  inTransaction(async (tx) => {
    const lines = await prepareLines(tx, input, input.start, true);
    checkPrice(lines, input.priceOverrideReason);

    const jobs = lines.filter((l) => !l.waitsForRain);
    const calendar = jobs.length
      ? await Calendar.load(tx, {
          machineType: input.machineType, choice: {}, villageIds: jobs.map((j) => j.villageId), from: input.start, lock: true,
        })
      : null;

    const saved = [];
    for (const line of lines) {
      const free = line.waitsForRain ? null : calendar!.nextFree(input.start, layOut([line], calendar!.travel));
      const job = free ? { calendar: calendar!, team: free.team, slot: free.slots[0] } : undefined;
      saved.push(await saveLine(tx, { input, line, userId, job }));
    }
    const bookings = saved.map((s) => s.booking);
    return {
      booked: bookings.filter((b) => b.status === "CONFIRMED"),
      waiting: bookings.filter((b) => b.status !== "CONFIRMED"),
      messages: saved.map((s) => s.message),
    };
  });

export interface NextFreeInput {
  machineType: MachineType;
  from: Date;
  villageId: string;
  estQty: number;
}

/** Earliest slot with a machine (and tractor) and an operator all free. */
export async function nextFree({ machineType, from, villageId, estQty }: NextFreeInput) {
  if (!(await prisma.village.findUnique({ where: { id: villageId } }))) throw new HttpError(404, "Village not found");
  const { unit } = await getRate(machineType, seasonFor(from));
  const minutes = workMinutes(machineType, unit, estQty);

  const calendar = await Calendar.load(prisma, { machineType, choice: {}, villageIds: [villageId], from, lock: false });
  const free = calendar.nextFree(from, (start) => [{ start, end: addMinutes(start, minutes), villageId }]);
  if (!free) throw new HttpError(404, "Nothing is free in the next 7 days");

  const { team, slots } = free;
  const short = (r: { id: string; name: string } | null) => r && { id: r.id, name: r.name };
  return {
    start: slots[0].start,
    end: slots[0].end,
    travelMinutesBefore: calendar.travelBefore(team, slots[0]),
    machine: short(team.machine),
    tractor: short(team.tractor),
    operator: short(team.operator),
  };
}

export interface MoveInput extends Choice {
  start?: Date;
}

/**
 * New time, machine or operator, with the same clash check as a new booking. The length of the job stays the same.
 * An id that is left out keeps its value, and null means "pick a free one".
 */
export const moveBooking = (id: string, change: MoveInput) =>
  inTransaction(async (tx) => {
    await lockRows(tx, "Booking", [id]);
    const booking = await tx.booking.findUnique({ where: { id }, include: { field: true } });
    if (!booking) throw new HttpError(404, "Booking not found");
    const { status, machineType, field } = booking;
    if (!["REQUESTED", "WAITING_RAIN", "CONFIRMED"].includes(status)) {
      throw new HttpError(409, "This booking can no longer be changed", { status });
    }
    const start = change.start ?? booking.start;
    if (!start) throw new HttpError(400, "Choose a start time", { start: "Required" });
    if (status === "WAITING_RAIN" && !(await enoughRain(field.districtId, start, tx))) {
      throw new HttpError(409, "This booking is still waiting for rain", { status });
    }

    const minutes =
      booking.start && booking.end
        ? (booking.end.getTime() - booking.start.getTime()) / 60_000
        : workMinutes(machineType, booking.unit, booking.estQty.toNumber());
    const keep = (next: string | null | undefined, current: string | null) => (next === undefined ? current : next);
    const choice = {
      machineId: keep(change.machineId, booking.machineId),
      tractorId: keep(change.tractorId, booking.tractorId),
      operatorId: keep(change.operatorId, booking.operatorId),
    };
    const calendar = await Calendar.load(tx, {
      machineType, choice, villageIds: [field.villageId], from: start, lock: true, ignoreBookingId: id,
    });
    const plan = arrange(calendar, start, layOut([{ minutes, villageId: field.villageId }], calendar.travel));
    if (plan.clash) throw clashError(plan.clash);

    const row = await tx.booking.update({
      where: { id },
      data: { status: "CONFIRMED", ...placedData({ calendar, team: plan.team!, slot: plan.slots[0] }) },
      include: bookingInclude,
    });
    if (status !== "CONFIRMED" || start.getTime() !== booking.start?.getTime()) {
      const vars = { machine: machineLabel[machineType], token: row.token, date: dateText(start), time: timeText(start) };
      await messageService.create(row.farmerId, "BOOKING_CONFIRMED", vars, tx);
    }
    return toBooking(row);
  });

export interface BookingFilter {
  date?: string;
  /** IST dates, both included. WAITING_RAIN bookings have no start, so they are always in the range. */
  from?: string;
  to?: string;
  status?: BookingStatus;
  machineType?: MachineType;
  farmerId?: string;
  search?: string;
  page: number;
  limit: number;
}

export async function listBookings({ date, from, to, search, page, limit, ...exact }: BookingFilter) {
  const day = date ? istDate(date) : null;
  const range = { gte: from ? istDate(from).start : undefined, lt: to ? istDate(to).end : undefined };
  const where: Prisma.BookingWhereInput = {
    ...exact,
    ...(day && { start: { gte: day.start, lt: day.end } }),
    AND: [
      from || to ? { OR: [{ start: range }, { status: "WAITING_RAIN" }] } : {},
      search
        ? { OR: [{ farmer: { name: { contains: search, mode: "insensitive" } } }, { farmer: { phone: { contains: search } } }] }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: bookingInclude,
      orderBy: [{ start: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.booking.count({ where }),
  ]);
  return { items: rows.map(toBooking), total };
}

async function loadBooking(tx: Db, id: string) {
  const row = await tx.booking.findUnique({ where: { id }, include: bookingInclude });
  if (!row) throw new HttpError(404, "Booking not found");
  return toBooking(row);
}

export const getBooking = (id: string) => loadBooking(prisma, id);

/** Frees the machine, tractor and operator: only CONFIRMED and IN_PROGRESS bookings hold them. */
export const cancelBooking = (id: string, reason: string, userId: string) =>
  prisma.$transaction(async (tx) => {
    const { status } = await loadBooking(tx, id);
    // The status is checked again in the update, in case the operator starts the job right now.
    const { count } = await tx.booking.updateMany({
      where: { id, status: { in: ["REQUESTED", "WAITING_RAIN", "CONFIRMED"] } },
      data: { status: "CANCELLED" },
    });
    if (!count) throw new HttpError(409, "This booking can no longer be cancelled", { status });
    await tx.auditLog.create({ data: { userId, action: "BOOKING_CANCELLED", entity: "Booking", entityId: id, reason } });
    return loadBooking(tx, id);
  });

export interface FreeSlotsInput {
  machineType: MachineType;
  /** The day, YYYY-MM-DD in India time */
  date: string;
  villageId: string;
  estQty: number;
}

/** Every start time on that day with a machine (and tractor) and an operator all free, so only these are offered. */
export async function freeSlots({ machineType, date, villageId, estQty }: FreeSlotsInput) {
  if (!(await prisma.village.findUnique({ where: { id: villageId } }))) throw new HttpError(404, "Village not found");
  const { start: dayStart, end: until } = istDate(date);
  const from = new Date(Math.max(dayStart.getTime(), Date.now() + 30 * 60_000));
  const { unit } = await getRate(machineType, seasonFor(dayStart));
  const minutes = workMinutes(machineType, unit, estQty);
  const calendar = await Calendar.load(prisma, { machineType, choice: {}, villageIds: [villageId], from, lock: false });
  const short = (r: { id: string; name: string } | null) => r && { id: r.id, name: r.name };
  return calendar.freeStarts(from, until, (start) => [{ start, end: addMinutes(start, minutes), villageId }]).map(({ team, slots }) => ({
    start: slots[0].start,
    end: slots[0].end,
    machine: short(team.machine),
    tractor: short(team.tractor),
    operator: short(team.operator),
  }));
}
