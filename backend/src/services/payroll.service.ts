// Owner: Gautham. Operators are paid for the meter hours of confirmed jobs.
import type { Prisma } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { DAY, istDateText, istWeek } from "../lib/time";
import { lockRows } from "./calendar";
import { round2 } from "./units";

/** The end is exclusive. */
export interface Period {
  start: Date;
  end: Date;
}

/** Jobs that ended in the period. The dashboard uses them for the running cost. */
export async function workedJobs({ start, end }: Period, operatorId?: string, tx: Db = prisma) {
  const jobs = await tx.job.findMany({
    where: { endedAt: { gte: start, lt: end }, booking: { status: "DONE", operatorId } },
    select: {
      startMeter: true, endMeter: true, endedAt: true, stuckMinutes: true,
      booking: { select: { operatorId: true, machineId: true, operator: { select: { hourlyPay: true } } } },
    },
    orderBy: { endedAt: "asc" },
  });
  return jobs.map(({ booking, startMeter, endMeter, endedAt, stuckMinutes }) => ({
    operatorId: booking.operatorId,
    machineId: booking.machineId,
    hourlyPay: booking.operator?.hourlyPay ?? 0,
    hours: endMeter ? endMeter.minus(startMeter).toNumber() : 0,
    endedAt: endedAt!,
    stuckMinutes,
  }));
}

const sumHours = (jobs: { hours: number }[]) => round2(jobs.reduce((sum, j) => sum + j.hours, 0));

export async function myWeek(operatorId: string) {
  const { hourlyPay } = await prisma.user.findUniqueOrThrow({ where: { id: operatorId } });
  const week = istWeek();
  const jobs = await workedJobs(week, operatorId);
  const days = [...new Set(jobs.map((j) => istDateText(j.endedAt)))];
  const totalHours = sumHours(jobs);
  return {
    hourlyPay,
    days: days.map((day) => ({ date: new Date(day), hours: sumHours(jobs.filter((j) => istDateText(j.endedAt) === day)) })),
    totalHours,
    amount: Math.round(totalHours * hourlyPay),
    // The Saturday after the week.
    payDay: new Date(istDateText(new Date(week.end.getTime() + 5 * DAY))),
  };
}

const overlaps = ({ start, end }: Period) => ({ periodFrom: { lt: end }, periodTo: { gt: start } });

export async function payrollWeek(period: Period) {
  const [operators, jobs, payments] = await Promise.all([
    prisma.user.findMany({ where: { role: "OPERATOR" }, orderBy: { name: "asc" } }),
    workedJobs(period),
    prisma.operatorPayment.findMany({ where: { ...overlaps(period), paidAt: { not: null } } }),
  ]);
  return operators.map(({ id, name, hourlyPay }) => {
    const mine = jobs.filter((j) => j.operatorId === id);
    const hours = sumHours(mine);
    const payment = payments.find((p) => p.operatorId === id);
    return {
      operatorId: id,
      name,
      hours,
      stuckMinutes: mine.reduce((sum, j) => sum + j.stuckMinutes, 0),
      hourlyPay,
      amount: Math.round(hours * hourlyPay),
      paid: !!payment,
      paidAt: payment?.paidAt ?? null,
    };
  });
}

const paymentInclude = { operator: { select: { name: true } } } satisfies Prisma.OperatorPaymentInclude;
const toPayment = ({ operator, ...payment }: Prisma.OperatorPaymentGetPayload<{ include: typeof paymentInclude }>) =>
  ({ ...payment, operatorName: operator.name });

/** One row per operator and period. Saving it again counts the hours again, until it is paid. */
const savePayment = (operatorId: string, period: Period, paidAt: Date | null) =>
  prisma.$transaction(async (tx) => {
    await lockRows(tx, "User", [operatorId]);
    const operator = await tx.user.findFirst({ where: { id: operatorId, role: "OPERATOR" } });
    if (!operator) throw new HttpError(404, "Operator not found", { operatorId: "not found" });
    const paid = await tx.operatorPayment.findFirst({ where: { operatorId, ...overlaps(period), paidAt: { not: null } } });
    if (paid) throw new HttpError(409, `${operator.name} is already paid for this period`, { paidAt: paid.paidAt });

    const hours = sumHours(await workedJobs(period, operatorId, tx));
    if (!hours) throw new HttpError(409, `${operator.name} has no hours in this period`, { hours });
    const data = { hours, amount: Math.round(hours * operator.hourlyPay), paidAt };
    const key = { operatorId, periodFrom: period.start, periodTo: period.end };
    const draft = await tx.operatorPayment.findFirst({ where: key });
    const row = draft
      ? await tx.operatorPayment.update({ where: { id: draft.id }, data, include: paymentInclude })
      : await tx.operatorPayment.create({ data: { ...key, ...data }, include: paymentInclude });
    return toPayment(row);
  });

export const generatePayment = (operatorId: string, period: Period) => savePayment(operatorId, period, null);
export const payPeriod = (operatorId: string, period: Period) => savePayment(operatorId, period, new Date());

export async function listPayments({ operatorId, page, limit }: { operatorId?: string; page: number; limit: number }) {
  const where = { operatorId };
  const [rows, total] = await Promise.all([
    prisma.operatorPayment.findMany({
      where, include: paymentInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit,
    }),
    prisma.operatorPayment.count({ where }),
  ]);
  return { items: rows.map(toPayment), total };
}
