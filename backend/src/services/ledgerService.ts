// TODO Gautham: minimal working version. Keep these signatures, Athul's job confirm calls charge().
// Rules are in API.md, "Ledger rules". Amounts are stored as positive whole rupees.
import type { LedgerEntry, PaymentMethod, Prisma } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";

export interface ChargeInput {
  farmerId: string;
  amount: number;
  /** LATE_FEE is a separate line on the bill. Everything else the farmer owes is a CHARGE. */
  kind?: "CHARGE" | "LATE_FEE";
  refType?: "Job" | "ToolRental";
  refId?: string;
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

const OWED = ["CHARGE", "LATE_FEE"] as const;

function checkAmount(amount: number) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new HttpError(400, "Amount must be whole rupees above 0", { amount: "invalid" });
  }
}

/** What the farmer owes now. Deposit, refund and damage rows only track the Rs 1,000 tool deposit. */
export async function balance(farmerId: string, tx: Db = prisma): Promise<number> {
  const sum = async (where: Prisma.LedgerEntryWhereInput) =>
    (await tx.ledgerEntry.aggregate({ where: { farmerId, ...where }, _sum: { amount: true } }))._sum.amount ?? 0;
  return (await sum({ kind: { in: [...OWED] } })) - (await sum({ kind: "PAYMENT" }));
}

export async function charge(input: ChargeInput, tx: Db = prisma): Promise<LedgerEntry> {
  checkAmount(input.amount);
  return tx.ledgerEntry.create({ data: { kind: "CHARGE", ...input } });
}

/** CASH and UPI add a PAYMENT row. AFTER_MANDI adds no row: it moves the due date of open charges. */
export async function payment(
  input: PaymentInput,
  tx?: Db,
): Promise<{ entry: LedgerEntry | null; balance: number }> {
  if (!tx) return prisma.$transaction((t) => payment(input, t));
  const { farmerId, amount, method, expectedMandiDate, note } = input;

  // Lock the farmer so two payments at once cannot both pass the balance check.
  await tx.$queryRaw`SELECT id FROM "Farmer" WHERE id = ${farmerId} FOR UPDATE`;
  const owed = await balance(farmerId, tx);

  if (method === "AFTER_MANDI") {
    if (!expectedMandiDate) {
      throw new HttpError(400, "Expected mandi date is required", { expectedMandiDate: "required" });
    }
    await tx.ledgerEntry.updateMany({
      where: { id: { in: await openChargeIds(farmerId, owed, tx) } },
      data: { method, dueDate: expectedMandiDate },
    });
    return { entry: null, balance: owed };
  }

  checkAmount(amount);
  if (amount > owed) {
    throw new HttpError(409, `More than the ₹${owed} owed`, { amount: "too_much", balance: owed });
  }
  const entry = await tx.ledgerEntry.create({ data: { farmerId, kind: "PAYMENT", amount, method, note } });
  return { entry, balance: owed - amount };
}

/** Payments clear the oldest charges first, so the newest ones adding up to the balance are open. */
async function openChargeIds(farmerId: string, owed: number, tx: Db) {
  const charges = await tx.ledgerEntry.findMany({
    where: { farmerId, kind: { in: [...OWED] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, amount: true },
  });
  const open: string[] = [];
  for (const c of charges) {
    if (owed <= 0) break;
    open.push(c.id);
    owed -= c.amount;
  }
  return open;
}

export const ledgerService = { charge, payment, balance };
