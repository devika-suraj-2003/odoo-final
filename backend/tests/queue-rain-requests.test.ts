import { unlink } from "node:fs/promises";
import path from "node:path";
import type { MachineType } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { DAY, istDay } from "../src/lib/time";
import { signToken } from "../src/middleware/auth";
import { nextOpening } from "../src/services/calendar";

// Real routes and real rows. afterAll removes them by tag and phone.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const phones = Array.from({ length: 4 }, () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`);
const [managerPhone, operatorPhone, farmerPhone, unknownPhone] = phones;

const ids = {} as Record<
  "district" | "village" | "manager" | "operator" | "farmer" | "soybean" | "wheat" | "drill" | "drill2" | "tractor" | "broken",
  string
>;
let auth: { Authorization: string };

/** "10:30" on 20 July 2034, Indian time: far away from demo bookings. */
const at = (clock: string) => new Date(`2034-07-20T${clock}:00+05:30`).toISOString();

const post = (url: string, body: object) => request(app).post(`/api${url}`).set(auth).send(body);
const patch = (url: string, body: object) => request(app).patch(`/api${url}`).set(auth).send(body);
const get = (url: string, query: object = {}) => request(app).get(`/api${url}`).set(auth).query(query);

beforeAll(async () => {
  ids.district = (await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } })).id;
  const place = { districtId: ids.district };
  ids.village = (await prisma.village.create({ data: { name: tag, ...place, lat: 22.9, lng: 75.8 } })).id;

  const user = (role: "MANAGER" | "OPERATOR", phone: string) =>
    prisma.user.create({ data: { role, phone, name: `${tag} ${role}`, passwordHash: "x" } });
  ids.manager = (await user("MANAGER", managerPhone)).id;
  ids.operator = (await user("OPERATOR", operatorPhone)).id;
  auth = { Authorization: `Bearer ${signToken({ id: ids.manager, role: "MANAGER", name: "Test" })}` };

  const machine = async (type: MachineType, name: string, status: "AVAILABLE" | "BROKEN" = "AVAILABLE") =>
    (await prisma.machine.create({ data: { type, status, name: `${tag} ${name}`, serviceIntervalHours: 250 } })).id;
  ids.drill = await machine("SEED_DRILL", "drill");
  ids.drill2 = await machine("SEED_DRILL", "drill2");
  ids.tractor = await machine("TRACTOR_ROTAVATOR", "tractor");
  ids.broken = await machine("SEED_DRILL", "broken", "BROKEN");

  ids.farmer = (await prisma.farmer.create({ data: { name: tag, phone: farmerPhone, villageId: ids.village } })).id;
  const field = async (crop: "SOYBEAN" | "WHEAT") =>
    (await prisma.field.create({
      data: {
        farmerId: ids.farmer, villageId: ids.village, ...place, crop, name: tag,
        acres: 4, enteredValue: 4, enteredUnit: "ACRE",
      },
    })).id;
  ids.soybean = await field("SOYBEAN");
  ids.wheat = await field("WHEAT");

  for (const season of ["KHARIF", "RABI"] as const) {
    await prisma.rateCard.upsert({
      where: { machineType_season: { machineType: "SEED_DRILL", season } },
      create: { machineType: "SEED_DRILL", season, unit: "ACRE", rate: 900 },
      update: {},
    });
  }
});

/** Before every test: no bookings or requests, and 64 mm of rain this season. */
async function reset() {
  const bookings = await prisma.booking.findMany({ where: { farmer: tagged }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: bookings.map((b) => b.id) } } });
  await prisma.message.deleteMany({ where: { phone: { in: phones } } });
  await prisma.request.deleteMany({ where: { phone: { in: phones } } });
  await prisma.booking.deleteMany({ where: { farmer: tagged } });
  await prisma.operatorLeave.deleteMany({ where: { reason: tag } });
  await prisma.rainReading.deleteMany({ where: { districtId: ids.district } });
}
beforeEach(async () => {
  await reset();
  await prisma.rainReading.create({ data: { districtId: ids.district, date: istDay().start, mm: 64 } });
});

