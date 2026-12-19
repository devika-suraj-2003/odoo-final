import type { BookingStatus, MachineType, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { DAY } from "../src/lib/time";
import { signToken } from "../src/middleware/auth";

// Real routes and real rows. Everything is tagged, and afterAll removes it.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const phone = () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`;

const ids = {} as Record<
  | "village" | "village2" | "farmer" | "field" | "field2" | "harvester" | "harvester2" | "drill" | "tractor" | "tractor2" | "part"
  | "OWNER" | "MANAGER" | "OPERATOR" | "MECHANIC",
  string
>;

/** Indian time in July 2034: far away from demo bookings. */
const at = (clock: string, day = 20) => new Date(`2034-07-${day}T${clock}:00+05:30`);

const call = (method: "get" | "post" | "patch", url: string, role: Role, body?: object) => {
  const req = request(app)[method](`/api${url}`)
    .set("Authorization", `Bearer ${signToken({ id: ids[role as "OWNER"], role, name: role })}`);
  return body ? req.send(body) : req;
};

let token = 0;
interface BookOptions {
  type?: MachineType;
  machineId?: string | null;
  tractorId?: string;
  fieldId?: string;
  status?: BookingStatus;
  hours?: number;
}
const book = (start: Date, options: BookOptions = {}) => {
  const { type = "HARVESTER", machineId = ids.harvester, tractorId, fieldId = ids.field, status = "CONFIRMED", hours = 2 } = options;
  return prisma.booking.create({
    data: {
      token: --token, season: "KHARIF", crop: "WHEAT", farmerId: ids.farmer, fieldId, machineType: type, machineId, tractorId,
      operatorId: ids.OPERATOR, start, end: new Date(start.getTime() + hours * 3_600_000),
      unit: "ACRE", rate: 1000, estQty: 4, status, createdBy: ids.MANAGER,
    },
  });
};

/** Every harvester is taken, also the demo ones, except the test's first one. */
async function blockOtherHarvesters(start: Date, hours: number) {
  const others = await prisma.machine.findMany({ where: { type: "HARVESTER", id: { not: ids.harvester } } });
  for (const { id } of others) {
    const { id: blocker } = await book(start, { machineId: id, hours, fieldId: ids.field2 });
    await prisma.booking.update({ where: { id: blocker }, data: { operatorId: null } });
  }
}

const find = (id: string) => prisma.booking.findUniqueOrThrow({ where: { id } });
const messages = () => prisma.message.findMany({ where: { farmer: tagged }, orderBy: { createdAt: "asc" } });
const statusOf = async (id: string) => (await prisma.machine.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  token = -Math.ceil(Math.random() * 1e9);
  const { id: districtId } = await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } });
  const village = async (name: string) =>
    (await prisma.village.create({ data: { name: `${tag} ${name}`, districtId, lat: 22.9, lng: 75.8 } })).id;
  ids.village = await village("one");
  ids.village2 = await village("two");
  for (const role of ["OWNER", "MANAGER", "OPERATOR", "MECHANIC"] as const) {
    ids[role] = (await prisma.user.create({ data: { role, name: `${tag} ${role}`, phone: phone(), passwordHash: "x" } })).id;
  }
  ids.farmer = (await prisma.farmer.create({ data: { name: tag, phone: phone(), villageId: ids.village } })).id;
  const field = async (villageId: string) =>
    (await prisma.field.create({
      data: { farmerId: ids.farmer, villageId, districtId, name: tag, crop: "WHEAT", acres: 4, enteredValue: 4, enteredUnit: "ACRE" },
    })).id;
  ids.field = await field(ids.village);
  ids.field2 = await field(ids.village2);
  const machine = async (type: MachineType, name: string) =>
    (await prisma.machine.create({ data: { type, name: `${tag} ${name}`, serviceIntervalHours: 250 } })).id;
  ids.harvester = await machine("HARVESTER", "harvester");
  ids.harvester2 = await machine("HARVESTER", "harvester2");
  ids.drill = await machine("SEED_DRILL", "drill");
  ids.tractor = await machine("TRACTOR_ROTAVATOR", "tractor");
  ids.tractor2 = await machine("TRACTOR_ROTAVATOR", "tractor2");
  ids.part = (await prisma.sparePart.create({ data: { name: `${tag} belt`, machineType: "HARVESTER", stock: 0, minStock: 1 } })).id;
});

