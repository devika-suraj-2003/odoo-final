// A machine breaks down: the mechanic is told and the waiting farmers get another machine or a new time.
// The repair side (PATCH /breakdowns/:id) is in maintenance.service.
import { HttpError } from "../lib/errors";
import type { Db } from "../lib/prisma";
import { inTransaction } from "./bookingService";
import { dryRun, lockMovable, reschedule, toWaiting } from "./rescheduleService";

export interface BreakdownInput {
  machineId: string;
  reportedBy: string;
  description: string;
  partId?: string;
  photoUrl?: string;
}

async function findPart(tx: Db, id?: string) {
  if (!id) return null;
  const part = await tx.sparePart.findUnique({ where: { id }, omit: { createdAt: true } });
  if (!part) throw new HttpError(404, "Part not found", { partId: "not found" });
  return part;
}

async function breakDown(tx: Db, input: BreakdownInput) {
  const { machineId } = input;
  const uses = { OR: [{ machineId }, { tractorId: machineId }] };
  const waiting = await lockMovable(tx, uses);

  const machine = await tx.machine.findUnique({ where: { id: machineId } });
  if (!machine) throw new HttpError(404, "Machine not found", { machineId: "not found" });
  if (machine.status === "BROKEN") {
    throw new HttpError(409, `${machine.name} is already reported as broken`, { machineId: "already broken" });
  }
  const part = await findPart(tx, input.partId);

  const { id: breakdownId } = await tx.breakdown.create({ data: input });
  // Before the moves: the clash check skips broken machines.
  await tx.machine.update({ where: { id: machineId }, data: { status: "BROKEN" } });

  const moves = [];
  const needsManager = [];
  for (const booking of waiting) {
    const moved = await reschedule(tx, booking, booking.start, "BREAKDOWN_NEW_TIME");
    if (!moved) {
      needsManager.push(toWaiting(booking));
      continue;
    }
    moves.push({
      bookingId: booking.id,
      token: booking.token,
      farmerName: booking.farmer.name,
      oldStart: booking.start,
      newStart: moved.start,
      newMachineName: moved.team.machine.name,
      newTractorName: moved.team.tractor?.name ?? null,
    });
  }

  const running = await tx.booking.findMany({
    where: { ...uses, status: "IN_PROGRESS" },
    select: { id: true, token: true, farmer: { select: { name: true } } },
    orderBy: { start: "asc" },
  });
  const mechanic = await tx.user.findFirst({ where: { role: "MECHANIC" }, orderBy: { createdAt: "asc" } });

  return {
    breakdownId,
    part,
    inStock: !!part && part.stock > 0,
    mechanicName: mechanic?.name ?? null,
    affectedTokens: waiting.map((b) => b.token),
    moves,
    needsManager,
    stoppedMidField: running.map(({ id, token, farmer }) => ({ bookingId: id, token, farmerName: farmer.name })),
  };
}

/** All or nothing. */
export const reportBreakdown = (input: BreakdownInput) => inTransaction((tx) => breakDown(tx, input));

export async function previewBreakdown(input: Omit<BreakdownInput, "description">) {
  const { breakdownId: _notSaved, ...plan } = await dryRun((tx) => breakDown(tx, { ...input, description: "Preview" }));
  return plan;
}