afterAll(async () => {
  await reset();
  await prisma.field.deleteMany({ where: { farmer: tagged } });
  await prisma.farmer.deleteMany({ where: tagged });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  await prisma.$disconnect();
});

const line = (fieldId: string) => ({ farmerId: ids.farmer, fieldId, estQty: 4 });
const wait = async (extra: object = {}) => {
  const res = await post("/bookings", { lines: [line(ids.soybean)], machineType: "SEED_DRILL", start: null, ...extra });
  expect(res.status).toBe(201);
  return res.body.bookings[0];
};
/** Wheat needs no rain. 2 hours with the test's own machines. */
const bookWheat = async (clock: string, extra: object = {}) =>
  post("/bookings", {
    lines: [line(ids.wheat)], machineType: "SEED_DRILL", start: at(clock),
    machineId: ids.drill, tractorId: ids.tractor, operatorId: ids.operator, ...extra,
  });

// ---------- Season ----------

it("a soybean booking without a date is KHARIF, whatever today is", async () => {
  expect(await wait()).toMatchObject({ season: "KHARIF", status: "WAITING_RAIN", token: expect.any(Number), start: null });
});

// ---------- Rain ----------

it("100 mm confirms the waiting bookings in token order and sends the messages", async () => {
  const first = await wait();
  const second = await wait();
  expect(second.token).toBe(first.token + 1);
  expect((await get("/rain/waiting")).body).toContainEqual({ districtId: ids.district, count: 2 });

  const below = await post("/rain", { districtId: ids.district, mm: 35.99 });
  expect(below.body).toMatchObject({ total: 99.99, crossed: false, confirmed: [], stillWaiting: [] });

  const res = await post("/rain", { districtId: ids.district, mm: 0.01 });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ total: 100, crossed: true, confirmed: [first.token, second.token], stillWaiting: [] });
  const [a, b] = res.body.bookings;
  expect(a).toMatchObject({
    id: first.id, token: first.token, status: "CONFIRMED", machineName: expect.any(String), tractorName: expect.any(String),
    operatorName: expect.any(String),
  });
  expect(b.id).toBe(second.id);
  expect(new Date(a.start) >= nextOpening(new Date())).toBe(true);
  expect(a.start <= b.start).toBe(true);

  const messages = await prisma.message.findMany({
    where: { farmerId: ids.farmer, event: "SEED_DRILL_CONFIRMED" }, orderBy: { createdAt: "asc" },
  });
  expect(messages.map((m) => m.textEn.match(/#(-?\d+)/)?.[1])).toEqual([String(first.token), String(second.token)]);
});

it("the preview matches what really happens and saves nothing", async () => {
  const { id, token } = await wait();
  const messagesBefore = await prisma.message.count({ where: { farmerId: ids.farmer } });

  expect((await get("/rain/preview", { districtId: ids.district, mm: 90 })).body).toEqual({
    currentMm: 64, crossed: false, bookings: [], stillWaiting: [],
  });
  const preview = await get("/rain/preview", { districtId: ids.district, mm: 100 });
  expect(preview.body).toMatchObject({ currentMm: 64, crossed: true, bookings: [{ bookingId: id, token }], stillWaiting: [] });

  expect(await prisma.booking.findUnique({ where: { id } })).toMatchObject({ status: "WAITING_RAIN", machineId: null, start: null });
  expect(await prisma.rainReading.count({ where: { districtId: ids.district } })).toBe(1);
  expect(await prisma.message.count({ where: { farmerId: ids.farmer } })).toBe(messagesBefore);

  const real = await post("/rain", { districtId: ids.district, mm: 36 });
  expect(real.body.bookings[0].start).toBe(preview.body.bookings[0].start);
  expect(real.body.bookings[0].machineName).toBe(preview.body.bookings[0].machineName);
});

it("keeps bookings waiting when nothing is free for 7 days, and the next reading tries them again", async () => {
  const { token } = await wait();
  const operators = await prisma.user.findMany({ where: { role: "OPERATOR" }, select: { id: true } });
  await prisma.operatorLeave.createMany({
    data: operators.map((o) => ({
      operatorId: o.id, reason: tag, from: new Date(Date.now() - DAY), to: new Date(Date.now() + 20 * DAY),
    })),
  });
  const full = await post("/rain", { districtId: ids.district, mm: 40 });
  expect(full.body).toMatchObject({ crossed: true, confirmed: [], stillWaiting: [token] });

  await prisma.operatorLeave.deleteMany({ where: { reason: tag } });
  const later = await post("/rain", { districtId: ids.district, mm: 1 });
  expect(later.body).toMatchObject({ crossed: false, confirmed: [token], stillWaiting: [] });
});

it("CONCURRENCY: two readings that only pass 100 mm together cross exactly once", async () => {
  const { token } = await wait();
  const results = await Promise.all([20, 20].map((mm) => post("/rain", { districtId: ids.district, mm })));
  expect(results.map((r) => r.body.crossed).sort()).toEqual([false, true]);
  expect(results.flatMap((r) => r.body.confirmed)).toEqual([token]);
});

it("checks the reading and lists totals", async () => {
  expect((await post("/rain", { districtId: ids.district, mm: 0 })).status).toBe(400);
  expect((await post("/rain", { districtId: ids.district, mm: 5, date: "2999-06-20" })).status).toBe(400);
  expect((await post("/rain", { districtId: "nope", mm: 5 })).status).toBe(404);
  expect((await get("/rain")).body).toContainEqual({ districtId: ids.district, districtName: tag, mm: 64 });
  expect((await get("/rain/log")).body.filter((r: { districtId: string }) => r.districtId === ids.district)).toHaveLength(1);
});

it("a new season starts at 0 mm: rain before 1 June counts for neither the total nor the 100 mm", async () => {
  const { token } = await wait();
  await prisma.rainReading.deleteMany({ where: { districtId: ids.district } });
  // Only the clock is faked, so the database connection keeps its real timers.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-06-10T12:00:00+05:30") });
  try {
    const bearer = `Bearer ${signToken({ id: ids.manager, role: "MANAGER", name: "Test" })}`;
    const rain = (date: string, mm: number) =>
      request(app).post("/api/rain").set("Authorization", bearer).send({ districtId: ids.district, date, mm });

    const oldSeason = await rain("2027-05-20", 90);
    expect(oldSeason.status).toBe(201);
    expect(oldSeason.body).toMatchObject({ total: 0, crossed: false, confirmed: [] });

    // 130 mm with the old season, but only 40 since 1 June.
    const newSeason = await rain("2027-06-05", 40);
    expect(newSeason.body).toMatchObject({ total: 40, crossed: false, confirmed: [], stillWaiting: [] });
    const totals = await request(app).get("/api/rain").set("Authorization", bearer);
    expect(totals.body).toContainEqual({ districtId: ids.district, districtName: tag, mm: 40 });

    const enough = await rain("2027-06-10", 60);
    expect(enough.body).toMatchObject({ total: 100, crossed: true, confirmed: [token], stillWaiting: [] });
  } finally {
    vi.useRealTimers();
  }
});

// ---------- Requests ----------

it("a missed call from an unknown number gets a request, a token and a reply", async () => {
  const res = await post("/requests", { source: "MISSED_CALL", phone: unknownPhone });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ status: "NEW", farmerId: null, farmerName: null, token: expect.any(Number) });
  expect(res.body.message).toMatchObject({ event: "MISSED_CALL_ACK", phone: unknownPhone, farmerId: null });
  expect(res.body.message.textHi).toContain(`#${res.body.token}`);
  expect(await prisma.message.count({ where: { phone: unknownPhone } })).toBe(1);

  const known = await post("/requests", { source: "MISSED_CALL", phone: farmerPhone });
  expect(known.body).toMatchObject({ farmerId: ids.farmer, farmerName: tag, token: res.body.token + 1 });
  const walkIn = await post("/requests", { source: "WALK_IN", phone: farmerPhone, note: "Wants a drill" });
  expect(walkIn.body).toMatchObject({ token: null, message: null });

  const list = await get("/requests", { source: "MISSED_CALL", status: "NEW", search: unknownPhone });
  expect(list.body).toMatchObject({ total: 1, items: [{ id: res.body.id, token: res.body.token }] });
  const both = await get("/requests", { search: farmerPhone });
  expect(both.body.items.map((r: { token: number | null }) => r.token)).toEqual([null, known.body.token]);
});

