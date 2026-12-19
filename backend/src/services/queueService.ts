import { MachineType, type BookingStatus } from "@prisma/client";
import { RAIN_THRESHOLD_MM } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { istDay } from "../lib/time";
import { machineLabel } from "../messages/format";
import { inTransaction, lockTokens } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import { lockRows } from "./calendar";
import { messageService } from "./messageService";
import { rainTotals } from "./rainService";

const WAITING: BookingStatus[] = ["WAITING_RAIN", "REQUESTED"];

const loadBoard = (machineTypes?: MachineType[]) =>
  prisma.booking.findMany({
    where: {
      machineType: { in: machineTypes },
      OR: [
        { status: { in: ["IN_PROGRESS", ...WAITING] } },
        { status: "CONFIRMED", start: { gte: istDay().start } },
      ],
    },
    select: {
      id: true, token: true, season: true, machineType: true, status: true, start: true,
      field: { select: { village: { select: { name: true } } } },
    },
    orderBy: [{ season: "asc" }, { token: "asc" }],
  });

/** The queue of one machine type in the order the board shows it: booked jobs by time, then the waiting tokens. */
function inOrder(rows: Awaited<ReturnType<typeof loadBoard>>) {
  return {
    next: rows.filter((b) => b.status === "CONFIRMED").sort((a, b) => a.start!.getTime() - b.start!.getTime()),
    waiting: rows.filter((b) => WAITING.includes(b.status)),
  };
}

/** Place in the queue by booking id, 1 is next. Bookings that are not waiting are left out. */
export async function queuePositions(machineTypes: MachineType[]): Promise<Map<string, number>> {
  const rows = await loadBoard(machineTypes);
  return new Map(
    machineTypes.flatMap((type) => {
      const { next, waiting } = inOrder(rows.filter((b) => b.machineType === type));
      return [...next, ...waiting].map((b, i) => [b.id, i + 1] as const);
    }),
  );
}

/** The public token board. Only tokens and villages: no names, phones or ids. */
export async function publicQueue() {
  const [bookings, rain] = await Promise.all([loadBoard(), rainTotals()]);

  return {
    updatedAt: new Date(),
    rain: rain.map(({ districtName, mm }) => ({ districtName, mm, threshold: RAIN_THRESHOLD_MM })),
    queues: Object.values(MachineType).map((machineType) => {
      const rows = bookings.filter((b) => b.machineType === machineType);
      const { next, waiting } = inOrder(rows);
      const entry = (b: (typeof rows)[number]) => ({ token: b.token, season: b.season, villageName: b.field.village.name });
      return {
        machineType,
        nowServing: rows.filter((b) => b.status === "IN_PROGRESS").map(entry),
        next: next.map((b) => ({ ...entry(b), start: b.start })),
        waiting: waiting.map((b) => ({ ...entry(b), reason: b.status === "WAITING_RAIN" ? "RAIN" : "SLOT" })),
      };
    }),
  };
}

export interface QueueMove {
  direction: "UP" | "DOWN";
  reason: string;
}

/** Swaps tokens with the neighbour in the same part of the queue. Booked times stay as they are. */
export const moveInQueue = (id: string, { direction, reason }: QueueMove, userId: string) =>
  inTransaction(async (tx) => {
    const found = await tx.booking.findUnique({ where: { id } });
    if (!found) throw new HttpError(404, "Booking not found");
    const { machineType, season } = found;
    await lockTokens(tx, `${machineType}:${season}`);
    await lockRows(tx, "Booking", [id]);

    const booking = await tx.booking.findUniqueOrThrow({ where: { id } });
    const group = [WAITING, ["CONFIRMED" as const]].find((statuses) => statuses.includes(booking.status));
    if (!group) throw new HttpError(409, "This booking is no longer in the queue", { status: booking.status });

    const up = direction === "UP";
    const neighbour = await tx.booking.findFirst({
      where: { machineType, season, status: { in: group }, token: up ? { lt: booking.token } : { gt: booking.token } },
      orderBy: { token: up ? "desc" : "asc" },
    });
    if (!neighbour) throw new HttpError(409, `This booking is already ${up ? "first" : "last"}`, { direction });

    // Tokens are unique, so the first one steps aside to a free negative number.
    const { _min } = await tx.booking.aggregate({ where: { machineType, season }, _min: { token: true } });
    await tx.booking.update({ where: { id }, data: { token: Math.min(_min.token ?? 0, 0) - 1 } });
    const other = await tx.booking.update({
      where: { id: neighbour.id }, data: { token: booking.token }, include: bookingInclude,
    });
    const moved = await tx.booking.update({
      where: { id }, data: { token: neighbour.token, queueOverrideReason: reason }, include: bookingInclude,
    });

    await tx.auditLog.create({
      data: {
        userId, action: "QUEUE_MOVED", entity: "Booking", entityId: id,
        reason: `#${booking.token} to #${neighbour.token}: ${reason}`,
      },
    });
    // Both farmers were told another number before.
    for (const { farmerId, token } of [moved, other]) {
      await messageService.create(farmerId, "TOKEN_ISSUED", { machine: machineLabel[machineType], token }, tx);
    }
    return { items: [moved, other].sort((a, b) => a.token - b.token).map(toBooking) };
  });
