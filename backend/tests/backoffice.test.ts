import type { MachineType, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { DAY, istWeek } from "../src/lib/time";
import { signToken } from "../src/middleware/auth";
import * as routes from "./routers";

// Gautham's modules through the real routes, with real rows. afterAll removes them by tag.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const PHOTO = "/uploads/test.jpg"; // a path is saved as it is, so no file is written
const ids = {} as Record<"farmer" | "field" | "harvester" | "tractor" | "tool" | "OWNER" | "MANAGER" | "OPERATOR" | "MECHANIC", string>;
let tokens: { billToken: string; passbookToken: string };

const call = (method: "get" | "post" | "patch", url: string, role: Role = "MANAGER", body?: object) =>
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
    (await prisma.machine.create({ data: { type, name: `${tag} ${name}`, serviceIntervalHours: 250, purchasePrice: 100_000 } })).id;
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
  await prisma.tool.updateMany({ where: { code: tag }, data: { status: "IN_STORE" } });
  await prisma.operatorPayment.deleteMany({ where: { operator: tagged } });
  await prisma.partUsage.deleteMany({ where: { part: tagged } });
  await prisma.breakdown.deleteMany({ where: { machine: tagged } });
  await prisma.sparePart.deleteMany({ where: tagged });
  await prisma.emi.deleteMany({ where: { machine: tagged } });
}
beforeEach(clear);

afterAll(async () => {
  await clear();
  await prisma.tool.deleteMany({ where: { code: tag } });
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
  expect(open.sort()).toEqual(["get /public/bill/:token", "get /public/passbook/:token", "get /queue", "post /auth/login"]);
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
  expect((await pay({ method: "CASH", amount: 2001 })).status).toBe(409);
  expect((await pay({ method: "UPI", amount: 500 })).body).toMatchObject({ balance: 1500, entry: { kind: "PAYMENT" } });
  expect(await events()).toContain("PAYMENT_RECEIVED");

  const khata = (await call("get", "/khata")).body.items.find((f: { farmerId: string }) => f.farmerId === ids.farmer);
  expect(khata.balance).toBe(1500);
  expect((await call("get", `/khata/${ids.farmer}`)).body).toMatchObject({
    total: 2000, paid: 500, balance: 1500, jobs: [{ quantity: 2, amount: 2000 }],
  });
  expect((await call("get", `/farmers/${ids.farmer}`)).body.balance).toBe(1500);
  const open = await request(app).get(`/api/public/bill/${tokens.billToken}`);
  expect(open.body.balance).toBe(1500);
  expect(JSON.stringify(open.body.farmer)).not.toContain(ids.farmer);
  expect((await request(app).get(`/api/public/passbook/${tokens.passbookToken}`)).body.balance).toBe(1500);

  expect((await call("post", "/khata/reminders", "MANAGER", { farmerIds: [ids.farmer] })).body).toEqual({ sent: 1, skipped: 0 });
  expect((await call("post", "/khata/reminders", "MANAGER", { farmerIds: [ids.farmer] })).body).toEqual({ sent: 0, skipped: 1 });
});

it("tool rental: deposit and rent at checkout, damage out of the deposit, late fee on top", async () => {
  const rent = () => call("post", "/tools/rentals", "MANAGER", {
    toolId: ids.tool, farmerId: ids.farmer, days: 3, outCondition: "Good", outPhoto: PHOTO,
  });
  const both = await Promise.all([rent(), rent()]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await ledger()).sort()).toEqual(["CHARGE 900", "DEPOSIT 1000"]);

  const { id } = both.find((r) => r.status === 201)!.body;
  await prisma.toolRental.update({ where: { id }, data: { dueAt: new Date(Date.now() - 2.5 * DAY) } });
  const back = () => call("post", `/tools/rentals/${id}/return`, "MANAGER", { inCondition: "Tank cracked", damage: 400 });
  expect((await back()).body).toEqual({ days: 3, lateDays: 2, rent: 900, lateFee: 600, damage: 400, refund: 600, extraDamage: 0 });
  expect((await back()).status).toBe(409);
  expect((await call("get", `/khata/${ids.farmer}`)).body.balance).toBe(1500);
  expect((await prisma.tool.findUniqueOrThrow({ where: { id: ids.tool } })).status).toBe("DAMAGED");
});

it("pays an operator once for a period, from the meter hours", async () => {
  const pay = () => call("post", `/payroll/${ids.OPERATOR}/pay`);
  expect((await pay()).status).toBe(409); // no hours
  await runJob("TRACTOR_ROTAVATOR");
  expect((await pay()).status).toBe(204);
  expect((await pay()).status).toBe(409);
  const [payment, ...rest] = await prisma.operatorPayment.findMany({ where: { operatorId: ids.OPERATOR } });
  expect(rest).toEqual([]);
  expect(payment).toMatchObject({ amount: 240, periodFrom: istWeek().start, periodTo: istWeek().end, paidAt: expect.any(Date) });
});

it("breakdown: the machine is blocked, then repaired with one part from the store", async () => {
  const part = (await call("post", "/parts", "MECHANIC", { name: `${tag} belt`, stock: 0, minStock: 2 })).body;
  const { body } = await call("post", "/breakdowns", "OPERATOR", { machineId: ids.tractor, description: "Belt", partId: part.id });
  expect(body.reportedBy).toBe(ids.OPERATOR);
  const status = async () => (await prisma.machine.findUniqueOrThrow({ where: { id: ids.tractor } })).status;
  expect(await status()).toBe("BROKEN");
  const fix = (change: object) => call("patch", `/breakdowns/${body.id}`, "MECHANIC", change);
  await fix({ repairStarted: true });
  expect(await status()).toBe("SERVICE");
  expect((await fix({ status: "FIXED" })).status).toBe(409); // part not in stock
  await call("post", `/parts/${part.id}/adjust`, "MECHANIC", { delta: 1 });
  expect((await fix({ status: "FIXED" })).body.status).toBe("FIXED");
  expect(await status()).toBe("AVAILABLE");
  expect((await prisma.sparePart.findUniqueOrThrow({ where: { id: part.id } })).stock).toBe(0);
});

it("pays the oldest EMI of a machine", async () => {
  const pay = () => call("post", `/finance/loans/${ids.tractor}/pay`, "OWNER");
  expect((await pay()).status).toBe(404);
  await prisma.emi.createMany({
    data: ["2026-02-05", "2026-01-05"].map((d) => ({ machineId: ids.tractor, dueDate: new Date(d), amount: 31500 })),
  });
  expect((await pay()).body.dueDate).toBe("2026-01-05T00:00:00.000Z");
  expect((await pay()).status).toBe(200);
  expect((await pay()).status).toBe(409);
});
