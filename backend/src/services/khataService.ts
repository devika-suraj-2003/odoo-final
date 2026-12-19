// Owner: Gautham. What the khata, bill, reminder and passbook pages read. Changes to the money are in ledgerService.
import type { LedgerEntry, Prisma } from "@prisma/client";
import { UPI_ID } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { DAY, istYear } from "../lib/time";
import { billLink, rupees } from "../messages/format";
import { farmerInclude, toFarmers } from "./farmerService";
import { billQuantity } from "./jobService";
import { oldestDue, settle, signedAmount } from "./ledgerHistory";
import { balance, balances, lockFarmer, oldestFirst, payment, syncReminder, type PaymentInput } from "./ledgerService";
import { messageService } from "./messageService";
import { queuePositions } from "./queueService";
import { lateDays } from "./tool.service";
import { round2 } from "./units";

/** A farmer is not reminded again within this time. */
const REMINDER_PAUSE_DAYS = 3;
const GST_NOTE = "Machine hire - GST not applicable";

/** The LedgerEntry shape from API.md: job lines get their token and proof photos. */
async function toEntries(rows: LedgerEntry[]) {
  const jobs = await prisma.job.findMany({
    where: { id: { in: rows.flatMap((e) => (e.refType === "Job" && e.refId ? [e.refId] : [])) } },
    select: { id: true, startMeterPhoto: true, photoUrl: true, booking: { select: { token: true } } },
  });
  const byId = new Map(jobs.map((j) => [j.id, j]));
  return rows.map((e) => {
    const job = e.refType === "Job" && e.refId ? byId.get(e.refId) : undefined;
    return {
      ...e,
      signedAmount: signedAmount(e),
      bookingToken: job?.booking.token ?? null,
      photos: [job?.startMeterPhoto, job?.photoUrl].filter((url) => !!url),
    };
  });
}