it("calls back and closes requests, with a reason", async () => {
  const { id } = (await post("/requests", { source: "CALL", phone: unknownPhone })).body;
  expect((await patch(`/requests/${id}`, { status: "CALLED_BACK" })).body.calledBackAt).toEqual(expect.any(String));
  expect((await patch(`/requests/${id}`, { status: "CLOSED" })).body.details).toHaveProperty("closedReason");
  const closed = await patch(`/requests/${id}`, {
    status: "CLOSED", closedReason: "No seed drill free", lostDemand: true, machineType: "SEED_DRILL",
  });
  expect(closed.body).toMatchObject({ status: "CLOSED", lostDemand: true, machineType: "SEED_DRILL" });
  expect((await patch(`/requests/${id}`, { status: "BOOKED" })).status).toBe(400);
  expect((await patch("/requests/nope", { status: "CALLED_BACK" })).status).toBe(404);
});

it("CONCURRENCY: one request becomes one booking", async () => {
  const { id } = (await post("/requests", { source: "MISSED_CALL", phone: unknownPhone })).body;
  const results = await Promise.all([bookWheat("08:00", { requestId: id }), bookWheat("14:00", { requestId: id })]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await prisma.booking.count({ where: { farmer: tagged } })).toBe(1);
  expect(await prisma.request.findUnique({ where: { id } })).toMatchObject({ status: "BOOKED", farmerId: ids.farmer });
});

