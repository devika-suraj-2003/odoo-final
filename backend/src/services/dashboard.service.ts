// Owner: Gautham. The manager's day and the owner's numbers.
import { MachineType, type LedgerEntry } from "@prisma/client";
import { CALLBACK_HOURS, WORKING_HOURS } from "../lib/config";
import { prisma } from "../lib/prisma";
import { DAY, HOUR, istDay, istMonthSpan, istParts, istWeek, seasonStart } from "../lib/time";
import { machineLabel } from "../messages/format";
import { bookingInclude, toBooking } from "./bookingView";
import { settle } from "./ledgerHistory";
import { oldestFirst } from "./ledgerService";
import { listBreakdowns, listParts, listServiceDue } from "./maintenance.service";
import { workedJobs, type Period } from "./payroll.service";
import { listOverdue } from "./tool.service";

export type PeriodName = "today" | "week" | "season";

/** From the start of the day, week (Monday) or season up to the end of today. */
function periodOf(name: PeriodName): Period {
  const { start, end } = istDay();
  return { start: { today: start, week: istWeek().start, season: seasonStart() }[name], end };
}

const inside = ({ start, end }: Period) => (at: Date) => at >= start && at < end;
const total = <T>(rows: T[], amount: (row: T) => number) => rows.reduce((sum, row) => sum + amount(row), 0);

// ---------- Income and cost ----------

/** Every charge of every farmer, with how much of it is paid and the machine that did the work. */
async function loadCharges() {
  const [farmers, jobs] = await Promise.all([
    prisma.farmer.findMany({
      where: { ledgerEntries: { some: {} } },
      select: {
        id: true, name: true, village: { select: { id: true, name: true } }, ledgerEntries: { orderBy: oldestFirst },
      },
    }),
    prisma.job.findMany({
      where: { confirmedAt: { not: null } },
      select: { id: true, booking: { select: { machineId: true, machineType: true } } },
    }),
  ]);
  const work = new Map(jobs.map((j) => [j.id, j.booking]));
  const workOf = (e: LedgerEntry) => (e.kind === "CHARGE" && e.refType === "Job" && e.refId ? work.get(e.refId) : undefined);
  return farmers.flatMap(({ ledgerEntries, ...farmer }) =>
    settle(ledgerEntries).charges.map(({ entry, cash, upi, left }) => ({
      farmer, at: entry.createdAt, amount: entry.amount, cash, upi, left, work: workOf(entry),
    })),
  );
}
type Charges = Awaited<ReturnType<typeof loadCharges>>;

/** Booked hours of each machine and tractor, counted only inside the period. */
async function bookedHours({ start, end }: Period) {
  const bookings = await prisma.booking.findMany({
    where: { status: { in: ["CONFIRMED", "IN_PROGRESS", "DONE"] }, start: { lt: end }, end: { gt: start } },
    select: { machineId: true, tractorId: true, start: true, end: true },
  });
  const hours = new Map<string, number>();
  for (const b of bookings) {
    const from = Math.max(b.start!.getTime(), start.getTime());
    const to = Math.min(b.end!.getTime(), end.getTime());
    for (const id of [b.machineId, b.tractorId]) if (id) hours.set(id, (hours.get(id) ?? 0) + (to - from) / HOUR);
  }
  return hours;
}

/** Machine use looks at the last 7 days, so quiet early-season weeks do not drag it to zero. */
const USE_DAYS = 7;

/** A job's income and pay go to the machine that did the work, not to the tractor that pulled it. */
async function machineNumbers(period: Period, charges: Charges) {
  const useStart = Math.max(period.start.getTime(), period.end.getTime() - USE_DAYS * DAY);
  const useWindow = { start: new Date(useStart), end: period.end };
  const [machines, fills, jobs, booked] = await Promise.all([
    prisma.machine.findMany({ orderBy: { name: "asc" } }),
    prisma.dieselLog.groupBy({
      by: ["machineId"], where: { at: { gte: period.start, lt: period.end } }, _sum: { amount: true },
    }),
    workedJobs(period),
    bookedHours(useWindow),
  ]);
  const days = (period.end.getTime() - period.start.getTime()) / DAY;
  const available = ((period.end.getTime() - useStart) / DAY) * (WORKING_HOURS.close - WORKING_HOURS.open);
  const pay = (job: (typeof jobs)[number]) => job.hours * job.hourlyPay;
  const rows = machines.map(({ id, name, type, purchasePrice }) => {
    const hours = booked.get(id) ?? 0;
    const diesel = fills.find((f) => f.machineId === id)?._sum.amount ?? 0;
    const income = total(charges.filter((c) => c.work?.machineId === id), (c) => c.amount);
    return {
      machineId: id,
      name,
      type,
      purchasePrice,
      income,
      cost: Math.round(diesel + total(jobs.filter((j) => j.machineId === id), pay)),
      pct: Math.min(100, Math.round((hours / available) * 100)),
      idle: !hours && !income,
    };
  });
  return { rows, days, cost: Math.round(total(fills, (f) => f._sum.amount ?? 0) + total(jobs, pay)) };
}
type Numbers = Awaited<ReturnType<typeof machineNumbers>>;