async function clear() {
  await prisma.booking.deleteMany({ where: { farmer: tagged } });
  await prisma.message.deleteMany({ where: { farmer: tagged } });
  await prisma.partUsage.deleteMany({ where: { part: tagged } });
  await prisma.breakdown.deleteMany({ where: { machine: tagged } });
  await prisma.machine.updateMany({ where: tagged, data: { status: "AVAILABLE" } });
  await prisma.sparePart.updateMany({ where: tagged, data: { stock: 0 } });
}
beforeEach(clear);

afterAll(async () => {
  await clear();
  await prisma.sparePart.deleteMany({ where: tagged });
  await prisma.field.deleteMany({ where: { farmer: tagged } });
  await prisma.farmer.deleteMany({ where: tagged });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  await prisma.$disconnect();
});

/** Two bookings whose time is free on another harvester, and a third whose time is not. */
async function threeWaiting() {
  const waiting = [await book(at("07:00")), await book(at("10:00")), await book(at("14:00"))];
  await blockOtherHarvesters(at("14:00"), 2);
  return waiting;
}
const broken = () => ({ machineId: ids.harvester, partId: ids.part, description: "Belt snapped" });

// ---------- Breakdown ----------

it("moves 3 waiting bookings to another harvester when one is free, else later, each with a message", async () => {
  const waiting = await threeWaiting();
  const running = await book(at("05:00"), { status: "IN_PROGRESS", hours: 1 });

  const { status, body } = await call("post", "/op/breakdown", "OPERATOR", broken());
  expect(status).toBe(201);
  expect(body).toEqual({
    breakdownId: expect.any(String),
    part: { id: ids.part, name: `${tag} belt`, machineType: "HARVESTER", stock: 0, minStock: 1 },
    inStock: false,
    mechanicName: expect.any(String),
    affectedTokens: waiting.map((b) => b.token),
    moves: waiting.map((b) => ({
      bookingId: b.id, token: b.token, farmerName: tag, oldStart: b.start!.toISOString(),
      newStart: expect.any(String), newMachineName: expect.any(String), newTractorName: null,
    })),
    needsManager: [],
    stoppedMidField: [{ bookingId: running.id, token: running.token, farmerName: tag }],
  });

  const [first, second, third] = await Promise.all(waiting.map((b) => find(b.id)));
  for (const b of [first, second, third]) expect(b).toMatchObject({ status: "CONFIRMED", machineId: expect.not.stringMatching(ids.harvester) });
  expect(first.start).toEqual(at("07:00"));
  expect(second.start).toEqual(at("10:00"));
  expect(third.start!.getTime()).toBeGreaterThan(at("14:00").getTime());
  expect(third.end!.getTime() - third.start!.getTime()).toBe(2 * 3_600_000);
  expect(await find(running.id)).toEqual(running);

  const sent = await messages();
  expect(sent.map((m) => m.event)).toEqual(Array(3).fill("BREAKDOWN_NEW_TIME"));
  for (const [i, b] of waiting.entries()) expect(sent[i].textHi).toContain(`टोकन #${b.token}`);
  expect(sent[0].textHi).toContain("20/7 को सुबह 7:00 बजे");

  expect(await statusOf(ids.harvester)).toBe("BROKEN");
  const alerts = (await call("get", "/breakdowns?status=OPEN", "MECHANIC")).body;
  expect(alerts).toContainEqual(expect.objectContaining({
    id: body.breakdownId, reportedBy: ids.OPERATOR, description: "Belt snapped", partStock: 0, affectedTokens: [],
  }));
  expect((await call("post", "/op/breakdown", "OPERATOR", broken())).status).toBe(409);
});