it("uploads a voice note, and refuses other files", async () => {
  const send = (contentType: string, filename: string) =>
    request(app).post("/api/uploads").set(auth).attach("file", Buffer.from("test"), { filename, contentType });
  const ok = await send("audio/ogg", "../../evil.html");
  expect(ok.status).toBe(201);
  expect(ok.body.url).toMatch(/^\/uploads\/[\w-]+\.ogg$/);
  expect((await request(app).get(ok.body.url)).status).toBe(200);
  await unlink(path.join(__dirname, "..", ok.body.url));

  expect((await send("text/html", "page.html")).status).toBe(400);
  expect((await request(app).post("/api/uploads").set(auth)).status).toBe(400);
  expect((await request(app).post("/api/uploads")).status).toBe(401);
  expect((await post("/requests", { source: "WHATSAPP_VOICE", phone: unknownPhone, audioUrl: ok.body.url })).status).toBe(201);
});

// ---------- Queue ----------

it("shows the public board without a login and without names", async () => {
  const { token } = await wait();
  await bookWheat("08:00");
  const res = await request(app).get("/api/queue");
  expect(res.status).toBe(200);
  expect(res.body.queues.map((q: { machineType: string }) => q.machineType).sort()).toEqual(
    ["HARVESTER", "SEED_DRILL", "STRAW_REAPER", "TRACTOR", "TRACTOR_ROTAVATOR"],
  );
  const drills = res.body.queues.find((q: { machineType: string }) => q.machineType === "SEED_DRILL");
  expect(drills.waiting).toContainEqual({ token, season: "KHARIF", villageName: tag, reason: "RAIN" });
  expect(drills.next).toContainEqual(expect.objectContaining({ villageName: tag, start: at("08:00") }));
  expect(res.body.rain).toContainEqual({ districtName: tag, mm: 64, threshold: 100 });
  expect(JSON.stringify(res.body)).not.toContain(farmerPhone);
});

