// 100 mm of rain turns waiting soybean seed drill bookings into real ones.
import { RAIN_THRESHOLD_MM } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { istDate, istDay } from "../lib/time";
import { dateText, timeText } from "../messages/format";
import { inTransaction, layOut, placedData, workMinutes } from "./bookingService";
import { bookingInclude, toBooking } from "./bookingView";
import { Calendar, lockRows, nextOpening } from "./calendar";
import { messageService } from "./messageService";
import { seasonRain } from "./rainService";

const waitingIn = (districtId: string) =>
  ({ status: "WAITING_RAIN", machineType: "SEED_DRILL", field: { districtId } }) as const;

const inTokenOrder = [{ season: "asc" as const }, { token: "asc" as const }];

/**
 * Places the district's waiting bookings in token order, from the next morning at 6:00.
 * With `save: false` nothing is written or locked, which is the preview.
 */
async function placeWaiting(tx: Db, districtId: string, save: boolean) {
  if (save) {
    const ids = await tx.booking.findMany({ where: waitingIn(districtId), select: { id: true } });
    await lockRows(tx, "Booking", ids.map((b) => b.id));
  }
  const waiting = await tx.booking.findMany({
    where: waitingIn(districtId),
    include: {
      farmer: { select: { name: true } },
      field: { select: { villageId: true, village: { select: { name: true } } } },
    },
    orderBy: inTokenOrder,
  });
  if (!waiting.length) return { placed: [], stillWaiting: [] };

  const from = nextOpening(new Date());
  const calendar = await Calendar.load(tx, {
    machineType: "SEED_DRILL", choice: {}, villageIds: waiting.map((b) => b.field.villageId), from, lock: save,
  });

  const placed = [];
  const stillWaiting: number[] = [];
  for (const { id, token, farmerId, farmer, field, unit, estQty } of waiting) {
    const minutes = workMinutes("SEED_DRILL", unit, estQty.toNumber());
    const free = calendar.nextFree(from, layOut([{ minutes, villageId: field.villageId }], calendar.travel));
    if (!free) {
      stillWaiting.push(token);
      continue;
    }
    const { team, slots: [slot] } = free;
    const { start } = slot;
    if (save) {
      await tx.booking.update({ where: { id }, data: { status: "CONFIRMED", ...placedData({ calendar, team, slot }) } });
      const vars = { token, date: dateText(start), time: timeText(start) };
      await messageService.create(farmerId, "SEED_DRILL_CONFIRMED", vars, tx);
    }
    calendar.add(team, slot, token);
    placed.push({
      bookingId: id, token, farmerName: farmer.name, villageName: field.village.name, start, machineName: team.machine.name,
    });
  }
  return { placed, stillWaiting };
}

/** true only for the rain that passes the limit, so the banner shows once. */
const crosses = (before: number, after: number) => before < RAIN_THRESHOLD_MM && after >= RAIN_THRESHOLD_MM;

async function checkDistrict(tx: Db, id: string) {
  if (!(await tx.district.findUnique({ where: { id } }))) {
    throw new HttpError(404, "District not found", { districtId: "not found" });
  }
}

export interface ReadingInput {
  districtId: string;
  mm: number;
  /** IST date, default today. */
  date?: string;
}

/** Saves a reading. Later readings above the limit also retry the bookings that found no slot before. */
export const addReading = ({ districtId, mm, date }: ReadingInput) =>
  inTransaction(async (tx) => {
    const day = date ? istDate(date).start : istDay().start;
    if (day > new Date()) throw new HttpError(400, "The date is in the future", { date: "Must not be in the future" });
    await checkDistrict(tx, districtId);
    // Two readings at once would each miss the other's millimetres, and neither would cross.
    await lockRows(tx, "District", [districtId]);

    const before = await seasonRain(districtId, undefined, tx);
    await tx.rainReading.create({ data: { districtId, date: day, mm } });
    const total = await seasonRain(districtId, undefined, tx);

    const { placed, stillWaiting } =
      total >= RAIN_THRESHOLD_MM ? await placeWaiting(tx, districtId, true) : { placed: [], stillWaiting: [] };
    const bookings = await tx.booking.findMany({
      where: { id: { in: placed.map((p) => p.bookingId) } }, include: bookingInclude, orderBy: inTokenOrder,
    });
    return {
      total,
      crossed: crosses(before, total),
      confirmed: placed.map((p) => p.token),
      stillWaiting,
      bookings: bookings.map(toBooking),
    };
  });

/** `mm` is the district total to try. Saves nothing. */
export async function previewRain(districtId: string, mm: number) {
  await checkDistrict(prisma, districtId);
  const currentMm = await seasonRain(districtId);
  const { placed, stillWaiting } =
    mm >= RAIN_THRESHOLD_MM ? await placeWaiting(prisma, districtId, false) : { placed: [], stillWaiting: [] };
  return { currentMm, crossed: crosses(currentMm, mm), bookings: placed, stillWaiting };
}
