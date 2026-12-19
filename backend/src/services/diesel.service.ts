// Owner: Gautham. Every fill, and the check for leaks and theft.
import { Prisma } from "@prisma/client";
import { DIESEL_LEAK } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { seasonStart } from "../lib/time";

const zero = new Prisma.Decimal(0);

/** Without recorded work there is nothing to compare with, so nothing is flagged. */
const tooMuch = (litres: Prisma.Decimal, expected: Prisma.Decimal) =>
  expected.gt(0) && litres.gt(expected.times(1 + DIESEL_LEAK));

/** All fills, newest first, each with the hours the machine worked since the fill before it. */
async function loadFills(tx: Db, machineId?: string) {
  const logs = await tx.dieselLog.findMany({
    where: { machineId },
    include: {
      machine: { select: { name: true, expectedLitresPerHour: true } },
      job: { select: { booking: { select: { operator: { select: { name: true } } } } } },
    },
    orderBy: [{ at: "asc" }, { id: "asc" }],
  });
  const jobs = await tx.job.findMany({
    where: { endedAt: { not: null }, booking: machineId ? { OR: [{ machineId }, { tractorId: machineId }] } : undefined },
    select: { startMeter: true, endMeter: true, endedAt: true, booking: { select: { machineId: true, tractorId: true } } },
  });

  const lastFill = new Map<string, Date>();
  return logs
    .map(({ machine, job, ...log }) => {
      const since = lastFill.get(log.machineId) ?? new Date(0);
      lastFill.set(log.machineId, log.at);
      const hours = jobs
        .filter(({ booking }) => booking.machineId === log.machineId || booking.tractorId === log.machineId)
        .filter(({ endedAt }) => endedAt! > since && endedAt! <= log.at)
        .reduce((sum, j) => sum.plus(j.endMeter!).minus(j.startMeter), zero);
      // null for a machine without an engine of its own
      const expected = machine.expectedLitresPerHour && hours.times(machine.expectedLitresPerHour);
      return { log, machine, hours, expected, operatorName: job?.booking.operator?.name ?? null };
    })
    .reverse();
}

type Fill = Awaited<ReturnType<typeof loadFills>>[number];

const toFill = ({ log, machine, hours, expected, operatorName }: Fill) => ({
  ...log,
  machineName: machine.name,
  operatorName,
  hoursWorked: hours,
  expectedLitres: expected && expected.toDecimalPlaces(2),
  flagged: !!expected && tooMuch(log.litres, expected),
});

export const listFills = async (machineId?: string) => (await loadFills(prisma, machineId)).map(toFill);

export interface FillInput {
  machineId: string;
  jobId?: string | null;
  litres: number;
  amount: number;
  engineHours?: number;
  photoUrl: string;
  /** When it happened, if the phone had no signal. */
  at?: Date;
}

export const addFill = ({ engineHours, at, ...data }: FillInput) =>
  prisma.$transaction(async (tx) => {
    const { machineId, jobId } = data;
    if (!(await tx.machine.findUnique({ where: { id: machineId } }))) throw new HttpError(404, "Machine not found");
    if (jobId && !(await tx.job.findUnique({ where: { id: jobId } }))) throw new HttpError(404, "Job not found");

    const now = new Date();
    const { id } = await tx.dieselLog.create({ data: { ...data, at: at && at < now ? at : now } });
    if (engineHours) {
      await tx.machine.updateMany({ where: { id: machineId, engineHours: { lt: engineHours } }, data: { engineHours } });
    }
    const { expectedLitres, flagged } = toFill((await loadFills(tx, machineId)).find((f) => f.log.id === id)!);
    return { id, expectedLitres, flagged };
  });

/** Machines that burnt more than 20% too much this season, the worst first. */
export async function listLeaks() {
  const from = seasonStart();
  const machines = new Map<string, Fill[]>();
  for (const fill of await loadFills(prisma)) {
    const { machineId, at } = fill.log;
    if (at >= from) machines.set(machineId, [...(machines.get(machineId) ?? []), fill]);
  }
  return [...machines]
    .flatMap(([machineId, fills]) => {
      const { name, expectedLitresPerHour } = fills[0].machine;
      const litres = fills.reduce((sum, f) => sum.plus(f.log.litres), zero);
      const hours = fills.reduce((sum, f) => sum.plus(f.hours), zero);
      const expected = expectedLitresPerHour?.times(hours);
      if (!expected || !tooMuch(litres, expected)) return [];
      return {
        machineId,
        machineName: name,
        litres,
        hoursWorked: hours,
        litresPerHour: litres.div(hours).toDecimalPlaces(2),
        expectedLitresPerHour,
        overPct: litres.div(expected).minus(1).times(100).round().toNumber(),
      };
    })
    .sort((a, b) => b.overPct - a.overPct);
}