/** Every farmer, highest balance first. */
export async function listKhata({ villageId, search }: { villageId?: string; search?: string }) {
  const rows = await prisma.farmer.findMany({
    where: {
      villageId,
      ...(search && { OR: [{ name: { contains: search, mode: "insensitive" } }, { phone: { contains: search } }] }),
    },
    include: { ...farmerInclude, ledgerEntries: { orderBy: oldestFirst }, reminders: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const farmers = await toFarmers(rows);
  return farmers
    .map(({ ledgerEntries, reminders, ...farmer }) => {
      const { open } = settle(ledgerEntries);
      return {
        ...farmer,
        oldestUnpaidDays: open.length ? Math.floor((Date.now() - open[0].entry.createdAt.getTime()) / DAY) : 0,
        oldestDueDate: oldestDue(open),
        lastReminderAt: reminders[0]?.lastSentAt ?? null,
      };
    })
    .sort((a, b) => b.balance - a.balance);
}

export async function recordPayment(input: PaymentInput) {
  const result = await payment(input);
  return { entry: result.entry && (await toEntries([result.entry]))[0], balance: result.balance };
}

// ---------- Reminders ----------

/** Everyone who still owes money, the next one to remind first. */
export async function listReminders() {
  const reminders = await prisma.reminder.findMany({
    include: { farmer: { include: farmerInclude } },
    orderBy: { nextDate: "asc" },
  });
  const owed = await balances(reminders.map((r) => r.farmerId));
  return reminders.flatMap(({ farmer, id, farmerId, nextDate, lastSentAt, count }) => {
    const amount = owed.get(farmerId) ?? 0;
    if (amount <= 0) return [];
    return {
      id, farmerId, farmerName: farmer.name, villageName: farmer.village.name, balance: amount, nextDate, lastSentAt, count,
      ...messageService.render("PAYMENT_REMINDER", reminderVars(farmer, amount)),
    };
  });
}

const reminderVars = (farmer: { name: string; billToken: string }, amount: number) =>
  ({ farmerName: farmer.name, amount: rupees(amount), link: billLink(farmer.billToken) });

async function remind(farmerId: string, now: Date, tx: Db) {
  await lockFarmer(farmerId, tx);
  const amount = await balance(farmerId, tx);
  const farmer = await tx.farmer.findUniqueOrThrow({ where: { id: farmerId }, include: { reminders: true } });
  const pause = now.getTime() - REMINDER_PAUSE_DAYS * DAY;
  if (amount <= 0 || farmer.reminders.some((r) => r.lastSentAt && r.lastSentAt.getTime() > pause)) return false;
  await syncReminder(farmerId, tx, now);
  await messageService.create(farmerId, "PAYMENT_REMINDER", reminderVars(farmer, amount), tx);
  return true;
}

/** Skips farmers who owe nothing or were reminded in the last 3 days. */
export const sendReminders = (farmerIds: string[]) =>
  prisma.$transaction(
    async (tx) => {
      // In id order, so two of these at once cannot block each other.
      const ids = [...new Set(farmerIds)].sort();
      const known = await tx.farmer.count({ where: { id: { in: ids } } });
      if (known < ids.length) throw new HttpError(404, "Farmer not found", { farmerIds: "not found" });
      const now = new Date();
      let sent = 0;
      for (const id of ids) if (await remind(id, now, tx)) sent++;
      return { sent, skipped: ids.length - sent };
    },
    { timeout: 30_000 },
  );

// ---------- Bill ----------

const billInclude = {
  ...farmerInclude,
  ledgerEntries: { orderBy: oldestFirst },
  toolRentals: { include: { tool: { select: { code: true } } }, orderBy: { outAt: "asc" } },
  bookings: {
    where: { status: "DONE", job: { confirmedAt: { not: null } } },
    include: { job: true, machine: { select: { name: true } } },
    orderBy: { job: { confirmedAt: "asc" } },
  },
} satisfies Prisma.FarmerInclude;

/** What a job cost according to the ledger, so the lines always add up to the total. */
const jobCharge = (entries: LedgerEntry[], jobId?: string) =>
  entries.find((e) => e.kind === "CHARGE" && e.refType === "Job" && e.refId === jobId)?.amount ?? 0;

async function billOf(where: Prisma.FarmerWhereUniqueInput, missing: string) {
  const row = await prisma.farmer.findUnique({ where, include: billInclude });
  if (!row) throw new HttpError(404, missing);
  const { ledgerEntries, toolRentals, bookings, ...farmerRow } = row;
  const [farmer] = await toFarmers([farmerRow]);

  let running = 0;
  const entries = (await toEntries(ledgerEntries)).map((e) => ({ ...e, running: (running += e.signedAmount) }));
  const sum = (sign: 1 | -1) => entries.reduce((total, e) => total + Math.max(0, sign * e.signedAmount), 0);
  return {
    farmer,
    entries,
    jobs: bookings.map(({ token, machine, unit, rate, job }) => ({
      token,
      date: job!.confirmedAt,
      machineName: machine?.name ?? null,
      unit,
      qty: billQuantity(unit, job!).toDecimalPlaces(2),
      rate,
      amount: jobCharge(ledgerEntries, job!.id),
      stuckMinutes: job!.stuckMinutes,
      stuckPaidBy: job!.stuckPaidBy ?? "DHARTI",
    })),
    toolRentals: toolRentals.map((r) => ({
      id: r.id, toolCode: r.tool.code, days: r.days, rent: r.rent, lateDays: lateDays(r), lateFee: r.lateFee,
      damage: r.damage, refund: r.refund,
    })),
    total: sum(1),
    paid: sum(-1),
    balance: running,
    gstNote: GST_NOTE,
    billToken: farmer.billToken,
    upiId: UPI_ID,
  };
}

export const getBill = (farmerId: string) => billOf({ id: farmerId }, "Farmer not found");

/** The bill behind the farmer's link. */
export async function getPublicBill(billToken: string) {
  const { farmer, ...bill } = await billOf({ billToken }, "Bill not found");
  return { farmer: { name: farmer.name, phone: farmer.phone, villageName: farmer.villageName }, ...bill };
}

// ---------- Passbook ----------

/** The farmer's own page. Only what that farmer may see, and no ids. */
export async function getPassbook(passbookToken: string) {
  const farmer = await prisma.farmer.findUnique({
    where: { passbookToken },
    include: {
      ...farmerInclude,
      fields: { select: { acres: true } },
      ledgerEntries: { orderBy: oldestFirst },
      bookings: { include: { job: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!farmer) throw new HttpError(404, "Passbook not found");
  const { name, phone, language, village, fields, ledgerEntries, bookings, billToken } = farmer;
  const positions = await queuePositions([...new Set(bookings.map((b) => b.machineType))]);

  return {
    farmer: { name, phone, villageName: village.name, language },
    acres: round2(fields.reduce((sum, f) => sum + f.acres.toNumber(), 0)),
    jobs: bookings.map((b) => ({
      token: b.token,
      machineType: b.machineType,
      status: b.status,
      start: b.start,
      // The bill once the job is done, an estimate before.
      amount: b.status === "DONE" ? jobCharge(ledgerEntries, b.job?.id) : Math.round(b.estQty.toNumber() * b.rate),
      tokenPosition: positions.get(b.id) ?? null,
    })),
    payments: ledgerEntries
      .filter((e) => e.kind === "PAYMENT")
      .map(({ createdAt, amount, method }) => ({ createdAt, amount, method })),
    balance: ledgerEntries.reduce((sum, e) => sum + signedAmount(e), 0),
    billToken,
    certificate: certificateOf(bookings),
  };
}

/** For not burning the stubble: covers all straw reaper work in the year of the latest job. */
function certificateOf(bookings: Prisma.BookingGetPayload<{ include: { job: true } }>[]) {
  const reaped = bookings
    .flatMap(({ machineType, status, token, job }) =>
      machineType === "STRAW_REAPER" && status === "DONE" && job?.confirmedAt ? { token, job, at: job.confirmedAt } : [],
    )
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  if (!reaped.length) return null;
  const [{ token, at }] = reaped;
  const year = istYear(at);
  const acres = reaped.filter((r) => istYear(r.at) === year).reduce((sum, r) => sum + Number(r.job.acresDone ?? 0), 0);
  return { number: `DHR-NS-${year}-${String(token).padStart(4, "0")}`, acres: round2(acres), date: at };
}
