// Moves confirmed bookings: after a breakdown, for wet fields, and to drive less.
import type { Prisma } from "@prisma/client";
import { HttpError } from "../lib/errors";
import type { Db } from "../lib/prisma";
import { addMinutes, istDay } from "../lib/time";
import { dateText, machineLabel, timeText } from "../messages/format";
import type { MessageEvent } from "../messages/templates";
import { arrange, clashError, inTransaction, layOut, placedData } from "./bookingService";
import { Calendar, lockRows, type Slot } from "./calendar";
import { messageService } from "./messageService";

const include = {
  farmer: { select: { name: true } },
  field: { select: { villageId: true } },
} satisfies Prisma.BookingInclude;
export type Movable = Prisma.BookingGetPayload<{ include: typeof include }> & { start: Date; end: Date };

/**
 * Confirmed bookings that are not over yet, in start order, locked until the transaction ends.
 * One that should have started by now but has not is included: that farmer is waiting too.
 */
export async function lockMovable(tx: Db, filter: Prisma.BookingWhereInput): Promise<Movable[]> {
  const where = { AND: [filter, { status: "CONFIRMED" as const, start: { not: null }, end: { gt: new Date() } }] };
  const lock = async () => lockRows(tx, "Booking", (await tx.booking.findMany({ where, select: { id: true } })).map((b) => b.id));
  await lock();
  await lockRows(tx, "Machine", (await tx.machine.findMany({ select: { id: true } })).map((m) => m.id));
  // Nobody can book a machine any more, but someone may have while we waited for the locks.
  await lock();
  const rows = await tx.booking.findMany({ where, include, orderBy: [{ start: "asc" }, { id: "asc" }] });
  return rows as Movable[];
}

/**
 * Puts the booking at `start`, or else in the next free slot after it, and tells the farmer.
 * Keeps its machine, tractor and operator where they are free. Returns null, and changes nothing, if 7 days have no room.
 */
export async function reschedule(tx: Db, booking: Movable, start: Date, event: MessageEvent) {
  const { id, token, machineType, farmerId, field } = booking;
  const { villageId } = field;
  const now = new Date();
  const from = start > now ? start : now;
  const calendar = await Calendar.load(tx, {
    machineType, choice: {}, prefer: booking, villageIds: [villageId], from, lock: true, ignoreBookingId: id,
  });
  const minutes = (booking.end.getTime() - booking.start.getTime()) / 60_000;
  const toSlots = layOut([{ minutes, villageId }], calendar.travel);

  // The exact time first, also outside working hours: a manager may have chosen it.
  const team = start > now ? calendar.findTeam(toSlots(start)).team : null;
  const free = team ? { team, slots: toSlots(start) } : calendar.nextFree(from, toSlots);
  if (!free) return null;

  const slot = free.slots[0];
  await tx.booking.update({ where: { id }, data: placedData({ calendar, team: free.team, slot }) });
  const vars = { machine: machineLabel[machineType], token, date: dateText(slot.start), time: timeText(slot.start) };
  const message = await messageService.create(farmerId, event, vars, tx);
  return { start: slot.start, team: free.team, message };
}

/**
 * One machine's jobs of one day in another order, to drive less. They share the same start times, and a job
 * starts later only when the one before it is not finished. Everyone whose time changes is told.
 */
export const reorderJobs = (orderedIds: string[]) =>
  inTransaction(async (tx) => {
    await lockRows(tx, "Booking", orderedIds);
    const rows = await tx.booking.findMany({ where: { id: { in: orderedIds } }, include });
    if (rows.length < orderedIds.length) throw new HttpError(404, "Booking not found", { orderedIds: "not found" });
    const started = rows.find((b) => b.status !== "CONFIRMED" || !b.start || !b.end);
    if (started) throw new HttpError(409, `#${started.token} can no longer be moved`, { status: started.status });

    const jobs = orderedIds.map((id) => rows.find((b) => b.id === id) as Movable);
    const starts = jobs.map((b) => b.start).sort((a, b) => a.getTime() - b.getTime());
    const day = istDay(starts[0]);
    if (jobs.some((b) => b.machineId !== jobs[0].machineId)) {
      throw new HttpError(400, "These bookings use different machines", { orderedIds: "different machines" });
    }
    if (starts.some((at) => at >= day.end)) {
      throw new HttpError(400, "These bookings are on different days", { orderedIds: "different days" });
    }
    if (day.end <= new Date()) throw new HttpError(400, "This day is over", { orderedIds: "in the past" });

    // Out of the calendar first, so they only clash with other work and not with their own old times.
    await tx.booking.updateMany({ where: { id: { in: orderedIds } }, data: { status: "REQUESTED" } });
    let previous: Slot | null = null;
    for (const [i, booking] of jobs.entries()) {
      const { id, token, machineType, machineId, tractorId, operatorId, farmerId, field: { villageId } } = booking;
      const calendar = await Calendar.load(tx, {
        machineType, choice: { machineId, tractorId, operatorId }, villageIds: [villageId], from: day.start, lock: true,
      });
      const ready: Date = previous ? addMinutes(previous.end, calendar.travel(previous.villageId, villageId)) : starts[i];
      const start = ready > starts[i] ? ready : starts[i];
      const minutes = (booking.end.getTime() - booking.start.getTime()) / 60_000;
      const plan = arrange(calendar, start, layOut([{ minutes, villageId }], calendar.travel));
      if (plan.clash) throw clashError(plan.clash);

      const slot = plan.slots[0];
      await tx.booking.update({ where: { id }, data: { status: "CONFIRMED", ...placedData({ calendar, team: plan.team!, slot }) } });
      if (slot.start.getTime() !== booking.start.getTime()) {
        const vars = { machine: machineLabel[machineType], token, date: dateText(slot.start), time: timeText(slot.start) };
        await messageService.create(farmerId, "BOOKING_CONFIRMED", vars, tx);
      }
      previous = slot;
    }
  });

/** The booking as the "needs manager" lists show it. */
export const toWaiting = ({ id, token, farmer, start }: Movable) => ({ bookingId: id, token, farmerName: farmer.name, start });

/** Runs the real thing and rolls it back, so a preview can never differ from what is saved. */
export async function dryRun<T>(run: (tx: Db) => Promise<T>): Promise<T> {
  const rollback = new Error("rollback");
  let result: T;
  try {
    await inTransaction(async (tx) => {
      result = await run(tx);
      throw rollback;
    });
  } catch (err) {
    if (err !== rollback) throw err;
  }
  return result!;
}
