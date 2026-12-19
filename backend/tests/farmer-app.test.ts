import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signToken } from "../src/middleware/auth";
import { ledgerService } from "../src/services/ledgerService";
import { seasonFor } from "../src/services/pricingService";
import * as routes from "./routers";

// The farmer app through the real routes, with real rows. afterAll removes them by tag and phone.
const tag = `test-${crypto.randomUUID()}`;
const tagged = { name: { startsWith: tag } };
const phones = Array.from({ length: 6 }, () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`);
const [newPhone, officePhone, phoneA, phoneB, operatorPhone, unknownPhone] = phones;

const ids = {} as Record<"district" | "village" | "manager" | "farmerA" | "farmerB" | "fieldA" | "fieldB", string>;
const tokens = {} as Record<"A" | "B", string>;
let staff: { Authorization: string };

/** "10:30" on 20 July 2034, Indian time: far away from demo bookings. */
const at = (clock: string) => new Date(`2034-07-20T${clock}:00+05:30`).toISOString();
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const post = (url: string, body: object, headers = {}) => request(app).post(`/api${url}`).set(headers).send(body);
const get = (url: string, token: string, query: object = {}) => request(app).get(`/api${url}`).set(bearer(token)).query(query);

/** Asks for a code and returns it, as the app shows it on screen. */
async function askCode(phone: string): Promise<string> {
  await prisma.farmerCode.deleteMany({ where: { phone } });
  const res = await post("/farmer/otp", { phone });
  expect(res.status).toBe(200);
  return res.body.demoCode;
}
const wrongOf = (code: string) => (code === "1111" ? "2222" : "1111");
const signUp = (changes: object) =>
  post("/farmer/register", { name: `${tag} new`, phone: newPhone, villageId: ids.village, password: "secret1", acres: 4, crop: "WHEAT", ...changes });

async function clearBookings() {
  const rows = await prisma.booking.findMany({ where: { farmer: { phone: { in: phones } } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: rows.map((b) => b.id) } } });
  await prisma.booking.deleteMany({ where: { id: { in: rows.map((b) => b.id) } } });
  await prisma.request.deleteMany({ where: { phone: { in: phones } } });
  await prisma.message.deleteMany({ where: { phone: { in: phones } } });
}

beforeAll(async () => {
  ids.district = (await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } })).id;
  const place = { districtId: ids.district };
  ids.village = (await prisma.village.create({ data: { name: tag, ...place, lat: 22.9, lng: 75.8 } })).id;
  const operator = { role: "OPERATOR" as const, name: `${tag} operator`, phone: operatorPhone, passwordHash: "x" };
  await prisma.user.create({ data: operator });
  await prisma.machine.create({ data: { type: "HARVESTER", name: `${tag} harvester`, serviceIntervalHours: 250 } });
  const manager = await prisma.user.create({ data: { role: "MANAGER", name: `${tag} manager`, phone: tag, passwordHash: "x" } });
  ids.manager = manager.id;
  staff = bearer(signToken({ id: manager.id, role: "MANAGER", name: manager.name }));
  for (const season of ["KHARIF", "RABI"] as const) {
    const rate = season === "KHARIF" ? 2000 : 2200;
    await prisma.rateCard.upsert({
      where: { machineType_season: { machineType: "HARVESTER", season } },
      create: { machineType: "HARVESTER", season, unit: "ACRE", rate }, update: {},
    });
  }

  // The crop of the other half of the year: its season is not the season of a job that happens now.
  const crop = seasonFor() === "RABI" ? ("SOYBEAN" as const) : ("WHEAT" as const);
  for (const [key, phone] of [["A", phoneA], ["B", phoneB]] as const) {
    const farmer = await prisma.farmer.create({
      data: {
        name: `${tag} ${key}`, phone, villageId: ids.village,
        fields: { create: { name: `${tag} ${key}`, villageId: ids.village, ...place, crop, acres: 4, enteredValue: 4, enteredUnit: "ACRE" } },
      },
      include: { fields: true },
    });
    ids[`farmer${key}`] = farmer.id;
    ids[`field${key}`] = farmer.fields[0].id;
    tokens[key] = (await post("/farmer/login/otp", { phone, code: await askCode(phone) })).body.token;
  }
});

beforeEach(clearBookings);

afterAll(async () => {
  await clearBookings();
  const farmer = { phone: { in: phones } };
  await prisma.farmerCode.deleteMany({ where: farmer });
  await prisma.ledgerEntry.deleteMany({ where: { farmer } });
  await prisma.reminder.deleteMany({ where: { farmer } });
  await prisma.field.deleteMany({ where: { farmer } });
  await prisma.farmer.deleteMany({ where: farmer });
  await prisma.machine.deleteMany({ where: tagged });
  await prisma.user.deleteMany({ where: tagged });
  await prisma.village.deleteMany({ where: tagged });
  await prisma.district.deleteMany({ where: tagged });
  await prisma.$disconnect();
});

it("sends a 4-digit code as a Hindi message, and only the latest one counts", async () => {
  await prisma.farmerCode.deleteMany({ where: { phone: unknownPhone } });
  const res = await post("/farmer/otp", { phone: unknownPhone });
  expect(res.body).toEqual({ sent: false, minutes: 10, demoCode: expect.stringMatching(/^\d{4}$/), textHi: expect.stringContaining(res.body.demoCode) });
  const [message] = await prisma.message.findMany({ where: { phone: unknownPhone } });
  expect(message).toMatchObject({ event: "FARMER_CODE", textHi: res.body.textHi, farmerId: null });

  const saved = await prisma.farmerCode.findUniqueOrThrow({ where: { phone: unknownPhone } });
  expect(saved.codeHash).not.toContain(res.body.demoCode);
  expect(saved.expiresAt.getTime() - saved.sentAt.getTime()).toBeGreaterThan(9.9 * 60_000);
  expect((await post("/farmer/otp", { phone: unknownPhone })).status).toBe(429);
  expect((await post("/farmer/otp", { phone: "12345" })).status).toBe(400);
});

it("registers a new farmer with a valid code, and not without one", async () => {
  const missing = await signUp({});
  expect(missing.status).toBe(400);
  expect(missing.body.details).toHaveProperty("code");
  expect((await signUp({ code: "1234" })).status).toBe(400); // never asked for a code

  const code = await askCode(newPhone);
  const wrong = await signUp({ code: wrongOf(code) });
  expect([wrong.status, wrong.body.details]).toEqual([400, { code: "wrong" }]);
  expect((await signUp({ code, password: "12345" })).status).toBe(400);
  expect((await signUp({ code, role: "OWNER" })).status).toBe(400);
  expect(await prisma.farmer.findUnique({ where: { phone: newPhone } })).toBeNull();

  const made = await signUp({ code });
  expect(made.status).toBe(201);
  expect(made.body).toEqual({
    token: expect.any(String), farmer: { id: expect.any(String), name: `${tag} new`, phone: newPhone }, hasPassword: true,
  });
  const me = await get("/farmer/me", made.body.token);
  expect(me.body).toMatchObject({ village: { name: tag }, balance: 0, fields: [{ acres: 4, crop: "WHEAT", villageName: tag }] });
  expect(JSON.stringify(me.body)).not.toContain("passwordHash");

  expect((await post("/farmer/login/otp", { phone: newPhone, code })).status).toBe(401); // a code works once
  expect((await signUp({ code: await askCode(newPhone) })).status).toBe(409);
});

it("attaches the password to a farmer the office added, and keeps their history", async () => {
  const added = await post("/farmers", { name: `${tag} office`, phone: officePhone, villageId: ids.village }, staff);
  await ledgerService.charge({ farmerId: added.body.id, amount: 2700 });
  expect((await post("/farmer/login", { phone: officePhone, password: "secret1" })).status).toBe(401);

  const made = await signUp({ phone: officePhone, code: await askCode(officePhone), name: "Someone else" });
  expect(made.status).toBe(201);
  expect(made.body.farmer).toEqual({ id: added.body.id, name: `${tag} office`, phone: officePhone });
  const me = await get("/farmer/me", made.body.token);
  expect(me.body).toMatchObject({ balance: 2700, hasPassword: true, fields: [{ acres: 4 }] });
  expect((await get("/farmer/bill", made.body.token)).body).toMatchObject({ balance: 2700, farmer: { phone: officePhone } });
  expect((await post("/farmer/login", { phone: officePhone, password: "secret1" })).status).toBe(200);
});

it("logs in with a password or a code, and gives the same 401 for a wrong phone or password", async () => {
  expect((await post("/farmer/password", { password: "secret1" }, bearer(tokens.A))).status).toBe(200);
  const ok = await post("/farmer/login", { phone: phoneA, password: "secret1" });
  expect(ok.status).toBe(200);
  expect(ok.body.farmer.id).toBe(ids.farmerA);

  const same = { error: "Wrong phone or password", details: {} };
  for (const body of [
    { phone: phoneA, password: "wrong1" }, // wrong password
    { phone: phoneB, password: "secret1" }, // no password yet
    { phone: unknownPhone, password: "secret1" }, // unknown phone
  ]) {
    const bad = await post("/farmer/login", body);
    expect([bad.status, bad.body]).toEqual([401, same]);
  }
  const code = await askCode(phoneB);
  expect((await post("/farmer/login/otp", { phone: phoneB, code })).body).toMatchObject({ hasPassword: false });
});

it("stops after 3 wrong codes, and a code dies after 10 minutes", async () => {
  const code = await askCode(phoneA);
  const login = (guess: string) => post("/farmer/login/otp", { phone: phoneA, code: guess });
  // All at once: the limit must hold then too.
  const guesses = await Promise.all(Array.from({ length: 6 }, () => login(wrongOf(code))));
  expect(guesses.map((r) => r.status).sort()).toEqual([401, 401, 401, 429, 429, 429]);
  expect((await login(code)).status).toBe(429);

  const fresh = await askCode(phoneA);
  await prisma.farmerCode.update({ where: { phone: phoneA }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const late = await login(fresh);
  expect([late.status, late.body.details]).toEqual([401, { code: "expired" }]);
});

it("answers a farmer token with 403 on every staff route, and a staff token with 401 here", async () => {
  const open = ["/queue", "/auth/login"];
  const staffRoutes = Object.values(routes).flatMap((router) =>
    router.stack.flatMap(({ route }) =>
      route ? Object.keys((route as unknown as { methods: object }).methods).map((method) => [method, route.path] as const) : [],
    ),
  ).filter(([, path]) => !path.startsWith("/farmer/") && !path.startsWith("/public/") && !open.includes(path));
  expect(staffRoutes.length).toBeGreaterThan(60);
  for (const [method, path] of staffRoutes) {
    const res = await request(app)[method as "get"](`/api${path.replace(/:\w+/g, ids.farmerB)}`).set(bearer(tokens.A));
    expect(res.status, `${method} ${path}`).toBe(403);
  }
  expect((await request(app).get("/api/farmer/me").set(staff)).status).toBe(401);
  expect((await request(app).get("/api/farmer/me")).status).toBe(401);
});

it("books through the same clash engine as the office", async () => {
  const book = (start: string, token = tokens.A, fieldId = ids.fieldA) =>
    post("/farmer/bookings", { machineType: "HARVESTER", fieldId, start }, bearer(token));
  const made = await book(at("10:00"));
  expect(made.status).toBe(201);
  const [booking] = made.body.bookings;
  expect(booking).toMatchObject({ farmerId: ids.farmerA, status: "CONFIRMED", start: at("10:00") });
  expect(await prisma.request.findFirst({ where: { phone: phoneA } })).toMatchObject({ source: "WEB", status: "BOOKED" });
  expect(await prisma.message.count({ where: { farmerId: ids.farmerA, event: "BOOKING_CONFIRMED" } })).toBe(1);
  expect((await book(at("14:00"))).status).toBe(409); // already has a token for this field and machine

  // The office cannot take the machine the farmer has.
  const office = await post("/bookings", {
    lines: [{ farmerId: ids.farmerB, fieldId: ids.fieldB }], machineType: "HARVESTER", machineId: booking.machineId, start: at("10:30"),
  }, staff);
  expect(office.status).toBe(409);
  expect(office.body.details.clash).toMatchObject({ what: "machine", token: booking.token });

  // With every harvester taken, the farmer gets the same 409, and no request is left behind.
  const harvesters = await prisma.machine.findMany({ where: { type: "HARVESTER", id: { not: booking.machineId } } });
  const base = { farmerId: ids.farmerA, fieldId: ids.fieldA, crop: "WHEAT", season: "KHARIF", machineType: "HARVESTER", unit: "ACRE", rate: 1, estQty: 1 } as const;
  const token = -Math.ceil(Math.random() * 1e9); // negative, so it never affects the next real token
  await prisma.booking.createMany({
    data: harvesters.map((m, i) => ({
      ...base, token: token - i, machineId: m.id, start: at("08:00"), end: at("18:00"), status: "CONFIRMED", createdBy: ids.manager,
    })),
  });
  const full = await book(at("10:30"), tokens.B, ids.fieldB);
  expect(full.status).toBe(409);
  // "status" when the first harvester on the list is broken.
  expect(full.body.details.clash).toMatchObject({ what: expect.stringMatching(/^(machine|status)$/), nextFree: expect.any(String) });
  expect(await prisma.request.count({ where: { phone: phoneB } })).toBe(0);
});

it("charges the price it quoted, also when the crop belongs to the other season", async () => {
  const quote = (await get("/farmer/quote", tokens.A, { machineType: "HARVESTER", fieldId: ids.fieldA })).body;
  const card = await prisma.rateCard.findUniqueOrThrow({
    where: { machineType_season: { machineType: "HARVESTER", season: seasonFor(new Date(quote.slot.start)) } },
  });
  expect(quote).toMatchObject({ rate: card.rate, total: card.rate * 4, estQty: 4, waitsForRain: false });
  const made = await post("/farmer/bookings", { machineType: "HARVESTER", fieldId: ids.fieldA, start: quote.slot.start }, bearer(tokens.A));
  expect(made.body.bookings[0]).toMatchObject({ rate: quote.rate, estQty: quote.estQty });
});

it("shows farmers only their own bookings, khata and bill", async () => {
  const start = at("10:00");
  const made = await post("/farmer/bookings", { machineType: "HARVESTER", fieldId: ids.fieldB, start }, bearer(tokens.B));
  const { id, token } = made.body.bookings[0];
  await ledgerService.charge({ farmerId: ids.farmerB, amount: 1234 });

  const mine = await get("/farmer/bookings", tokens.B);
  expect(mine.body).toMatchObject([{ id, token, tokenPosition: expect.any(Number) }]);
  expect((await get("/farmer/bookings", tokens.A)).body).toEqual([]);
  for (const url of ["/farmer/khata", "/farmer/bill"]) {
    const [a, b] = [(await get(url, tokens.A)).body, (await get(url, tokens.B)).body];
    expect([a.farmer.phone, a.balance, b.farmer.phone, b.balance], url).toEqual([phoneA, 0, phoneB, 1234]);
  }
  expect((await get("/farmer/khata", tokens.B)).body.jobs).toMatchObject([{ token, status: "CONFIRMED" }]);

  // A uses B's ids everywhere an id is taken.
  expect((await post(`/farmer/bookings/${id}/cancel`, {}, bearer(tokens.A))).status).toBe(404);
  expect((await post("/farmer/bookings", { machineType: "HARVESTER", fieldId: ids.fieldB, start }, bearer(tokens.A))).status).toBe(404);
  expect((await get("/farmer/quote", tokens.A, { machineType: "HARVESTER", fieldId: ids.fieldB })).status).toBe(404);
  expect((await get(`/khata/${ids.farmerB}`, tokens.A)).status).toBe(403);

  const cancelled = await post(`/farmer/bookings/${id}/cancel`, {}, bearer(tokens.B));
  expect(cancelled.body).toMatchObject({ id, status: "CANCELLED" });
  expect((await get("/farmer/bookings", tokens.B)).body[0].tokenPosition).toBeNull();
});
