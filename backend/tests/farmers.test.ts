import type { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { ledgerService } from "../src/services/ledgerService";

// These go through the real routes, so the rows are saved. afterAll removes them by tag and phone.
const tag = `test-${crypto.randomUUID()}`;
const phones = Array.from({ length: 8 }, () => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`);
const [ownerPhone, managerPhone, operatorPhone, newUserPhone, farmerPhone, secondPhone, thirdPhone, unknownPhone] = phones;

type Tester = "OWNER" | "MANAGER" | "OPERATOR";
const tokens = {} as Record<Tester, string>;
const as = (role: Tester) => ({ Authorization: `Bearer ${tokens[role]}` });
let districtId: string;
let otherDistrictId: string;
let villageId: string;
let managerId: string;

beforeAll(async () => {
  const passwordHash = await bcrypt.hash("demo123", 4);
  const users: [Tester, string][] = [["OWNER", ownerPhone], ["MANAGER", managerPhone], ["OPERATOR", operatorPhone]];
  for (const [role, phone] of users) {
    const user = await prisma.user.create({ data: { name: `${role} ${tag}`, phone, role: role as Role, passwordHash } });
    if (role === "MANAGER") managerId = user.id;
    const res = await request(app).post("/api/auth/login").send({ phone, password: "demo123" });
    tokens[role] = res.body.token;
  }
  districtId = (await prisma.district.create({ data: { name: `${tag} A`, bighaToAcre: "0.25" } })).id;
  otherDistrictId = (await prisma.district.create({ data: { name: `${tag} B`, bighaToAcre: "0.33" } })).id;
  villageId = (await prisma.village.create({ data: { name: tag, districtId, lat: 22.9, lng: 75.8 } })).id;
});

afterAll(async () => {
  const farmer = { phone: { in: phones } };
  await prisma.farmer.updateMany({ where: farmer, data: { groupId: null } });
  await prisma.job.deleteMany({ where: { booking: { farmer } } });
  await prisma.booking.deleteMany({ where: { farmer } });
  await prisma.groupRate.deleteMany({ where: { group: { leader: farmer } } });
  await prisma.farmerGroup.deleteMany({ where: { leader: farmer } });
  await prisma.ledgerEntry.deleteMany({ where: { farmer } });
  await prisma.reminder.deleteMany({ where: { farmer } });
  await prisma.field.deleteMany({ where: { farmer } });
  await prisma.farmer.deleteMany({ where: farmer });
  await prisma.village.deleteMany({ where: { name: tag } });
  await prisma.district.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.user.deleteMany({ where: { phone: { in: phones } } });
  await prisma.$disconnect();
});

const addFarmer = (phone: string, name = "Shivram Patel") =>
  request(app).post("/api/farmers").set(as("MANAGER")).send({ name, phone, villageId });

it("logs in, and gives the same 401 for a wrong phone or password", async () => {
  const ok = await request(app).post("/api/auth/login").send({ phone: managerPhone, password: "demo123" });
  expect(ok.status).toBe(200);
  expect(ok.body).toEqual({
    token: expect.any(String),
    user: { id: managerId, name: `MANAGER ${tag}`, role: "MANAGER", phone: managerPhone },
  });
  const me = await request(app).get("/api/auth/me").set(as("MANAGER"));
  expect(me.body).toEqual(ok.body.user);

  for (const body of [{ phone: managerPhone, password: "wrong" }, { phone: unknownPhone, password: "demo123" }]) {
    const bad = await request(app).post("/api/auth/login").send(body);
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual({ error: "Invalid phone or password", details: {} });
  }
});

it("keeps operators out of staff routes", async () => {
  expect((await request(app).get("/api/farmers")).status).toBe(401);
  expect((await request(app).get("/api/farmers").set(as("OPERATOR"))).status).toBe(403);
  expect((await request(app).get("/api/users").set(as("OPERATOR"))).status).toBe(403);
  expect((await request(app).get("/api/districts").set(as("OPERATOR"))).status).toBe(200);
});

it("lets only the owner add staff, and never a second owner", async () => {
  const body = { name: "Raju Verma", phone: newUserPhone, password: "demo123", hourlyPay: 120 };
  const create = (role: string, by: Tester) => request(app).post("/api/users").set(as(by)).send({ ...body, role });

  expect((await create("MANAGER", "MANAGER")).status).toBe(403);
  expect((await create("OPERATOR", "MANAGER")).status).toBe(403);
  expect((await create("OPERATOR", "OPERATOR")).status).toBe(403);
  expect((await create("OWNER", "OWNER")).status).toBe(403);
  const made = await create("OPERATOR", "OWNER");
  expect(made.status).toBe(201);
  expect(made.body).toEqual({ id: expect.any(String), name: "Raju Verma", role: "OPERATOR", phone: newUserPhone, hourlyPay: 120 });
  expect((await create("MANAGER", "OWNER")).status).toBe(409);

  const operators = await request(app).get("/api/users?role=OPERATOR").set(as("MANAGER"));
  expect(operators.body.map((u: { phone: string }) => u.phone)).toContain(newUserPhone);
  expect(operators.body.every((u: { role: string }) => u.role === "OPERATOR")).toBe(true);
});

it("creates, finds and updates farmers, and rejects a duplicate phone", async () => {
  const made = await addFarmer(farmerPhone);
  expect(made.status).toBe(201);
  expect(made.body).toMatchObject({ phone: farmerPhone, villageName: tag, language: "hi", reliabilityScore: 60, balance: 0 });
  expect(made.body.passbookToken).not.toBe(made.body.billToken);
  await addFarmer(secondPhone, "Geeta Bai");
  await ledgerService.charge({ farmerId: made.body.id, amount: 2700 });
  await ledgerService.payment({ farmerId: made.body.id, amount: 700, method: "CASH" });

  const duplicate = await addFarmer(farmerPhone);
  expect(duplicate.status).toBe(409);
  expect(duplicate.body.details).toEqual({ phone: "duplicate" });
  const bad = await addFarmer("12345");
  expect(bad.status).toBe(400);
  expect(bad.body.details).toEqual({ phone: "Must be 10 digits starting 6-9" });

  const list = await request(app).get(`/api/farmers?villageId=${villageId}&limit=1`).set(as("MANAGER"));
  expect(list.body.total).toBe(2);
  expect(list.body.items).toHaveLength(1);
  const search = await request(app).get(`/api/farmers?villageId=${villageId}&search=SHIV`).set(as("MANAGER"));
  expect(search.body).toMatchObject({ total: 1, items: [{ name: "Shivram Patel", balance: 2000 }] });

  const byPhone = (phone: string) => request(app).get(`/api/farmers/by-phone/${phone}`).set(as("MANAGER"));
  expect((await byPhone(farmerPhone)).body.id).toBe(made.body.id);
  expect((await byPhone(unknownPhone)).body).toBeNull();

  const patch = (body: object) => request(app).patch(`/api/farmers/${made.body.id}`).set(as("MANAGER")).send(body);
  expect((await patch({ language: "en" })).body).toMatchObject({ language: "en", name: "Shivram Patel" });
  expect((await patch({ name: "Shivram P" })).body).toMatchObject({ language: "en" });
  expect((await patch({ phone: secondPhone })).status).toBe(409);
  expect((await patch({ villageId: "nope" })).status).toBe(404);
});

it("saves fields in acres and never sends a job's OTP", async () => {
  const farmer = (await addFarmer(thirdPhone, "Rukmani Devi")).body;
  const body = { farmerId: farmer.id, name: "Nadi wala khet", villageId, districtId, enteredValue: 12, enteredUnit: "BIGHA", crop: "SOYBEAN" };
  const post = (extra: object) => request(app).post("/api/fields").set(as("MANAGER")).send({ ...body, ...extra });

  const field = await post({});
  expect(field.status).toBe(201);
  expect(field.body).toMatchObject({ acres: 3, enteredValue: 12, enteredUnit: "BIGHA" });
  expect((await post({ enteredValue: 0 })).status).toBe(400);
  expect((await post({ districtId: otherDistrictId })).status).toBe(400);
  expect((await post({ farmerId: "nope" })).status).toBe(404);

  const patch = (b: object) => request(app).patch(`/api/fields/${field.body.id}`).set(as("MANAGER")).send(b);
  await prisma.district.update({ where: { id: districtId }, data: { bighaToAcre: "0.5" } });
  expect((await patch({ name: "Naya naam" })).body).toMatchObject({ name: "Naya naam", acres: 3 });
  await prisma.district.update({ where: { id: districtId }, data: { bighaToAcre: "0.25" } });
  expect((await patch({ enteredValue: 8 })).body.acres).toBe(2);

  const token = -Math.ceil(Math.random() * 1e9); // negative, so it never affects the next real token
  await prisma.booking.create({
    data: {
      token, season: "KHARIF", farmerId: farmer.id, fieldId: field.body.id, crop: "SOYBEAN", machineType: "SEED_DRILL",
      unit: "ACRE", rate: 900, estQty: 2, createdBy: managerId, job: { create: { startMeter: 10, otp: "4821" } },
    },
  });
  const detail = await request(app).get(`/api/farmers/${farmer.id}`).set(as("MANAGER"));
  expect(detail.body).toMatchObject({ group: null, toolRentals: [], messages: [], fields: [{ acres: 2 }] });
  expect(detail.body.bookings[0]).toMatchObject({
    token, farmerName: "Rukmani Devi", villageName: tag, machineName: null, job: { startMeter: 10 },
  });
  expect(detail.body.bookings[0].job).not.toHaveProperty("otp");
  expect((await request(app).get("/api/farmers/nope").set(as("MANAGER"))).status).toBe(404);
});

it("manages groups with members and rates", async () => {
  const find = async (phone: string) => (await prisma.farmer.findUniqueOrThrow({ where: { phone } })).id;
  const [leader, second, third] = await Promise.all([farmerPhone, secondPhone, thirdPhone].map(find));
  const post = (body: object) => request(app).post("/api/groups").set(as("MANAGER")).send(body);

  const made = await post({ name: "Test Samuh", leaderFarmerId: leader, memberIds: [second], rates: { SEED_DRILL: 850 } });
  expect(made.status).toBe(201);
  expect(made.body).toMatchObject({ leaderName: "Shivram P", rates: { SEED_DRILL: 850 } });
  expect([...made.body.memberIds].sort()).toEqual([leader, second].sort());
  expect((await post({ name: "Second", leaderFarmerId: third, memberIds: [second] })).status).toBe(409);
  expect((await post({ name: "Bad", leaderFarmerId: third, rates: { SEED_DRILL: 0 } })).status).toBe(400);

  const url = `/api/groups/${made.body.id}`;
  const updated = await request(app).patch(url).set(as("MANAGER")).send({ memberIds: [third], rates: { HARVESTER: 1900 } });
  expect(updated.body.rates).toEqual({ HARVESTER: 1900 });
  expect([...updated.body.memberIds].sort()).toEqual([leader, third].sort());

  const members = await request(app).get(`${url}/members`).set(as("MANAGER"));
  const summary = members.body.map((m: { farmer: { name: string }; fields: unknown[] }) => [m.farmer.name, m.fields.length]);
  expect(summary).toEqual([["Rukmani Devi", 1], ["Shivram P", 0]]);
  const list = await request(app).get("/api/groups").set(as("MANAGER"));
  expect(list.body.find((g: { id: string }) => g.id === made.body.id).members).toHaveLength(2);

  const leave = await request(app).patch(`/api/farmers/${leader}`).set(as("MANAGER")).send({ groupId: null });
  expect(leave.status).toBe(409);
  expect((await request(app).delete(url).set(as("MANAGER"))).status).toBe(204);
  expect((await request(app).get(`${url}/members`).set(as("MANAGER"))).status).toBe(404);
});
