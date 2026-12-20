// Who is busy when. Holds the clash rule and the next-free search, so every screen uses the same rule.
import { Prisma, type BookingStatus, type MachineStatus, type MachineType } from "@prisma/client";
import { DEFAULT_TRAVEL_MINUTES, fleetType, NEEDS_TRACTOR, NEXT_FREE_DAYS, SLOT_STEP_MINUTES, WORKING_HOURS } from "../lib/config";
import { HttpError } from "../lib/errors";
import type { Db } from "../lib/prisma";
import { addMinutes, DAY, HOUR, istDay, MINUTE } from "../lib/time";

/** Bookings that hold their machine, tractor and operator. */
export const ACTIVE: BookingStatus[] = ["CONFIRMED", "IN_PROGRESS"];

type Part = "machine" | "tractor" | "operator";

export interface Slot {
  start: Date;
  end: Date;
  villageId: string;
}

interface Job extends Slot {
  token: number;
  machineId: string | null;
  tractorId: string | null;
  operatorId: string | null;
}

interface Resource {
  id: string;
  name: string;
  /** Machines only. */
  status?: MachineStatus;
}

export interface Team {
  machine: Resource;
  tractor: Resource | null;
  operator: Resource;
}

/** Resources the manager chose. Missing ones are picked automatically. */
export interface Choice {
  machineId?: string | null;
  tractorId?: string | null;
  operatorId?: string | null;
}

/** `details.clash` in API.md, without nextFree. */
export interface Clash {
  token: number | null;
  what: Part | "leave" | "status";
  name: string;
  start: Date | null;
  end: Date | null;
}

export type Travel = (fromVillageId: string, toVillageId: string) => number;

/** Travel minutes to and from the given villages. 0 inside one village. */
export async function loadTravel(tx: Db, villageIds: string[]): Promise<Travel> {
  const rows = await tx.villageDistance.findMany({
    where: { OR: [{ fromVillageId: { in: villageIds } }, { toVillageId: { in: villageIds } }] },
  });
  const minutes = new Map(rows.map((r) => [`${r.fromVillageId}>${r.toVillageId}`, r.travelMinutes]));
  return (from, to) => (from === to ? 0 : (minutes.get(`${from}>${to}`) ?? DEFAULT_TRAVEL_MINUTES));
}