const MAX_PAYBACK_DAYS = 365;

/** Days until one more machine has earned its price. Past a year there is only a note. */
function paybackOf(purchasePrice: number | null, perDay: number) {
  if (!purchasePrice) return { paybackDays: null, paybackNote: null };
  const days = perDay > 0 ? Math.ceil(purchasePrice / perDay) : Infinity;
  return days <= MAX_PAYBACK_DAYS
    ? { paybackDays: days, paybackNote: null }
    : { paybackDays: null, paybackNote: "won't pay back within a year" };
}

/** Farmers turned away because no machine was free, and how fast one more machine would pay for itself. */
async function lostDemandOf(period: Period, charges: Charges, { rows, days }: Numbers) {
  const requests = await prisma.request.findMany({
    where: { lostDemand: true, machineType: { not: null }, createdAt: { gte: period.start, lt: period.end } },
    select: { phone: true, machineType: true },
  });
  return Object.values(MachineType)
    .map((type) => {
      const farmers = new Set(requests.filter((r) => r.machineType === type).map((r) => r.phone)).size;
      const jobs = charges.filter((c) => c.work?.machineType === type);
      const avgJobValue = jobs.length ? Math.round(total(jobs, (c) => c.amount) / jobs.length) : 0;
      const amount = farmers * avgJobValue;

      const machines = rows.filter((m) => m.type === type);
      const purchasePrice = Math.max(0, ...machines.map((m) => m.purchasePrice ?? 0)) || null;
      const profit = machines.length ? total(machines, (m) => m.income - m.cost) / machines.length : 0;
      const perDay = (amount + profit) / days;
      return { type, farmers, avgJobValue, amount, purchasePrice, ...paybackOf(purchasePrice, perDay) };
    })
    .sort((a, b) => b.farmers - a.farmers);
}

export async function lostDemand(name: PeriodName) {
  const period = periodOf(name);
  const charges = await loadCharges();
  const numbers = await machineNumbers(period, charges.filter((c) => inside(period)(c.at)));
  return lostDemandOf(period, charges, numbers);
}

// ---------- Owner ----------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CHART_DAYS = 14;
const TOP_DEBTORS = 5;

async function chart(charges: Charges) {
  const today = istDay();
  const first = new Date(today.start.getTime() - (CHART_DAYS - 1) * DAY);
  const bookings = await prisma.booking.findMany({
    where: { status: { not: "CANCELLED" }, start: { gte: first, lt: today.end } },
    select: { start: true },
  });
  return Array.from({ length: CHART_DAYS }, (_, i) => {
    const day = istDay(new Date(first.getTime() + i * DAY));
    const { day: date, month } = istParts(day.start);
    return {
      day: `${date} ${MONTHS[month - 1]}`,
      revenue: total(charges.filter((c) => inside(day)(c.at)), (c) => c.amount),
      bookings: bookings.filter((b) => inside(day)(b.start!)).length,
    };
  });
}

/** What is owed per farmer or village, highest first. */
function owedBy<T extends { id: string; name: string }>(charges: Charges, keyOf: (c: Charges[number]) => T) {
  const groups = new Map<string, T & { amount: number }>();
  for (const c of charges) {
    const key = keyOf(c);
    groups.set(key.id, { ...key, amount: (groups.get(key.id)?.amount ?? 0) + c.left });
  }
  return [...groups.values()].filter((g) => g.amount > 0).sort((a, b) => b.amount - a.amount);
}

