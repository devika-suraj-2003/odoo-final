import { access, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import type { MachineType, Unit } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { istDay } from "../src/lib/time";
import { signToken } from "../src/middleware/auth";

// Real routes and real rows. afterAll removes them by tag, with their photos.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const uploads = path.join(__dirname, "../uploads");
const PHOTO = `data:image/png;base64,${Buffer.from("not really a photo").toString("base64")}`;

const ids = {} as Record<"village" | "manager" | "operator" | "other" | "farmer" | "field" | "tractor" | "drill" | "harvester", string>;
let billToken: string;
let filesBefore: string[];
let token = 0;

const as = (who: "manager" | "operator" | "other") => ({
  Authorization: `Bearer ${signToken({ id: ids[who], role: who === "manager" ? "MANAGER" : "OPERATOR", name: "Test" })}`,
});
const phone = () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`;

beforeAll(async () => {
  filesBefore = await readdir(uploads);
  const { id: districtId } = await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } });
  ids.village = (await prisma.village.create({ data: { name: tag, districtId, lat: 22.97, lng: 75.83 } })).id;
  for (const who of ["manager", "operator", "other"] as const) {
    const role = who === "manager" ? "MANAGER" : "OPERATOR";
    ids[who] = (await prisma.user.create({ data: { role, name: `${tag} ${who}`, phone: phone(), passwordHash: "x" } })).id;
  }
  const farmer = await prisma.farmer.create({ data: { name: tag, phone: phone(), villageId: ids.village } });
  ids.farmer = farmer.id;
  billToken = farmer.billToken;
  ids.field = (await prisma.field.create({
    data: {
      farmerId: farmer.id, villageId: ids.village, districtId, name: tag, crop: "WHEAT",
      acres: 3, enteredValue: 12, enteredUnit: "BIGHA",
    },
  })).id;
  const machine = async (type: MachineType, name: string) =>
    (await prisma.machine.create({ data: { type, name: `${tag} ${name}`, serviceIntervalHours: 250 } })).id;
  ids.tractor = await machine("TRACTOR_ROTAVATOR", "tractor");
  ids.drill = await machine("SEED_DRILL", "drill");
  ids.harvester = await machine("HARVESTER", "harvester");
});

async function clear() {
  await prisma.job.deleteMany({ where: { booking: { farmer: tagged } } });
  await prisma.booking.deleteMany({ where: { farmer: tagged } });
  await prisma.ledgerEntry.deleteMany({ where: { farmer: tagged } });
  await prisma.message.deleteMany({ where: { farmer: tagged } });
  await prisma.reminder.deleteMany({ where: { farmer: tagged } });
}
beforeEach(async () => {
  await clear();
  await prisma.machine.updateMany({ where: tagged, data: { engineHours: 100 } });
});

afterAll(async () => {
  await clear();
  await prisma.field.deleteMany({ where: { farmer: tagged } });
  await prisma.farmer.deleteMany({ where: tagged });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  const added = (await readdir(uploads)).filter((f) => !filesBefore.includes(f));
  await Promise.all(added.map((f) => unlink(path.join(uploads, f))));
  await prisma.$disconnect();
});

/** A confirmed booking for today. Negative tokens never disturb the real ones. */
async function booking(machineType: MachineType = "TRACTOR_ROTAVATOR") {
  const [unit, rate]: [Unit, number] = machineType === "TRACTOR_ROTAVATOR" ? ["HOUR", 1000] : ["ACRE", 900];
  const machineId = { TRACTOR_ROTAVATOR: ids.tractor, SEED_DRILL: ids.drill, HARVESTER: ids.harvester, STRAW_REAPER: "" }[machineType];
  const noon = istDay().start.getTime() + 12 * 3_600_000;
  const { id } = await prisma.booking.create({
    data: {
      token: --token - Math.floor(Math.random() * 1e9), season: "RABI", farmerId: ids.farmer, fieldId: ids.field, crop: "WHEAT",
      machineType, machineId, tractorId: machineType === "SEED_DRILL" ? ids.tractor : null, operatorId: ids.operator,
      start: new Date(noon), end: new Date(noon + 7_200_000), unit, rate, estQty: 2, status: "CONFIRMED", createdBy: ids.manager,
    },
  });
  return id;
}

const send = (id: string, step: string, body: object = {}, who: "manager" | "operator" | "other" = "operator") =>
  request(app).post(`/api/op/jobs/${id}/${step}`).set(as(who)).send(body);
const start = (id: string, extra: object = {}) => send(id, "start", { startMeter: 100.5, startMeterPhoto: PHOTO, ...extra });
const end = (id: string, extra: object = {}) => send(id, "end", { endMeter: 103, acresDone: 3, photoUrl: PHOTO, ...extra });
const otpOf = async (bookingId: string) => (await prisma.job.findUniqueOrThrow({ where: { bookingId } })).otp!;
const wrong = (otp: string) => (otp === "1234" ? "4321" : "1234");
const charges = () => prisma.ledgerEntry.findMany({ where: { farmerId: ids.farmer } });
const events = async () =>
  (await prisma.message.findMany({ where: { farmerId: ids.farmer }, orderBy: { createdAt: "asc" } })).map((m) => m.event);
const engineHours = async (id: string) => (await prisma.machine.findUniqueOrThrow({ where: { id } })).engineHours.toNumber();
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

it("rotavator: start, end and the right code make one charge from the meter hours", async () => {
  const id = await booking();
  const started = await start(id);
  expect(started.status).toBe(200);
  expect(started.body).toMatchObject({ status: "IN_PROGRESS", job: { startMeter: 100.5, startMeterPhoto: expect.stringMatching(/^\/uploads\/.+\.png$/) } });

  const ended = await end(id);
  expect(ended.status).toBe(200);
  expect(ended.body).toMatchObject({ hours: 2.5, acres: 3, stuckMinutes: 0, rate: 1000, billQty: 2.5, amount: 2500, warning: null });
  expect(await charges()).toHaveLength(0);
  const otp = await otpOf(id);
  expect(otp).toMatch(/^\d{4}$/);
  expect(JSON.stringify(ended.body)).not.toContain(`"${otp}"`);

  const confirmed = await send(id, "confirm", { otp });
  expect(confirmed.status).toBe(200);
  expect(confirmed.body).toMatchObject({ amount: 2500, booking: { status: "DONE", job: { confirmMethod: "OTP" } } });

  const [charge, ...rest] = await charges();
  expect(rest).toHaveLength(0);
  expect(charge).toMatchObject({ kind: "CHARGE", amount: 2500, refType: "Job", refId: confirmed.body.booking.job.id });
  expect(charge.note).toContain("2.5 hours x Rs 1000");
  expect(await engineHours(ids.tractor)).toBe(103); // the end reading
  expect(await events()).toEqual(["OPERATOR_ON_WAY", "JOB_OTP", "BILL_READY"]);
  const bill = await prisma.message.findFirstOrThrow({ where: { farmerId: ids.farmer, event: "BILL_READY" } });
  expect(bill.textEn).toContain(`/bill/${billToken}`);
  expect(bill.textEn).toContain("2,500");
});

it("seed drill: bills the acres, and adds the hours to the drill and its tractor", async () => {
  const id = await booking("SEED_DRILL");
  await start(id);
  const ended = await end(id, { acresDone: 2.5 });
  expect(ended.body).toMatchObject({ unit: "ACRE", billQty: 2.5, amount: 2250 });
  await send(id, "confirm", { otp: await otpOf(id) });
  expect((await charges()).map((c) => c.amount)).toEqual([2250]);
  expect(await engineHours(ids.drill)).toBe(102.5);
  expect(await engineHours(ids.tractor)).toBe(103); // the end reading
});

it("takes stuck time off the hours when Dharti pays, and bills it when the farmer pays", async () => {
  const id = await booking();
  await start(id, { at: minutesAgo(180) });
  expect((await send(id, "stuck/stop", { stuckReason: "Wet soil" })).status).toBe(409);
  const stuck = await send(id, "stuck/start", { at: minutesAgo(90) });
  expect(stuck.body.job.stuckStartedAt).toEqual(expect.any(String));
  expect((await send(id, "stuck/start")).status).toBe(409);
  expect((await end(id)).status).toBe(409);
  expect((await send(id, "stuck/stop", {})).body.details).toHaveProperty("stuckReason");
  const stopped = await send(id, "stuck/stop", { stuckReason: "Wet soil", stuckPaidBy: "DHARTI", at: minutesAgo(60) });
  expect(stopped.body.job).toMatchObject({ stuckMinutes: 30, stuckPaidBy: "DHARTI", stuckStartedAt: null });

  expect((await end(id)).body).toMatchObject({ hours: 2.5, stuckMinutes: 30, stuckPaidBy: "DHARTI", billQty: 2, amount: 2000 });

  const change = (stuckPaidBy: string) =>
    request(app).patch(`/api/bookings/${id}/stuck`).set(as("manager")).send({ stuckPaidBy });
  expect((await change("FARMER")).status).toBe(200);
  expect((await end(id)).body).toMatchObject({ billQty: 2.5, amount: 2500 });
  await change("DHARTI");

  await send(id, "confirm", { otp: await otpOf(id) });
  const [charge] = await charges();
  expect(charge.amount).toBe(2000);
  expect(charge.note).toContain("stuck 30 min, Dharti pays");
  expect((await change("FARMER")).status).toBe(409);
});

it("finishes without a charge when Dharti pays for a job that was stuck all the time", async () => {
  const id = await booking();
  await start(id, { at: minutesAgo(300) });
  await send(id, "stuck/start", { at: minutesAgo(290) });
  await send(id, "stuck/stop", { stuckReason: "Wet soil", at: minutesAgo(10) });
  await end(id);
  const res = await send(id, "confirm", { otp: await otpOf(id) });
  expect(res.body).toMatchObject({ amount: 0, booking: { status: "DONE" } });
  expect(await charges()).toHaveLength(0);
});

it("checks the readings and warns about the acres", async () => {
  const id = await booking();
  const low = await start(id, { startMeter: 99 });
  expect(low.status).toBe(400);
  expect(low.body.details).toHaveProperty("startMeter");
  expect((await start(id, { startMeterPhoto: "data:text/html;base64,AAAA" })).status).toBe(400);
  expect((await end(id)).status).toBe(409); // not started
  await start(id);

  for (const endMeter of [100.5, 100, 100.504]) expect((await end(id, { endMeter })).status).toBe(400);
  expect((await end(id, { acresDone: 0 })).status).toBe(400);
  expect((await send(id, "confirm", { otp: "1234" })).status).toBe(409); // not ended

  expect((await end(id, { acresDone: 3.6 })).body.warning).toBeNull(); // exactly 20%
  const otp = await otpOf(id);
  expect((await end(id, { acresDone: 3.61 })).body.warning).toContain("3.61 acres");
  expect((await events()).filter((e) => e === "JOB_OTP")).toHaveLength(2);
  expect((await prisma.job.findUniqueOrThrow({ where: { bookingId: id } })).acresDone?.toNumber()).toBe(3.61);
  expect(otp).toMatch(/^\d{4}$/);
});

it("locks the code after 3 wrong tries, and on-screen confirm still works", async () => {
  const id = await booking();
  await start(id);
  await end(id);
  const otp = await otpOf(id);
  const tries = [];
  for (let i = 0; i < 3; i++) tries.push(await send(id, "confirm", { confirmMethod: "OTP", otp: wrong(otp) }));
  expect(tries.map((r) => r.status)).toEqual([400, 400, 423]);
  expect(tries[0].body.details).toEqual({ otp: "wrong", attemptsLeft: 2 });
  expect(tries[2].body.details).toEqual({ otp: "locked", attemptsLeft: 0 });
  expect(tries[2].body.error).toContain("on-screen confirm");

  expect((await send(id, "confirm", { otp })).status).toBe(423); // the right code is too late
  await end(id, { endMeter: 104 }); // a new code does not unlock it
  expect((await send(id, "confirm", { otp: await otpOf(id) })).status).toBe(423);
  expect(await charges()).toHaveLength(0);

  expect((await send(id, "confirm", { confirmMethod: "ON_SCREEN" })).body.details).toHaveProperty("confirmedByName");
  const ok = await send(id, "confirm", { confirmMethod: "ON_SCREEN", confirmedByName: "Shivram Patel" });
  expect(ok.status).toBe(200);
  expect(ok.body.booking.job).toMatchObject({ confirmMethod: "ON_SCREEN", confirmedByName: "Shivram Patel" });
  expect(await charges()).toHaveLength(1);
});

it("offline: every step can be sent twice, with the phone's time, and bills once", async () => {
  const id = await booking();
  const times = { start: minutesAgo(200), end: minutesAgo(50), confirm: minutesAgo(45) };
  const confirm = { confirmMethod: "ON_SCREEN", confirmedByName: "Shivram Patel", at: times.confirm };
  for (let i = 0; i < 2; i++) expect((await start(id, { at: times.start })).status).toBe(200);
  for (let i = 0; i < 2; i++) expect((await end(id, { at: times.end })).status).toBe(200);
  const both = await Promise.all([send(id, "confirm", confirm), send(id, "confirm", confirm)]);
  // The whole outbox once more, after the job is done.
  const again = [await start(id), await end(id), await send(id, "confirm", confirm)];
  expect([...both, ...again].map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
  expect(again[2].body).toMatchObject({ amount: 2500, booking: { status: "DONE" } });

  expect(await charges()).toHaveLength(1);
  expect(await engineHours(ids.tractor)).toBe(103); // the end reading
  expect(await events()).toEqual(["OPERATOR_ON_WAY", "JOB_OTP", "BILL_READY"]);
  expect(again[2].body.booking.job).toMatchObject({ startedAt: times.start, endedAt: times.end, confirmedAt: times.confirm });
});

it("a phone clock that runs ahead never puts times in the future", async () => {
  const id = await booking();
  const res = await start(id, { at: "2099-01-01T00:00:00.000Z" });
  expect(new Date(res.body.job.startedAt).getTime()).toBeLessThanOrEqual(Date.now());
});

it("only the assigned operator and staff can act", async () => {
  const id = await booking();
  const body = { startMeter: 100.5, startMeterPhoto: PHOTO };
  expect((await send(id, "start", body, "other")).status).toBe(403);
  expect((await request(app).get(`/api/op/jobs/${id}`).set(as("other"))).status).toBe(403);
  expect((await request(app).post(`/api/op/jobs/${id}/start`).send(body)).status).toBe(401);
  expect((await send("nope", "start", body)).status).toBe(404);
  expect((await send(id, "start", body, "manager")).status).toBe(200);
});

it("lists today's jobs with the map link, and shows the photo trail", async () => {
  const id = await booking();
  const list = async (who: "operator" | "other") => (await request(app).get("/api/op/jobs").set(as(who))).body;
  expect(await list("other")).toEqual([]);
  expect(await list("operator")).toMatchObject([{
    id, farmerName: tag, villageName: tag, machineName: `${tag} tractor`, fieldAcres: 3, fieldEnteredValue: 12,
    fieldEnteredUnit: "BIGHA", mapsUrl: "https://www.google.com/maps/search/?api=1&query=22.97,75.83", photos: [],
  }]);

  // The same step as a multipart form with a real file.
  const started = await request(app).post(`/api/op/jobs/${id}/start`).set(as("operator"))
    .field("startMeter", "100.5").attach("startMeterPhoto", Buffer.from("x"), { filename: "meter.jpg", contentType: "image/jpeg" });
  expect(started.status).toBe(200);
  await end(id, { endMeterPhoto: PHOTO });
  const { body } = await request(app).get(`/api/op/jobs/${id}`).set(as("operator"));
  expect(body.photos.map((p: { kind: string }) => p.kind)).toEqual(["START_METER", "END_METER", "FIELD"]);
  expect(body.photos[0]).toMatchObject({ url: expect.stringMatching(/\.jpg$/), at: body.job.startedAt });
  for (const { url } of body.photos) await access(path.join(uploads, path.basename(url)));
  expect(body.job).not.toHaveProperty("otp");
});

it("a refused multipart request leaves no photo behind", async () => {
  const id = await booking();
  const before = (await readdir(uploads)).length;
  const res = await request(app).post(`/api/op/jobs/${id}/start`).set(as("other"))
    .field("startMeter", "100.5").attach("startMeterPhoto", Buffer.from("x"), { filename: "a.jpg", contentType: "image/jpeg" });
  expect(res.status).toBe(403);
  await expect.poll(async () => (await readdir(uploads)).length).toBe(before);
});
