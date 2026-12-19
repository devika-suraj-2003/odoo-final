// TODO Gautham: suggest a STRAW_REAPER booking (status REQUESTED, suggestedFromJobId = job.id) for the
// same field within 2 days, and send STUBBLE_WARNING with messageService.create().
import type { Job } from "@prisma/client";
import { prisma, type Db } from "../lib/prisma";

/** Athul calls this when a harvester job is confirmed. Does nothing yet. */
export async function onHarvestDone(_job: Job, _tx: Db = prisma): Promise<void> {}

export const strawReaperService = { onHarvestDone };
