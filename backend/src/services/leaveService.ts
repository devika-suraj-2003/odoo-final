import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { istDate } from "../lib/time";
import { ACTIVE, lockRows } from "./calendar";

export interface LeaveInput {
  operatorId: string;
  from: Date;
  to: Date;
  reason: string;
}

const include = { operator: { select: { name: true } } };

function toLeave<T extends { operator: { name: string } }>({ operator, ...leave }: T) {
  return { ...leave, operatorName: operator.name };
}

function checkDates(from: Date, to: Date) {
  if (to <= from) throw new HttpError(400, "Leave must end after it starts", { to: "Must be after from" });
}

/** Adds the bookings that now need another operator. */
async function withAffected(tx: Db, leave: LeaveInput & { operator: { name: string } }) {
  const bookings = await tx.booking.findMany({
    where: { operatorId: leave.operatorId, status: { in: ACTIVE }, start: { lt: leave.to }, end: { gt: leave.from } },
    select: { token: true },
    orderBy: { start: "asc" },
  });
  return { ...toLeave(leave), affectedTokens: bookings.map((b) => b.token) };
}

/** `from` and `to` are IST dates, both included. */
export async function listLeaves(filter: { from?: string; to?: string; operatorId?: string }) {
  const leaves = await prisma.operatorLeave.findMany({
    where: {
      operatorId: filter.operatorId,
      ...(filter.from && { to: { gt: istDate(filter.from).start } }),
      ...(filter.to && { from: { lt: istDate(filter.to).end } }),
    },
    include,
    orderBy: { from: "asc" },
  });
  return leaves.map(toLeave);
}

export const createLeave = (data: LeaveInput) =>
  prisma.$transaction(async (tx) => {
    checkDates(data.from, data.to);
    if (!(await tx.user.findFirst({ where: { id: data.operatorId, role: "OPERATOR" } }))) {
      throw new HttpError(404, "Operator not found", { operatorId: "not found" });
    }
    // Same lock as a booking, so a booking made at this moment is either refused or listed as affected.
    await lockRows(tx, "User", [data.operatorId]);
    return withAffected(tx, await tx.operatorLeave.create({ data, include }));
  });

export const updateLeave = (id: string, data: Partial<Omit<LeaveInput, "operatorId">>) =>
  prisma.$transaction(async (tx) => {
    const leave = await tx.operatorLeave.findUnique({ where: { id } });
    if (!leave) throw new HttpError(404, "Leave not found");
    checkDates(data.from ?? leave.from, data.to ?? leave.to);
    await lockRows(tx, "User", [leave.operatorId]);
    return withAffected(tx, await tx.operatorLeave.update({ where: { id }, data, include }));
  });

export async function deleteLeave(id: string) {
  const { count } = await prisma.operatorLeave.deleteMany({ where: { id } });
  if (!count) throw new HttpError(404, "Leave not found");
}
