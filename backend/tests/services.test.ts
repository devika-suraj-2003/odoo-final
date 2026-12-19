import { afterAll, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { templates, type MessageEvent } from "../src/messages/templates";
import { ledgerService } from "../src/services/ledgerService";
import { messageService } from "../src/services/messageService";
import { getRate, seasonFor } from "../src/services/pricingService";
import { toAcres } from "../src/services/units";
import { withFarmer } from "./helpers";

afterAll(() => prisma.$disconnect());

it("messageService saves Hindi and English text with the farmer's name", () =>
  withFarmer(async (tx, farmerId) => {
    const saved = await messageService.create(farmerId, "PAYMENT_RECEIVED", { amount: 500, balance: 1300 }, tx);
    expect(saved).toMatchObject({ farmerId, event: "PAYMENT_RECEIVED", channel: "WHATSAPP", status: "SENT" });
    const farmer = await tx.farmer.findUniqueOrThrow({ where: { id: farmerId } });
    expect(saved.phone).toBe(farmer.phone);
    expect(farmer.reliabilityScore).toBe(60);
    for (const text of [saved.textHi, saved.textEn]) {
      expect(text).toContain("Shivram Patel");
      expect(text).toContain("1300");
      expect(text).not.toMatch(/[{}]/);
    }
    await expect(messageService.create("nobody", "JOB_OTP", { otp: "1234" }, tx)).rejects.toMatchObject({ status: 404 });
    await expect(messageService.create(farmerId, "JOB_OTP", {}, tx)).rejects.toThrow("{otp}");
  }));

it("messageService works with only a phone, and links it when the farmer is known", () =>
  withFarmer(async (tx, farmerId) => {
    const unknown = await messageService.create({ phone: "0000000000" }, "MISSED_CALL_ACK", { token: 14 }, tx);
    expect(unknown).toMatchObject({ farmerId: null, phone: "0000000000", status: "SENT" });
    expect(unknown.textHi).toContain("14");

    const { phone } = await tx.farmer.findUniqueOrThrow({ where: { id: farmerId } });
    expect(await messageService.create({ phone }, "MISSED_CALL_ACK", { token: 15 }, tx)).toMatchObject({ farmerId, phone });
  }));

it("every template uses the same placeholders in Hindi and English", () => {
  const keys = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort();
  for (const event of Object.keys(templates) as MessageEvent[]) {
    expect(keys(templates[event].hi), event).toEqual(keys(templates[event].en));
  }
});

it("ledger balance follows charges and payments, and rejects overpaying", () =>
  withFarmer(async (tx, farmerId) => {
    await ledgerService.charge({ farmerId, amount: 2250, note: "Seed Drill 1, 2.5 acres" }, tx);
    await ledgerService.charge({ farmerId, amount: 300, kind: "LATE_FEE" }, tx);
    await tx.ledgerEntry.create({ data: { farmerId, kind: "DEPOSIT", amount: 1000 } });
    expect(await ledgerService.balance(farmerId, tx)).toBe(2550);

    const paid = await ledgerService.payment({ farmerId, amount: 550, method: "UPI" }, tx);
    expect(paid).toMatchObject({ balance: 2000, entry: { kind: "PAYMENT", amount: 550 } });

    await expect(ledgerService.payment({ farmerId, amount: 2001, method: "CASH" }, tx)).rejects.toMatchObject({ status: 409 });
    await expect(ledgerService.charge({ farmerId, amount: 10.5 }, tx)).rejects.toMatchObject({ status: 400 });
  }));

it("AFTER_MANDI moves the due date of open charges and leaves the balance alone", () =>
  withFarmer(async (tx, farmerId) => {
    const day = (d: number) => new Date(Date.UTC(2026, 2, d));
    await tx.ledgerEntry.create({ data: { farmerId, kind: "CHARGE", amount: 1000, createdAt: day(1) } });
    await tx.ledgerEntry.create({ data: { farmerId, kind: "CHARGE", amount: 4000, createdAt: day(2) } });
    await ledgerService.payment({ farmerId, amount: 1000, method: "CASH" }, tx);

    const result = await ledgerService.payment({ farmerId, amount: 0, method: "AFTER_MANDI", expectedMandiDate: day(30) }, tx);
    expect(result).toEqual({ entry: null, balance: 4000 });
    const charges = await tx.ledgerEntry.findMany({ where: { farmerId, kind: "CHARGE" }, orderBy: { createdAt: "asc" } });
    expect(charges.map((c) => c.dueDate)).toEqual([null, day(30)]);
  }));

it("toAcres converts bigha with the district's own size", () => {
  expect(toAcres(12, "BIGHA", 0.25).toFixed(2)).toBe("3.00");
  expect(toAcres(10, "BIGHA", "0.33").toFixed(2)).toBe("3.30");
  expect(toAcres(2.5, "ACRE", 0.25).toFixed(2)).toBe("2.50");
  expect(() => toAcres(0.01, "BIGHA", 0.25)).toThrow("too small");
});

it("getRate uses the group rate when there is one, else the rate card", () =>
  withFarmer(async (tx, farmerId) => {
    const key = { machineType: "SEED_DRILL", season: "KHARIF" } as const;
    await tx.rateCard.upsert({
      where: { machineType_season: key },
      create: { ...key, unit: "ACRE", rate: 900 },
      update: { unit: "ACRE", rate: 900 },
    });
    const group = await tx.farmerGroup.create({
      data: { name: "Test", leaderFarmerId: farmerId, rates: { create: { machineType: "SEED_DRILL", rate: 850 } } },
    });
    const other = await tx.farmerGroup.create({ data: { name: "No rates", leaderFarmerId: farmerId } });

    const standard = { rate: 900, unit: "ACRE", source: "STANDARD" };
    expect(await getRate("SEED_DRILL", "KHARIF", group.id, tx)).toEqual({ rate: 850, unit: "ACRE", source: "GROUP" });
    expect(await getRate("SEED_DRILL", "KHARIF", other.id, tx)).toEqual(standard);
    expect(await getRate("SEED_DRILL", "KHARIF", null, tx)).toEqual(standard);
  }));

it("season follows the crop, and the IST month for other crops", () => {
  expect(seasonFor("SOYBEAN", new Date("2026-12-19"))).toBe("KHARIF");
  expect(seasonFor("WHEAT", new Date("2026-07-01"))).toBe("RABI");
  expect(seasonFor("OTHER", new Date("2026-05-31T19:00:00Z"))).toBe("KHARIF"); // already 1 June in India
  expect(seasonFor("OTHER", new Date("2026-11-01T00:00:00Z"))).toBe("RABI");
});
