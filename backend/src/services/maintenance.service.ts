// Owner: Gautham. Service by engine hours, the parts store and the mechanic's side of breakdowns.
import type { BreakdownStatus, MachineType, Prisma, SparePart } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { lockRows } from "./calendar";
import { listFills } from "./diesel.service";
import { round2 } from "./units";

// ---------- Service ----------

/** Every machine, the most overdue first. */
export async function listServiceDue() {
  const machines = await prisma.machine.findMany({ orderBy: { name: "asc" } });
  return machines
    .map(({ id, name, engineHours, lastServiceAtHours, serviceIntervalHours }) => {
      const hours = engineHours.minus(lastServiceAtHours).toNumber();
      // Rounded down, so it only says 100 when the service really is due.
      const pct = Math.floor((hours * 100) / serviceIntervalHours);
      return {
        machineId: id,
        name,
        hoursSinceService: hours,
        serviceIntervalHours,
        overdueHours: round2(Math.max(0, hours - serviceIntervalHours)),
        pct,
        level: pct >= 100 ? "RED" : pct >= 80 ? "AMBER" : "GREEN",
      };
    })
    .sort((a, b) => b.pct - a.pct);
}

export interface ServiceInput {
  atHours?: number;
  notes?: string;
  parts?: { partId: string; qty: number }[];
}

export const logService = (machineId: string, { atHours, notes, parts = [] }: ServiceInput) =>
  prisma.$transaction(async (tx) => {
    await lockRows(tx, "Machine", [machineId]);
    const machine = await tx.machine.findUnique({ where: { id: machineId } });
    if (!machine) throw new HttpError(404, "Machine not found");
    const open = await tx.breakdown.findFirst({ where: { machineId, status: "OPEN" } });
    if (open) throw new HttpError(409, `Fix the breakdown of ${machine.name} first`, { breakdownId: open.id });

    const hours = atHours ?? machine.engineHours.toNumber();
    if (machine.lastServiceAtHours.gt(hours)) {
      throw new HttpError(400, `The last service was at ${machine.lastServiceAtHours} hours`, {
        atHours: `Must be at least ${machine.lastServiceAtHours}`,
      });
    }
    const { id: serviceRecordId } = await tx.serviceRecord.create({
      data: { machineId, atHours: hours, date: new Date(), notes },
    });
    for (const { partId, qty } of parts) await takePart(tx, partId, qty, { serviceRecordId });
    return tx.machine.update({
      where: { id: machineId },
      data: {
        lastServiceAtHours: hours,
        engineHours: machine.engineHours.lt(hours) ? hours : undefined,
        status: "AVAILABLE",
      },
    });
  });

/** The stock check is part of the update, so it can never go below 0. */
async function takePart(tx: Db, partId: string, qty: number, usedIn: { serviceRecordId: string } | { breakdownId: string }) {
  const { count } = await tx.sparePart.updateMany({
    where: { id: partId, stock: { gte: qty } },
    data: { stock: { decrement: qty } },
  });
  if (!count) {
    const part = await findPart(partId, tx);
    throw new HttpError(409, `Not enough ${part.name} in the store`, { partId, stock: part.stock });
  }
  await tx.partUsage.create({ data: { ...usedIn, partId, qty } });
}

export async function getMachine(id: string) {
  const machine = await prisma.machine.findUnique({ where: { id } });
  if (!machine) throw new HttpError(404, "Machine not found");
  const [services, fills, breakdowns] = await Promise.all([
    prisma.serviceRecord.findMany({
      where: { machineId: id },
      include: { partUsages: { include: { part: { select: { name: true } } } } },
      orderBy: { date: "desc" },
    }),
    listFills(id),
    findBreakdowns({ machineId: id }),
  ]);
  return {
    machine,
    services: services.map(({ partUsages, createdAt: _createdAt, ...service }) => ({
      ...service,
      parts: partUsages.map(({ partId, part, qty }) => ({ partId, name: part.name, qty })),
    })),
    fills,
    breakdowns,
  };
}

// ---------- Parts ----------

const isLow = (part: SparePart) => part.stock <= part.minStock;
const toPart = (part: SparePart) => ({
  id: part.id, name: part.name, machineType: part.machineType, stock: part.stock, minStock: part.minStock, low: isLow(part),
});

async function findPart(id: string, tx: Db = prisma) {
  const part = await tx.sparePart.findUnique({ where: { id } });
  if (!part) throw new HttpError(404, "Part not found", { partId: "not found" });
  return part;
}

export async function listParts(lowStock = false) {
  const parts = await prisma.sparePart.findMany({ orderBy: { name: "asc" } });
  return parts.filter((p) => !lowStock || isLow(p)).map(toPart);
}

