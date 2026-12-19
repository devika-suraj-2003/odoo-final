import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { app } from "../src/app";
import { aadhaarCheckDigit, isAadhaar } from "../src/lib/aadhaar";
import { prisma } from "../src/lib/prisma";
import { signFarmerToken } from "../src/middleware/farmerAuth";

// The farmer's profile, fields and usage times through the real routes. afterAll removes the rows by tag.
const tag = `test-${crypto.randomUUID()}`;
const phones = [0, 1].map(() => `6${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`);
const ids = {} as Record<"district" | "village" | "farmer" | "other" | "field" | "otherField" | "tool", string>;
let auth: { Authorization: string };
const HOUR = 3_600_000;

const api = (method: "get" | "post" | "patch" | "delete", url: string, body?: object) =>
  request(app)[method](`/api${url}`).set(auth).send(body);

beforeAll(async () => {
  ids.district = (await prisma.district.create({ data: { name: tag, bighaToAcre: "0.25" } })).id;
  ids.village = (await prisma.village.create({ data: { name: tag, districtId: ids.district, lat: 22.9, lng: 75.8 } })).id;
  const field = { villageId: ids.village, districtId: ids.district, crop: "WHEAT" as const, acres: 4, enteredValue: 4, enteredUnit: "ACRE" as const };
  for (const [key, fieldKey, phone] of [["farmer", "field", phones[0]], ["other", "otherField", phones[1]]] as const) {
    const farmer = await prisma.farmer.create({
      data: { name: `${tag} ${key}`, phone, villageId: ids.village, fields: { create: { name: `${tag} ${key}`, ...field } } },
      include: { fields: true },
    });
    ids[key] = farmer.id;
    ids[fieldKey] = farmer.fields[0].id;
  }
  auth = { Authorization: `Bearer ${signFarmerToken({ farmerId: ids.farmer, name: "x" })}` };
  ids.tool = (await prisma.tool.create({ data: { code: tag, type: "SPRAYER", status: "IN_STORE" } })).id;
});

afterAll(async () => {
  const farmer = { phone: { in: phones } };
  await prisma.toolRental.deleteMany({ where: { farmer } });
  await prisma.tool.deleteMany({ where: { code: tag } });
  await prisma.field.deleteMany({ where: { farmer } });
  await prisma.farmer.deleteMany({ where: farmer });
  await prisma.village.deleteMany({ where: { name: tag } });
  await prisma.district.deleteMany({ where: { name: tag } });
  await prisma.$disconnect();
});

it("checks Aadhaar numbers with their check digit", () => {
  expect(isAadhaar("234123412346")).toBe(true);
  expect(isAadhaar("2341 2341 2346")).toBe(true);
  expect(isAadhaar("234123412347")).toBe(false);
  expect(isAadhaar("123412341234")).toBe(false); // can not start with 1
  expect(aadhaarCheckDigit("23412341234")).toBe(6);
});

it("saves the address, photo and only the last 4 Aadhaar digits", async () => {
  expect((await api("patch", "/farmer/profile", { aadhaar: "234123412347" })).status).toBe(400);
  expect((await api("patch", "/farmer/profile", { photo: "http://x/y.jpg" })).status).toBe(400);
  expect((await api("patch", "/farmer/profile", { role: "OWNER" })).status).toBe(400);

  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const res = await api("patch", "/farmer/profile", { aadhaar: "2341 2341 2346", address: "  Ward 4, Near the temple, Sanwer  ", photo });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ aadhaarLast4: "2346", address: "Ward 4, Near the temple, Sanwer", photo });
  const row = await prisma.farmer.findUniqueOrThrow({ where: { id: ids.farmer } });
  expect(JSON.stringify(row)).not.toContain("234123412346");

  const cleared = await api("patch", "/farmer/profile", { photo: null, aadhaar: null, address: "" });
  expect(cleared.body).toMatchObject({ photo: null, aadhaarLast4: null, address: null });
});

it("adds, changes and removes fields, in acres or bigha", async () => {
  const added = await api("post", "/farmer/fields", { name: "River field", value: 8, unit: "BIGHA", crop: "OTHER", cropName: "Sugarcane" });
  expect(added.status).toBe(201);
  expect(added.body.fields).toHaveLength(2);
  const river = added.body.fields.find((f: { name: string }) => f.name === "River field");
  expect(river).toMatchObject({ acres: 2, cropName: "Sugarcane", villageName: tag });

  expect((await api("post", "/farmer/fields", { name: "x", value: 2, unit: "ACRE", crop: "OTHER" })).status).toBe(400);

  const changed = await api("patch", `/farmer/fields/${river.id}`, { name: "Well field", value: 3, unit: "ACRE", crop: "SOYBEAN" });
  expect(changed.status).toBe(200);
  expect(changed.body.fields.find((f: { id: string }) => f.id === river.id)).toMatchObject({ name: "Well field", acres: 3, crop: "SOYBEAN", cropName: null });

  // Another farmer's field is not found
  expect((await api("patch", `/farmer/fields/${ids.otherField}`, { name: "Mine", value: 1, unit: "ACRE", crop: "WHEAT" })).status).toBe(404);
  expect((await api("delete", `/farmer/fields/${ids.otherField}`)).status).toBe(404);

  const removed = await api("delete", `/farmer/fields/${river.id}`);
  expect(removed.status).toBe(200);
  expect(removed.body.fields).toHaveLength(1);
  // The last field stays
  expect((await api("delete", `/farmer/fields/${ids.field}`)).status).toBe(409);
});

it("shows when each tool was taken and returned, and the time used", async () => {
  const outAt = new Date(Date.now() - 50 * HOUR);
  await prisma.toolRental.create({
    data: {
      toolId: ids.tool, farmerId: ids.farmer, days: 2, outAt, dueAt: new Date(outAt.getTime() + 48 * HOUR), inAt: new Date(outAt.getTime() + 30 * HOUR),
      outCondition: "ok", outPhoto: "/uploads/x.jpg", rent: 200,
    },
  });
  const res = await api("get", "/farmer/usage");
  expect(res.status).toBe(200);
  expect(res.body.tools).toEqual([
    expect.objectContaining({ toolCode: tag, toolType: "SPRAYER", minutes: 30 * 60, running: false, late: false }),
  ]);
  expect(res.body).toMatchObject({ toolMinutes: 30 * 60, machineMinutes: 0, machines: [] });
  expect(new Date(res.body.memberSince).getTime()).toBeLessThanOrEqual(Date.now());
});