it("the preview shows the same plan and saves nothing", async () => {
  await threeWaiting();
  const everything = async () => ({
    bookings: await prisma.booking.findMany({ where: { farmer: tagged }, orderBy: { token: "asc" } }),
    machine: await statusOf(ids.harvester),
    breakdowns: await prisma.breakdown.count(),
    messages: await prisma.message.count(),
  });
  const before = await everything();
  const preview = await call("get", `/op/breakdown/preview?machineId=${ids.harvester}&partId=${ids.part}`, "OPERATOR");
  expect(preview.status).toBe(200);
  expect(preview.body.moves).toHaveLength(3);
  expect(await everything()).toEqual(before);

  const { breakdownId, ...saved } = (await call("post", "/op/breakdown", "OPERATOR", broken())).body;
  expect(breakdownId).toBeTruthy();
  expect(preview.body).toEqual(saved);
});

it("leaves a booking for the manager when nothing is free in 7 days, and sends no message", async () => {
  const booking = await book(at("07:00"));
  await blockOtherHarvesters(at("00:00", 19), 10 * 24);
  const { body } = await call("post", "/op/breakdown", "OPERATOR", broken());
  expect(body).toMatchObject({
    affectedTokens: [booking.token], moves: [],
    needsManager: [{ bookingId: booking.id, token: booking.token, farmerName: tag, start: booking.start!.toISOString() }],
  });
  expect(await find(booking.id)).toEqual(booking);
  expect(await messages()).toEqual([]);
});

it("a seed drill booking gets another tractor when its tractor breaks, also through the old path", async () => {
  const booking = await book(at("07:00"), { type: "SEED_DRILL", machineId: ids.drill, tractorId: ids.tractor });
  const { status, body } = await call("post", "/breakdowns", "OPERATOR", { machineId: ids.tractor, description: "Flat tyre" });
  expect(status).toBe(201);
  expect(body).toMatchObject({ part: null, inStock: false, moves: [{ newMachineName: `${tag} drill`, newTractorName: expect.any(String) }] });
  const moved = await find(booking.id);
  expect(moved).toMatchObject({ start: booking.start, machineId: ids.drill, operatorId: ids.OPERATOR });
  expect(moved.tractorId).toBeTruthy();
  expect(moved.tractorId).not.toBe(ids.tractor);
  expect(await messages()).toHaveLength(1);
});

it("moves a job that should have started already, but not one that is over", async () => {
  const late = await book(new Date(Date.now() - 600_000));
  const over = await book(new Date(Date.now() - DAY));
  const { body } = await call("post", "/op/breakdown", "OPERATOR", broken());
  expect(body.affectedTokens).toEqual([late.token]);
  expect((await find(late.id)).start!.getTime()).toBeGreaterThan(Date.now());
  expect(await find(over.id)).toEqual(over);
});

it("fixing the breakdown makes the machine AVAILABLE again", async () => {
  const { body } = await call("post", "/op/breakdown", "OPERATOR", broken());
  await prisma.sparePart.update({ where: { id: ids.part }, data: { stock: 1 } });
  const fixed = await call("patch", `/breakdowns/${body.breakdownId}`, "MECHANIC", { status: "FIXED" });
  expect(fixed.body).toMatchObject({ status: "FIXED", machineStatus: "AVAILABLE", partStock: 0 });
  expect(await statusOf(ids.harvester)).toBe("AVAILABLE");
});

