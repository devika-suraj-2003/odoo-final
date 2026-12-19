// Moves confirmed bookings that cannot keep their slot. Breakdowns and rain delays both use it.
import type { Prisma } from "@prisma/client";
import type { Db } from "../lib/prisma";
import { dateText, machineLabel, timeText } from "../messages/format";
import type { MessageEvent } from "../messages/templates";
import { inTransaction, layOut, placedData } from "./bookingService";
import { Calendar, lockRows } from "./calendar";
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
