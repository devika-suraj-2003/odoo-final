// Owner: Gautham. Loan instalments and the 40% subsidy, for the owner.
import type { Emi, Prisma, SubsidyStatus } from "@prisma/client";
import { SUBSIDY_SHARE } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { istDay, istMonthSpan } from "../lib/time";
import { lockRows } from "./calendar";

// ---------- Loans ----------

const emiStatus = ({ paidAt, dueDate }: Pick<Emi, "paidAt" | "dueDate">) =>
  paidAt ? "PAID" : dueDate < istDay().start ? "OVERDUE" : "DUE";

/** What the jobs of one machine were billed this month. */
async function incomeThisMonth(machineId: string) {
  const { start, end } = istMonthSpan();
  const jobs = await prisma.job.findMany({
    where: { booking: { machineId }, confirmedAt: { not: null } },
    select: { id: true },
  });
  const { _sum } = await prisma.ledgerEntry.aggregate({
    where: { kind: "CHARGE", refType: "Job", refId: { in: jobs.map((j) => j.id) }, createdAt: { gte: start, lt: end } },
    _sum: { amount: true },
  });
  return _sum.amount ?? 0;
}

type LoanRow = Prisma.MachineGetPayload<{ include: { emis: true } }>;

async function toLoan({ id, name, emis }: LoanRow) {
  const { start, end } = istMonthSpan();
  const next = emis.find((e) => !e.paidAt);
  const current = next ?? emis[emis.length - 1];
  const dueThisMonth = emis.filter((e) => e.dueDate >= start && e.dueDate < end).reduce((sum, e) => sum + e.amount, 0);
  return {
    machineId: id,
    machineName: name,
    lender: current.lender,
    principal: current.principal,
    emi: current.amount,
    months: emis.length,
    paidMonths: emis.filter((e) => e.paidAt).length,
    nextDue: next?.dueDate ?? null,
    // null in a month without an EMI
    coveragePct: dueThisMonth ? Math.round(((await incomeThisMonth(id)) / dueThisMonth) * 100) : null,
    emis: emis.map((e) => ({ id: e.id, dueDate: e.dueDate, amount: e.amount, paidAt: e.paidAt, status: emiStatus(e) })),
  };
}

/** One row per machine that has EMIs. */
export async function listLoans(machineId?: string) {
  const machines = await prisma.machine.findMany({
    where: { id: machineId, emis: { some: {} } },
    include: { emis: { orderBy: { dueDate: "asc" } } },
    orderBy: { name: "asc" },
  });
  return Promise.all(machines.map(toLoan));
}

export async function payOldestEmi(machineId: string) {
  await prisma.$transaction(async (tx) => {
    await lockRows(tx, "Machine", [machineId]);
    const emis = await tx.emi.findMany({ where: { machineId }, orderBy: { dueDate: "asc" } });
    if (!emis.length) throw new HttpError(404, "This machine has no EMIs");
    const next = emis.find((e) => !e.paidAt);
    if (!next) throw new HttpError(409, "All EMIs of this machine are paid");
    await tx.emi.update({ where: { id: next.id }, data: { paidAt: new Date() } });
  });
  return (await listLoans(machineId))[0];
}

export interface EmiInput {
  machineId: string;
  dueDate: Date;
  amount: number;
  lender?: string;
  principal?: number;
}

/** Lender and principal are copied from the machine's other EMIs if left out. */
export async function createEmi(data: EmiInput) {
  const machine = await prisma.machine.findUnique({
    where: { id: data.machineId },
    include: { emis: { orderBy: { dueDate: "desc" }, take: 1 } },
  });
  if (!machine) throw new HttpError(404, "Machine not found", { machineId: "not found" });
  const [last] = machine.emis;
  const emi = await prisma.emi.create({
    data: { ...data, lender: data.lender ?? last?.lender, principal: data.principal ?? last?.principal },
    omit: { createdAt: true },
  });
  return { ...emi, status: emiStatus(emi) };
}

// ---------- Subsidy ----------

const claimInclude = { machine: { select: { name: true, purchasePrice: true } } } satisfies Prisma.SubsidyClaimInclude;
const toClaim = ({ machine, createdAt: _createdAt, ...claim }: Prisma.SubsidyClaimGetPayload<{ include: typeof claimInclude }>) =>
  ({ ...claim, machineName: machine.name, purchasePrice: machine.purchasePrice });

export async function listSubsidies() {
  const claims = await prisma.subsidyClaim.findMany({ include: claimInclude, orderBy: { appliedAt: "desc" } });
  return claims.map(toClaim);
}

export const createSubsidy = (data: { machineId: string; scheme?: string; appliedAt: Date }) =>
  prisma.$transaction(async (tx) => {
    const { machineId } = data;
    // Locked, so two clicks at once cannot both find no claim.
    await lockRows(tx, "Machine", [machineId]);
    const machine = await tx.machine.findUnique({ where: { id: machineId }, include: { subsidyClaims: true } });
    if (!machine) throw new HttpError(404, "Machine not found", { machineId: "not found" });
    if (machine.subsidyClaims.length) {
      throw new HttpError(409, `${machine.name} already has a subsidy claim`, { machineId: "duplicate" });
    }
    if (!machine.purchasePrice) {
      throw new HttpError(409, `Add the purchase price of ${machine.name} first`, { machineId: "no purchase price" });
    }
    const amount = Math.round(machine.purchasePrice * SUBSIDY_SHARE);
    return toClaim(await tx.subsidyClaim.create({ data: { ...data, amount }, include: claimInclude }));
  });

/** The step before each status, and the date it sets. */
const STEPS = {
  APPROVED: { from: "APPLIED", date: "approvedAt" },
  RECEIVED: { from: "APPROVED", date: "receivedAt" },
} as const;

export async function moveSubsidy(id: string, status: SubsidyStatus) {
  const step = status === "APPLIED" ? null : STEPS[status];
  // The old status is part of the update, so two clicks at once cannot skip a step.
  const { count } = step
    ? await prisma.subsidyClaim.updateMany({ where: { id, status: step.from }, data: { status, [step.date]: new Date() } })
    : { count: 0 };
  const claim = await prisma.subsidyClaim.findUnique({ where: { id }, include: claimInclude });
  if (!claim) throw new HttpError(404, "Subsidy claim not found");
  if (!count) throw new HttpError(409, "A claim goes from APPLIED to APPROVED to RECEIVED", { status: `is ${claim.status}` });
  return toClaim(claim);
}
