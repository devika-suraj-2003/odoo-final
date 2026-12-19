// Wet fields: every confirmed booking of a village moves a few days.
import { HttpError } from "../lib/errors";
import type { Db } from "../lib/prisma";
import { DAY } from "../lib/time";
import { inTransaction } from "./bookingService";
import { dryRun, lockMovable, reschedule, toWaiting } from "./rescheduleService";

export interface RainDelayInput {
  villageId: string;
  days: number;
}

async function delay(tx: Db, { villageId, days }: RainDelayInput) {
  if (!(await tx.village.findUnique({ where: { id: villageId } }))) {
    throw new HttpError(404, "Village not found", { villageId: "not found" });
  }
  const moves = [];
  const needsManager = [];
  // The last one first, so each booking leaves its slot before an earlier one needs it.
  for (const booking of (await lockMovable(tx, { field: { villageId } })).reverse()) {
    const moved = await reschedule(tx, booking, new Date(booking.start.getTime() + days * DAY), "RAIN_DELAY");
    if (!moved) {
      needsManager.unshift(toWaiting(booking));
      continue;
    }
    const { textHi, textEn } = moved.message;
    moves.unshift({
      bookingId: booking.id,
      token: booking.token,
      farmerName: booking.farmer.name,
      oldStart: booking.start,
      newStart: moved.start,
      textHi,
      textEn,
    });
  }
  return { moves, needsManager };
}

export const delayVillage = (input: RainDelayInput) => inTransaction((tx) => delay(tx, input));
export const previewDelay = (input: RainDelayInput) => dryRun((tx) => delay(tx, input));
