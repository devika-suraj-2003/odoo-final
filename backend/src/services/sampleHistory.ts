/**
 * Demo sample data for farmer accounts, so every farmer page has at least six entries.
 *
 * At each farmer login (and at the end of the seed) an account is topped up to:
 * - three fields (the first one stays free for booking live in a demo),
 * - six finished jobs from the last two months, with bills and payments,
 * - six coming bookings on the second and third field,
 * - six tool rentals that came back, and six or more messages.
 * Nothing is added twice: each part only fills what is missing.
 *
 * Coming bookings get their machine, operator and time from the same calendar the booking screens use,
 * so they never clash with another booking, a leave or a machine in service. Messages are only saved,
 * never sent as SMS. Turn all of this off with SAMPLE_HISTORY=off in backend/.env. It never runs in tests.
 */
import type { MachineType, Prisma, Season } from "@prisma/client";
import { fleetType } from "../lib/config";
import { prisma } from "../lib/prisma";
import { addMinutes, DAY, HOUR } from "../lib/time";
import { dateText, machineLabel, rupees, timeText } from "../messages/format";
import { nextToken, placedData, workMinutes } from "./bookingService";
import { Calendar } from "./calendar";
import { messageService } from "./messageService";
import { getRate, seasonFor } from "./pricingService";

/** Past sample bookings use tokens 500 to 999: below the seeded demo numbers, so real bookings keep counting on from those. */
export const SAMPLE_TOKEN = 500;
const SAMPLE_LAST = 999;
const WANT = 6;

/** A blank pixel: the sample rentals have no real photo. */
const PHOTO = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";

const PAST: { type: MachineType; daysAgo: number; hourIst: number; qty: number; paid: "full" | "part" | "none" }[] = [
  { type: "TRACTOR_ROTAVATOR", daysAgo: 58, hourIst: 7, qty: 3, paid: "full" },
  { type: "SEED_DRILL", daysAgo: 52, hourIst: 8, qty: 2, paid: "full" },
  { type: "TRACTOR", daysAgo: 40, hourIst: 9, qty: 2, paid: "full" },
  { type: "HARVESTER", daysAgo: 27, hourIst: 7, qty: 2, paid: "part" },
  { type: "TRACTOR_ROTAVATOR", daysAgo: 15, hourIst: 14, qty: 2.5, paid: "full" },
  { type: "TRACTOR", daysAgo: 6, hourIst: 10, qty: 3, paid: "none" },
  // Spares, used only when one above cannot be made (say a machine type has no rate yet).
  { type: "TRACTOR_ROTAVATOR", daysAgo: 45, hourIst: 15, qty: 2, paid: "full" },
  { type: "SEED_DRILL", daysAgo: 21, hourIst: 9, qty: 2, paid: "full" },
  { type: "HARVESTER", daysAgo: 34, hourIst: 8, qty: 3, paid: "full" },
];

/** Coming work, in the order it is added: [field index 1 or 2, machine, days ahead to start looking]. */
const COMING: [1 | 2, MachineType, number][] = [
  [1, "TRACTOR_ROTAVATOR", 1],
  [1, "TRACTOR", 2],
  [2, "SEED_DRILL", 3],
  [2, "TRACTOR_ROTAVATOR", 5],
  [1, "HARVESTER", 7],
  [2, "TRACTOR", 9],
  [1, "SEED_DRILL", 11],
  [2, "HARVESTER", 12],
];

const OPEN = ["REQUESTED", "WAITING_RAIN", "CONFIRMED", "IN_PROGRESS"] as const;

const enabled = () => process.env.SAMPLE_HISTORY !== "off" && !process.env.VITEST && process.env.NODE_ENV !== "test";

/** `hourIst` o'clock IST, `days` days from today (negative: back). */
const istAt = (days: number, hourIst: number) => {
  const ist = new Date(Date.now() + 5.5 * HOUR);
  const midnightIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * HOUR;
  return new Date(midnightIst + days * DAY + hourIst * HOUR);
};

async function nextSampleToken(tx: Prisma.TransactionClient, machineType: MachineType, season: Season) {
  const last = await tx.booking.findFirst({
    where: { machineType, season, token: { gte: SAMPLE_TOKEN, lte: SAMPLE_LAST } },
    orderBy: { token: "desc" },
    select: { token: true },
  });
  const token = (last?.token ?? SAMPLE_TOKEN - 1) + 1;
  return token <= SAMPLE_LAST ? token : null;
}

