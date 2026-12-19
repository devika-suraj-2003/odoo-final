// Works out which payment cleared which charge: the oldest charge is always paid first.
// Reminders, the khata, the reliability score and the dashboard all read it from here.
import type { LedgerEntry, LedgerKind } from "@prisma/client";
import { PAYMENT_DAYS } from "../lib/config";
import { DAY } from "../lib/time";

type Entry = Pick<LedgerEntry, "kind" | "amount" | "method" | "dueDate" | "createdAt">;

export interface Charge<T extends Entry> {
  entry: T;
  dueDate: Date;
  cash: number;
  upi: number;
  /** Still owed. */
  left: number;
}

export const isOwed = (kind: LedgerKind) => kind === "CHARGE" || kind === "LATE_FEE";

/** The effect on the balance. Deposit, refund and damage rows have none. */
export const signedAmount = ({ kind, amount }: Pick<Entry, "kind" | "amount">) =>
  isOwed(kind) ? amount : kind === "PAYMENT" ? -amount : 0;

export const paymentDue = (from: Date) => new Date(from.getTime() + PAYMENT_DAYS * DAY);

/** All entries of one farmer, oldest first. */
export function settle<T extends Entry>(entries: T[]) {
  const charges = entries
    .filter((e) => isOwed(e.kind))
    .map((entry): Charge<T> => ({
      entry, dueDate: entry.dueDate ?? paymentDue(entry.createdAt), cash: 0, upi: 0, left: entry.amount,
    }));
  const payments: { entry: T; late: boolean }[] = [];
  let next = 0;
  for (const entry of entries) {
    if (entry.kind !== "PAYMENT") continue;
    payments.push({ entry, late: next < charges.length && entry.createdAt > charges[next].dueDate });
    for (let money = entry.amount; money > 0 && next < charges.length; ) {
      const charge = charges[next];
      const part = Math.min(money, charge.left);
      charge[entry.method === "CASH" ? "cash" : "upi"] += part;
      charge.left -= part;
      money -= part;
      if (!charge.left) next++;
    }
  }
  return { charges, payments, open: charges.slice(next) };
}

/** The earliest date on which money is due, or null when nothing is owed. */
export const oldestDue = (open: Pick<Charge<Entry>, "dueDate">[]) =>
  open.length ? new Date(Math.min(...open.map((c) => c.dueDate.getTime()))) : null;