export async function ownerDashboard(name: PeriodName) {
  const period = periodOf(name);
  const month = istMonthSpan();
  const all = await loadCharges();
  const charges = all.filter((c) => inside(period)(c.at));
  const numbers = await machineNumbers(period, charges);
  const [days, lost, emis] = await Promise.all([
    chart(all),
    lostDemandOf(period, all, numbers),
    prisma.emi.aggregate({ where: { dueDate: { gte: month.start, lt: month.end } }, _sum: { amount: true } }),
  ]);
  const { rows, cost } = numbers;
  const income = total(charges, (c) => c.amount);
  const [{ farmers, type, amount, paybackDays, paybackNote }] = lost;

  return {
    period: name,
    income,
    cost,
    profit: income - cost,
    outstanding: total(all, (c) => c.left),
    revenueMonth: total(all.filter((c) => inside(month)(c.at)), (c) => c.amount),
    utilisation: rows.length ? Math.round(total(rows, (m) => m.pct) / rows.length) : 0,
    emiThisMonth: emis._sum.amount ?? 0,
    days,
    byType: Object.values(MachineType).map((t) => ({
      type: t, revenue: total(charges.filter((c) => c.work?.machineType === t), (c) => c.amount),
    })),
    machines: rows.map(({ purchasePrice: _price, ...machine }) => machine),
    duesByVillage: owedBy(all, (c) => c.farmer.village)
      .map((v) => ({ villageId: v.id, villageName: v.name, amount: v.amount })),
    split: {
      cash: total(charges, (c) => c.cash), upi: total(charges, (c) => c.upi), credit: total(charges, (c) => c.left),
    },
    lostDemand: { farmers, type, amount, paybackDays, paybackNote },
    topDebtors: owedBy(all, (c) => c.farmer)
      .slice(0, TOP_DEBTORS)
      .map((f) => ({ farmerId: f.id, name: f.name, amount: f.amount })),
  };
}

// ---------- Manager ----------

async function alerts(now: Date) {
  const [breakdowns, service, parts, tools, calls] = await Promise.all([
    listBreakdowns("OPEN"),
    listServiceDue(),
    listParts(true),
    listOverdue(),
    prisma.request.findMany({
      where: { status: "NEW", createdAt: { lt: new Date(now.getTime() - CALLBACK_HOURS * HOUR) } },
      include: { farmer: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return [
    ...breakdowns.map((b) => ({ id: b.id, kind: "BREAKDOWN", text: `${b.machineName}: ${b.description}`, at: b.at })),
    ...calls.map((r) => ({
      id: r.id, kind: "CALLBACK_LATE", at: r.createdAt,
      text: `${r.farmer?.name ?? r.phone} is waiting for a call back${r.machineType ? ` about a ${machineLabel[r.machineType].en}` : ""}`,
    })),
    ...tools.map((r) => ({
      id: r.id, kind: "TOOL_OVERDUE", text: `${r.toolCode} is late, with ${r.farmerName}`, at: r.dueAt,
    })),
    ...service.filter((s) => s.level === "RED").map((s) => ({
      id: s.machineId, kind: "SERVICE_DUE", text: `${s.name}: service is ${s.overdueHours} hours overdue`, at: now,
    })),
    ...parts.map((p) => ({ id: p.id, kind: "LOW_STOCK", text: `${p.name}: ${p.stock} left, keep at least ${p.minStock}`, at: now })),
  ];
}

export async function todayBoard() {
  const now = new Date();
  const { start, end } = istDay(now);
  const week = istWeek(now);
  const [bookings, running, charges, list] = await Promise.all([
    prisma.booking.findMany({
      where: { status: { not: "CANCELLED" }, start: { gte: start, lt: end } },
      include: bookingInclude,
      orderBy: { start: "asc" },
    }),
    prisma.booking.findMany({ where: { status: "IN_PROGRESS" }, select: { machineId: true, tractorId: true } }),
    loadCharges(),
    alerts(now),
  ]);
  return {
    bookingsToday: bookings.length,
    machinesOut: new Set(running.flatMap((b) => [b.machineId, b.tractorId]).filter(Boolean)).size,
    toolsOverdue: list.filter((a) => a.kind === "TOOL_OVERDUE").length,
    unpaidThisWeek: total(charges.filter((c) => inside(week)(c.at)), (c) => c.left),
    jobs: bookings.map(toBooking),
    alerts: list,
  };
}