/** Locks the rows until the transaction ends, so two bookings can never check the same resource at once. */
export async function lockRows(tx: Db, table: "Machine" | "User" | "Booking" | "District" | "ToolRental", ids: string[]) {
  if (!ids.length) return;
  // Always in id order: two transactions that lock the same rows cannot deadlock.
  await tx.$queryRaw`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}

/** A job longer than the working day only has to start inside it. */
export function inWorkingHours(start: Date, end: Date) {
  const day = istDay(start).start.getTime();
  const open = day + WORKING_HOURS.open * HOUR;
  const close = day + WORKING_HOURS.close * HOUR;
  if (start.getTime() < open || start.getTime() >= close) return false;
  return end.getTime() <= close || end.getTime() - start.getTime() > close - open;
}

/** The next time the working day opens, after `at`. */
export function nextOpening(at: Date) {
  const { start, end } = istDay(at);
  const today = new Date(start.getTime() + WORKING_HOURS.open * HOUR);
  return today > at ? today : new Date(end.getTime() + WORKING_HOURS.open * HOUR);
}

const byName = (a: Resource, b: Resource) => a.name.localeCompare(b.name, "en", { numeric: true });

async function findMachines(tx: Db, bookedType: MachineType, id: string | null | undefined, part: Part) {
  const type = fleetType(bookedType);
  const rows = await tx.machine.findMany({ where: id ? { id } : { type }, select: { id: true, type: true } });
  if (!rows.length) throw new HttpError(404, id ? `${part} not found` : `There is no ${type} yet`, { [`${part}Id`]: "not found" });
  if (rows.some((m) => m.type !== type)) {
    throw new HttpError(400, `The ${part} must be a ${type}`, { [`${part}Id`]: `must be a ${type}` });
  }
  return rows.map((m) => m.id);
}

async function findOperators(tx: Db, id: string | null | undefined) {
  const rows = await tx.user.findMany({ where: { role: "OPERATOR", ...(id && { id }) }, select: { id: true } });
  if (!rows.length) throw new HttpError(404, "Operator not found", { operatorId: "not found" });
  return rows.map((u) => u.id);
}

interface LoadOptions {
  machineType: MachineType;
  choice: Choice;
  /** Tried before the others, for example the team a booking already has. */
  prefer?: Choice;
  /** Villages of the new jobs. */
  villageIds: string[];
  /** Nothing before this moment will be asked for. */
  from: Date;
  /** true when the result will be saved. */
  lock: boolean;
  /** The booking being moved, so it does not clash with itself. */
  ignoreBookingId?: string;
}

export class Calendar {
  private constructor(
    private readonly candidates: Record<Part, Resource[]>,
    private readonly jobs: Job[],
    private readonly leaves: { operatorId: string; from: Date; to: Date }[],
    readonly travel: Travel,
  ) {}

  static async load(tx: Db, { machineType, choice, prefer, villageIds, from, lock, ignoreBookingId }: LoadOptions) {
    const machineIds = await findMachines(tx, machineType, choice.machineId, "machine");
    const tractorIds = NEEDS_TRACTOR.includes(machineType)
      ? await findMachines(tx, "TRACTOR_ROTAVATOR", choice.tractorId, "tractor")
      : [];
    const operatorIds = await findOperators(tx, choice.operatorId);
    if (lock) {
      await lockRows(tx, "Machine", [...machineIds, ...tractorIds]);
      await lockRows(tx, "User", operatorIds);
    }

    // Everything below is read after the locks, so it includes bookings saved while we waited for them.
    const allMachines = [...machineIds, ...tractorIds];
    const machines = await tx.machine.findMany({
      where: { id: { in: allMachines } },
      select: { id: true, name: true, status: true },
    });
    const operators = await tx.user.findMany({ where: { id: { in: operatorIds } }, select: { id: true, name: true } });
    const rows = await tx.booking.findMany({
      where: {
        id: { not: ignoreBookingId },
        status: { in: ACTIVE },
        // One day back covers the travel after an earlier job.
        end: { gt: new Date(from.getTime() - DAY) },
        OR: [
          { machineId: { in: allMachines } },
          { tractorId: { in: allMachines } },
          { operatorId: { in: operatorIds } },
        ],
      },
      select: {
        token: true, machineId: true, tractorId: true, operatorId: true, start: true, end: true,
        field: { select: { villageId: true } },
      },
      orderBy: { start: "asc" },
    });
    const leaves = await tx.operatorLeave.findMany({
      where: { operatorId: { in: operatorIds }, to: { gt: from } },
      orderBy: { from: "asc" },
    });

    const order = (rows: Resource[], first?: string | null) =>
      rows.sort((a, b) => Number(b.id === first) - Number(a.id === first) || byName(a, b));
    const pick = (ids: string[], first?: string | null) => order(machines.filter((m) => ids.includes(m.id)), first);
    return new Calendar(
      {
        machine: pick(machineIds, prefer?.machineId),
        tractor: pick(tractorIds, prefer?.tractorId),
        operator: order(operators, prefer?.operatorId),
      },
      rows.flatMap(({ field, start, end, ...b }) =>
        start && end ? [{ ...b, start, end, villageId: field.villageId }] : [],
      ),
      leaves,
      await loadTravel(tx, villageIds),
    );
  }

  /** A tractor is busy both when it is booked itself and when it pulls a drill or reaper. */
  private jobsOf = (id: string) => this.jobs.filter((j) => [j.machineId, j.tractorId, j.operatorId].includes(id));

  private clashOf(part: Part, { id, name, status }: Resource, slot: Slot): Clash | null {
    if (status === "BROKEN" || status === "SERVICE") return { token: null, what: "status", name, start: null, end: null };

    const job = this.jobsOf(id).find(
      (j) =>
        slot.start < addMinutes(j.end, this.travel(j.villageId, slot.villageId)) &&
        j.start < addMinutes(slot.end, this.travel(slot.villageId, j.villageId)),
    );
    if (job) return { token: job.token, what: part, name, start: job.start, end: job.end };

    const leave = this.leaves.find((l) => l.operatorId === id && l.from < slot.end && slot.start < l.to);
    return leave ? { token: null, what: "leave", name, start: leave.from, end: leave.to } : null;
  }

  /** One machine, tractor and operator that can do all the slots, or the first thing in the way. */
  findTeam(slots: Slot[]): { team: Team; clash: null } | { team: null; clash: Clash } {
    const chosen: Partial<Record<Part, Resource>> = {};
    for (const part of ["machine", "tractor", "operator"] as const) {
      let firstClash: Clash | null = null;
      for (const resource of this.candidates[part]) {
        let clash: Clash | null = null;
        for (const slot of slots) clash ??= this.clashOf(part, resource, slot);
        if (!clash) {
          chosen[part] = resource;
          break;
        }
        firstClash ??= clash;
      }
      if (!chosen[part] && firstClash) return { team: null, clash: firstClash };
    }
    return { team: { machine: chosen.machine!, tractor: chosen.tractor ?? null, operator: chosen.operator! }, clash: null };
  }

  /** Tries every half hour for 7 days. `layOut` turns a start into the slots of the whole job. */
  nextFree(from: Date, layOut: (start: Date) => Slot[]): { team: Team; slots: Slot[] } | null {
    const step = SLOT_STEP_MINUTES * MINUTE;
    const last = from.getTime() + NEXT_FREE_DAYS * DAY;
    for (let at = Math.ceil(from.getTime() / step) * step; at < last; at += step) {
      const slots = layOut(new Date(at));
      if (!inWorkingHours(slots[0].start, slots[0].end)) continue;
      const { team } = this.findTeam(slots);
      if (team) return { team, slots };
    }
    return null;
  }

  /** Every half-hour start between `from` and `until` that has a free machine, tractor and operator. */
  freeStarts(from: Date, until: Date, layOut: (start: Date) => Slot[]): { team: Team; slots: Slot[] }[] {
    const step = SLOT_STEP_MINUTES * MINUTE;
    const found: { team: Team; slots: Slot[] }[] = [];
    for (let at = Math.ceil(from.getTime() / step) * step; at < until.getTime(); at += step) {
      const slots = layOut(new Date(at));
      if (!inWorkingHours(slots[0].start, slots[0].end)) continue;
      const { team } = this.findTeam(slots);
      if (team) found.push({ team, slots });
    }
    return found;
  }

  /** Longest trip any of the team has from its previous job on the same day. */
  travelBefore(team: Team, slot: Slot) {
    const today = istDay(slot.start).start;
    const trips = [team.machine, team.tractor, team.operator].map((resource) => {
      const earlier = resource ? this.jobsOf(resource.id).filter((j) => j.end <= slot.start && j.end > today) : [];
      if (!earlier.length) return 0;
      const previous = earlier.reduce((a, b) => (b.end > a.end ? b : a));
      return this.travel(previous.villageId, slot.villageId);
    });
    return Math.max(...trips);
  }

  /** Makes a job saved in this transaction count for the next line. */
  add(team: Team, slot: Slot, token: number) {
    this.jobs.push({
      ...slot, token, machineId: team.machine.id, tractorId: team.tractor?.id ?? null, operatorId: team.operator.id,
    });
  }
}