it("moves a token only with a reason, and records it", async () => {
  const first = await wait();
  const second = await wait();
  const url = `/queue/${second.id}/move`;
  expect((await post(url, { direction: "UP" })).status).toBe(400);
  expect((await prisma.booking.findUnique({ where: { id: second.id } }))?.token).toBe(second.token);

  const res = await post(url, { direction: "UP", reason: "Field floods first" });
  expect(res.status).toBe(200);
  expect(res.body.items).toMatchObject([
    { id: second.id, token: first.token, queueOverrideReason: "Field floods first" },
    { id: first.id, token: second.token, queueOverrideReason: null },
  ]);
  expect(await prisma.auditLog.findFirst({ where: { entityId: second.id } })).toMatchObject({
    action: "QUEUE_MOVED", userId: ids.manager, reason: expect.stringContaining("Field floods first"),
  });
  expect(await prisma.message.count({ where: { farmerId: ids.farmer, event: "TOKEN_ISSUED" } })).toBe(2);

  const last = await post(`/queue/${first.id}/move`, { direction: "DOWN", reason: "Not ready" });
  expect(last.status).toBe(409);
});

// ---------- Moving a booking, free now, date range ----------

it("moves a booking, but not into a clash", async () => {
  const first = (await bookWheat("08:00")).body.bookings[0];
  const second = (await bookWheat("12:00")).body.bookings[0];

  const clash = await patch(`/bookings/${second.id}`, { start: at("09:00") });
  expect(clash.status).toBe(409);
  expect(clash.body.details.clash).toMatchObject({ token: first.token, what: "machine", nextFree: at("10:00") });
  expect((await get(`/bookings/${second.id}`)).body.start).toBe(at("12:00"));

  // Overlaps only with its own old time.
  const moved = await patch(`/bookings/${second.id}`, { start: at("11:00"), machineId: ids.drill2 });
  expect(moved.status).toBe(200);
  expect(moved.body).toMatchObject({ start: at("11:00"), end: at("13:00"), machineId: ids.drill2, tractorId: ids.tractor });

  expect((await patch(`/bookings/${second.id}`, {})).status).toBe(400);
  expect((await patch(`/bookings/${second.id}`, { status: "DONE" })).status).toBe(400);
  expect((await patch("/bookings/nope", { start: at("11:00") })).status).toBe(404);
  const dry = await wait();
  expect((await patch(`/bookings/${dry.id}`, { status: "CONFIRMED" })).status).toBe(400);
  await post(`/bookings/${first.id}/cancel`, { reason: "Not needed" });
  expect((await patch(`/bookings/${first.id}`, { start: at("15:00") })).status).toBe(409);
});

it("lists what is free now and until when", async () => {
  await bookWheat("08:00");
  const free = async (clock: string) => {
    const { body } = await get("/schedule/free", { at: at(clock) });
    return (list: "machines" | "operators", id: string) => body[list].find((r: { id: string }) => r.id === id);
  };
  const before = await free("07:00");
  expect(before("machines", ids.drill)).toEqual({
    id: ids.drill, name: `${tag} drill`, type: "SEED_DRILL", freeUntil: at("08:00"),
  });
  expect(before("machines", ids.drill2).freeUntil).toBeNull();
  expect(before("machines", ids.broken)).toBeUndefined();
  expect(before("operators", ids.operator).freeUntil).toBe(at("08:00"));

  const during = await free("09:00");
  for (const id of [ids.drill, ids.tractor]) expect(during("machines", id)).toBeUndefined();
  expect(during("operators", ids.operator)).toBeUndefined();
  expect((await free("10:00"))("machines", ids.drill).freeUntil).toBeNull();
});

it("lists a date range with up to 1000 rows, always with the rain-waiting ones", async () => {
  const waiting = await wait();
  const booked = (await bookWheat("08:00")).body.bookings[0];
  const list = async (from: string, to: string) => {
    const res = await get("/bookings", { from, to, farmerId: ids.farmer, pageSize: 1000 });
    expect(res.status).toBe(200);
    return res.body.items.map((b: { id: string }) => b.id);
  };
  expect(await list("2034-07-20", "2034-07-20")).toEqual([booked.id, waiting.id]);
  expect(await list("2034-07-21", "2034-07-30")).toEqual([waiting.id]);
  expect((await get("/bookings", { pageSize: 1001 })).status).toBe(400);
});
