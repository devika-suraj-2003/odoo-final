// Owner: Gautham. The job confirm and the farmer pages use charge, payment, balance and balances: keep their signatures.
// Rules are in API.md, "Ledger rules". Amounts are stored as positive whole rupees.
// What the screens read (khata, bill, reminder list) is in khataService.
import type { LedgerEntry, PaymentMethod } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { DAY } from "../lib/time";
import { rupees } from "../messages/format";
import { oldestDue, paymentDue, settle, signedAmount } from "./ledgerHistory";
import { messageService } from "./messageService";
import { reliabilityService } from "./reliability.service";

export interface ChargeInput {
  farmerId: string;
  amount: number;
  /** LATE_FEE is a separate line on the bill. Everything else the farmer owes is a CHARGE. */
  kind?: "CHARGE" | "LATE_FEE";
  refType?: "Job" | "ToolRental";
  refId?: string;
  /** 30 days from now if left out. */
  dueDate?: Date;
  note?: string;
}

export interface PaymentInput {
  farmerId: string;
  /** Ignored for AFTER_MANDI, which is a promise to pay and not money received. */
  amount: number;
  method: PaymentMethod;
  /** Required for AFTER_MANDI. */
  expectedMandiDate?: Date;
  note?: string;
}

const REMINDER_DAYS = 7;

/** Oldest first, also when two rows were saved in the same moment. */
export const oldestFirst = [{ createdAt: "asc" as const }, { id: "asc" as const }];

function checkAmount(amount: number) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new HttpError(400, "Amount must be whole rupees above 0", { amount: "invalid" });
  }
}

/** One change to a farmer's money at a time. Rows that only point to the farmer can still be added. */
export async function lockFarmer(farmerId: string, tx: Db) {
  const found = await tx.$queryRaw<unknown[]>`SELECT id FROM "Farmer" WHERE id = ${farmerId} FOR NO KEY UPDATE`;
  if (!found.length) throw new HttpError(404, "Farmer not found");
}

/** What the farmer owes now. Deposit, refund and damage rows only track the Rs 1,000 tool deposit. */
export async function balance(farmerId: string, tx: Db = prisma): Promise<number> {
  return (await balances([farmerId], tx)).get(farmerId) ?? 0;
}

/** Balances for a whole list in one query. Farmers without ledger rows are missing from the map: use `?? 0`. */
export async function balances(farmerIds: string[], tx: Db = prisma): Promise<Map<string, number>> {
  const sums = await tx.ledgerEntry.groupBy({
    by: ["farmerId", "kind"],
    where: { farmerId: { in: farmerIds } },
    _sum: { amount: true },
  });
  const result = new Map<string, number>();
  for (const { farmerId, kind, _sum } of sums) {
    result.set(farmerId, (result.get(farmerId) ?? 0) + signedAmount({ kind, amount: _sum.amount ?? 0 }));
  }
  return result;
}

export async function charge(input: ChargeInput, tx?: Db): Promise<LedgerEntry> {
  if (!tx) return prisma.$transaction((t) => charge(input, t));
  checkAmount(input.amount);
  await lockFarmer(input.farmerId, tx);
  const dueDate = input.dueDate ?? paymentDue(new Date());
  const entry = await tx.ledgerEntry.create({ data: { kind: "CHARGE", ...input, dueDate } });
  await syncReminder(input.farmerId, tx);
  return entry;
}

/** CASH and UPI add a PAYMENT row. AFTER_MANDI adds no row: it moves the due date of open charges. */
export async function payment(
  input: PaymentInput,
  tx?: Db,
): Promise<{ entry: LedgerEntry | null; balance: number }> {
  if (!tx) return prisma.$transaction((t) => payment(input, t));
  const { farmerId, amount, method, expectedMandiDate, note } = input;

  // Two payments at once must not both pass the balance check.
  await lockFarmer(farmerId, tx);
  const owed = await balance(farmerId, tx);

  if (method === "AFTER_MANDI") {
    if (!expectedMandiDate) {
      throw new HttpError(400, "Expected mandi date is required", { expectedMandiDate: "required" });
    }
    await tx.ledgerEntry.updateMany({
      where: { id: { in: (await openCharges(farmerId, tx)).map((c) => c.entry.id) } },
      data: { method, dueDate: expectedMandiDate },
    });
    await syncReminder(farmerId, tx);
    return { entry: null, balance: owed };
  }

  checkAmount(amount);
  if (amount > owed) {
    throw new HttpError(400, `More than the ₹${owed} owed`, { amount: "too_much", balance: owed });
  }
  const entry = await tx.ledgerEntry.create({ data: { farmerId, kind: "PAYMENT", amount, method, note } });
  const left = owed - amount;
  await syncReminder(farmerId, tx);
  await reliabilityService.recompute(farmerId, tx);
  await messageService.create(farmerId, "PAYMENT_RECEIVED", { amount: rupees(amount), balance: rupees(left) }, tx);
  return { entry, balance: left };
}

const openCharges = async (farmerId: string, tx: Db) =>
  settle(await tx.ledgerEntry.findMany({ where: { farmerId }, orderBy: oldestFirst })).open;

/**
 * Keeps the farmer's one reminder row right after every change: first on the due date of the oldest open charge,
 * then 7 days after the last one sent. Nothing owed means no reminder.
 */
export async function syncReminder(farmerId: string, tx: Db, sentAt?: Date) {
  const due = oldestDue(await openCharges(farmerId, tx));
  if (!due) {
    await tx.reminder.deleteMany({ where: { farmerId } });
    return;
  }
  const existing = await tx.reminder.findFirst({ where: { farmerId } });
  const lastSentAt = sentAt ?? existing?.lastSentAt;
  const again = lastSentAt ? lastSentAt.getTime() + REMINDER_DAYS * DAY : 0;
  const nextDate = new Date(Math.max(due.getTime(), again));
  const sent = sentAt ? 1 : 0;
  if (existing) {
    await tx.reminder.update({ where: { id: existing.id }, data: { nextDate, lastSentAt, count: { increment: sent } } });
  } else {
    await tx.reminder.create({ data: { farmerId, nextDate, lastSentAt, count: sent } });
  }
}

export const ledgerService = { charge, payment, balance, balances };