/** Never throws: a login must work even if the sample cannot be made. */
export async function giveSampleHistory(farmerId: string) {
  if (!enabled()) return;
  for (const [name, part] of [
    ["fields", addFields],
    ["past", addPast],
    ["coming", addComing],
    ["messages", addMessages],
  ] as const) {
    try {
      await part(farmerId);
    } catch (err) {
      console.warn(`[sample] could not add ${name}:`, err instanceof Error ? err.message : err);
    }
  }
}

/** One small transaction; a failure is logged and skipped. */
async function each(what: string, run: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  try {
    await prisma.$transaction(run, { timeout: 20_000 });
    return true;
  } catch (err) {
    console.warn(`[sample] could not add a ${what}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

async function addFields(farmerId: string) {
  const fields = await prisma.field.findMany({ where: { farmerId }, orderBy: { createdAt: "asc" } });
  const first = fields[0];
  if (!first || fields.length >= 3) return;
  const more = [
    { name: "North field", acres: 4 },
    { name: "Canal field", acres: 3 },
  ].slice(0, 3 - fields.length);
  for (const [n, f] of more.entries()) {
    await prisma.field.create({
      data: {
        farmerId,
        name: f.name,
        villageId: first.villageId,
        districtId: first.districtId,
        acres: f.acres,
        enteredValue: f.acres,
        enteredUnit: "ACRE",
        crop: first.crop,
        cropName: first.cropName,
        createdAt: new Date(first.createdAt.getTime() + (n + 1) * 1000),
      },
    });
  }
}

async function context(farmerId: string) {
  const farmer = await prisma.farmer.findUnique({
    where: { id: farmerId },
    select: {
      id: true,
      name: true,
      phone: true,
      groupId: true,
      fields: { select: { id: true, crop: true, acres: true, villageId: true }, orderBy: { createdAt: "asc" } },
    },
  });
  const owner = await prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true }, orderBy: { createdAt: "asc" } });
  return farmer?.fields.length && owner ? { farmer, owner } : null;
}

/** Spreads farmers over the fleet, so two sample accounts rarely share a machine. */
const spreadOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

async function addPast(farmerId: string) {
  const ctx = await context(farmerId);
  if (!ctx) return;
  const { farmer, owner } = ctx;
  const done = await prisma.booking.count({ where: { farmerId, status: "DONE" } });
  const need = Math.max(0, WANT - done);
  const rentalCount = await prisma.toolRental.count({ where: { farmerId } });
  if (!need && rentalCount >= WANT) return;

  const [operators, machines, tools, rentals] = await Promise.all([
    prisma.user.findMany({ where: { role: "OPERATOR" }, select: { id: true }, orderBy: { createdAt: "asc" } }),
    prisma.machine.findMany({ select: { id: true, name: true, type: true }, orderBy: { name: "asc" } }),
    prisma.tool.findMany({ select: { id: true }, orderBy: { code: "asc" } }),
    Promise.resolve(rentalCount),
  ]);
  if (!operators.length) return;
  const ofType = (type: MachineType) => machines.filter((m) => m.type === fleetType(type));
  const tractors = ofType("TRACTOR_ROTAVATOR");
  const spread = spreadOf(farmerId);

  // The account is shown as a customer since before its first sample job.
  await prisma.farmer.updateMany({ where: { id: farmerId, createdAt: { gt: istAt(-70, 9) } }, data: { createdAt: istAt(-70, 9) } });
  // Each job and each rental is saved on its own, so one that cannot be made never stops the rest.
  const pastJob = async (tx: Prisma.TransactionClient, n: number, p: (typeof PAST)[number]) => {
    const ledger: Prisma.LedgerEntryCreateManyInput[] = [];
    const field = farmer.fields[n % farmer.fields.length];
    const fleet = ofType(p.type);
    const machine = fleet[(spread + n) % Math.max(1, fleet.length)];
    if (!machine) throw new Error(`no ${p.type} machine`);
    const start = istAt(-p.daysAgo, p.hourIst);
    const season = seasonFor(start);
    const token = await nextSampleToken(tx, p.type, season);
    if (!token) throw new Error("no sample number left");
    const { rate, unit } = await getRate(p.type, season, farmer.groupId, tx);
    const qty = unit === "ACRE" ? Math.min(p.qty, Number(field.acres) || p.qty) : p.qty;
    const hours = unit === "HOUR" ? qty : Math.max(1, qty * 0.75);
    const end = new Date(start.getTime() + hours * HOUR);
    const needsTractor = p.type === "SEED_DRILL" || p.type === "STRAW_REAPER";
    const booking = await tx.booking.create({
      data: {
        token,
        season,
        farmerId,
        fieldId: field.id,
        crop: field.crop,
        machineType: p.type,
        machineId: machine.id,
        tractorId: needsTractor ? (tractors[(spread + n) % Math.max(1, tractors.length)]?.id ?? null) : null,
        operatorId: operators[(spread + n) % operators.length].id,
        start,
        end,
        unit,
        rate,
        estQty: qty,
        status: "DONE",
        createdBy: owner.id,
        createdAt: new Date(start.getTime() - 3 * DAY),
      },
    });
    const startMeter = 2000 + ((spread * 7 + n * 13) % 900);
    const job = await tx.job.create({
      data: {
        bookingId: booking.id,
        startMeter,
        startedAt: start,
        endMeter: startMeter + hours,
        endedAt: end,
        acresDone: unit === "ACRE" ? qty : Number(field.acres),
        confirmMethod: "OTP",
        confirmedAt: end,
        createdAt: start,
      },
    });
    const amount = Math.round(rate * qty);
    const ref = { farmerId, refType: "Job", refId: job.id };
    const what = `${machine.name}${p.type === "TRACTOR" ? " (tractor only)" : ""}, ${unit === "HOUR" ? `${qty} hours` : `${qty} acres`}`;
    ledger.push({ ...ref, kind: "CHARGE", amount, dueDate: new Date(end.getTime() + 30 * DAY), note: what, createdAt: end });
    const paidAt = new Date(end.getTime() + (1 + (n % 3)) * DAY);
    if (p.paid === "full")
      ledger.push({
        ...ref,
        kind: "PAYMENT",
        amount,
        method: n % 2 ? "CASH" : "UPI",
        note: n % 2 ? "Paid in cash to the operator" : "Paid by UPI",
        createdAt: paidAt,
      });
    if (p.paid === "part")
      ledger.push({
        ...ref,
        kind: "PAYMENT",
        amount: Math.round(amount / 2),
        method: "CASH",
        note: "Part payment, rest after the mandi sale",
        createdAt: paidAt,
      });
    await tx.ledgerEntry.createMany({ data: ledger });
  };

  let made = 0;
  for (const [n, p] of PAST.entries()) {
    if (made >= need) break;
    if (await each(`past job ${p.type}`, (tx) => pastJob(tx, n, p))) made += 1;
  }
  // Tool rentals that came back, up to six: they never touch a tool that is out now.
  const RENTALS = [
    [50, 5, 0],
    [42, 3, 0],
    [34, 5, 1],
    [26, 4, 0],
    [19, 7, 0],
    [12, 3, 0],
  ] as const; // [days back, days, late]
  for (const [n, [back, days, late]] of RENTALS.slice(0, Math.max(0, WANT - rentals)).entries()) {
    await each("tool rental", async (tx) => {
      const ledger: Prisma.LedgerEntryCreateManyInput[] = [];
      const tool = tools[(spread + n * 5) % Math.max(1, tools.length)];
      if (!tool) return;
      const outAt = istAt(-back, 9);
      const dueAt = new Date(outAt.getTime() + days * DAY);
      const inAt = new Date(dueAt.getTime() + late * DAY);
      const rental = await tx.toolRental.create({
        data: {
          toolId: tool.id,
          farmerId,
          days,
          outAt,
          dueAt,
          inAt,
          outCondition: "Good",
          inCondition: "Good",
          outPhoto: PHOTO,
          inPhoto: PHOTO,
          deposit: 1000,
          rent: days * 300,
          lateDays: late,
          lateFee: late * 300,
          refund: 1000 - late * 300,
          createdAt: outAt,
        },
      });
      const ref = { farmerId, refType: "ToolRental", refId: rental.id };
      ledger.push(
        { ...ref, kind: "DEPOSIT", amount: 1000, note: "Tool rental deposit", createdAt: outAt },
        { ...ref, kind: "CHARGE", amount: days * 300, note: `${days} days tool rent`, createdAt: outAt },
        {
          ...ref,
          kind: "PAYMENT",
          amount: days * 300,
          method: "CASH",
          note: "Rent paid in cash at the store",
          createdAt: new Date(outAt.getTime() + 60_000),
        },
        { ...ref, kind: "REFUND", amount: 1000 - late * 300, note: "Deposit refunded", createdAt: inAt },
      );
      if (late) ledger.push({ ...ref, kind: "LATE_FEE", amount: late * 300, note: "Late return fee", createdAt: inAt });
      await tx.ledgerEntry.createMany({ data: ledger });
    });
  }
}

/** Coming bookings on the second and third field, each placed by the booking calendar, on days of their own. */
async function addComing(farmerId: string) {
  const ctx = await context(farmerId);
  if (!ctx || ctx.farmer.fields.length < 3) return;
  const { farmer, owner } = ctx;
  const open = await prisma.booking.findMany({
    where: { farmerId, status: { in: [...OPEN] } },
    select: { fieldId: true, machineType: true, start: true },
  });
  let need = WANT - open.length;
  if (need <= 0) return;
  const taken = new Set(open.map((b) => `${b.fieldId}:${b.machineType}`));
  // A sample job never falls on a day the farmer already has a booking.
  const busyDays = new Set(open.filter((b) => b.start).map((b) => dateText(b.start!)));

  for (const [which, type, ahead] of COMING) {
    if (need <= 0) break;
    const field = farmer.fields[which];
    if (taken.has(`${field.id}:${type}`)) continue;
    const made = await prisma
      .$transaction(
        async (tx) => {
          const { rate, unit } = await getRate(type, seasonFor(istAt(ahead, 9)), farmer.groupId, tx);
          const qty = unit === "HOUR" ? 2 + (ahead % 2) : Math.min(Number(field.acres) || 2, 4);
          const minutes = workMinutes(type, unit, qty);
          for (let day = ahead; day <= ahead + 6; day++) {
            const from = istAt(day, [6, 8, 10, 13, 15][day % 5]);
            if (busyDays.has(dateText(from))) continue;
            const calendar = await Calendar.load(tx, { machineType: type, choice: {}, villageIds: [field.villageId], from, lock: true });
            const free = calendar.nextFree(from, (start) => [{ start, end: addMinutes(start, minutes), villageId: field.villageId }]);
            if (!free || dateText(free.slots[0].start) !== dateText(from)) continue;
            const slot = free.slots[0];
            const season = seasonFor(slot.start);
            const token = await nextToken(tx, type, season);
            await tx.booking.create({
              data: {
                token,
                season,
                farmerId,
                fieldId: field.id,
                crop: field.crop,
                machineType: type,
                unit,
                rate,
                estQty: qty,
                status: "CONFIRMED",
                createdBy: owner.id,
                createdAt: new Date(Date.now() - (ahead % 3) * DAY),
                ...placedData({ calendar, team: free.team, slot }),
              },
            });
            calendar.add(free.team, slot, token);
            busyDays.add(dateText(slot.start));
            return true;
          }
          return false;
        },
        { timeout: 20_000 },
      )
      .catch((err: unknown) => {
        console.warn(`[sample] could not add a coming ${type} booking:`, err instanceof Error ? err.message : err);
        return false;
      });
    if (made) {
      taken.add(`${field.id}:${type}`);
      need -= 1;
    }
  }
}

/** Messages that match the account's own bookings and payments. Saved only, never sent. */
async function addMessages(farmerId: string) {
  const ctx = await context(farmerId);
  if (!ctx) return;
  const { farmer } = ctx;
  const have = await prisma.message.count({ where: { farmerId } });
  if (have >= WANT) return;

  const [coming, payments] = await Promise.all([
    prisma.booking.findMany({ where: { farmerId, status: "CONFIRMED", start: { not: null } }, orderBy: { start: "asc" }, take: 4 }),
    prisma.ledgerEntry.findMany({ where: { farmerId, kind: "PAYMENT" }, orderBy: { createdAt: "desc" }, take: 4 }),
  ]);
  const rows: Prisma.MessageCreateManyInput[] = [];
  const add = (event: Parameters<typeof messageService.render>[0], vars: Parameters<typeof messageService.render>[1], at: Date) => {
    const text = messageService.render(event, { farmerName: farmer.name, ...vars });
    rows.push({
      farmerId,
      phone: farmer.phone,
      event,
      textHi: text.textHi,
      textEn: text.textEn,
      channel: "SMS",
      status: "SENT",
      createdAt: at,
    });
  };
  for (const b of coming) {
    add(
      "BOOKING_CONFIRMED",
      { machine: machineLabel[b.machineType], token: b.token, date: dateText(b.start!), time: timeText(b.start!) },
      b.createdAt,
    );
  }
  for (const p of payments) add("PAYMENT_RECEIVED", { amount: rupees(p.amount), balance: "0" }, p.createdAt);
  add("STUBBLE_WARNING", {}, istAt(-20, 11));
  await prisma.message.createMany({ data: rows.slice(0, Math.max(0, WANT + 2 - have)) });
}
