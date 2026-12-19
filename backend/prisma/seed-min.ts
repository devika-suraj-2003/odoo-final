// Small temporary data set so login and booking screens work before Devika's seed.ts is ready.
// Safe to run again: npm run seed:min
import type { Crop, MachineType, Role, Season, Unit } from "@prisma/client";
import bcrypt from "bcryptjs";
import { HttpError } from "../src/lib/errors";
import { prisma } from "../src/lib/prisma";
import { DAY, HOUR, istDay, monsoonStart } from "../src/lib/time";
import { createBooking } from "../src/services/bookingService";
import { toAcres } from "../src/services/units";

const USERS: { role: Role; name: string; phone: string; hourlyPay: number }[] = [
  { role: "OWNER", name: "Devika", phone: "9000000001", hourlyPay: 0 },
  { role: "MANAGER", name: "Athul", phone: "9000000002", hourlyPay: 0 },
  { role: "OPERATOR", name: "Gautham", phone: "9000000003", hourlyPay: 120 },
  { role: "MECHANIC", name: "Dhananjay", phone: "9000000004", hourlyPay: 0 },
  { role: "OPERATOR", name: "Raju Verma", phone: "9000000005", hourlyPay: 120 },
  { role: "OPERATOR", name: "Sanjay Malviya", phone: "9000000006", hourlyPay: 120 },
  { role: "OPERATOR", name: "Arjun Bhil", phone: "9000000007", hourlyPay: 120 },
  { role: "OPERATOR", name: "Mohan Yadav", phone: "9000000008", hourlyPay: 120 },
];

const DISTRICTS = { Indore: 0.25, Dewas: 0.33 };

const VILLAGES = [
  { name: "Sanwer", district: "Indore", lat: 22.97, lng: 75.83 },
  { name: "Depalpur", district: "Indore", lat: 22.85, lng: 75.54 },
  { name: "Sonkatch", district: "Dewas", lat: 22.97, lng: 76.35 },
];

// Approximate road distances.
const DISTANCES = [
  { a: "Sanwer", b: "Depalpur", km: 38.5, travelMinutes: 70 },
  { a: "Sanwer", b: "Sonkatch", km: 69, travelMinutes: 110 },
  { a: "Depalpur", b: "Sonkatch", km: 108, travelMinutes: 165 },
];

const FARMERS: { name: string; phone: string; village: string; field: string; bigha: number; crop: Crop }[] = [
  { name: "Shivram Patel", phone: "9893011122", village: "Sanwer", field: "Nadi wala khet", bigha: 12, crop: "SOYBEAN" },
  { name: "Geeta Bai Solanki", phone: "9893011124", village: "Depalpur", field: "Ghar ke paas", bigha: 8, crop: "WHEAT" },
  { name: "Rukmani Devi", phone: "9893011127", village: "Sonkatch", field: "Sadak wala khet", bigha: 10, crop: "SOYBEAN" },
];

const RATES: { machineType: MachineType; unit: Unit; rate: number }[] = [
  { machineType: "TRACTOR_ROTAVATOR", unit: "HOUR", rate: 1000 },
  { machineType: "SEED_DRILL", unit: "ACRE", rate: 900 },
  { machineType: "HARVESTER", unit: "ACRE", rate: 2000 },
  { machineType: "STRAW_REAPER", unit: "ACRE", rate: 900 },
];
const MACHINES: { type: MachineType; name: string; count: number; litres: number | null }[] = [
  { type: "TRACTOR_ROTAVATOR", name: "Tractor", count: 8, litres: 4.5 },
  { type: "SEED_DRILL", name: "Seed Drill", count: 5, litres: null },
  { type: "HARVESTER", name: "Harvester", count: 2, litres: 9 },
  { type: "STRAW_REAPER", name: "Straw Reaper", count: 2, litres: null },
];

/** Below the 100 mm that soybean sowing needs. */
const INDORE_RAIN_MM = 64;

const SEASONS: Season[] = ["KHARIF", "RABI"];

