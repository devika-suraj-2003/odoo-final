// Owner: Gautham. The job confirm and the farmer pages use charge, payment, balance and balances: keep their signatures.
// Rules are in API.md, "Ledger rules". Amounts are stored as positive whole rupees.
import type { LedgerEntry, LedgerKind, PaymentMethod } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { DAY } from "../lib/time";
import { billLink, rupees } from "../messages/format";
import { messageService } from "./messageService";
import { reliabilityService } from "./reliability.service";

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
const isOwed = (kind: LedgerKind) => kind === "CHARGE" || kind === "LATE_FEE";

/** The next reminder, and the shortest time before another one can be sent. */
const REMINDER_DAYS = 7;
const REMINDER_PAUSE_DAYS = 3;

function checkAmount(amount: number) {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new HttpError(400, "Amount must be whole rupees above 0", { amount: "invalid" });
  }
}

/** What the farmer owes now. Deposit, refund and damage rows only track the Rs 1,000 tool deposit. */
export async function balance(farmerId: string, tx: Db = prisma): Promise<number> {
  return (await balances([farmerId], tx)).get(farmerId) ?? 0;
}

/** Balances for a whole list in one query. Farmers without ledger rows are missing from the map: use `?? 0`. */
export async function balances(farmerIds: string[], tx: Db = prisma): Promise<Map<string, number>> {
  const sums = await tx.ledgerEntry.groupBy({
    by: ["farmerId", "kind"],
    where: { farmerId: { in: farmerIds }, kind: { in: [...OWED, "PAYMENT"] } },
    _sum: { amount: true },
  });
  const result = new Map<string, number>();
  for (const { farmerId, kind, _sum } of sums) {
    const amount = _sum.amount ?? 0;
    result.set(farmerId, (result.get(farmerId) ?? 0) + (kind === "PAYMENT" ? -amount : amount));
  }
  return result;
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
  if (!(await tx.farmer.findUnique({ where: { id: farmerId } }))) throw new HttpError(404, "Farmer not found");
  const owed = await balance(farmerId, tx);

  if (method === "AFTER_MANDI") {
    if (!expectedMandiDate) {
      throw new HttpError(400, "Expected mandi date is required", { expectedMandiDate: "required" });
    }
    await tx.ledgerEntry.updateMany({
      where: { id: { in: await openChargeIds(farmerId, owed, tx) } },
      data: { method, dueDate: expectedMandiDate },
    });
    await scheduleReminder(farmerId, { nextDate: expectedMandiDate }, tx);
    return { entry: null, balance: owed };
  }

  checkAmount(amount);
  if (amount > owed) {
    throw new HttpError(409, `More than the ₹${owed} owed`, { amount: "too_much", balance: owed });
  }
  const entry = await tx.ledgerEntry.create({ data: { farmerId, kind: "PAYMENT", amount, method, note } });
  const left = owed - amount;
  if (!left) await tx.reminder.deleteMany({ where: { farmerId } });
  await reliabilityService.recompute(farmerId, tx);
  await messageService.create(farmerId, "PAYMENT_RECEIVED", { amount: rupees(amount), balance: rupees(left) }, tx);
  return { entry, balance: left };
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

// ---------- Reminders ----------

/** A farmer has at most one reminder row. */
async function scheduleReminder(farmerId: string, data: { nextDate: Date; lastSentAt?: Date }, tx: Db) {
  const existing = await tx.reminder.findFirst({ where: { farmerId } });
  const sent = data.lastSentAt ? 1 : 0;
  if (existing) await tx.reminder.update({ where: { id: existing.id }, data: { ...data, count: { increment: sent } } });
  else await tx.reminder.create({ data: { farmerId, ...data, count: sent } });
}

export async function getReminders() {
  const reminders = await prisma.reminder.findMany({
    where: { nextDate: { lte: new Date() } },
    include: { farmer: { include: { village: true } } },
    orderBy: { nextDate: "asc" },
  });
  const owed = await balances(reminders.map((r) => r.farmerId));
  const items = reminders
    .map((r) => ({
      id: r.id,
      farmerId: r.farmerId,
      farmerName: r.farmer.name,
      phone: r.farmer.phone,
      village: r.farmer.village.name,
      balance: owed.get(r.farmerId) ?? 0,
      nextDate: r.nextDate,
      lastSentAt: r.lastSentAt,
      count: r.count,
    }))
    .filter((r) => r.balance > 0);
  return { items, total: items.length };
}

/** Skips farmers who owe nothing or were reminded in the last 3 days. */
export const sendReminders = (farmerIds: string[]) =>
  prisma.$transaction(async (tx) => {
    const ids = [...new Set(farmerIds)];
    const farmers = await tx.farmer.findMany({ where: { id: { in: ids } }, include: { reminders: true } });
    if (farmers.length < ids.length) throw new HttpError(404, "Farmer not found", { farmerIds: "not found" });
    const owed = await balances(ids, tx);
    const now = new Date();

    let sent = 0;
    for (const { id, billToken, reminders } of farmers) {
      const amount = owed.get(id) ?? 0;
      const pause = now.getTime() - REMINDER_PAUSE_DAYS * DAY;
      const recent = reminders.some((r) => r.lastSentAt && r.lastSentAt.getTime() > pause);
      if (amount <= 0 || recent) continue;
      await scheduleReminder(id, { nextDate: new Date(now.getTime() + REMINDER_DAYS * DAY), lastSentAt: now }, tx);
      await messageService.create(id, "PAYMENT_REMINDER", { amount: rupees(amount), link: billLink(billToken) }, tx);
      sent++;
    }
    return { sent, skipped: ids.length - sent };
  });

// ---------- Khata and bills ----------

/** Farmers who owe money, highest balance first. */
export async function getKhata(villageId?: string) {
  const farmers = await prisma.farmer.findMany({ where: { villageId }, include: { village: true, ledgerEntries: true } });
  const items = farmers
    .map((f) => {
      const sum = (entries: LedgerEntry[]) => entries.reduce((total, e) => total + e.amount, 0);
      const owed = f.ledgerEntries.filter((e) => isOwed(e.kind));
      const dueDates = owed.flatMap((e) => (e.dueDate ? [e.dueDate.getTime()] : []));
      return {
        farmerId: f.id,
        name: f.name,
        phone: f.phone,
        villageId: f.villageId,
        village: f.village.name,
        reliabilityScore: f.reliabilityScore,
        reliabilityReason: f.reliabilityReason,
        balance: sum(owed) - sum(f.ledgerEntries.filter((e) => e.kind === "PAYMENT")),
        oldestDue: dueDates.length ? new Date(Math.min(...dueDates)) : null,
      };
    })
    .filter((row) => row.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  return { items, total: items.length };
}

export async function getBill(farmerId: string) {
  const farmer = await prisma.farmer.findUnique({ where: { id: farmerId }, include: { village: true } });
  if (!farmer) throw new HttpError(404, "Farmer not found");

  const [entries, bookings, toolRentals] = await Promise.all([
    prisma.ledgerEntry.findMany({ where: { farmerId }, orderBy: { createdAt: "asc" } }),
    prisma.booking.findMany({
      where: { farmerId, status: "DONE", job: { isNot: null } },
      include: { machine: true, job: true },
      orderBy: { start: "asc" },
    }),
    prisma.toolRental.findMany({ where: { farmerId }, include: { tool: true }, orderBy: { outAt: "asc" } }),
  ]);

  const jobs = bookings.map(({ id, start, machine, machineType, unit, rate, job }) => {
    const stuckMinutes = job?.stuckMinutes ?? 0;
    const stuckPaidBy = job?.stuckPaidBy ?? "DHARTI";
    const hours = Number(job?.endMeter ?? 0) - Number(job?.startMeter ?? 0);
    const billedHours = Math.max(0, hours - (stuckPaidBy === "DHARTI" ? stuckMinutes / 60 : 0));
    return {
      bookingId: id,
      date: start,
      machine: machine?.name ?? machineType,
      unit,
      quantity: Number((unit === "HOUR" ? billedHours : Number(job?.acresDone ?? 0)).toFixed(2)),
      rate,
      // From the ledger, so the lines always add up to what the farmer owes.
      amount: entries.find((e) => e.refType === "Job" && e.refId === job?.id)?.amount ?? 0,
      stuckMinutes,
      stuckPaidBy,
    };
  });

  const sum = (rows: LedgerEntry[]) => rows.reduce((total, e) => total + e.amount, 0);
  const payments = entries.filter((e) => e.kind === "PAYMENT");
  const total = sum(entries.filter((e) => isOwed(e.kind)));
  const paid = sum(payments);
  return {
    farmer: { id: farmer.id, name: farmer.name, phone: farmer.phone, village: farmer.village.name },
    jobs,
    toolRentals: toolRentals.map((r) => ({
      rentalId: r.id,
      toolCode: r.tool.code,
      type: r.tool.type,
      days: r.days,
      rent: r.rent,
      lateFee: r.lateFee,
      damage: r.damage,
      refund: r.refund,
    })),
    lateFees: entries.filter((e) => e.kind === "LATE_FEE"),
    damages: entries.filter((e) => e.kind === "DAMAGE"),
    payments,
    taxNote: "Machine hire - GST not applicable",
    total,
    paid,
    balance: total - paid,
  };
}

/** The bill behind the farmer's link. No farmer id, because anyone with the link can open it. */
export async function getPublicBillByToken(token: string) {
  const found = await prisma.farmer.findUnique({ where: { billToken: token }, select: { id: true } });
  if (!found) throw new HttpError(404, "Bill not found");
  const { farmer, ...bill } = await getBill(found.id);
  return { farmer: { name: farmer.name, phone: farmer.phone, village: farmer.village }, ...bill };
}

export const ledgerService = {
  charge, payment, balance, balances, getKhata, getBill, getPublicBillByToken, getReminders, sendReminders,
};