/** What to buy before the season, the biggest gap first. Parts that fit any machine are always in the list. */
export async function listPreseason(machineType?: MachineType) {
  const parts = await prisma.sparePart.findMany({
    where: machineType && { OR: [{ machineType }, { machineType: null }] },
    orderBy: { name: "asc" },
  });
  return parts
    .map((part) => ({ part: toPart(part), need: part.minStock, short: Math.max(0, part.minStock - part.stock) }))
    .sort((a, b) => b.short - a.short);
}

export interface PartInput {
  name: string;
  machineType?: MachineType | null;
  stock: number;
  minStock: number;
}

export const createPart = async (data: PartInput) => toPart(await prisma.sparePart.create({ data }));

export async function updatePart(id: string, data: Partial<Omit<PartInput, "stock">>) {
  await findPart(id);
  return toPart(await prisma.sparePart.update({ where: { id }, data }));
}

export async function adjustStock(id: string, delta: number) {
  const { count } = await prisma.sparePart.updateMany({
    where: { id, stock: { gte: -delta } },
    data: { stock: { increment: delta } },
  });
  const part = await findPart(id);
  if (!count) throw new HttpError(409, `Only ${part.stock} ${part.name} in the store`, { delta: "too much", stock: part.stock });
  return toPart(part);
}

export async function deletePart(id: string) {
  const { name } = await findPart(id);
  const { count } = await prisma.sparePart.deleteMany({ where: { id, usages: { none: {} }, breakdowns: { none: {} } } });
  if (!count) throw new HttpError(409, `${name} has been used in a repair, so it stays in the list`, { partId: "used" });
}

// ---------- Breakdowns ----------

const breakdownInclude = {
  machine: { select: { name: true, status: true } },
  part: { select: { name: true, stock: true } },
  reportedByUser: { select: { name: true } },
} satisfies Prisma.BreakdownInclude;

async function findBreakdowns(where: Prisma.BreakdownWhereInput, tx: Db = prisma) {
  const rows = await tx.breakdown.findMany({ where, include: breakdownInclude, orderBy: { at: "desc" } });
  const broken = rows.filter((b) => b.status === "OPEN").map((b) => b.machineId);
  const bookings = await tx.booking.findMany({
    where: { status: "CONFIRMED", OR: [{ machineId: { in: broken } }, { tractorId: { in: broken } }] },
    select: { token: true, machineId: true, tractorId: true },
    orderBy: { start: "asc" },
  });
  return rows.map(({ machine, part, reportedByUser, ...b }) => ({
    ...b,
    machineName: machine.name,
    machineStatus: machine.status,
    partName: part?.name ?? null,
    partStock: part?.stock ?? null,
    reportedByName: reportedByUser.name,
    affectedTokens:
      b.status === "OPEN"
        ? bookings.filter((x) => x.machineId === b.machineId || x.tractorId === b.machineId).map((x) => x.token)
        : [],
  }));
}

export const listBreakdowns = (status?: BreakdownStatus) => findBreakdowns({ status });

// To be replaced by POST /op/breakdown, which also moves the bookings of the machine.
export const reportBreakdown = (input: {
  machineId: string;
  reportedBy: string;
  description: string;
  partId?: string;
  photoUrl?: string;
}) =>
  prisma.$transaction(async (tx) => {
    const machine = await tx.machine.findUnique({ where: { id: input.machineId } });
    if (!machine) throw new HttpError(404, "Machine not found");
    const breakdown = await tx.breakdown.create({ data: input });
    await tx.machine.update({ where: { id: input.machineId }, data: { status: "BROKEN" } });
    return breakdown;
  });

/** STARTED puts the machine in SERVICE. FIXED uses 1 of the part and frees the machine. */
export const updateBreakdown = (id: string, change: "STARTED" | "FIXED") =>
  prisma.$transaction(async (tx) => {
    const found = await tx.breakdown.findUnique({ where: { id } });
    if (!found) throw new HttpError(404, "Breakdown not found");
    const { machineId, partId } = found;
    await lockRows(tx, "Machine", [machineId]);

    const { status } = await tx.breakdown.findUniqueOrThrow({ where: { id } });
    if (status === "FIXED") throw new HttpError(409, "This breakdown is already fixed", { status });
    if (change === "STARTED") {
      await tx.machine.update({ where: { id: machineId }, data: { status: "SERVICE" } });
    } else {
      if (partId) await takePart(tx, partId, 1, { breakdownId: id });
      await tx.breakdown.update({ where: { id }, data: { status: "FIXED", fixedAt: new Date() } });
      const stillOpen = await tx.breakdown.count({ where: { machineId, status: "OPEN" } });
      if (!stillOpen) await tx.machine.update({ where: { id: machineId }, data: { status: "AVAILABLE" } });
    }
    return (await findBreakdowns({ id }, tx))[0];
  });
