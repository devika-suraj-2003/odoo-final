import type { Crop, MachineType } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signToken } from "../src/middleware/auth";

// Real routes and real rows, all in July 2034 so they never meet demo bookings. afterAll removes them.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const KEY = { machineType: "SEED_DRILL", season: "KHARIF" } as const;

const ids = {} as Record<
  | "wet" | "dry" | "villageA" | "villageB" | "manager" | "op1" | "op2" | "drill1" | "drill2" | "tractor1" | "tractor2"
  | "harvester" | "broken" | "farmer" | "member" | "group" | "fieldA" | "fieldB" | "dryField" | "memberField",
  string
>;
let auth: { Authorization: string };
let standardRate: number;
let madeCard = false;

/** "10:30" on 10 July 2034, Indian time. */
const at = (clock: string, day = 10) => new Date(`2034-07-${String(day).padStart(2, "0")}T${clock}:00+05:30`).toISOString();

const phone = () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`;

beforeAll(async () => {
  const district = async (key: "wet" | "dry", mm: number) => {
    const row = await prisma.district.create({
      data: { name: `${tag} ${key}`, bighaToAcre: "0.25", rainReadings: { create: { date: new Date("2034-06-15"), mm } } },
    });
    ids[key] = row.id;
  };
  await district("wet", 120);
  await district("dry", 64);

  const village = async (name: string, districtId: string) =>
    (await prisma.village.create({ data: { name: `${tag} ${name}`, districtId, lat: 22.9, lng: 75.8 } })).id;
  ids.villageA = await village("A", ids.wet);
  ids.villageB = await village("B", ids.wet);
  const [a, b] = [ids.villageA, ids.villageB];
  await prisma.villageDistance.createMany({
    data: [[a, b], [b, a]].map(([fromVillageId, toVillageId]) => ({ fromVillageId, toVillageId, km: 20, travelMinutes: 40 })),
  });

  const user = async (role: "MANAGER" | "OPERATOR", name: string) =>
    (await prisma.user.create({ data: { role, name: `${tag} ${name}`, phone: phone(), passwordHash: "x" } })).id;
  ids.manager = await user("MANAGER", "manager");
  ids.op1 = await user("OPERATOR", "op1");
  ids.op2 = await user("OPERATOR", "op2");
  auth = { Authorization: `Bearer ${signToken({ id: ids.manager, role: "MANAGER", name: "Test" })}` };

  const machine = async (type: MachineType, name: string, status: "AVAILABLE" | "BROKEN" = "AVAILABLE") =>
    (await prisma.machine.create({ data: { type, status, name: `${tag} ${name}`, serviceIntervalHours: 250 } })).id;
  ids.drill1 = await machine("SEED_DRILL", "drill1");
  ids.drill2 = await machine("SEED_DRILL", "drill2");
  ids.tractor1 = await machine("TRACTOR_ROTAVATOR", "tractor1");
  ids.tractor2 = await machine("TRACTOR_ROTAVATOR", "tractor2");
  ids.harvester = await machine("HARVESTER", "harvester");
  ids.broken = await machine("SEED_DRILL", "broken", "BROKEN");

  const farmer = async (name: string) =>
    (await prisma.farmer.create({ data: { name: `${tag} ${name}`, phone: phone(), villageId: a } })).id;
  ids.farmer = await farmer("farmer");
  ids.member = await farmer("member");
  const field = async (farmerId: string, villageId: string, districtId: string, crop: Crop) =>
    (await prisma.field.create({
      data: { farmerId, villageId, districtId, crop, name: tag, acres: 4, enteredValue: 4, enteredUnit: "ACRE" },
    })).id;
  ids.fieldA = await field(ids.farmer, a, ids.wet, "SOYBEAN");
  ids.fieldB = await field(ids.farmer, b, ids.wet, "SOYBEAN");
  ids.dryField = await field(ids.farmer, a, ids.dry, "SOYBEAN");
  ids.memberField = await field(ids.member, a, ids.wet, "SOYBEAN");

  const group = await prisma.farmerGroup.create({
    data: { name: tag, leaderFarmerId: ids.member, rates: { create: { machineType: "SEED_DRILL", rate: 777 } } },
  });
  ids.group = group.id;
  await prisma.farmer.update({ where: { id: ids.member }, data: { groupId: group.id } });

  const card = await prisma.rateCard.findUnique({ where: { machineType_season: KEY } });
  madeCard = !card;
  standardRate = (card ?? (await prisma.rateCard.create({ data: { ...KEY, unit: "ACRE", rate: 900 } }))).rate;
});

async function clearBookings() {
  const bookings = await prisma.booking.findMany({ where: { farmer: tagged }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: bookings.map((b) => b.id) } } });
  await prisma.message.deleteMany({ where: { farmer: tagged } });
  await prisma.booking.deleteMany({ where: { farmer: tagged } });
  await prisma.operatorLeave.deleteMany({ where: { operator: tagged } });
}
beforeEach(clearBookings);

afterAll(async () => {
  await clearBookings();
  await prisma.field.deleteMany({ where: { farmer: tagged } });
  await prisma.farmer.updateMany({ where: tagged, data: { groupId: null } });
  await prisma.groupRate.deleteMany({ where: { groupId: ids.group } });
  await prisma.farmerGroup.deleteMany({ where: tagged });
  await prisma.farmer.deleteMany({ where: tagged });
  await prisma.villageDistance.deleteMany({ where: { fromVillage: tagged } });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.rainReading.deleteMany({ where: { district: tagged } });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.breakdown.deleteMany({ where: { machine: tagged } });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  if (madeCard) await prisma.rateCard.delete({ where: { machineType_season: KEY } });
  await prisma.$disconnect();
});

const post = (path: string, body: object) => request(app).post(`/api${path}`).set(auth).send(body);
const get = (path: string, query: object) => request(app).get(`/api${path}`).set(auth).query(query);

/** Seed drill, 4 acres in village A: 2 hours from 08:00. Change what the test is about. */
const drillJob = (changes: object = {}, fieldId = ids.fieldA) => ({
  lines: [{ farmerId: ids.farmer, fieldId, estQty: 4 }],
  machineType: "SEED_DRILL", machineId: ids.drill1, tractorId: ids.tractor1, operatorId: ids.op1, start: at("08:00"),
  ...changes,
});
const book = (changes?: object, fieldId?: string) => post("/bookings", drillJob(changes, fieldId));

it("books with a token, an end time from the acres, and a Hindi message", async () => {
  const res = await book();
  expect(res.status).toBe(201);
  const [booking] = res.body.bookings;
  expect(booking).toMatchObject({
    status: "CONFIRMED", season: "KHARIF", start: at("08:00"), end: at("10:00"), rate: standardRate, unit: "ACRE",
    machineName: `${tag} drill1`, tractorName: `${tag} tractor1`, operatorName: `${tag} op1`, travelMinutesBefore: 0,
  });
  expect(res.body.messages[0]).toMatchObject({ token: booking.token, farmerName: `${tag} farmer` });
  expect(res.body.messages[0].textHi).toContain("सीड ड्रिल");
  expect(res.body.messages[0].textHi).toContain("सुबह 8:00");
  expect(res.body.messages[0].textEn).toContain("10/7");

  const next = await book({ start: at("10:00") });
  expect(next.body.bookings[0].token).toBe(booking.token + 1);
});

it("refuses the same machine at an overlapping time, and nextFree really is free", async () => {
  const first = (await book()).body.bookings[0];
  const changes = { tractorId: ids.tractor2, operatorId: ids.op2 };

  const res = await book({ ...changes, start: at("09:00") });
  expect(res.status).toBe(409);
  expect(res.body.details.clash).toEqual({
    token: first.token, what: "machine", name: `${tag} drill1`, start: at("08:00"), end: at("10:00"), nextFree: at("10:00"),
  });
  expect((await post("/bookings/check", drillJob({ ...changes, start: at("09:00") }))).body).toEqual(res.body.details.clash);

  expect((await book({ ...changes, start: res.body.details.clash.nextFree })).status).toBe(201);
});

it("refuses a tractor that is pulling another seed drill, or booked on its own", async () => {
  await book();
  const viaDrill = await book({ machineId: ids.drill2, operatorId: ids.op2 });
  expect(viaDrill.status).toBe(409);
  expect(viaDrill.body.details.clash).toMatchObject({ what: "tractor", name: `${tag} tractor1` });

  const alone = await book({
    machineType: "TRACTOR_ROTAVATOR", machineId: ids.tractor1, tractorId: null, operatorId: ids.op2, end: at("09:00"),
  });
  expect(alone.status).toBe(409);
  expect(alone.body.details.clash).toMatchObject({ what: "machine", name: `${tag} tractor1` });

  const operator = await book({ machineId: ids.drill2, tractorId: ids.tractor2 });
  expect(operator.body.details.clash).toMatchObject({ what: "operator", name: `${tag} op1` });
});

it("counts travel between villages, after and before a job", async () => {
  await book(); // village A until 10:00, village B is 40 minutes away
  const tooSoon = await book({ start: at("10:10") }, ids.fieldB);
  expect(tooSoon.status).toBe(409);
  expect(tooSoon.body.details.clash.nextFree).toBe(at("11:00"));

  const ok = await book({ start: at("10:45") }, ids.fieldB);
  expect(ok.status).toBe(201);
  expect(ok.body.bookings[0].travelMinutesBefore).toBe(40);

  // Ends 07:30 in B: not enough time to reach A by 08:00.
  const before = await book({ start: at("05:30") }, ids.fieldB);
  expect(before.status).toBe(409);
  expect((await book({ start: at("05:20") }, ids.fieldB)).status).toBe(201);
});

it("refuses an operator on leave and a broken machine", async () => {
  const leave = await post("/leaves", { operatorId: ids.op1, from: at("00:00"), to: at("00:00", 11), reason: "Own sowing" });
  expect(leave.status).toBe(201);
  const onLeave = await book();
  expect(onLeave.status).toBe(409);
  expect(onLeave.body.details.clash).toEqual({
    token: null, what: "leave", name: `${tag} op1`, start: at("00:00"), end: at("00:00", 11), nextFree: at("06:00", 11),
  });

  const broken = await book({ machineId: ids.broken, operatorId: ids.op2 });
  expect(broken.status).toBe(409);
  expect(broken.body.details.clash).toEqual({
    token: null, what: "status", name: `${tag} broken`, start: null, end: null, nextFree: null,
  });
});

it("CONCURRENCY: two identical requests at the same moment give one 201 and one 409", async () => {
  for (let round = 0; round < 5; round++) {
    await clearBookings();
    const results = await Promise.all([book(), book()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.booking.count({ where: { farmer: tagged } })).toBe(1);
  }
});

it("CONCURRENCY: ten requests that pick their own team never share a machine, tractor or operator", async () => {
  const results = await Promise.all(
    Array.from({ length: 10 }, () => book({ machineId: null, tractorId: null, operatorId: null })),
  );
  const made = results.filter((r) => r.status === 201).map((r) => r.body.bookings[0]);
  expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
  expect(made.length).toBeGreaterThanOrEqual(2);
  for (const key of ["machineId", "tractorId", "operatorId", "token"]) {
    expect(new Set(made.map((b) => b[key])).size).toBe(made.length);
  }
}, 20_000);

it("keeps soybean sowing waiting under 100 mm, with a token and nothing reserved", async () => {
  const res = await book({}, ids.dryField);
  expect(res.status).toBe(201);
  expect(res.body.bookings[0]).toMatchObject({
    status: "WAITING_RAIN", token: expect.any(Number), machineId: null, tractorId: null, operatorId: null, start: null, end: null,
  });
  const event = await prisma.message.findFirstOrThrow({ where: { farmerId: ids.farmer } });
  expect(event.event).toBe("RAIN_WAITING");

  expect((await book()).status).toBe(201); // the same machine and time are still free
  const noStart = await book({ start: null });
  expect(noStart.status).toBe(400);
  expect(noStart.body.details).toHaveProperty("start");
});

it("uses the group rate, and wants a reason for any other rate", async () => {
  const line = { farmerId: ids.member, fieldId: ids.memberField, estQty: 4 };
  const res = await book({ lines: [line], groupId: ids.group });
  expect(res.body.bookings[0]).toMatchObject({ rate: 777, groupId: ids.group });

  const noReason = await book({ rate: 500, start: at("12:00") });
  expect(noReason.status).toBe(400);
  expect(noReason.body.details).toHaveProperty("priceOverrideReason");

  const withReason = await book({ rate: 500, priceOverrideReason: "Small wet field", start: at("12:00") });
  expect(withReason.body.bookings[0]).toMatchObject({ rate: 500, priceOverrideReason: "Small wet field" });
  const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: withReason.body.bookings[0].id } });
  expect(log).toMatchObject({ action: "PRICE_OVERRIDE", userId: ids.manager, reason: expect.stringContaining("Small wet field") });

  const stranger = await book({ groupId: ids.group, start: at("15:00") });
  expect(stranger.status).toBe(400);
});

it("books several lines back to back, or none of them", async () => {
  const lines = [ids.fieldA, ids.fieldB].map((fieldId) => ({ farmerId: ids.farmer, fieldId, estQty: 4 }));
  await book({ start: at("11:00") }, ids.fieldB);
  const clash = await book({ lines });
  expect(clash.status).toBe(409);
  expect(await prisma.booking.count({ where: { farmer: tagged } })).toBe(1);

  const late = await book({ lines, start: at("14:00", 12) });
  expect(late.body.bookings.map((b: { start: string }) => b.start)).toEqual([at("14:00", 12), at("16:40", 12)]);
  const overnight = await book({ lines, start: at("16:00", 14) });
  expect(overnight.body.bookings[1]).toMatchObject({ start: at("06:00", 15), travelMinutesBefore: 0 });
});

it("books a group in order: rain lines wait, the rest get their next free slot", async () => {
  const lines = [ids.fieldA, ids.dryField, ids.fieldB].map((fieldId) => ({ farmerId: ids.farmer, fieldId }));
  const res = await post("/bookings/bulk", { lines, machineType: "SEED_DRILL", start: at("17:30") });
  expect(res.status).toBe(201);
  expect(res.body.booked).toHaveLength(2);
  expect(res.body.waiting).toMatchObject([{ status: "WAITING_RAIN", start: null }]);
  expect(res.body.messages).toHaveLength(3);
  // 2 hours from 17:30 would end after 19:00.
  expect(res.body.booked[0]).toMatchObject({ start: at("06:00", 11), estQty: 4 });
  const [first, second] = res.body.booked;
  expect(res.body.waiting[0].token).toBe(first.token + 1);
  expect(second.token).toBe(first.token + 2);
});

it("cancels with a reason, which frees the slot", async () => {
  const { id } = (await book()).body.bookings[0];
  expect((await post(`/bookings/${id}/cancel`, {})).status).toBe(400);
  const res = await post(`/bookings/${id}/cancel`, { reason: "Farmer sold the field" });
  expect(res.body).toMatchObject({ id, status: "CANCELLED" });
  expect((await post(`/bookings/${id}/cancel`, { reason: "Again" })).status).toBe(409);
  expect((await book()).status).toBe(201);
});

it("lists bookings by Indian day and finds the next free team", async () => {
  const { id } = (await book({ start: at("06:00") })).body.bookings[0];
  const list = await get("/bookings", { date: "2034-07-10", status: "CONFIRMED", machineType: "SEED_DRILL", farmerId: ids.farmer });
  expect(list.body).toMatchObject({ total: 1, items: [{ id }] });
  expect((await get("/bookings", { date: "2034-07-09", farmerId: ids.farmer })).body.total).toBe(0);
  expect((await get(`/bookings/${id}`, {})).body.id).toBe(id);
  expect((await get("/bookings/nope", {})).status).toBe(404);

  const free = await get("/bookings/next-free", { machineType: "SEED_DRILL", from: at("18:10"), villageId: ids.villageA, estQty: 4 });
  expect(free.status).toBe(200);
  expect(free.body).toMatchObject({ start: at("06:00", 11), end: at("08:00", 11) });
  expect([free.body.machine, free.body.tractor, free.body.operator].every((r) => r.id && r.name)).toBe(true);
});

it("shows bookings, travel, leave and breakdowns on the day board", async () => {
  await book();
  await book({ start: at("10:45") }, ids.fieldB);
  await post("/leaves", { operatorId: ids.op2, from: at("12:00", 9), to: at("12:00"), reason: "Wedding" });
  await prisma.breakdown.create({
    data: { machineId: ids.broken, reportedBy: ids.op1, at: new Date(at("09:00")), description: "Belt snapped" },
  });
  const blocks = async (view: string, rowId: string) => {
    const { body } = await get("/schedule", { date: "2034-07-10", view });
    return body.find((r: { id: string }) => r.id === rowId).blocks;
  };
  const day = [
    { kind: "BOOKING", start: at("08:00"), end: at("10:00") },
    { kind: "TRAVEL", start: at("10:05"), end: at("10:45"), label: `${tag} A to ${tag} B`, booking: null },
    { kind: "BOOKING", start: at("10:45"), end: at("12:45") },
  ];
  for (const id of [ids.drill1, ids.tractor1]) expect(await blocks("machine", id)).toMatchObject(day);
  expect(await blocks("operator", ids.op1)).toMatchObject(day);
  expect(await blocks("operator", ids.op2)).toEqual([
    { kind: "LEAVE", start: at("00:00"), end: at("12:00"), label: "Wedding", booking: null },
  ]);
  expect(await blocks("machine", ids.broken)).toMatchObject([
    { kind: "BREAKDOWN", start: at("09:00"), end: at("00:00", 11), label: "Belt snapped" },
  ]);
});

it("manages operator leave and lists the bookings it affects", async () => {
  const { token } = (await book()).body.bookings[0];
  const body = { operatorId: ids.op1, from: at("07:00"), to: at("09:00"), reason: "Doctor" };
  expect((await post("/leaves", { ...body, to: at("06:00") })).status).toBe(400);
  expect((await post("/leaves", { ...body, operatorId: ids.manager })).status).toBe(404);
  const leave = (await post("/leaves", body)).body;
  expect(leave).toMatchObject({ operatorName: `${tag} op1`, affectedTokens: [token] });

  const moved = await request(app).patch(`/api/leaves/${leave.id}`).set(auth).send({ from: at("10:00"), to: at("12:00") });
  expect(moved.body.affectedTokens).toEqual([]);
  expect((await get("/leaves", { from: "2034-07-10", to: "2034-07-10", operatorId: ids.op1 })).body).toHaveLength(1);
  expect((await get("/leaves", { from: "2034-07-11", operatorId: ids.op1 })).body).toHaveLength(0);
  expect((await request(app).delete(`/api/leaves/${leave.id}`).set(auth)).status).toBe(204);
  expect((await request(app).delete(`/api/leaves/${leave.id}`).set(auth)).status).toBe(404);
});

it("reorders one machine's day, keeps the start times and tells the farmers who move", async () => {
  const make = async (changes: object, fieldId?: string) => (await book(changes, fieldId)).body.bookings[0];
  const first = await make({});
  const second = await make({ start: at("11:00"), tractorId: ids.tractor2, operatorId: ids.op2 }, ids.fieldB);
  const third = await make({ start: at("14:00") });
  const reorder = (...orderedIds: string[]) => post("/schedule/reorder", { orderedIds });
  const starts = async () =>
    (await prisma.booking.findMany({ where: { farmer: tagged, machineId: ids.drill1 }, orderBy: { start: "asc" } }))
      .map((b) => [b.id, b.start!.toISOString(), b.status]);
  const before = await starts();

  // The second job's operator has other work at 14:00, so nothing moves at all.
  const other = await make({ start: at("14:00"), machineId: ids.drill2, tractorId: ids.tractor2, operatorId: ids.op2 });
  const clash = await reorder(first.id, third.id, second.id);
  expect(clash.status).toBe(409);
  expect(clash.body.details.clash).toMatchObject({ token: other.token });
  expect(await starts()).toEqual(before);
  await post(`/bookings/${other.id}/cancel`, { reason: "Not needed" });

  await prisma.message.deleteMany({ where: { farmer: tagged } });
  expect((await reorder(first.id, third.id, second.id)).status).toBe(204);
  expect(await starts()).toEqual([
    [first.id, at("08:00"), "CONFIRMED"], [third.id, at("11:00"), "CONFIRMED"], [second.id, at("14:00"), "CONFIRMED"],
  ]);
  expect(await prisma.message.count({ where: { farmer: tagged, event: "BOOKING_CONFIRMED" } })).toBe(2);

  const elsewhere = await make({ machineId: ids.drill2, start: at("17:00") });
  const tomorrow = await make({ start: at("08:00", 11) });
  expect((await reorder(first.id, elsewhere.id)).status).toBe(400);
  expect((await reorder(first.id, tomorrow.id)).status).toBe(400);
  expect((await reorder(first.id, first.id)).status).toBe(400);
  expect((await reorder(first.id, "nope")).status).toBe(404);
  await prisma.booking.update({ where: { id: first.id }, data: { status: "IN_PROGRESS" } });
  expect((await reorder(first.id, third.id)).status).toBe(409);
});

it("starts a reordered job later when the one before it, or the drive, takes longer", async () => {
  const short = (await book({ lines: [{ farmerId: ids.farmer, fieldId: ids.fieldA, estQty: 1 }] })).body.bookings[0];
  const long = (await book({ start: at("10:00"), lines: [{ farmerId: ids.farmer, fieldId: ids.fieldB, estQty: 6 }] })).body.bookings[0];
  expect((await post("/schedule/reorder", { orderedIds: [long.id, short.id] })).status).toBe(204);
  // 08:00 + 3 hours of work + 40 minutes of travel
  const moved = await prisma.booking.findUniqueOrThrow({ where: { id: short.id } });
  expect(moved).toMatchObject({ start: new Date(at("11:40")), end: new Date(at("12:10")), travelMinutesBefore: 40 });
});