/** One rotavator job today for the demo operator. Running the seed again adds one only if none is open. */
async function demoJob() {
  const today = istDay();
  const operator = await prisma.user.findUniqueOrThrow({ where: { phone: "9000000003" } });
  const manager = await prisma.user.findUniqueOrThrow({ where: { phone: "9000000002" } });
  const open = await prisma.booking.findFirst({
    where: {
      operatorId: operator.id, status: { in: ["CONFIRMED", "IN_PROGRESS"] }, start: { gte: today.start, lt: today.end },
    },
  });
  if (open) return;

  const field = await prisma.field.findFirstOrThrow({ where: { farmer: { phone: "9893011124" } } });
  const book = (start: Date) =>
    createBooking(
      {
        lines: [{ farmerId: field.farmerId, fieldId: field.id, estQty: 2 }],
        machineType: "TRACTOR_ROTAVATOR", operatorId: operator.id, start,
      },
      manager.id,
    );
  try {
    await book(new Date(today.start.getTime() + 10 * HOUR));
  } catch (err) {
    const clash = err instanceof HttpError ? (err.details.clash as { nextFree: Date | null } | undefined) : undefined;
    if (!clash) throw err;
    if (clash.nextFree && clash.nextFree < today.end) await book(clash.nextFree);
    else console.log("No demo job added: the operator has no free time left today.");
  }
}

async function main() {
  const passwordHash = await bcrypt.hash("demo123", 10);
  for (const user of USERS) {
    const data = { ...user, passwordHash };
    await prisma.user.upsert({ where: { phone: user.phone }, create: data, update: data });
  }

  for (const [name, bighaToAcre] of Object.entries(DISTRICTS)) {
    await prisma.district.upsert({ where: { name }, create: { name, bighaToAcre }, update: { bighaToAcre } });
  }

  const villages = new Map<string, { id: string; districtId: string }>();
  for (const { district, ...data } of VILLAGES) {
    const { id: districtId } = await prisma.district.findUniqueOrThrow({ where: { name: district } });
    const found = await prisma.village.findFirst({ where: { name: data.name, districtId } });
    villages.set(data.name, found ?? (await prisma.village.create({ data: { ...data, districtId } })));
  }

  for (const { a, b, ...data } of DISTANCES) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const key = { fromVillageId: villages.get(from)!.id, toVillageId: villages.get(to)!.id };
      await prisma.villageDistance.upsert({
        where: { fromVillageId_toVillageId: key },
        create: { ...key, ...data },
        update: data,
      });
    }
  }

  for (const f of FARMERS) {
    const { id: villageId, districtId } = villages.get(f.village)!;
    const { id: farmerId } = await prisma.farmer.upsert({
      where: { phone: f.phone },
      create: { name: f.name, phone: f.phone, villageId },
      update: {},
    });
    if (await prisma.field.findFirst({ where: { farmerId, name: f.field } })) continue;
    const { bighaToAcre } = await prisma.district.findUniqueOrThrow({ where: { id: districtId } });
    await prisma.field.create({
      data: {
        farmerId, villageId, districtId, name: f.field, crop: f.crop,
        enteredValue: f.bigha, enteredUnit: "BIGHA", acres: toAcres(f.bigha, "BIGHA", bighaToAcre),
      },
    });
  }

  for (const { type, name, count, litres } of MACHINES) {
    for (let i = 1; i <= count; i++) {
      const machine = { type, name: `${name} ${i}` };
      if (await prisma.machine.findFirst({ where: machine })) continue;
      await prisma.machine.create({ data: { ...machine, serviceIntervalHours: 250, expectedLitresPerHour: litres } });
    }
  }

  const indore = await prisma.district.findUniqueOrThrow({ where: { name: "Indore" } });
  const since = monsoonStart();
  if (!(await prisma.rainReading.findFirst({ where: { districtId: indore.id, date: { gte: since } } }))) {
    const date = new Date(since.getTime() + 14 * DAY);
    await prisma.rainReading.create({ data: { districtId: indore.id, date, mm: INDORE_RAIN_MM } });
  }

  for (const season of SEASONS) {
    for (const { machineType, unit, rate } of RATES) {
      await prisma.rateCard.upsert({
        where: { machineType_season: { machineType, season } },
        create: { machineType, season, unit, rate },
        update: { unit, rate },
      });
    }
  }
  await demoJob();
  console.log("Minimal data is ready. Log in with any demo phone from API.md, password demo123.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