it("breakdown: refuses wrong input and unknown ids", async () => {
  expect((await call("post", "/op/breakdown", "OPERATOR", { machineId: ids.harvester })).body.details).toHaveProperty("description");
  expect((await call("post", "/op/breakdown", "OPERATOR", { machineId: "nope", description: "x" })).status).toBe(404);
  expect((await call("post", "/op/breakdown", "OPERATOR", { ...broken(), partId: "nope" })).status).toBe(404);
  expect((await call("get", "/op/breakdown/preview?machineId=nope", "OPERATOR")).status).toBe(404);
  expect(await statusOf(ids.harvester)).toBe("AVAILABLE");
});

// ---------- Rain delay ----------

it("rain delay moves the village's bookings with messages, and the preview saves nothing", async () => {
  // The second one is in the slot that the first one moves to.
  const bookings = [await book(at("07:00", 20)), await book(at("07:00", 22))];
  const elsewhere = await book(at("12:00", 20), { fieldId: ids.field2 });
  const delay = { villageId: ids.village, days: 2 };

  const preview = await call("get", `/rain-delay/preview?villageId=${ids.village}&days=2`, "MANAGER");
  expect(preview.status).toBe(200);
  expect(await find(bookings[0].id)).toEqual(bookings[0]);
  expect(await messages()).toEqual([]);

  const { status, body } = await call("post", "/rain-delay", "MANAGER", delay);
  expect(status).toBe(200);
  expect(body).toEqual(preview.body);
  expect(body).toEqual({
    moves: bookings.map((b) => ({
      bookingId: b.id, token: b.token, farmerName: tag, oldStart: b.start!.toISOString(),
      newStart: new Date(b.start!.getTime() + 2 * DAY).toISOString(),
      textHi: expect.stringContaining("बारिश के कारण हार्वेस्टर अब"), textEn: expect.stringContaining("because of rain your harvester"),
    })),
    needsManager: [],
  });
  for (const b of bookings) {
    expect(await find(b.id)).toMatchObject({
      start: new Date(b.start!.getTime() + 2 * DAY), machineId: ids.harvester, operatorId: ids.OPERATOR, status: "CONFIRMED",
    });
  }
  expect(await find(elsewhere.id)).toEqual(elsewhere);
  expect((await messages()).map((m) => m.event)).toEqual(["RAIN_DELAY", "RAIN_DELAY"]);
});

it("rain delay: next free time when the new one is taken, the manager's list when nothing is free", async () => {
  const booking = await book(at("07:00"));
  await blockOtherHarvesters(at("06:00", 21), 4);
  const own = await book(at("06:00", 21), { fieldId: ids.field2, hours: 4 });
  const { body } = await call("post", "/rain-delay", "MANAGER", { villageId: ids.village, days: 1 });
  expect(body.moves).toHaveLength(1);
  const moved = await find(booking.id);
  expect(moved.start!.getTime()).toBeGreaterThanOrEqual(own.end!.getTime());

  await prisma.message.deleteMany({ where: { farmer: tagged } });
  await blockOtherHarvesters(at("00:00", 21), 10 * 24);
  await book(at("00:00", 21), { fieldId: ids.field2, hours: 10 * 24 });
  const stuck = await call("post", "/rain-delay", "MANAGER", { villageId: ids.village, days: 1 });
  expect(stuck.body).toMatchObject({ moves: [], needsManager: [{ bookingId: booking.id, start: moved.start!.toISOString() }] });
  expect(await find(booking.id)).toEqual(moved);
  expect(await messages()).toEqual([]);
});

it("rain delay: staff only, 1 to 14 days, known village", async () => {
  const delay = (days: number, villageId = ids.village, role: Role = "MANAGER") => call("post", "/rain-delay", role, { villageId, days });
  expect((await delay(2, ids.village, "OPERATOR")).status).toBe(403);
  expect((await delay(0)).status).toBe(400);
  expect((await delay(15)).status).toBe(400);
  expect((await delay(2, "nope")).status).toBe(404);
  expect((await call("get", `/rain-delay/preview?villageId=${ids.village}&days=15`, "MANAGER")).status).toBe(400);
});
