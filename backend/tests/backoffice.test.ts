import { readFileSync } from "node:fs";
import path from "node:path";
import type { MachineType, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { DAY, HOUR, istWeek } from "../src/lib/time";
import { signToken } from "../src/middleware/auth";
import { signFarmerToken } from "../src/middleware/farmerAuth";
import { ledgerService } from "../src/services/ledgerService";
import * as routes from "./routers";

// Gautham's modules through the real routes, with real rows. afterAll removes them by tag.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const PHOTO = "/uploads/test.jpg"; // a path is saved as it is, so no file is written
const ids = {} as Record<"farmer" | "field" | "harvester" | "tractor" | "tool" | "OWNER" | "MANAGER" | "OPERATOR" | "MECHANIC", string>;
let tokens: { billToken: string; passbookToken: string };

const call = (method: "get" | "post" | "patch" | "delete", url: string, role: Role = "MANAGER", body?: object) =>
  request(app)[method](`/api${url}`)
    .set({ Authorization: `Bearer ${signToken({ id: ids[role], role, name: "Test" })}` })
    .send(body);
const phone = () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`;
const ledger = async () =>
  (await prisma.ledgerEntry.findMany({ where: { farmerId: ids.farmer }, orderBy: { createdAt: "asc" } }))
    .map((e) => `${e.kind} ${e.amount}`);
const events = async () => (await prisma.message.findMany({ where: { farmerId: ids.farmer } })).map((m) => m.event);

beforeAll(async () => {
  const { id: districtId } = await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } });
  const { id: villageId } = await prisma.village.create({ data: { name: tag, districtId, lat: 22.9, lng: 75.8 } });
  for (const role of ["OWNER", "MANAGER", "OPERATOR", "MECHANIC"] as const) {
    ids[role] = (await prisma.user.create({
      data: { role, name: `${tag} ${role}`, phone: phone(), passwordHash: "x", hourlyPay: 120 },
    })).id;
  }
  const farmer = await prisma.farmer.create({ data: { name: tag, phone: phone(), villageId } });
  ids.farmer = farmer.id;
  tokens = farmer;
  ids.field = (await prisma.field.create({
    data: { farmerId: farmer.id, villageId, districtId, name: tag, crop: "WHEAT", acres: 3, enteredValue: 3, enteredUnit: "ACRE" },
  })).id;
  const machine = async (type: MachineType, name: string) =>
    (await prisma.machine.create({
      data: { type, name: `${tag} ${name}`, serviceIntervalHours: 250, purchasePrice: 100_000, expectedLitresPerHour: 10 },
    })).id;
  ids.harvester = await machine("HARVESTER", "harvester");
  ids.tractor = await machine("TRACTOR_ROTAVATOR", "tractor");
  ids.tool = (await prisma.tool.create({ data: { code: tag, type: "PUMP" } })).id;
  for (const season of ["KHARIF", "RABI"] as const) {
    await prisma.rateCard.upsert({
      where: { machineType_season: { machineType: "STRAW_REAPER", season } },
      create: { machineType: "STRAW_REAPER", season, unit: "ACRE", rate: 900 },
      update: {},
    });
  }
});

async function clear() {
  const farmer = tagged;
  await prisma.booking.deleteMany({ where: { farmer, suggestedFromJobId: { not: null } } });
  await prisma.job.deleteMany({ where: { booking: { farmer } } });
  await prisma.booking.deleteMany({ where: { farmer } });
  await prisma.ledgerEntry.deleteMany({ where: { farmer } });
  await prisma.message.deleteMany({ where: { farmer } });
  await prisma.reminder.deleteMany({ where: { farmer } });
  await prisma.toolRental.deleteMany({ where: { farmer } });
  await prisma.tool.deleteMany({ where: { code: `${tag}-2` } });
  await prisma.tool.updateMany({ where: { code: tag }, data: { status: "IN_STORE" } });
  await prisma.operatorPayment.deleteMany({ where: { operator: tagged } });
  await prisma.dieselLog.deleteMany({ where: { machine: tagged } });
  await prisma.subsidyClaim.deleteMany({ where: { machine: tagged } });
  await prisma.request.deleteMany({ where: { note: tag } });
  await prisma.partUsage.deleteMany({ where: { part: tagged } });
  await prisma.serviceRecord.deleteMany({ where: { machine: tagged } });
  await prisma.breakdown.deleteMany({ where: { machine: tagged } });
  await prisma.sparePart.deleteMany({ where: tagged });
  await prisma.emi.deleteMany({ where: { machine: tagged } });
  await prisma.machine.updateMany({ where: tagged, data: { status: "AVAILABLE", engineHours: 0, lastServiceAtHours: 0, purchasePrice: 100_000 } });
  await prisma.farmer.updateMany({ where: tagged, data: { reliabilityScore: 60, reliabilityReason: null } });
}
beforeEach(clear);

afterAll(async () => {
  await clear();
  await prisma.tool.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.field.deleteMany({ where: { farmer: tagged } });
  await prisma.farmer.deleteMany({ where: tagged });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  await prisma.$disconnect();
});

const runJob = async (machineType: "HARVESTER" | "TRACTOR_ROTAVATOR") => {
  const { id } = await prisma.booking.create({
    data: {
      token: -Math.ceil(Math.random() * 1e9), season: "RABI", farmerId: ids.farmer, fieldId: ids.field, crop: "WHEAT",
      machineType, machineId: machineType === "HARVESTER" ? ids.harvester : ids.tractor, operatorId: ids.OPERATOR,
      start: new Date(), end: new Date(Date.now() + 7_200_000), unit: machineType === "HARVESTER" ? "ACRE" : "HOUR",
      rate: 1000, estQty: 3, status: "CONFIRMED", createdBy: ids.MANAGER,
    },
  });
  const hours = (await prisma.machine.findFirstOrThrow({ where: { bookings: { some: { id } } } })).engineHours.toNumber();
  await call("post", `/op/jobs/${id}/start`, "OPERATOR", { startMeter: hours, startMeterPhoto: PHOTO });
  await call("post", `/op/jobs/${id}/end`, "OPERATOR", { endMeter: hours + 2, acresDone: 3, photoUrl: PHOTO });
  const res = await call("post", `/op/jobs/${id}/confirm`, "OPERATOR", { confirmMethod: "ON_SCREEN", confirmedByName: "Shivram" });
  expect(res.status).toBe(200);
  return res.body;
};

it("every route needs a login, except the public ones, and no path is mounted twice", async () => {
  const all = Object.values(routes).flatMap((router) =>
    router.stack.flatMap(({ route }) =>
      route ? Object.keys((route as unknown as { methods: object }).methods).map((method) => `${method} ${route.path}`) : [],
    ),
  );
  expect(all.length).toBeGreaterThan(60);
  expect(new Set(all).size).toBe(all.length);
  const open: string[] = [];
  for (const entry of all) {
    const [method, path] = entry.split(" ") as ["get" | "post" | "patch" | "delete", string];
    const res = await request(app)[method](`/api${path.replace(/:\w+/g, "x")}`);
    if (res.status !== 401) open.push(entry);
  }
  expect(open.sort()).toEqual([
    "get /farmer/villages", "get /public/bill/:token", "get /public/passbook/:token", "get /queue", "post /auth/login",
    "post /farmer/login", "post /farmer/login/otp", "post /farmer/otp", "post /farmer/register",
  ]);
});

it("keeps money pages to the right roles", async () => {
  expect((await call("get", "/khata", "OPERATOR")).status).toBe(403);
  for (const url of ["/dashboard/owner", "/finance/loans", "/finance/subsidies"]) {
    expect((await call("get", url, "MANAGER")).status).toBe(403);
    expect((await call("get", url, "OWNER")).status).toBe(200);
  }
});

it("a wheat harvest suggests one straw reaper booking", async () => {
  const { booking } = await runJob("HARVESTER");
  const [charge] = await prisma.ledgerEntry.findMany({ where: { farmerId: ids.farmer } });
  expect(charge.amount).toBe(3000);
  const days = (charge.dueDate!.getTime() - new Date(booking.job.confirmedAt).getTime()) / DAY;
  expect(days).toBe(30);

  const { body } = await call("get", "/reaper/suggestions");
  const mine = body.filter((b: { farmerId: string }) => b.farmerId === ids.farmer);
  expect(mine).toMatchObject([{
    machineType: "STRAW_REAPER", status: "REQUESTED", suggestedFromJobId: booking.job.id, estQty: 3, unit: "ACRE", start: null,
  }]);
  expect(await events()).toContain("STUBBLE_WARNING");
});

it("takes payments, and the khata, the bill and the farmer page agree", async () => {
  await runJob("TRACTOR_ROTAVATOR");
  const pay = (body: object) => call("post", `/khata/${ids.farmer}/payments`, "MANAGER", body);
  expect((await pay({ method: "CASH" })).status).toBe(400);
  expect((await pay({ method: "CASH", amount: 2001 })).body).toEqual({
    error: "More than the ₹2000 owed", details: { amount: "too_much", balance: 2000 },
  });
  expect((await pay({ method: "CASH", amount: 2001 })).status).toBe(400);
  expect((await pay({ method: "UPI", amount: 500 })).body).toMatchObject({ balance: 1500, entry: { kind: "PAYMENT" } });
  expect(await events()).toContain("PAYMENT_RECEIVED");

  const khata = (await call("get", "/khata")).body.find((f: { id: string }) => f.id === ids.farmer);
  expect(khata).toMatchObject({ balance: 1500, villageName: tag, oldestUnpaidDays: 0, reliabilityScore: 65 });
  expect((await call("get", `/khata/${ids.farmer}`)).body).toMatchObject({
    total: 2000, paid: 500, balance: 1500, jobs: [{ qty: 2, amount: 2000 }],
    entries: [{ signedAmount: 2000, running: 2000, bookingToken: expect.any(Number) }, { signedAmount: -500, running: 1500 }],
  });
  expect((await call("get", `/farmers/${ids.farmer}`)).body.balance).toBe(1500);
  const open = await request(app).get(`/api/public/bill/${tokens.billToken}`);
  expect(open.body.balance).toBe(1500);
  expect(JSON.stringify(open.body.farmer)).not.toContain(ids.farmer);
  expect((await request(app).get(`/api/public/passbook/${tokens.passbookToken}`)).body.balance).toBe(1500);

  expect((await call("post", "/khata/reminders", "MANAGER", { farmerIds: [ids.farmer] })).body).toEqual({ sent: 1, skipped: 0 });
  expect((await call("post", "/khata/reminders", "MANAGER", { farmerIds: [ids.farmer] })).body).toEqual({ sent: 0, skipped: 1 });
});

const rentTool = (days = 3) =>
  call("post", "/tools/rentals", "MANAGER", { toolId: ids.tool, farmerId: ids.farmer, days, outCondition: "Good", outPhoto: PHOTO });
const returnTool = (id: string, damage: number) =>
  call("post", `/tools/rentals/${id}/return`, "MANAGER", { inCondition: "Checked", damage });
/** Half a day more than the given number of late days. */
const makeLate = (id: string, days: number) =>
  prisma.toolRental.update({ where: { id }, data: { dueAt: new Date(Date.now() - (days + 0.5) * DAY) } });
const score = () =>
  prisma.farmer.findUniqueOrThrow({ where: { id: ids.farmer }, select: { reliabilityScore: true, reliabilityReason: true } });

it("tool check-in: 3 days late with Rs 200 damage gives a Rs 900 late fee and Rs 800 back", async () => {
  const both = await Promise.all([rentTool(), rentTool()]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await ledger()).sort()).toEqual(["CHARGE 900", "DEPOSIT 1000"]);

  const { id } = both.find((r) => r.status === 201)!.body;
  await makeLate(id, 3);
  expect((await returnTool(id, 200)).body).toEqual({
    days: 3, lateDays: 3, rent: 900, lateFee: 900, damage: 200, refund: 800, extraDamage: 0,
  });
  expect((await ledger()).sort()).toEqual(["CHARGE 900", "DAMAGE 200", "DEPOSIT 1000", "LATE_FEE 900", "REFUND 800"]);
  expect((await returnTool(id, 200)).status).toBe(409);
  expect((await call("get", `/khata/${ids.farmer}`)).body.balance).toBe(1800);
  expect(await events()).toContain("DEPOSIT_REFUND");

  // The damaged tool cannot go out until it is repaired.
  expect((await rentTool()).status).toBe(409);
  expect((await call("patch", `/tools/${ids.tool}`, "MANAGER", { status: "IN_STORE" })).body).toMatchObject({ status: "IN_STORE" });
  expect((await rentTool()).status).toBe(201);
  expect((await call("patch", `/tools/${ids.tool}`, "MANAGER", { status: "IN_STORE" })).status).toBe(409);
});

it("damage above the deposit becomes a charge and nothing is refunded", async () => {
  const { id } = (await rentTool(1)).body;
  expect((await returnTool(id, 1400)).body).toMatchObject({ lateFee: 0, refund: 0, extraDamage: 400 });
  expect((await ledger()).sort()).toEqual(["CHARGE 300", "CHARGE 400", "DAMAGE 1000", "DEPOSIT 1000"]);
});

it("a farmer with an overdue tool cannot take another, and is reminded once a day", async () => {
  const { id } = (await rentTool()).body;
  await makeLate(id, 2);
  const second = await prisma.tool.create({ data: { code: `${tag}-2`, type: "SPRAYER" } });
  const res = await call("post", "/tools/rentals", "MANAGER", {
    toolId: second.id, farmerId: ids.farmer, days: 1, outCondition: "Good", outPhoto: PHOTO,
  });
  expect(res.status).toBe(409);
  expect(res.body.details).toEqual({ farmerId: "overdue tool" });

  expect((await call("get", "/tools/overdue")).body).toContainEqual(expect.objectContaining({ id, lateDays: 2 }));
  const remind = () => call("post", "/tools/overdue/remind", "MANAGER", { rentalIds: [id] });
  expect((await remind()).body).toEqual({ sent: 1, skipped: 0 });
  expect((await remind()).body).toEqual({ sent: 0, skipped: 1 });
});

it("reliability: 60 to start, -10 for a late return, +5 on time, never outside 0 to 100", async () => {
  const back = async (days: number) => {
    const { id } = (await rentTool()).body;
    if (days) await makeLate(id, days);
    await returnTool(id, 0);
  };
  expect(await score()).toEqual({ reliabilityScore: 60, reliabilityReason: null });
  await back(1);
  expect(await score()).toEqual({ reliabilityScore: 50, reliabilityReason: "1 tool returned late" });
  await back(0);
  expect(await score()).toEqual({ reliabilityScore: 55, reliabilityReason: "1 tool returned on time, 1 tool returned late" });
  for (let i = 0; i < 6; i++) await back(1);
  expect((await score()).reliabilityScore).toBe(0);
});

it("reliability: a payment after the due date is late", async () => {
  const old = new Date(Date.now() - 40 * DAY);
  await prisma.ledgerEntry.create({
    data: { farmerId: ids.farmer, kind: "CHARGE", amount: 1000, createdAt: old, dueDate: new Date(Date.now() - 10 * DAY) },
  });
  const pay = (amount: number) => call("post", `/khata/${ids.farmer}/payments`, "MANAGER", { method: "CASH", amount });
  await pay(1000);
  expect(await score()).toEqual({ reliabilityScore: 50, reliabilityReason: "1 late payment" });
  await ledgerService.charge({ farmerId: ids.farmer, amount: 500 });
  await pay(500);
  expect(await score()).toEqual({ reliabilityScore: 55, reliabilityReason: "1 payment on time, 1 late payment" });
});

it("reminders: first on the due date, then 7 days after each one, gone when paid", async () => {
  const mine = async () =>
    (await call("get", "/khata/reminders")).body.find((r: { farmerId: string }) => r.farmerId === ids.farmer);
  const dueDate = new Date(Date.now() - DAY);
  await ledgerService.charge({ farmerId: ids.farmer, amount: 800, dueDate });
  await ledgerService.charge({ farmerId: ids.farmer, amount: 200 });
  expect(await mine()).toMatchObject({ balance: 1000, nextDate: dueDate.toISOString(), count: 0, lastSentAt: null });
  expect((await mine()).textHi).toContain("1,000");

  expect((await call("post", "/khata/reminders", "MANAGER", { farmerIds: [ids.farmer] })).body).toEqual({ sent: 1, skipped: 0 });
  const sent = await mine();
  expect(sent.count).toBe(1);
  expect(Date.parse(sent.nextDate) - Date.parse(sent.lastSentAt)).toBe(7 * DAY);

  // A promise to pay after the mandi sale moves the next one.
  const expectedMandiDate = new Date(Date.now() + 60 * DAY).toISOString();
  const pay = (body: object) => call("post", `/khata/${ids.farmer}/payments`, "MANAGER", body);
  expect((await pay({ method: "AFTER_MANDI", expectedMandiDate })).body).toEqual({ entry: null, balance: 1000 });
  expect((await mine()).nextDate).toBe(expectedMandiDate);
  await pay({ method: "CASH", amount: 1000 });
  expect(await mine()).toBeUndefined();
});

it("diesel: flags a fill more than 20% above the hours worked, and the machine as a leak", async () => {
  const fill = async (litres: number) =>
    (await call("post", "/op/diesel", "OPERATOR", { machineId: ids.tractor, litres, amount: 2000, photoUrl: PHOTO })).body;
  await runJob("TRACTOR_ROTAVATOR"); // 2 hours x 10 litres
  expect(await fill(24)).toEqual({ id: expect.any(String), expectedLitres: 20, flagged: false }); // exactly 20% over
  const leak = async () =>
    (await call("get", "/diesel/leaks")).body.find((l: { machineId: string }) => l.machineId === ids.tractor);
  expect(await leak()).toBeUndefined();
  await runJob("TRACTOR_ROTAVATOR");
  expect(await fill(24.2)).toMatchObject({ expectedLitres: 20, flagged: true }); // 21% over
  expect(await leak()).toMatchObject({ litres: 48.2, hoursWorked: 4, litresPerHour: 12.05, expectedLitresPerHour: 10, overPct: 21 });
  expect(await fill(10)).toMatchObject({ expectedLitres: 0, flagged: false }); // no work since the last fill
});

it("a diesel fill during a job does not count the hours twice", async () => {
  const { booking } = await runJob("TRACTOR_ROTAVATOR"); // ends at 2
  await prisma.booking.update({ where: { id: booking.id }, data: { status: "IN_PROGRESS" } });
  await prisma.job.update({ where: { bookingId: booking.id }, data: { confirmedAt: null } });
  await prisma.machine.update({ where: { id: ids.tractor }, data: { engineHours: 0 } });
  await call("post", "/op/diesel", "OPERATOR", { machineId: ids.tractor, litres: 5, amount: 500, engineHours: 1.5, photoUrl: PHOTO });
  await call("post", `/op/jobs/${booking.id}/confirm`, "OPERATOR", { confirmMethod: "ON_SCREEN", confirmedByName: "Shivram" });
  expect((await prisma.machine.findUniqueOrThrow({ where: { id: ids.tractor } })).engineHours.toNumber()).toBe(2);
});

it("pays an operator once for a period, from the meter hours", async () => {
  const pay = () => call("post", `/payroll/${ids.OPERATOR}/pay`);
  expect((await pay()).status).toBe(409); // no hours
  await runJob("TRACTOR_ROTAVATOR");
  expect((await pay()).status).toBe(204);
  expect((await pay()).status).toBe(409);
  const [payment, ...rest] = await prisma.operatorPayment.findMany({ where: { operatorId: ids.OPERATOR } });
  expect(rest).toEqual([]);
  const mine = (await call("get", "/payroll/week")).body.find((r: { operatorId: string }) => r.operatorId === ids.OPERATOR);
  expect(mine).toMatchObject({ hours: 2, hourlyPay: 120, amount: 240, paid: true });
  expect((await call("get", "/op/pay", "OPERATOR")).body).toMatchObject({ days: [{ hours: 2 }], totalHours: 2, amount: 240 });
  expect((await call("get", `/payroll?operatorId=${ids.OPERATOR}`)).body).toMatchObject({ total: 1, items: [{ amount: 240 }] });
  expect(payment).toMatchObject({ amount: 240, periodFrom: istWeek().start, periodTo: istWeek().end, paidAt: expect.any(Date) });
});

it("breakdown: no service until it is repaired with one part from the store", async () => {
  const part = (await call("post", "/parts", "MECHANIC", { name: `${tag} belt`, stock: 0, minStock: 2 })).body;
  const { body } = await call("post", "/breakdowns", "OPERATOR", { machineId: ids.tractor, description: "Belt", partId: part.id });
  expect((await prisma.breakdown.findUniqueOrThrow({ where: { id: body.breakdownId } })).reportedBy).toBe(ids.OPERATOR);
  const status = async () => (await prisma.machine.findUniqueOrThrow({ where: { id: ids.tractor } })).status;
  expect(await status()).toBe("BROKEN");
  const service = (parts: object[] = []) => call("post", `/machines/${ids.tractor}/service`, "MECHANIC", { notes: "Oil", parts });
  expect((await service()).status).toBe(409);
  const fix = (change: object) => call("patch", `/breakdowns/${body.breakdownId}`, "MECHANIC", change);
  await fix({ repairStarted: true });
  expect(await status()).toBe("SERVICE");
  expect((await fix({ status: "FIXED" })).status).toBe(409); // part not in stock
  await call("post", `/parts/${part.id}/adjust`, "MECHANIC", { delta: 1 });
  expect((await fix({ status: "FIXED" })).body.status).toBe("FIXED");
  expect(await status()).toBe("AVAILABLE");
  expect((await prisma.sparePart.findUniqueOrThrow({ where: { id: part.id } })).stock).toBe(0);

  expect((await service([{ partId: part.id, qty: 1 }])).status).toBe(409); // not enough stock
  expect((await service()).body).toMatchObject({ status: "AVAILABLE", lastServiceAtHours: 0 });
  expect((await call("get", `/machines/${ids.tractor}`, "OPERATOR")).body).toMatchObject({
    machine: { id: ids.tractor }, services: [{ notes: "Oil", parts: [] }], breakdowns: [{ status: "FIXED", affectedTokens: [] }],
  });
  expect((await call("delete", `/parts/${part.id}`, "MECHANIC")).status).toBe(409); // used in the repair
});

it("service due: amber from 80%, red from 100%", async () => {
  const level = async (engineHours: number) => {
    await prisma.machine.update({ where: { id: ids.tractor }, data: { engineHours } });
    const rows = (await call("get", "/maintenance/due", "MECHANIC")).body;
    const { pct, level, overdueHours } = rows.find((m: { machineId: string }) => m.machineId === ids.tractor);
    return [pct, level, overdueHours];
  };
  expect(await level(199)).toEqual([79, "GREEN", 0]);
  expect(await level(200)).toEqual([80, "AMBER", 0]);
  expect(await level(249.9)).toEqual([99, "AMBER", 0]);
  expect(await level(330)).toEqual([132, "RED", 80]);
});

it("subsidy: 40% of the price, one claim per machine, one step at a time", async () => {
  const claim = () =>
    call("post", "/finance/subsidies", "OWNER", { machineId: ids.harvester, scheme: "SMAM", appliedAt: "2026-04-02T00:00:00.000Z" });
  const both = await Promise.all([claim(), claim()]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  const { id, ...made } = both.find((r) => r.status === 201)!.body;
  expect(made).toMatchObject({ amount: 40_000, purchasePrice: 100_000, scheme: "SMAM", status: "APPLIED" });
  const move = (status: string) => call("patch", `/finance/subsidies/${id}`, "OWNER", { status });
  expect((await move("RECEIVED")).status).toBe(409);
  expect((await move("APPROVED")).body).toMatchObject({ status: "APPROVED", approvedAt: expect.any(String), receivedAt: null });
  expect((await move("RECEIVED")).body.receivedAt).toEqual(expect.any(String));
  expect((await move("APPROVED")).status).toBe(409);
});

it("pays the oldest EMI of a machine", async () => {
  const pay = () => call("post", `/finance/loans/${ids.tractor}/pay`, "OWNER");
  expect((await pay()).status).toBe(404);
  await prisma.emi.createMany({
    data: ["2026-02-05", "2026-01-05"].map((d) => ({ machineId: ids.tractor, dueDate: new Date(d), amount: 31500 })),
  });
  expect((await pay()).body).toMatchObject({
    machineId: ids.tractor, months: 2, paidMonths: 1, nextDue: "2026-02-05T00:00:00.000Z", emis: [{ status: "PAID" }, { status: "OVERDUE" }],
  });
  expect((await pay()).status).toBe(200);
  expect((await pay()).status).toBe(409);
});

it("owner dashboard: income, cost, busy share and dues by village", async () => {
  // The database may hold other rows, so compare before and after.
  const get = async (period: string) => (await call("get", `/dashboard/owner?period=${period}`, "OWNER")).body;
  const before = await get("season");
  await runJob("TRACTOR_ROTAVATOR"); // Rs 2,000, 2 hours x Rs 120 pay
  await call("post", "/op/diesel", "OPERATOR", { machineId: ids.tractor, litres: 20, amount: 1800, photoUrl: PHOTO });
  await rentTool(1); // Rs 300
  await call("post", `/khata/${ids.farmer}/payments`, "MANAGER", { method: "UPI", amount: 500 });

  for (const period of ["today", "week", "season"]) {
    const d = await get(period);
    expect(d.period).toBe(period);
    expect(d.profit).toBe(d.income - d.cost);
    expect(d.split.cash + d.split.upi + d.split.credit).toBe(d.income);
    const tractor = d.machines.find((m: { machineId: string }) => m.machineId === ids.tractor);
    expect(tractor).toMatchObject({ type: "TRACTOR_ROTAVATOR", income: 2000, cost: 2040, idle: false });
    expect(d.duesByVillage).toContainEqual({ villageId: expect.any(String), villageName: tag, amount: 1800 });
  }
  const busy = (await get("today")).machines.find((m: { machineId: string }) => m.machineId === ids.tractor).pct;
  // 2 of the 13 working hours, less when the test runs just before midnight.
  expect(busy).toBeLessThanOrEqual(15);
  const after = await get("season");
  expect(after.income - before.income).toBe(2300);
  expect(after.cost - before.cost).toBe(2040);
  expect(after.split.upi - before.split.upi).toBe(500);
  expect(after.outstanding - before.outstanding).toBe(1800);
  expect((await call("get", "/dashboard/owner?period=year", "OWNER")).status).toBe(400);
});

it("lost demand: farmers turned away x the average job", async () => {
  const row = async () =>
    (await call("get", "/dashboard/lost-demand", "OWNER")).body.find((r: { type: string }) => r.type === "HARVESTER");
  await runJob("HARVESTER");
  const before = await row();
  const request = { source: "CALL", status: "CLOSED", lostDemand: true, machineType: "HARVESTER", note: tag } as const;
  const caller = phone();
  await prisma.request.createMany({ data: [caller, caller, phone()].map((p) => ({ ...request, phone: p })) });
  const after = await row();
  expect(after.farmers - before.farmers).toBe(2); // the same farmer called twice
  expect(after.amount).toBe(after.farmers * after.avgJobValue);
});

it("lost demand: payback days, or a note when it takes more than a year", async () => {
  // "today" is one day long, so income and profit of the period are already per day.
  const row = async () =>
    (await call("get", "/dashboard/lost-demand?period=today", "OWNER")).body.find((r: { type: string }) => r.type === "HARVESTER");
  const setPrice = (purchasePrice: number) => prisma.machine.update({ where: { id: ids.harvester }, data: { purchasePrice } });
  await runJob("HARVESTER");

  // The dearest harvester sets the price. Enough lost farmers let this test's own machine be the dearest one.
  const { purchasePrice, avgJobValue } = await row();
  const farmers = Math.ceil(purchasePrice / 100 / avgJobValue);
  await prisma.request.createMany({
    data: Array.from({ length: farmers }, () => ({
      source: "CALL" as const, status: "CLOSED" as const, lostDemand: true, machineType: "HARVESTER" as const, note: tag, phone: phone(),
    })),
  });
  const { machines } = (await call("get", "/dashboard/owner?period=today", "OWNER")).body;
  const profits = machines
    .filter((m: { type: string }) => m.type === "HARVESTER")
    .map((m: { income: number; cost: number }) => m.income - m.cost);
  const profit = profits.reduce((sum: number, p: number) => sum + p, 0) / profits.length;
  const yearly = Math.floor(((await row()).amount + profit) * 365);
  expect(yearly).toBeGreaterThan(purchasePrice);

  await setPrice(yearly);
  expect(await row()).toMatchObject({ purchasePrice: yearly, paybackDays: 365, paybackNote: null });
  await setPrice(yearly + 1);
  expect(await row()).toMatchObject({ purchasePrice: yearly + 1, paybackDays: null, paybackNote: "won't pay back within a year" });
});

it("today: late call backs, overdue tools and broken machines are alerts", async () => {
  await prisma.request.create({ data: { source: "CALL", phone: phone(), note: tag, createdAt: new Date(Date.now() - 3 * HOUR) } });
  await makeLate((await rentTool()).body.id, 1);
  await call("post", "/breakdowns", "OPERATOR", { machineId: ids.tractor, description: "Belt" });
  const { body } = await call("get", "/dashboard/today");
  const kinds = body.alerts.map((a: { kind: string }) => a.kind);
  expect(kinds).toEqual(expect.arrayContaining(["CALLBACK_LATE", "TOOL_OVERDUE", "BREAKDOWN"]));
  expect(body.alerts).toContainEqual(expect.objectContaining({ kind: "BREAKDOWN", text: `${tag} tractor: Belt` }));
});

it("passbook: place in the queue, and a certificate after the straw reaper", async () => {
  const passbook = async () => (await request(app).get(`/api/public/passbook/${tokens.passbookToken}`)).body;
  const book = (token: number, hours: number) =>
    prisma.booking.create({
      data: {
        token, season: "RABI", farmerId: ids.farmer, fieldId: ids.field, crop: "WHEAT", machineType: "STRAW_REAPER",
        start: new Date(Date.now() + hours * HOUR), end: new Date(Date.now() + (hours + 1) * HOUR), unit: "ACRE", rate: 900,
        estQty: 3, status: "CONFIRMED", createdBy: ids.MANAGER,
      },
    });
  const later = await book(-5, 60);
  const first = await book(-6, 50);
  const jobs = (await passbook()).jobs as { token: number; tokenPosition: number; amount: number }[];
  const place = (token: number) => jobs.find((j) => j.token === token)!.tokenPosition;
  expect(place(-5) - place(-6)).toBe(1);
  expect(jobs[0].amount).toBe(2700);

  await prisma.booking.update({
    where: { id: first.id },
    data: { status: "DONE", job: { create: { startMeter: 0, endMeter: 1, acresDone: 2.5, confirmedAt: new Date("2026-03-21T05:00:00Z") } } },
  });
  await prisma.booking.update({ where: { id: later.id }, data: { status: "CANCELLED" } });
  expect((await passbook()).certificate).toMatchObject({ acres: 2.5, number: expect.stringMatching(/^DHR-NS-2026-/) });
});

it("settings: saves rates and bigha, and refuses 0", async () => {
  const { body } = await call("get", "/settings");
  const district = body.bigha.find((b: { name: string }) => b.name === tag);
  const save = (bighaToAcre: number) =>
    call("post", "/settings", "OWNER", { rates: body.rates.RABI.STRAW_REAPER ? { RABI: { STRAW_REAPER: body.rates.RABI.STRAW_REAPER } } : {}, bigha: [{ districtId: district.districtId, bighaToAcre }] });
  expect((await save(0)).status).toBe(400);
  expect((await save(0.33)).body.bigha).toContainEqual({ ...district, bighaToAcre: 0.33 });
  expect((await call("post", "/settings", "MANAGER", {})).status).toBe(403);
});

it("messages: filtered by farmer, and sent again", async () => {
  const { id } = await prisma.message.create({
    data: { farmerId: ids.farmer, phone: "6000000000", event: "BILL_READY", textHi: "x", textEn: "x", status: "FAILED" },
  });
  const list = (await call("get", `/messages?farmerId=${ids.farmer}&status=FAILED`)).body;
  expect(list).toMatchObject({ total: 1, items: [{ id, farmerName: tag }] });
  expect((await call("post", `/messages/${id}/resend`)).body).toMatchObject({ id, status: "SENT" });
  expect((await call("post", "/messages/nope/resend")).status).toBe(404);
});

// ---------- The contract ----------

// Git on Windows may check API.md out with CRLF line endings.
const contract = readFileSync(path.join(__dirname, "../../API.md"), "utf8").replace(/\r\n/g, "\n");

/** The first JSON example after the heading, for example "#### GET /api/khata". */
function example(heading: string, after = "Response 2") {
  const section = contract.slice(contract.indexOf(`\n${heading}`) + 1).split(/\n#{2,4} /)[0];
  const text = section.slice(Math.max(0, section.indexOf(after)));
  const start = text.search(/[[{]/);
  for (let end = start + 1; end <= text.length; end++) {
    if (!"]}".includes(text[end - 1])) continue;
    try {
      return JSON.parse(text.slice(start, end));
    } catch {
      // not the closing bracket yet
    }
  }
  throw new Error(`No example for ${heading}`);
}

/** Field names only, down to the first item of each list. A list or object that is empty on one side says nothing. */
function differences(want: unknown, got: unknown, at = "$"): string[] {
  if (Array.isArray(want)) {
    if (!Array.isArray(got)) return [`${at} is not a list`];
    return want.length && got.length ? differences(want[0], got[0], `${at}[]`) : [];
  }
  if (!want || typeof want !== "object" || got === null) return [];
  if (typeof got !== "object") return [`${at} is not an object`];
  const a = want as Record<string, unknown>;
  const b = got as Record<string, unknown>;
  return [
    ...Object.keys(a).filter((k) => !(k in b)).map((k) => `${at}.${k} is missing`),
    ...Object.keys(b).filter((k) => !(k in a)).map((k) => `${at}.${k} is not in API.md`),
    ...Object.keys(a).filter((k) => k in b).flatMap((k) => differences(a[k], b[k], `${at}.${k}`)),
  ];
}

it("every answer has exactly the fields of its example in API.md", async () => {
  const farmerId = (r: { farmerId?: string; id?: string }) => r.farmerId === ids.farmer || r.id === ids.farmer;
  const ofTractor = (r: { machineId?: string }) => r.machineId === ids.tractor;
  const { booking } = await runJob("TRACTOR_ROTAVATOR");
  await runJob("HARVESTER");
  const rental = (await rentTool()).body;
  await makeLate(rental.id, 1);
  const part = (await call("post", "/parts", "MECHANIC", { name: `${tag} filter`, machineType: "HARVESTER", stock: 9, minStock: 2 })).body;
  await call("post", `/machines/${ids.tractor}/service`, "MECHANIC", { parts: [{ partId: part.id, qty: 1 }] });
  const diesel = await call("post", "/op/diesel", "OPERATOR", {
    machineId: ids.tractor, jobId: booking.job.id, litres: 99, amount: 900, photoUrl: PHOTO,
  });
  const emi = await call("post", "/emis", "OWNER", { machineId: ids.tractor, dueDate: "2026-07-05T00:00:00.000Z", amount: 5000 });
  const claim = await call("post", "/finance/subsidies", "OWNER", { machineId: ids.tractor, appliedAt: "2026-04-02T00:00:00.000Z" });
  const draft = await call("post", "/payroll/generate", "MANAGER", { operatorId: ids.OPERATOR });
  await call("post", "/breakdowns", "OPERATOR", { machineId: ids.tractor, description: "Belt" });
  const paid = await call("post", `/khata/${ids.farmer}/payments`, "MANAGER", { method: "UPI", amount: 100 });

  const full = {
    farmer: example("### Farmer", "```json"),
    machine: example("### Machine", "```json"),
    booking: example("### Booking", "```json"),
    entry: example("### LedgerEntry", "```json"),
    message: example("### Message\n", "```json"),
  };
  const breakdown = example("#### GET /api/breakdowns");
  const bill = { ...example("#### GET /api/khata/:farmerId"), farmer: full.farmer, entries: [{ ...full.entry, running: 0 }] };
  const tools = example("#### GET /api/tools");
  const today = example("#### GET /api/dashboard/today");

  const body = async (url: string, role: Role = "MANAGER") => {
    const res = await call("get", url, role);
    expect(res.status, url).toBe(200);
    return res.body;
  };
  const asFarmer = async (url: string) => {
    const res = await request(app).get(`/api/farmer${url}`).set("Authorization", `Bearer ${signFarmerToken({ farmerId: ids.farmer, name: tag })}`);
    expect(res.status, url).toBe(200);
    return res.body;
  };
  const checks: Record<string, [want: unknown, got: unknown]> = {
    farmerMe: [example("#### GET /api/farmer/me"), await asFarmer("/me")],
    farmerQuote: [example("#### GET /api/farmer/quote"), await asFarmer(`/quote?machineType=HARVESTER&fieldId=${ids.field}`)],
    farmerBookings: [[{ ...full.booking, tokenPosition: null }], await asFarmer("/bookings")],
    khata: [
      [{ ...full.farmer, oldestUnpaidDays: 0, oldestDueDate: "", lastReminderAt: null }],
      (await body("/khata")).filter(farmerId),
    ],
    reminders: [example("#### GET /api/khata/reminders"), (await body("/khata/reminders")).filter(farmerId)],
    bill: [bill, await body(`/khata/${ids.farmer}`)],
    publicBill: [
      { ...bill, farmer: { name: "", phone: "", villageName: "" } },
      (await request(app).get(`/api/public/bill/${tokens.billToken}`)).body,
    ],
    passbook: [
      example("#### GET /api/public/passbook/:token"),
      (await request(app).get(`/api/public/passbook/${tokens.passbookToken}`)).body,
    ],
    payment: [{ entry: full.entry, balance: 0 }, paid.body],
    tools: [tools, { ...(await body("/tools")), rentals: [rental] }],
    overdue: [tools.rentals, (await body("/tools/overdue")).filter(farmerId)],
    machine: [
      {
        ...example("#### GET /api/machines/:id"), machine: full.machine, fills: example("#### GET /api/diesel\n"), breakdowns: breakdown,
      },
      await body(`/machines/${ids.tractor}`),
    ],
    due: [example("#### GET /api/maintenance/due"), await body("/maintenance/due")],
    breakdowns: [breakdown, (await body("/breakdowns?status=OPEN")).filter(ofTractor)],
    parts: [example("#### GET /api/parts\n"), await body("/parts")],
    part: [example("#### GET /api/parts\n")[0], part],
    preseason: [example("#### GET /api/parts/preseason"), await body("/parts/preseason?machineType=HARVESTER")],
    suggestions: [[{ ...full.booking, job: null }], await body("/reaper/suggestions")],
    fill: [example("#### POST /api/op/diesel"), diesel.body],
    fills: [example("#### GET /api/diesel\n"), await body(`/diesel?machineId=${ids.tractor}`)],
    leaks: [example("#### GET /api/diesel/leaks"), (await body("/diesel/leaks")).filter(ofTractor)],
    myPay: [example("#### GET /api/op/pay"), await body("/op/pay", "OPERATOR")],
    week: [example("#### GET /api/payroll/week"), await body("/payroll/week")],
    payroll: [example("#### GET /api/payroll\n"), await body(`/payroll?operatorId=${ids.OPERATOR}`)],
    draft: [example("#### GET /api/payroll\n").items[0], draft.body],
    loans: [example("#### GET /api/finance/loans"), (await body("/finance/loans", "OWNER")).filter(ofTractor)],
    emi: [example("#### POST /api/emis"), emi.body],
    subsidy: [example("#### GET /api/finance/subsidies")[0], claim.body],
    settings: [example("#### GET /api/settings"), await body("/settings")],
    today: [{ ...today, jobs: [full.booking] }, await body("/dashboard/today")],
    owner: [example("#### GET /api/dashboard/owner"), await body("/dashboard/owner", "OWNER")],
    lostDemand: [example("#### GET /api/dashboard/lost-demand"), await body("/dashboard/lost-demand", "OWNER")],
    messages: [{ items: [full.message], total: 1 }, await body(`/messages?farmerId=${ids.farmer}`)],
  };
  // Every list that this test filled must have a row, or its fields would not be compared.
  for (const name of ["khata", "reminders", "overdue", "breakdowns", "leaks", "loans"]) expect(checks[name][1], name).toHaveLength(1);
  const wrong = Object.entries(checks).flatMap(([name, [want, got]]) => differences(want, got, name));
  expect(wrong).toEqual([]);
});
