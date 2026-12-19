// After a wheat harvest the straw is left in the field. A straw reaper booking keeps the farmer from burning it.
import type { Job } from "@prisma/client";
import { prisma, type Db } from "../lib/prisma";
import { bookingInclude, toBooking } from "./bookingView";
import { nextToken } from "./bookingService";
import { messageService } from "./messageService";
import { getRate } from "./pricingService";

/** Bookings the manager can still confirm with PATCH /bookings/:id. */
export async function listSuggestions() {
  const rows = await prisma.booking.findMany({
    where: { machineType: "STRAW_REAPER", status: "REQUESTED", suggestedFromJobId: { not: null } },
    include: bookingInclude,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toBooking);
}

/** Called inside the job confirm of every harvester job. Suggests one booking for a wheat field. */
export async function onHarvestDone(job: Job, tx: Db = prisma): Promise<void> {
  const harvest = await tx.booking.findUniqueOrThrow({ where: { id: job.bookingId }, include: { field: true } });
  if (harvest.crop !== "WHEAT") return;
  if (await tx.booking.findFirst({ where: { suggestedFromJobId: job.id } })) return;

  const { season, groupId, farmerId, fieldId, crop, createdBy, field } = harvest;
  // Without a price there is nothing to suggest, and the farmer's harvest bill must still go through.
  const key = { machineType: "STRAW_REAPER", season } as const;
  if (!(await tx.rateCard.findUnique({ where: { machineType_season: key } }))) return;

  const { rate, unit } = await getRate("STRAW_REAPER", season, groupId, tx);
  await tx.booking.create({
    data: {
      ...key, farmerId, fieldId, groupId, crop, createdBy, rate, unit,
      token: await nextToken(tx, "STRAW_REAPER", season),
      estQty: job.acresDone ?? field.acres,
      status: "REQUESTED",
      suggestedFromJobId: job.id,
    },
  });
  await messageService.create(farmerId, "STUBBLE_WARNING", {}, tx);
}

export const strawReaperService = { onHarvestDone, listSuggestions };
