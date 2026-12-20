import "dotenv/config";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { dateText, machineLabel, timeText } from "../src/messages/format";
import { templates } from "../src/messages/templates";
import { prisma as appPrisma } from "../src/lib/prisma";
import { giveSampleHistory } from "../src/services/sampleHistory";
import { PrismaClient, type Prisma, type AreaUnit, type Crop, type MachineType, type Role, type Season, type Unit } from "@prisma/client";

const prisma = new PrismaClient();

const seedId = (key: string) => `c${createHash("sha256").update(`dharti-seed:${key}`).digest("hex").slice(0, 24)}`;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

const districtSpecs = [
  { name: "Indore", bighaToAcre: 0.25, center: { lat: 22.7196, lng: 75.8577 } },
  { name: "Dewas", bighaToAcre: 0.33, center: { lat: 22.9676, lng: 76.0534 } },
];

const villageNames = {
  Indore: [
    "Sanwer", "Depalpur", "Betma", "Hatod", "Gautampura", "Mhow", "Rau", "Simrol", "Manglia", "Kshipra",
    "Pithampur", "Tillore Khurd", "Baroli", "Kudana", "Jamburdi Hapsi", "Umariya", "Bardari", "Palda", "Kanadia", "Limbodi",
  ],
  Dewas: [
    "Sonkatch", "Tonk Khurd", "Hatpipliya", "Bagli", "Kannod", "Kantaphod", "Satwas", "Pipliya", "Bherugarh", "Nipania",
    "Vijayganj Mandi", "Raghogarh", "Bhawarasa", "Dewas Rural", "Balkhad", "Kshipra Dewas", "Bhatkhedi", "Pipalrawan", "Patadi", "Nemawar",
  ],
} as const;

const villageSpecs = districtSpecs.flatMap((district) => {
  const names = villageNames[district.name as keyof typeof villageNames];
  return names.map((name, index) => {
    const row = Math.floor(index / 5) - 1.5;
    const column = (index % 5) - 2;
    return {
      id: seedId(`village:${district.name}:${name}`),
      name,
      districtName: district.name,
      lat: Number((district.center.lat + row * 0.055 + column * 0.009).toFixed(6)),
      lng: Number((district.center.lng + column * 0.07 - row * 0.012).toFixed(6)),
    };
  });
});

const machineTypes: MachineType[] = ["TRACTOR_ROTAVATOR", "SEED_DRILL", "HARVESTER", "STRAW_REAPER"];
const seasons: Season[] = ["KHARIF", "RABI"];
const rateByType: Record<MachineType, Record<Season, number>> = {
  TRACTOR_ROTAVATOR: { KHARIF: 1000, RABI: 1100 },
  TRACTOR: { KHARIF: 800, RABI: 900 },
  SEED_DRILL: { KHARIF: 900, RABI: 1000 },
  HARVESTER: { KHARIF: 2000, RABI: 2200 },
  STRAW_REAPER: { KHARIF: 900, RABI: 1000 },
};

const firstNames = [
  "Shivram", "Geeta", "Kailash", "Rukmani", "Lakhan", "Sita", "Mohan", "Kamla", "Babulal", "Sarla",
  "Ramesh", "Laxmi", "Gopal", "Sunita", "Nandlal",
];
const surnames = ["Patel", "Jat", "Solanki", "Gurjar", "Verma", "Chouhan", "Yadav", "Malviya", "Prajapati", "Meena"];

const userSpecs: { key: string; name: string; phone: string; role: Role; hourlyPay: number }[] = [
  { key: "owner", name: "Devika", phone: "9000000001", role: "OWNER", hourlyPay: 0 },
  { key: "manager", name: "Athul", phone: "9000000002", role: "MANAGER", hourlyPay: 0 },
  { key: "operator-demo", name: "Gautham", phone: "9000000003", role: "OPERATOR", hourlyPay: 150 },
  { key: "mechanic", name: "Dhananjay", phone: "9000000004", role: "MECHANIC", hourlyPay: 0 },
  ...["Suresh", "Raju", "Mahesh", "Bharat", "Mukesh", "Arjun", "Vijay", "Ramesh", "Kishan"].map((name, index) => ({
    key: `operator-${index + 2}`,
    name: `${name} Operator`,
    phone: `910000000${index + 1}`,
    role: "OPERATOR" as const,
    hourlyPay: 120 + (index % 3) * 10,
  })),
];

const machineSpecs: {
  key: string;
  name: string;
  type: MachineType;
  regNo: string | null;
  engineHours: number;
  serviceIntervalHours: number;
  lastServiceAtHours: number;
  expectedLitresPerHour: number | null;
  status: "AVAILABLE" | "SERVICE";
}[] = [
  ...Array.from({ length: 8 }, (_, index) => ({
    key: `tractor-${index + 1}`,
    name: `Tractor ${index + 1}`,
    type: "TRACTOR_ROTAVATOR" as const,
    regNo: `MP09-TR-${String(index + 1).padStart(4, "0")}`,
    engineHours: 420 + index * 35,
    serviceIntervalHours: 250,
    lastServiceAtHours: 300 + index * 30,
    expectedLitresPerHour: 5.2,
    status: "AVAILABLE" as const,
  })),
  ...Array.from({ length: 5 }, (_, index) => ({
    key: `seed-drill-${index + 1}`,
    name: `Seed Drill ${index + 1}`,
    type: "SEED_DRILL" as const,
    regNo: null,
    engineHours: 0,
    serviceIntervalHours: 500,
    lastServiceAtHours: 0,
    expectedLitresPerHour: null,
    status: "AVAILABLE" as const,
  })),
  {
    key: "harvester-1",
    name: "Combine Harvester 1",
    type: "HARVESTER",
    regNo: "MP09-HV-0001",
    engineHours: 880,
    serviceIntervalHours: 250,
    lastServiceAtHours: 550,
    expectedLitresPerHour: 12,
    status: "SERVICE",
  },
  {
    key: "harvester-2",
    name: "Combine Harvester 2",
    type: "HARVESTER",
    regNo: "MP09-HV-0002",
    engineHours: 760,
    serviceIntervalHours: 250,
    lastServiceAtHours: 650,
    expectedLitresPerHour: 12,
    status: "AVAILABLE",
  },
  ...Array.from({ length: 2 }, (_, index) => ({
    key: `straw-reaper-${index + 1}`,
    name: `Straw Reaper ${index + 1}`,
    type: "STRAW_REAPER" as const,
    regNo: null,
    engineHours: 0,
    serviceIntervalHours: 500,
    lastServiceAtHours: 0,
    expectedLitresPerHour: null,
    status: "AVAILABLE" as const,
  })),
];

const toolSpecs = [
  ...Array.from({ length: 18 }, (_, index) => ({ code: `SPR-${String(index + 1).padStart(2, "0")}`, type: "SPRAYER" as const })),
  ...Array.from({ length: 12 }, (_, index) => ({ code: `PMP-${String(index + 1).padStart(2, "0")}`, type: "PUMP" as const })),
];

const photo = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";

async function main() {
  const districtIds = new Map<string, string>();
  for (const district of districtSpecs) {
    const row = await prisma.district.upsert({
      where: { name: district.name },
      create: { id: seedId(`district:${district.name}`), name: district.name, bighaToAcre: district.bighaToAcre },
      update: {},
    });
    districtIds.set(district.name, row.id);
  }

  const villagesToCreate = villageSpecs.map((village) => ({
    id: village.id,
    name: village.name,
    districtId: districtIds.get(village.districtName)!,
    lat: village.lat,
    lng: village.lng,
  }));
  await prisma.village.createMany({ data: villagesToCreate, skipDuplicates: true });
  const villages = await prisma.village.findMany({ where: { id: { in: villageSpecs.map((v) => v.id) } } });
  const villageById = new Map(villages.map((village) => [village.id, village]));

  const distanceRows = [];
  for (const from of villageSpecs) {
    for (const to of villageSpecs) {
      if (from.id === to.id) continue;
      const lat1 = (from.lat * Math.PI) / 180;
      const lat2 = (to.lat * Math.PI) / 180;
      const dLat = lat2 - lat1;
      const dLng = ((to.lng - from.lng) * Math.PI) / 180;
      const haversine = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
      const roadKm = 2 * 6371 * Math.asin(Math.sqrt(haversine)) * 1.25;
      distanceRows.push({
        fromVillageId: from.id,
        toVillageId: to.id,
        km: Number(roadKm.toFixed(1)),
        travelMinutes: Math.max(5, Math.round((roadKm / 30) * 60)),
      });
    }
  }
  await prisma.villageDistance.createMany({ data: distanceRows, skipDuplicates: true });

  const passwordHash = await bcrypt.hash("demo123", 10);
  const users = [];
  for (const user of userSpecs) {
    users.push(await prisma.user.upsert({
      where: { phone: user.phone },
      create: {
        id: seedId(`user:${user.key}`),
        name: user.name,
        phone: user.phone,
        passwordHash,
        role: user.role,
        hourlyPay: user.hourlyPay,
      },
      update: {
        name: user.name,
        passwordHash,
        role: user.role,
        hourlyPay: user.hourlyPay,
      },
    }));
  }
  const ownerId = users.find((user) => user.role === "OWNER")!.id;
  const operators = users.filter((user) => user.role === "OPERATOR");

  const farmerSpecs = Array.from({ length: 150 }, (_, index) => {
    const village = villageSpecs[index % villageSpecs.length];
    return {
      id: seedId(`farmer:${index + 1}`),
      name: `${firstNames[index % firstNames.length]} ${surnames[Math.floor(index / firstNames.length)]}`,
      phone: String(9700000000 + index),
      villageId: village.id,
      language: index % 5 === 0 ? "en" as const : "hi" as const,
      reliabilityScore: 60,
      createdAt: daysAgo(180 - index),
    };
  });
  await prisma.farmer.createMany({ data: farmerSpecs, skipDuplicates: true });
  const persistedFarmers = await prisma.farmer.findMany({ where: { phone: { in: farmerSpecs.map((farmer) => farmer.phone) } } });
  const farmerByPhone = new Map(persistedFarmers.map((farmer) => [farmer.phone, farmer]));
  // Every demo farmer can log in to the farmer app with password demo123.
  await prisma.farmerLogin.createMany({
    data: persistedFarmers.map((farmer) => ({ farmerId: farmer.id, passwordHash })),
    skipDuplicates: true,
  });

  const fieldSpecs = farmerSpecs.map((spec, index) => {
    const village = villageById.get(spec.villageId)!;
    const districtName = villageSpecs.find((item) => item.id === village.id)!.districtName;
    const bighaToAcre = districtSpecs.find((district) => district.name === districtName)!.bighaToAcre;
    const enteredUnit: AreaUnit = index % 2 === 0 ? "BIGHA" : "ACRE";
    const enteredValue = enteredUnit === "BIGHA" ? 2 + (index % 8) * 0.5 : 1.5 + (index % 9) * 0.5;
    const acres = enteredUnit === "BIGHA" ? enteredValue * bighaToAcre : enteredValue;
    const crop: Crop = index % 3 === 0 ? "SOYBEAN" : index % 3 === 1 ? "WHEAT" : "OTHER";
    return {
      id: seedId(`field:${spec.phone}`),
      farmerId: farmerByPhone.get(spec.phone)!.id,
      name: `Demo Field ${String(index + 1).padStart(3, "0")}`,
      villageId: village.id,
      districtId: village.districtId,
      acres: Number(acres.toFixed(2)),
      enteredValue: Number(enteredValue.toFixed(2)),
      enteredUnit,
      crop,
      createdAt: daysAgo(150 - index),
    };
  });
  await prisma.field.createMany({ data: fieldSpecs, skipDuplicates: true });

  const groupSpecs = [
    { key: "sanwer", name: "Sanwer Growers", leaderIndex: 0 },
    { key: "hatod", name: "Hatod Farmers", leaderIndex: 10 },
    { key: "dewas", name: "Dewas Growers", leaderIndex: 20 },
    { key: "sonkatch", name: "Sonkatch Farmers", leaderIndex: 30 },
  ].map((group) => ({
    ...group,
    id: seedId(`group:${group.key}`),
    leaderFarmerId: farmerByPhone.get(farmerSpecs[group.leaderIndex].phone)!.id,
  }));
  await prisma.farmerGroup.createMany({
    data: groupSpecs.map(({ id, name, leaderFarmerId }) => ({ id, name, leaderFarmerId })),
    skipDuplicates: true,
  });
  for (let groupIndex = 0; groupIndex < groupSpecs.length; groupIndex++) {
    const group = groupSpecs[groupIndex];
    const memberIds = farmerSpecs
      .slice(groupIndex * 10, groupIndex * 10 + 10)
      .map((farmer) => farmerByPhone.get(farmer.phone)!.id);
    await prisma.farmer.updateMany({
      where: { id: { in: memberIds }, groupId: null },
      data: { groupId: group.id },
    });
  }
  await prisma.groupRate.createMany({
    data: groupSpecs.flatMap((group) => machineTypes.map((machineType) => ({
      groupId: group.id,
      machineType,
      rate: rateByType[machineType].KHARIF - 50,
    }))),
    skipDuplicates: true,
  });

  for (const machineType of [...machineTypes, "TRACTOR" as const]) {
    for (const season of seasons) {
      const unit: Unit = machineType === "TRACTOR_ROTAVATOR" || machineType === "TRACTOR" ? "HOUR" : "ACRE";
      await prisma.rateCard.upsert({
        where: { machineType_season: { machineType, season } },
        create: { id: seedId(`rate:${machineType}:${season}`), machineType, season, unit, rate: rateByType[machineType][season] },
        update: {},
      });
    }
  }

  const machineRows = machineSpecs.map((machine) => ({
    id: seedId(`machine:${machine.key}`),
    name: machine.name,
    type: machine.type,
    regNo: machine.regNo,
    engineHours: machine.engineHours,
    serviceIntervalHours: machine.serviceIntervalHours,
    lastServiceAtHours: machine.lastServiceAtHours,
    expectedLitresPerHour: machine.expectedLitresPerHour,
    status: machine.status,
  }));
  await prisma.machine.createMany({ data: machineRows, skipDuplicates: true });
  const machines = await prisma.machine.findMany({ where: { id: { in: machineRows.map((machine) => machine.id) } } });
  const machinesByType = new Map<MachineType, typeof machines>();
  for (const type of machineTypes) machinesByType.set(type, machines.filter((machine) => machine.type === type));

  const tools = [];
  for (const tool of toolSpecs) {
    tools.push(await prisma.tool.upsert({
      where: { code: tool.code },
      create: { id: seedId(`tool:${tool.code}`), code: tool.code, type: tool.type, status: "IN_STORE" },
      update: {},
    }));
  }

  const sparePartSpecs = [
    { key: "engine-oil", name: "Engine oil 15W-40", machineType: null, stock: 12, minStock: 4 },
    { key: "oil-filter", name: "Oil filter", machineType: "TRACTOR_ROTAVATOR" as const, stock: 8, minStock: 3 },
    { key: "air-filter", name: "Air filter", machineType: "HARVESTER" as const, stock: 3, minStock: 2 },
    { key: "rotavator-blade", name: "Rotavator blade", machineType: "TRACTOR_ROTAVATOR" as const, stock: 16, minStock: 6 },
    { key: "spare-belt", name: "Combine harvester drive belt", machineType: "HARVESTER" as const, stock: 0, minStock: 1 },
  ];
  await prisma.sparePart.createMany({
    data: sparePartSpecs.map(({ key, ...part }) => ({ id: seedId(`part:${key}`), ...part })),
    skipDuplicates: true,
  });
  const spareParts = await prisma.sparePart.findMany({ where: { id: { in: sparePartSpecs.map((part) => seedId(`part:${part.key}`)) } } });

  const serviceSpecs = machineSpecs
    .filter((machine) => machine.type === "TRACTOR_ROTAVATOR" && Number(machine.key.split("-")[1]) <= 3 || machine.type === "HARVESTER")
    .map((machine) => ({
      id: seedId(`service:${machine.key}`),
      machineId: seedId(`machine:${machine.key}`),
      atHours: machine.lastServiceAtHours,
      date: machine.key === "harvester-1" ? new Date("2026-03-15T00:00:00.000Z") : daysAgo(60),
      notes: machine.key === "harvester-1" ? "Last recorded service; service interval exceeded by 80 hours." : "Routine seasonal maintenance.",
    }));
  await prisma.serviceRecord.createMany({ data: serviceSpecs, skipDuplicates: true });
  const belt = spareParts.find((part) => part.id === seedId("part:spare-belt"))!;
  const oilFilter = spareParts.find((part) => part.id === seedId("part:oil-filter"))!;
  await prisma.partUsage.createMany({
    data: serviceSpecs.slice(0, 3).map((service, index) => ({
      id: seedId(`part-usage:${service.id}`),
      serviceRecordId: service.id,
      partId: index === 0 ? oilFilter.id : belt.id,
      qty: 1,
    })),
    skipDuplicates: true,
  });

  const bookingRows: {
    id: string;
    token: number;
    season: Season;
    farmerId: string;
    fieldId: string;
    crop: Crop;
    machineType: MachineType;
    machineId: string;
    tractorId: string | null;
    operatorId: string;
    start: Date;
    end: Date;
    unit: Unit;
    rate: number;
    qty: number;
    name: string;
  }[] = [];

  for (const machineType of machineTypes) {
    for (const season of seasons) {
      const eligibleFields = fieldSpecs.filter((field) => season === "KHARIF"
        ? field.crop === "SOYBEAN"
        : field.crop === "WHEAT" || field.crop === "OTHER");
      for (let token = 1; token <= 2; token++) {
        const field = eligibleFields[(machineTypes.indexOf(machineType) * 3 + token - 1) % eligibleFields.length];
        const typedMachines = machinesByType.get(machineType)!;
        const machine = typedMachines[(token - 1 + machineTypes.indexOf(machineType)) % typedMachines.length];
        const tractor = machineType === "SEED_DRILL" || machineType === "STRAW_REAPER"
          ? machinesByType.get("TRACTOR_ROTAVATOR")![(token + machineTypes.indexOf(machineType)) % 8]
          : null;
        const date = season === "KHARIF"
          ? new Date(Date.UTC(2026, 6, 10 + machineTypes.indexOf(machineType) * 3 + token, 1, 0))
          // Rabi jobs fall in the current season, 2 to 29 days ago, so the owner dashboard and khata ages look real.
          : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - (32 - machineTypes.indexOf(machineType) * 8 - token * 3), 1, 0));
        const qty = machineType === "TRACTOR_ROTAVATOR" ? 2.5 : field.acres;
        const durationHours = machineType === "TRACTOR_ROTAVATOR" ? qty : Math.max(1, qty * 0.75);
        const end = new Date(date.getTime() + durationHours * 3_600_000);
        bookingRows.push({
          id: seedId(`booking:${machineType}:${season}:${token}`),
          token,
          season,
          farmerId: field.farmerId,
          fieldId: field.id,
          crop: field.crop,
          machineType,
          machineId: machine.id,
          tractorId: tractor?.id ?? null,
          operatorId: operators[(bookingRows.length) % operators.length].id,
          start: date,
          end,
          unit: machineType === "TRACTOR_ROTAVATOR" ? "HOUR" : "ACRE",
          rate: rateByType[machineType][season],
          qty,
          name: machine.name,
        });
      }
    }
  }

  // A busy last week, so "Machine use" and the revenue chart show a working fleet.
  // Tractors do rotavator work in the morning and pull a seed drill or straw reaper in the afternoon.
  const BUSY_TOKEN = 100;
  const busyIst = new Date(Date.now() + 330 * 60_000);
  const istAt = (daysBack: number, hour: number, minute = 0) =>
    new Date(Date.UTC(busyIst.getUTCFullYear(), busyIst.getUTCMonth(), busyIst.getUTCDate() - daysBack, hour, minute) - 330 * 60_000);
  const rabiFields = fieldSpecs.filter((field) => field.crop === "WHEAT" || field.crop === "OTHER");
  const workingTractors = machinesByType.get("TRACTOR_ROTAVATOR")!.filter((m) => m.name !== "Tractor 8");
  const busyTokens = new Map<MachineType, number>();
  const addBusy = (machineType: MachineType, machine: (typeof machines)[number], tractorId: string | null, daysBack: number, from: [number, number], qty: number) => {
    const token = BUSY_TOKEN + (busyTokens.get(machineType) ?? 0);
    busyTokens.set(machineType, token - BUSY_TOKEN + 1);
    const field = rabiFields[(bookingRows.length * 7) % rabiFields.length];
    const start = istAt(daysBack, ...from);
    const hours = machineType === "TRACTOR_ROTAVATOR" ? qty : qty * 0.75;
    bookingRows.push({
      id: seedId(`booking:${machineType}:RABI:busy:${token}`),
      token,
      season: "RABI",
      farmerId: field.farmerId,
      fieldId: field.id,
      crop: field.crop,
      machineType,
      machineId: machine.id,
      tractorId,
      operatorId: operators[bookingRows.length % operators.length].id,
      start,
      end: new Date(start.getTime() + hours * 3_600_000),
      unit: machineType === "TRACTOR_ROTAVATOR" ? "HOUR" : "ACRE",
      rate: rateByType[machineType].RABI,
      qty,
      name: machine.name,
    });
  };
  for (let daysBack = 6; daysBack >= 1; daysBack--) {
    workingTractors.forEach((tractor, i) => {
      if ((i + daysBack) % 4 !== 0) addBusy("TRACTOR_ROTAVATOR", tractor, null, daysBack, [6, 30], 5);
    });
    machinesByType.get("SEED_DRILL")!.forEach((drill, i) => {
      if ((i + daysBack) % 3 !== 0) addBusy("SEED_DRILL", drill, workingTractors[i % workingTractors.length].id, daysBack, [12, 30], 6);
    });
    machinesByType.get("STRAW_REAPER")!.forEach((reaper, i) => {
      if ((i + daysBack) % 2 === 0) addBusy("STRAW_REAPER", reaper, workingTractors[(5 + i) % workingTractors.length].id, daysBack, [12, 30], 6);
    });
    machinesByType.get("HARVESTER")!.filter((m) => m.status === "AVAILABLE").forEach((harvester) => {
      if (daysBack % 3 !== 0) addBusy("HARVESTER", harvester, null, daysBack, [7, 0], 10);
    });
  }

  const completedJobs = [];
  for (const booking of bookingRows) {
    const savedBooking = await prisma.booking.upsert({
      where: { machineType_season_token: { machineType: booking.machineType, season: booking.season, token: booking.token } },
      create: {
        id: booking.id,
        token: booking.token,
        season: booking.season,
        farmerId: booking.farmerId,
        fieldId: booking.fieldId,
        crop: booking.crop,
        machineType: booking.machineType,
        machineId: booking.machineId,
        tractorId: booking.tractorId,
        operatorId: booking.operatorId,
        start: booking.start,
        end: booking.end,
        travelMinutesBefore: 20,
        unit: booking.unit,
        rate: booking.rate,
        estQty: booking.qty,
        status: "DONE",
        createdBy: ownerId,
        createdAt: new Date(booking.start.getTime() - 3 * 86_400_000),
      },
      update: { start: booking.start, end: booking.end, createdAt: new Date(booking.start.getTime() - 3 * 86_400_000) },
    });
    if (savedBooking.id !== booking.id) continue;

    const field = fieldSpecs.find((item) => item.id === booking.fieldId)!;
    const startMeter = 300 + bookingRows.indexOf(booking) * 8;
    const job = await prisma.job.upsert({
      where: { bookingId: savedBooking.id },
      create: {
        id: seedId(`job:${booking.id}`),
        bookingId: savedBooking.id,
        startMeter,
        endMeter: startMeter + (booking.unit === "HOUR" ? booking.qty : Math.max(1, booking.qty * 0.75)),
        startedAt: booking.start,
        endedAt: booking.end,
        acresDone: field.acres,
        photoUrl: null,
        confirmMethod: "ON_SCREEN",
        confirmedByName: farmerSpecs.find((farmer) => farmerByPhone.get(farmer.phone)?.id === booking.farmerId)?.name,
        confirmedAt: booking.end,
      },
      update: { startedAt: booking.start, endedAt: booking.end, confirmedAt: booking.end },
    });
    completedJobs.push({ booking, job });
  }

  await prisma.dieselLog.createMany({
    data: completedJobs.map(({ booking, job }) => {
      const fuelMachine = booking.tractorId
        ? machines.find((machine) => machine.id === booking.tractorId)!
        : machines.find((machine) => machine.id === booking.machineId)!;
      const hours = booking.unit === "HOUR" ? booking.qty : Math.max(1, booking.qty * 0.75);
      const litres = Number((hours * Number(fuelMachine.expectedLitresPerHour ?? 5)).toFixed(2));
      return {
        id: seedId(`diesel:${job.id}`),
        machineId: fuelMachine.id,
        jobId: job.id,
        litres,
        amount: Math.round(litres * 100),
        photoUrl: null,
        at: new Date(booking.end.getTime() - 30 * 60_000),
      };
    }),
    skipDuplicates: true,
  });

  const ledgerRows: {
    id: string;
    farmerId: string;
    kind: "CHARGE" | "PAYMENT" | "DEPOSIT" | "REFUND" | "DAMAGE" | "LATE_FEE";
    amount: number;
    method?: "CASH" | "UPI" | "AFTER_MANDI";
    refType?: string;
    refId?: string;
    dueDate?: Date;
    note: string;
    createdAt?: Date;
  }[] = completedJobs.map(({ booking, job }) => ({
    id: seedId(`ledger:job-charge:${job.id}`),
    farmerId: booking.farmerId,
    kind: "CHARGE",
    amount: Math.round(booking.rate * booking.qty),
    refType: "Job",
    refId: job.id,
    dueDate: new Date(booking.end.getTime() + 30 * 86_400_000),
    note: `${booking.name}, completed demo job`,
    createdAt: booking.end,
  }));
  const paymentBooking = completedJobs[0]?.booking;
  const paymentJob = completedJobs[0]?.job;
  if (paymentBooking && paymentJob) {
    ledgerRows.push({
      id: seedId(`ledger:job-payment:${paymentJob.id}`),
      farmerId: paymentBooking.farmerId,
      kind: "PAYMENT",
      amount: Math.max(1, Math.floor((paymentBooking.rate * paymentBooking.qty) / 2)),
      method: "UPI",
      refType: "Job",
      refId: paymentJob.id,
      note: "Part payment; balance remains due.",
      createdAt: new Date(paymentBooking.end.getTime() + 3 * 86_400_000),
    });
  }
  // One cash payment in full, and one farmer who promised to pay after the mandi sale.
  const cashJob = completedJobs[2];
  if (cashJob) {
    ledgerRows.push({
      id: seedId(`ledger:job-cash:${cashJob.job.id}`),
      farmerId: cashJob.booking.farmerId,
      kind: "PAYMENT",
      amount: Math.round(cashJob.booking.rate * cashJob.booking.qty),
      method: "CASH",
      refType: "Job",
      refId: cashJob.job.id,
      note: "Paid in cash at the office",
      createdAt: new Date(cashJob.booking.end.getTime() + 86_400_000),
    });
  }
  const mandiJob = completedJobs[3];
  const mandiDate = new Date(Date.now() + 20 * 86_400_000);
  if (mandiJob) {
    const charge = ledgerRows.find((row) => row.id === seedId(`ledger:job-charge:${mandiJob.job.id}`));
    if (charge) Object.assign(charge, { method: "AFTER_MANDI" as const, dueDate: mandiDate });
  }

  // Most of last week's farmers paid on the day, in cash or UPI; the rest owe.
  completedJobs
    .filter(({ booking }) => booking.token >= BUSY_TOKEN)
    .forEach(({ booking, job }, index) => {
      if (index % 10 >= 7) return;
      ledgerRows.push({
        id: seedId(`ledger:job-payment:${job.id}`),
        farmerId: booking.farmerId,
        kind: "PAYMENT",
        amount: Math.round(booking.rate * booking.qty),
        method: index % 2 ? "CASH" : "UPI",
        refType: "Job",
        refId: job.id,
        note: index % 2 ? "Paid in cash after the job" : "Paid by UPI after the job",
        createdAt: new Date(booking.end.getTime() + 2 * 3_600_000),
      });
    });

  const rentalSpecs = tools.slice(0, 4).map((tool, index) => {
    const farmer = persistedFarmers[(index + 40) % persistedFarmers.length];
    const outAt = daysAgo(45 + index * 5);
    const dueAt = new Date(outAt.getTime() + 7 * 86_400_000);
    const inAt = new Date(dueAt.getTime() + (index === 0 ? 2 : 0) * 86_400_000);
    const damage = index === 0 ? 200 : 0;
    const lateDays = index === 0 ? 2 : 0;
    const rent = 7 * 300;
    const lateFee = lateDays * 300;
    const refund = 1000 - damage;
    const id = seedId(`rental:${tool.code}`);
    return { id, toolId: tool.id, farmerId: farmer.id, days: 7, outAt, dueAt, inAt, damage, lateDays, rent, lateFee, refund, outCondition: "Good", inCondition: damage ? "Damaged: cracked nozzle" : "Good" };
  });
  await prisma.toolRental.createMany({
    data: rentalSpecs.map((rental) => ({
      ...rental,
      outPhoto: photo,
      inPhoto: photo,
      deposit: 1000,
    })),
    skipDuplicates: true,
  });
  for (const rental of rentalSpecs) {
    ledgerRows.push(
      { id: seedId(`ledger:rental-deposit:${rental.id}`), farmerId: rental.farmerId, kind: "DEPOSIT", amount: 1000, refType: "ToolRental", refId: rental.id, note: "Tool rental deposit", createdAt: rental.outAt },
      { id: seedId(`ledger:rental-charge:${rental.id}`), farmerId: rental.farmerId, kind: "CHARGE", amount: rental.rent, refType: "ToolRental", refId: rental.id, note: "Seven days tool rent", createdAt: rental.outAt },
      { id: seedId(`ledger:rental-refund:${rental.id}`), farmerId: rental.farmerId, kind: "REFUND", amount: rental.refund, refType: "ToolRental", refId: rental.id, note: "Deposit refunded", createdAt: rental.inAt },
    );
    if (rental.lateFee > 0) {
      ledgerRows.push({ id: seedId(`ledger:rental-late:${rental.id}`), farmerId: rental.farmerId, kind: "LATE_FEE", amount: rental.lateFee, refType: "ToolRental", refId: rental.id, note: "Late return fee", createdAt: rental.inAt });
    }
    if (rental.damage > 0) {
      ledgerRows.push({ id: seedId(`ledger:rental-damage:${rental.id}`), farmerId: rental.farmerId, kind: "DAMAGE", amount: rental.damage, refType: "ToolRental", refId: rental.id, note: "Damage withheld from deposit", createdAt: rental.inAt });
    }
  }
  await prisma.ledgerEntry.createMany({ data: ledgerRows, skipDuplicates: true });
  // Re-runs move old rows to their real dates too (createMany skips rows that already exist).
  for (const row of ledgerRows) {
    await prisma.ledgerEntry.updateMany({ where: { id: row.id }, data: { createdAt: row.createdAt, dueDate: row.dueDate ?? null, method: row.method ?? null } });
  }
  for (const { booking, job } of completedJobs) {
    await prisma.dieselLog.updateMany({ where: { id: seedId(`diesel:${job.id}`) }, data: { at: new Date(booking.end.getTime() - 30 * 60_000) } });
  }

  await prisma.rainReading.createMany({
    data: [
      { id: seedId("rain:indore:2026-06-08"), districtId: districtIds.get("Indore")!, date: new Date("2026-06-08T06:00:00.000Z"), mm: 18 },
      { id: seedId("rain:indore:2026-06-21"), districtId: districtIds.get("Indore")!, date: new Date("2026-06-21T06:00:00.000Z"), mm: 21 },
      { id: seedId("rain:indore:2026-07-04"), districtId: districtIds.get("Indore")!, date: new Date("2026-07-04T06:00:00.000Z"), mm: 25 },
      { id: seedId("rain:dewas:2026-06-15"), districtId: districtIds.get("Dewas")!, date: new Date("2026-06-15T06:00:00.000Z"), mm: 28 },
      { id: seedId("rain:dewas:2026-07-02"), districtId: districtIds.get("Dewas")!, date: new Date("2026-07-02T06:00:00.000Z"), mm: 17 },
    ],
    skipDuplicates: true,
  });

  await prisma.request.createMany({
    data: [0, 1, 2].map((index) => {
      const farmer = persistedFarmers[index + 60];
      return {
        id: seedId(`request:lost-demand:${index + 1}`),
        source: index === 0 ? "MISSED_CALL" : "CALL",
        phone: farmer.phone,
        farmerId: farmer.id,
        token: null,
        note: "Requested equipment during a fully booked period.",
        status: "CLOSED",
        closedReason: "No machine available on the requested date",
        lostDemand: true,
        machineType: machineTypes[index],
        createdAt: daysAgo(22 + index),
      };
    }),
    skipDuplicates: true,
  });
  // Seed drills were fully booked last week, so a few more farmers were turned away.
  await prisma.request.createMany({
    data: [0, 1, 2, 3, 4].map((index) => {
      const farmer = persistedFarmers[index + 63];
      return {
        id: seedId(`request:lost-demand:busy:${index + 1}`),
        source: index % 2 ? "CALL" : "MISSED_CALL",
        phone: farmer.phone,
        farmerId: farmer.id,
        token: null,
        note: "Wanted a seed drill for wheat sowing; all drills were booked.",
        status: "CLOSED",
        closedReason: "No machine available on the requested date",
        lostDemand: true,
        machineType: "SEED_DRILL",
        createdAt: daysAgo(1 + index),
      };
    }),
    skipDuplicates: true,
  });

  // Waiting requests from neighbouring villages, so the village map has hot spots
  // and the group trip planner can put nearby farmers on one machine run.
  const WAITING_TOKEN = 200;
  const waitingSpecs: { type: MachineType; villages: [string, number][] }[] = [
    { type: "SEED_DRILL", villages: [["Sanwer", 2], ["Depalpur", 1], ["Mhow", 1], ["Nemawar", 1]] },
    { type: "TRACTOR_ROTAVATOR", villages: [["Tonk Khurd", 2], ["Sonkatch", 1], ["Hatpipliya", 1], ["Rau", 1]] },
    { type: "HARVESTER", villages: [["Palda", 2], ["Kanadia", 1], ["Bagli", 1]] },
    { type: "STRAW_REAPER", villages: [["Simrol", 1], ["Manglia", 1]] },
  ];
  for (const { type, villages } of waitingSpecs) {
    let token = WAITING_TOKEN;
    for (const [villageName, farmers] of villages) {
      const villageId = villageSpecs.find((v) => v.name === villageName)!.id;
      for (const field of fieldSpecs.filter((f) => f.villageId === villageId).slice(0, farmers)) {
        token += 1;
        const hourly = type === "TRACTOR_ROTAVATOR";
        await prisma.booking.upsert({
          where: { machineType_season_token: { machineType: type, season: "RABI", token } },
          create: {
            id: seedId(`booking:${type}:RABI:waiting:${token}`),
            token,
            season: "RABI",
            farmerId: field.farmerId,
            fieldId: field.id,
            crop: field.crop,
            machineType: type,
            unit: hourly ? "HOUR" : "ACRE",
            rate: rateByType[type].RABI,
            estQty: hourly ? 3 : field.acres,
            status: "REQUESTED",
            createdBy: ownerId,
            createdAt: daysAgo(token % 3),
          },
          update: {},
        });
      }
    }
  }

  const messageFarmer = persistedFarmers[0];
  await prisma.message.createMany({
    data: [{
      id: seedId("message:demo-booking"),
      farmerId: messageFarmer.id,
      phone: messageFarmer.phone,
      event: "BOOKING_CONFIRMED",
      textHi: `राम राम ${messageFarmer.name} जी, आपका ट्रैक्टर-रोटावेटर 10 जुलाई को सुबह 6 बजे आएगा। टोकन #1। - धरती`,
      textEn: `Ram Ram ${messageFarmer.name} ji, your tractor rotavator will arrive on 10 July at 6 AM. Token #1. - Dharti`,
      channel: "WHATSAPP",
      status: "SENT",
    }],
    skipDuplicates: true,
  });


  // ---------- Owner money: purchase prices, loan EMIs, subsidy ----------

  const purchasePrices: Record<MachineType, number> = { TRACTOR_ROTAVATOR: 850000, TRACTOR: 850000, SEED_DRILL: 95000, HARVESTER: 2400000, STRAW_REAPER: 300000 };
  for (const type of machineTypes) {
    await prisma.machine.updateMany({ where: { id: { in: machineRows.map((m) => m.id) }, type }, data: { purchasePrice: purchasePrices[type] } });
  }

  const monthStart = (offset: number) => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 5, 4, 30));
  };
  const loanSpecs = [
    { machineKey: "tractor-7", lender: "Mahindra Finance", principal: 1300000, emi: 31500, months: 48, paid: 9 },
    { machineKey: "harvester-2", lender: "SBI Agri Term Loan", principal: 2400000, emi: 52000, months: 60, paid: 22 },
  ];
  const emiRows = loanSpecs.flatMap((loan) => Array.from({ length: loan.months }, (_, index) => {
    // Paid months are in the past; the first unpaid one is due this month, so the owner sees it on the dashboard.
    const dueDate = monthStart(index - loan.paid);
    return {
      id: seedId(`emi:${loan.machineKey}:${index + 1}`),
      machineId: seedId(`machine:${loan.machineKey}`),
      lender: loan.lender,
      principal: loan.principal,
      dueDate,
      amount: loan.emi,
      paidAt: index < loan.paid ? new Date(dueDate.getTime() - 86_400_000) : null,
    };
  }));
  await prisma.emi.createMany({ data: emiRows, skipDuplicates: true });

  await prisma.subsidyClaim.createMany({
    data: [
      { id: seedId("subsidy:harvester-2"), machineId: seedId("machine:harvester-2"), scheme: "SMAM", amount: Math.round(purchasePrices.HARVESTER * 0.4), status: "APPROVED", appliedAt: daysAgo(120), approvedAt: daysAgo(30) },
      { id: seedId("subsidy:tractor-7"), machineId: seedId("machine:tractor-7"), scheme: "MP e-Krishi Yantra Anudan", amount: Math.round(purchasePrices.TRACTOR_ROTAVATOR * 0.4), status: "APPLIED", appliedAt: daysAgo(14) },
    ],
    skipDuplicates: true,
  });

  // ---------- Reminders: one per farmer who owes, from the oldest open charge ----------

  const owedRows = await prisma.ledgerEntry.findMany({ where: { kind: { in: ["CHARGE", "LATE_FEE", "PAYMENT"] } } });
  const owed = new Map<string, { balance: number; oldestDue: Date | null }>();
  for (const row of owedRows) {
    const item = owed.get(row.farmerId) ?? { balance: 0, oldestDue: null };
    item.balance += row.kind === "PAYMENT" ? -row.amount : row.amount;
    if (row.kind !== "PAYMENT" && row.dueDate && (!item.oldestDue || row.dueDate < item.oldestDue)) item.oldestDue = row.dueDate;
    owed.set(row.farmerId, item);
  }
  await prisma.reminder.deleteMany({ where: { id: { in: [...owed.keys()].map((farmerId) => seedId(`reminder:${farmerId}`)) } } });
  const withReminder = new Set((await prisma.reminder.findMany({ select: { farmerId: true } })).map((r) => r.farmerId));
  await prisma.reminder.createMany({
    data: [...owed.entries()]
      .filter(([farmerId, item]) => item.balance > 0 && !withReminder.has(farmerId))
      .map(([farmerId, item]) => ({ id: seedId(`reminder:${farmerId}`), farmerId, nextDate: item.oldestDue ?? daysAgo(1), count: 0 })),
    skipDuplicates: true,
  });

  // ---------- Operators: one on leave this week, last week's pay ----------

  const today = new Date();
  await prisma.operatorLeave.createMany({
    data: [{ id: seedId("leave:operator-2"), operatorId: operators[1].id, from: new Date(today.getTime() + 86_400_000), to: new Date(today.getTime() + 3 * 86_400_000), reason: "Family wedding" }],
    skipDuplicates: true,
  });
  // Weeks run Monday to Sunday in IST (UTC+5:30), like the payroll screen.
  const IST = 330 * 60_000;
  const ist = new Date(today.getTime() + IST);
  const thisMonday = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - ((ist.getUTCDay() + 6) % 7)) - IST;
  const lastMonday = new Date(thisMonday - 7 * 86_400_000);
  const lastSunday = new Date(thisMonday - 1);
  await prisma.operatorPayment.createMany({
    data: operators.slice(0, 4).map((operator, index) => {
      const hours = 38 + index * 4;
      return { id: seedId(`pay:${operator.id}:last-week`), operatorId: operator.id, periodFrom: lastMonday, periodTo: lastSunday, hours, amount: hours * operator.hourlyPay, paidAt: new Date(lastSunday.getTime() + 86_400_000) };
    }),
    skipDuplicates: true,
  });

  // ---------- Mechanic: one fixed breakdown in March, one open now ----------

  const beltId = seedId("part:spare-belt");
  await prisma.breakdown.createMany({
    data: [
      { id: seedId("breakdown:harvester-1:march"), machineId: seedId("machine:harvester-1"), reportedBy: operators[0].id, at: new Date("2026-03-18T04:10:00.000Z"), description: "Drive belt snapped mid-field in black soil", partId: beltId, status: "FIXED", fixedAt: new Date("2026-03-19T09:00:00.000Z") },
      { id: seedId("breakdown:tractor-8:now"), machineId: seedId("machine:tractor-8"), reportedBy: operators[2].id, at: daysAgo(0.1), description: "Rotavator blade bent on a stone", partId: seedId("part:rotavator-blade"), status: "OPEN" },
    ],
    skipDuplicates: true,
  });
  await prisma.machine.updateMany({ where: { id: seedId("machine:tractor-8"), status: "AVAILABLE" }, data: { status: "BROKEN" } });

  // ---------- Fuller demo: two months of finished work, the next ten days booked, tools out ----------
  // Every row has a fixed id, so running the seed again adds nothing twice.
  await seedFullerDemo({ ownerId, operators, persistedFarmers, fieldSpecs, machines, machinesByType, tools });
  await seedTopUp({ operators, persistedFarmers, districtIds, machines });

  // Farmers who signed up themselves (not the demo numbers) get six or more of everything too:
  // the same top-up that runs when they log in.
  const selfRegistered = await prisma.farmer.findMany({ where: { NOT: { phone: { startsWith: "97000" } } }, select: { id: true } });
  for (const farmer of selfRegistered) await giveSampleHistory(farmer.id);
  if (selfRegistered.length) console.log(`Sample data topped up for ${selfRegistered.length} self-registered farmer(s).`);

  console.log("Seed data is ready (safe to run again).");
}

main()
  .catch((error: unknown) => {
    console.error("Prisma seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await appPrisma.$disconnect();
  });

type DemoField = { id: string; farmerId: string; villageId: string; districtId: string; acres: number; crop: Crop };
type DemoMachine = { id: string; name: string; type: MachineType; status: string; expectedLitresPerHour: unknown };

/**
 * A busy demo: about two months of finished jobs with bills and payments, the next ten days
 * booked (lighter further out, so a live booking still finds a free machine), second fields
 * for every third farmer, and tools out on rent with a few overdue.
 */
async function seedFullerDemo({ ownerId, operators, persistedFarmers, fieldSpecs, machines, machinesByType, tools }: {
  ownerId: string;
  operators: { id: string; name: string }[];
  persistedFarmers: { id: string; name: string; phone: string }[];
  fieldSpecs: DemoField[];
  machines: DemoMachine[];
  machinesByType: Map<MachineType, DemoMachine[]>;
  tools: { id: string; code: string }[];
}) {
  const IST = 330 * 60_000;
  const HISTORY_TOKEN = 1000;
  const UPCOMING_TOKEN = 6000;
  const TYPE_OFFSET: Record<MachineType, number> = { TRACTOR_ROTAVATOR: 0, TRACTOR: 1000, SEED_DRILL: 2000, HARVESTER: 3000, STRAW_REAPER: 4000 };
  const nowIst = new Date(Date.now() + IST);
  // A moment in IST, `offset` days from today (negative = past).
  const istAt = (offset: number, hour: number, minute = 0) =>
    new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + offset, hour, minute) - IST);
  const istDay = (date: Date) => new Date(date.getTime() + IST).toISOString().slice(0, 10);
  const slotOf = (date: Date) => (new Date(date.getTime() + IST).getUTCHours() < 12 ? "AM" : "PM");
  // A steady pseudo-random number in [0, 1) for a key, so every run plans the same days.
  const roll = (key: string) => parseInt(createHash("sha256").update(key).digest("hex").slice(0, 8), 16) / 0x1_0000_0000;

  // ---- Second fields: every third farmer farms two plots ----
  const plotNames = ["Well field", "River field", "Road field", "Back field", "Temple field"];
  const crops: Crop[] = ["WHEAT", "OTHER", "WHEAT", "SOYBEAN"];
  const secondFields: DemoField[] = fieldSpecs.filter((_, index) => index % 3 === 1).map((field, index) => ({
    id: seedId(`field2:${field.id}`),
    farmerId: field.farmerId,
    villageId: field.villageId,
    districtId: field.districtId,
    acres: Number((1 + (index % 6) * 0.75).toFixed(2)),
    crop: crops[index % crops.length],
  }));
  await prisma.field.createMany({
    data: secondFields.map((field, index) => ({
      ...field,
      name: plotNames[index % plotNames.length],
      enteredValue: field.acres,
      enteredUnit: "ACRE" as const,
      cropName: field.crop === "OTHER" ? (index % 2 ? "Gram" : "Mustard") : null,
      createdAt: daysAgo(90 - (index % 60)),
    })),
    skipDuplicates: true,
  });
  const allFields = [...fieldSpecs, ...secondFields];
  const demoFarmerField = fieldSpecs[0]; // farmer 9700000000, the farmer-app demo login

  // Every booking id this demo can make. Only these are ever changed or removed, so a real booking made in the
  // app is never touched, and the demo plans around real bookings instead of on top of them.
  const oursSet = new Set<string>();
  for (const type of Object.keys(TYPE_OFFSET) as MachineType[]) {
    for (const base of [HISTORY_TOKEN, UPCOMING_TOKEN]) {
      for (let n = 0; n < 1000; n++) oursSet.add(seedId(`more-booking:${type}:${base + TYPE_OFFSET[type] + n}`));
    }
  }
  for (let offset = -90; offset <= 0; offset++) {
    for (let half = 12; half <= 36; half++) oursSet.add(seedId(`more-booking:gautham-today:${istDay(istAt(offset, 12))}:${half}`));
  }
  const ours = [...oursSet];

  // ---- Which machine, tractor and operator is already busy in which half-day ----
  // The first demo bookings, sample history made at login and real bookings from the app all count.
  const existing = (await prisma.booking.findMany({
    where: { start: { not: null }, status: { not: "CANCELLED" } },
    select: { id: true, machineId: true, tractorId: true, operatorId: true, start: true, end: true },
  })).filter((b) => !oursSet.has(b.id));
  // Numbers real bookings already use: the demo skips them.
  const usedTokens = new Set((await prisma.booking.findMany({ where: { season: "RABI" }, select: { id: true, machineType: true, token: true } }))
    .filter((b) => !oursSet.has(b.id)).map((b) => `${b.machineType}:${b.token}`));
  const taken = new Set<string>();
  const key = (id: string, date: Date) => `${id}:${istDay(date)}:${slotOf(date)}`;
  for (const booking of existing) {
    for (const id of [booking.machineId, booking.tractorId, booking.operatorId]) if (id) taken.add(key(id, booking.start!));
  }
  // The operator on leave (operators[1], tomorrow to three days out) gets no work then.
  const onLeave = (operatorId: string, offset: number) => operatorId === operators[1]?.id && offset >= 1 && offset <= 3;

  const tractors = (machinesByType.get("TRACTOR_ROTAVATOR") ?? []).filter((m) => m.status === "AVAILABLE");
  const drills = machinesByType.get("SEED_DRILL") ?? [];
  const reapers = machinesByType.get("STRAW_REAPER") ?? [];
  const harvesters = (machinesByType.get("HARVESTER") ?? []).filter((m) => m.status === "AVAILABLE");
  const rabiRate: Record<MachineType, number> = { TRACTOR_ROTAVATOR: 1100, TRACTOR: 900, SEED_DRILL: 1000, HARVESTER: 2200, STRAW_REAPER: 1000 };

  type Plan = {
    id: string; token: number; machineType: MachineType; machine: DemoMachine; tractorId: string | null;
    operatorId: string; field: DemoField; start: Date; end: Date; unit: Unit; qty: number; offset: number;
  };
  const plans: Plan[] = [];
  const tokens = new Map<string, number>();
  let pick = 0;

  const plan = (offset: number, machineType: MachineType, machine: DemoMachine, needsTractor: boolean, hour: number, chance: number) => {
    if (roll(`${machine.id}:${offset}:${hour}`) >= chance) return;
    const start = istAt(offset, hour, hour < 12 ? 30 : 0);
    if (taken.has(key(machine.id, start))) return;
    const tractor = needsTractor ? tractors.find((t) => !taken.has(key(t.id, start))) : null;
    if (needsTractor && !tractor) return;
    const ops = operators.filter((op) => !onLeave(op.id, offset) && !taken.has(key(op.id, start)));
    if (!ops.length) return;
    const operator = ops[(plans.length * 7 + (offset + 100) * 3) % ops.length];
    pick += 1;
    // The demo farmer gets one job about every two weeks, so the farmer app shows a history too.
    const field = pick % 35 === 0 ? demoFarmerField : allFields[(pick * 37) % allFields.length];
    const hourly = machineType === "TRACTOR_ROTAVATOR" || machineType === "TRACTOR";
    // Sizes come from the slot, not the field, so a re-run that gives the job to another farmer keeps its times.
    // Morning rotavator work ends by 12:30, before the afternoon jobs.
    const qty = hourly
      ? (machineType === "TRACTOR" ? 2 : 3) + Math.floor(roll(`q:${machine.id}:${offset}`) * 3)
      : 1 + Math.floor(roll(`a:${machine.id}:${offset}`) * 8) * 0.5;
    const hours = hourly ? qty : Math.min(5, Math.max(1, qty * 0.75));
    // Each machine type gets its own number range, so two cards never show the same number.
    const base = (offset < 0 ? HISTORY_TOKEN : UPCOMING_TOKEN) + TYPE_OFFSET[machineType];
    const counterKey = `${machineType}:${base}`;
    let token = base + (tokens.get(counterKey) ?? 0);
    while (usedTokens.has(`${machineType}:${token}`)) token += 1;
    tokens.set(counterKey, token - base + 1);
    for (const id of [machine.id, tractor?.id, operator.id]) if (id) taken.add(key(id, start));
    plans.push({
      id: seedId(`more-booking:${machineType}:${token}`), token, machineType, machine, tractorId: tractor?.id ?? null,
      operatorId: operator.id, field, start, end: new Date(start.getTime() + hours * 3_600_000),
      unit: hourly ? "HOUR" : "ACRE", qty, offset,
    });
  };

  const day = (offset: number, chance: number) => {
    for (const t of tractors) plan(offset, "TRACTOR_ROTAVATOR", t, false, 7, chance);
    for (const d of drills) plan(offset, "SEED_DRILL", d, true, 13, chance * 0.8);
    // Straw reapers follow the harvest, so only past work: none is booked ahead in sowing time.
    if (offset < 0) for (const r of reapers) plan(offset, "STRAW_REAPER", r, true, 14, chance * 0.5);
    for (const h of harvesters) plan(offset, "HARVESTER", h, false, 8, chance * 0.4);
    // Some farmers take the tractor alone in the afternoon, for a trolley or their own implement.
    for (const t of tractors) plan(offset, "TRACTOR", t, false, 15, chance * 0.3);
  };
  for (let offset = -60; offset <= -7; offset++) day(offset, 0.6);
  // Today and the next ten days: full near the start, lighter further out.
  for (let offset = 0; offset <= 10; offset++) day(offset, offset <= 2 ? 0.75 : Math.max(0.25, 0.65 - offset * 0.05));

  // Gautham (the operator demo login) has a morning and an afternoon job today and tomorrow.
  const gautham = operators.find((op) => op.name === "Gautham");
  if (gautham) {
    for (const offset of [0, 1]) {
      for (const slot of ["AM", "PM"]) {
        const inSlot = plans.filter((p) => p.offset === offset && slotOf(p.start) === slot);
        if (inSlot.some((p) => p.operatorId === gautham.id) || taken.has(`${gautham.id}:${istDay(istAt(offset, slot === "AM" ? 7 : 13))}:${slot}`)) continue;
        const swap = inSlot[0];
        if (!swap) continue;
        swap.operatorId = gautham.id;
        taken.add(key(gautham.id, swap.start));
      }
    }
  }

  // Gautham's "My jobs" shows six jobs today: short tractor-only jobs fill the free gaps in his day.
  if (gautham) {
    const busy = (id: string) => plans.filter((p) => p.offset === 0 && (p.operatorId === id || p.machine.id === id || p.tractorId === id));
    const others = existing.filter((b) => b.end).map((b) => ({ ids: [b.machineId, b.tractorId, b.operatorId], start: b.start!, end: b.end! }));
    const overlaps = (id: string, start: Date, end: Date) =>
      [...busy(id), ...others.filter((b) => b.ids.includes(id))]
        .some((p) => start.getTime() < p.end.getTime() + 30 * 60_000 && end.getTime() + 30 * 60_000 > p.start.getTime());
    for (let half = 12; half <= 36 && busy(gautham.id).length < 6; half++) {
      const start = istAt(0, Math.floor(half / 2), (half % 2) * 30); // 6:00 to 18:00 IST
      const end = new Date(start.getTime() + 3_600_000);
      if (overlaps(gautham.id, start, end)) continue;
      const tractor = tractors.find((t) => !overlaps(t.id, start, end));
      if (!tractor) continue;
      const base = UPCOMING_TOKEN + TYPE_OFFSET.TRACTOR + 900;
      const token = base + half; // one id and token per half hour, so a re-run lands on the same rows
      if (usedTokens.has(`TRACTOR:${token}`)) continue;
      pick += 1;
      plans.push({
        id: seedId(`more-booking:gautham-today:${istDay(start)}:${half}`), token, machineType: "TRACTOR", machine: tractor, tractorId: null,
        operatorId: gautham.id, field: allFields[(pick * 37) % allFields.length], start, end, unit: "HOUR", qty: 1, offset: 0,
      });
    }
  }


  const now = Date.now();
  const statusOf = (p: Plan) => (p.end.getTime() <= now ? "DONE" : p.start.getTime() <= now ? "IN_PROGRESS" : "CONFIRMED");

  // Rows an earlier run of this demo made that today's plan no longer has (other days, older numbers) go first,
  // so a re-run never leaves two bookings on one slot.
  const keep = new Set(plans.map((p) => p.id));
  const stale = await prisma.booking.findMany({
    where: { id: { in: ours.filter((id) => !keep.has(id)) } },
    select: { id: true, job: { select: { id: true } } },
  });
  if (stale.length) {
    const staleJobs = stale.flatMap((b) => (b.job ? [b.job.id] : []));
    await prisma.ledgerEntry.deleteMany({ where: { OR: [{ refType: "Job", refId: { in: staleJobs } }, { id: { in: stale.flatMap((b) => [seedId(`more-ledger:charge:${b.id}`), seedId(`more-ledger:pay:${b.id}`)]) } }] } });
    await prisma.dieselLog.deleteMany({ where: { jobId: { in: staleJobs } } });
    await prisma.booking.updateMany({ where: { suggestedFromJobId: { in: staleJobs } }, data: { suggestedFromJobId: null } });
    await prisma.job.deleteMany({ where: { id: { in: staleJobs } } });
    await prisma.booking.deleteMany({ where: { id: { in: stale.map((b) => b.id) } } });
  }

  await prisma.booking.createMany({
    data: plans.map((p) => ({
      id: p.id, token: p.token, season: "RABI" as const, farmerId: p.field.farmerId, fieldId: p.field.id, crop: p.field.crop,
      machineType: p.machineType, machineId: p.machine.id, tractorId: p.tractorId, operatorId: p.operatorId,
      start: p.start, end: p.end, travelMinutesBefore: 20, unit: p.unit, rate: rabiRate[p.machineType], estQty: p.qty,
      status: statusOf(p), createdBy: ownerId, createdAt: new Date(p.start.getTime() - (2 + (p.token % 5)) * 86_400_000),
    })),
    skipDuplicates: true,
  });

  // Rows saved by an earlier run keep their old values: bring today's and the coming jobs in line with
  // this run's plan, so a re-run never leaves two jobs on one machine or operator at the same time.
  for (const p of plans.filter((x) => x.offset >= 0)) {
    await prisma.booking.updateMany({
      where: { id: p.id },
      data: { machineId: p.machine.id, tractorId: p.tractorId, operatorId: p.operatorId, start: p.start, end: p.end, estQty: p.qty, status: statusOf(p) },
    });
  }

  // Older versions of this seed gave some demo rows to self-registered farmers: give them back to the plan's
  // farmer. Self-registered farmers get their own sample data from src/services/sampleHistory.ts instead.
  const ownIds = new Set((await prisma.farmer.findMany({ where: { NOT: { phone: { startsWith: "97000" } } }, select: { id: true } })).map((f) => f.id));
  const lent = (await prisma.booking.findMany({ where: { farmerId: { in: [...ownIds] } }, select: { id: true } })).map((b) => b.id).filter((id) => oursSet.has(id));
  for (const p of plans.filter((x) => lent.includes(x.id))) {
    await prisma.booking.updateMany({ where: { id: p.id }, data: { farmerId: p.field.farmerId, fieldId: p.field.id, crop: p.field.crop } });
    await prisma.ledgerEntry.updateMany({ where: { id: { in: [seedId(`more-ledger:charge:${p.id}`), seedId(`more-ledger:pay:${p.id}`)] } }, data: { farmerId: p.field.farmerId } });
  }

  // Jobs: finished ones with meter readings and a farmer sign-off; today's running one only started.
  const farmerName = new Map(persistedFarmers.map((f) => [f.id, f.name]));
  const started = plans.filter((p) => statusOf(p) !== "CONFIRMED");
  await prisma.job.createMany({
    data: started.map((p, index) => {
      const done = statusOf(p) === "DONE";
      const hours = (p.end.getTime() - p.start.getTime()) / 3_600_000;
      const startMeter = 1200 + index * 6;
      return {
        id: seedId(`more-job:${p.id}`), bookingId: p.id, startMeter, startedAt: p.start,
        endMeter: done ? Number((startMeter + hours).toFixed(2)) : null,
        endedAt: done ? p.end : null,
        acresDone: done && p.unit === "ACRE" ? p.qty : done ? p.field.acres : null,
        confirmMethod: done ? (index % 3 ? "ON_SCREEN" as const : "OTP" as const) : null,
        confirmedByName: done ? farmerName.get(p.field.farmerId) : null,
        confirmedAt: done ? p.end : null,
        createdAt: p.start,
      };
    }),
    skipDuplicates: true,
  });
  const finished = started.filter((p) => statusOf(p) === "DONE");
  await prisma.dieselLog.createMany({
    data: finished.map((p, index) => {
      const fuel = machines.find((m) => m.id === (p.tractorId ?? p.machine.id))!;
      const hours = (p.end.getTime() - p.start.getTime()) / 3_600_000;
      // Within 10% of what the hours need; about one fill in forty is well over, for the flag list.
      const spread = index % 40 === 39 ? 1.35 : 0.92 + roll(`fuel:${p.id}`) * 0.14;
      const litres = Number((hours * Number(fuel.expectedLitresPerHour ?? 5) * spread).toFixed(2));
      // Filled after the job ends, so the fill is checked against that job's hours.
      return { id: seedId(`more-diesel:${p.id}`), machineId: fuel.id, jobId: seedId(`more-job:${p.id}`), litres, amount: Math.round(litres * 100), photoUrl: null, at: new Date(p.end.getTime() + 15 * 60_000) };
    }),
    skipDuplicates: true,
  });

  // Bills and payments: most pay in full within a few days, some pay part, some still owe.
  const ledger: Prisma.LedgerEntryCreateManyInput[] = [];
  finished.forEach((p, index) => {
    const jobId = seedId(`more-job:${p.id}`);
    const amount = Math.round(rabiRate[p.machineType] * p.qty);
    const charge = { farmerId: p.field.farmerId, refType: "Job", refId: jobId };
    ledger.push({ id: seedId(`more-ledger:charge:${p.id}`), ...charge, kind: "CHARGE", amount, dueDate: new Date(p.end.getTime() + 30 * 86_400_000), note: `${p.machine.name}${p.machineType === "TRACTOR" ? " (tractor only)" : ""}, ${p.unit === "HOUR" ? `${p.qty} hours` : `${p.qty} acres`}`, createdAt: p.end });
    const r = roll(`pay:${p.id}`);
    const paidAt = new Date(Math.min(now - 3_600_000, p.end.getTime() + Math.floor(r * 4) * 86_400_000 + 2 * 3_600_000));
    if (r < 0.72) {
      ledger.push({ id: seedId(`more-ledger:pay:${p.id}`), ...charge, kind: "PAYMENT", amount, method: index % 3 ? "UPI" : "CASH", note: index % 3 ? "Paid by UPI" : "Paid in cash to the operator", createdAt: paidAt });
    } else if (r < 0.84) {
      ledger.push({ id: seedId(`more-ledger:pay:${p.id}`), ...charge, kind: "PAYMENT", amount: Math.round(amount / 2), method: "CASH", note: "Part payment, rest after the mandi sale", createdAt: paidAt });
    }
  });

  // ---- Tools: ten came back earlier, eight are out now and three of those are late ----
  const free = tools.slice(4);
  const rentals: { id: string; toolId: string; farmerId: string; days: number; outAt: Date; dueAt: Date; inAt: Date | null; lateDays: number; lateFee: number; damage: number; refund: number | null; rent: number; inCondition: string | null }[] = [];
  free.slice(0, 18).forEach((tool, index) => {
    const farmer = persistedFarmers[(index * 11 + 3) % persistedFarmers.length];
    const days = 3 + (index % 5);
    const out = index < 10;
    const outAt = out ? istAt(-(5 + index * 4), 9) : istAt(index >= 15 ? -(days + 2 + (index - 15) * 2) : -(index - 9), 10);
    const dueAt = new Date(outAt.getTime() + days * 86_400_000);
    if (out) {
      const late = index % 4 === 0 ? 1 + (index % 3) : 0;
      const damage = index === 6 ? 250 : 0;
      const inAt = new Date(dueAt.getTime() + late * 86_400_000);
      rentals.push({ id: seedId(`more-rental:${tool.code}:back`), toolId: tool.id, farmerId: farmer.id, days, outAt, dueAt, inAt, lateDays: late, lateFee: late * 300, damage, refund: 1000 - damage, rent: days * 300, inCondition: damage ? "Damaged: leaking hose" : "Good" });
    } else {
      rentals.push({ id: seedId(`more-rental:${tool.code}:out`), toolId: tool.id, farmerId: farmer.id, days, outAt, dueAt, inAt: null, lateDays: 0, lateFee: 0, damage: 0, refund: null, rent: days * 300, inCondition: null });
    }
  });
  await prisma.toolRental.createMany({
    data: rentals.map((r) => ({ ...r, outCondition: "Good", outPhoto: photo, inPhoto: r.inAt ? photo : null, deposit: 1000, createdAt: r.outAt })),
    skipDuplicates: true,
  });
  for (const r of rentals) {
    // Older versions lent two of these to a self-registered farmer: give them back.
    await prisma.toolRental.updateMany({ where: { id: r.id, farmerId: { in: [...ownIds] } }, data: { farmerId: r.farmerId } });
    await prisma.ledgerEntry.updateMany({ where: { refType: "ToolRental", refId: r.id, farmerId: { in: [...ownIds] } }, data: { farmerId: r.farmerId } });
  }
  const outNow = rentals.filter((r) => !r.inAt).map((r) => r.toolId);
  await prisma.tool.updateMany({ where: { id: { in: outNow } }, data: { status: "OUT" } });
  for (const r of rentals) {
    const ref = { farmerId: r.farmerId, refType: "ToolRental", refId: r.id };
    const code = tools.find((t) => t.id === r.toolId)!.code;
    ledger.push(
      { id: seedId(`more-ledger:deposit:${r.id}`), ...ref, kind: "DEPOSIT", amount: 1000, note: `${code}, deposit`, createdAt: r.outAt },
      { id: seedId(`more-ledger:rent:${r.id}`), ...ref, kind: "CHARGE", amount: r.rent, note: `${code}, ${r.days} days rent`, createdAt: r.outAt },
    );
    if (r.inAt) {
      ledger.push({ id: seedId(`more-ledger:refund:${r.id}`), ...ref, kind: "REFUND", amount: r.refund!, note: "Deposit refunded", createdAt: r.inAt });
      if (r.lateFee) ledger.push({ id: seedId(`more-ledger:late:${r.id}`), ...ref, kind: "LATE_FEE", amount: r.lateFee, note: "Late return fee", createdAt: r.inAt });
      if (r.damage) ledger.push({ id: seedId(`more-ledger:damage:${r.id}`), ...ref, kind: "DAMAGE", amount: r.damage, note: "Damage withheld from deposit", createdAt: r.inAt });
      ledger.push({ id: seedId(`more-ledger:rentpay:${r.id}`), ...ref, kind: "PAYMENT", amount: r.rent + r.lateFee, method: "CASH", note: "Tool rent paid on return", createdAt: r.inAt });
    }
  }
  await prisma.ledgerEntry.createMany({ data: ledger, skipDuplicates: true });

  // ---- Calls waiting for a call back today, so the Requests inbox has work in it ----
  const callers = [
    { source: "MISSED_CALL" as const, hoursAgo: 0.5, note: null, machineType: null },
    { source: "WHATSAPP_VOICE" as const, hoursAgo: 1, note: "Wants a seed drill for 4 bigha wheat this week", machineType: "SEED_DRILL" as const },
    { source: "MISSED_CALL" as const, hoursAgo: 2, note: null, machineType: null },
    { source: "CALL" as const, hoursAgo: 3, note: "Asked the rotavator rate for 6 hours", machineType: "TRACTOR_ROTAVATOR" as const },
    { source: "WALK_IN" as const, hoursAgo: 5, note: "Needs the straw reaper after the harvest", machineType: "STRAW_REAPER" as const },
    { source: "SARPANCH" as const, hoursAgo: 7, note: "Sarpanch asks for five farmers in one village", machineType: "TRACTOR_ROTAVATOR" as const },
    { source: "MISSED_CALL" as const, hoursAgo: 9, note: null, machineType: null },
  ];
  await prisma.request.createMany({
    data: callers.map((c, index) => {
      const farmer = persistedFarmers[(index * 17 + 5) % persistedFarmers.length];
      return { id: seedId(`more-request:${index}`), source: c.source, phone: farmer.phone, farmerId: farmer.id, note: c.note, machineType: c.machineType, status: index === 6 ? "CALLED_BACK" as const : "NEW" as const, calledBackAt: index === 6 ? new Date(now - 4 * 3_600_000) : null, createdAt: new Date(now - c.hoursAgo * 3_600_000) };
    }),
    skipDuplicates: true,
  });

  const upcoming = plans.filter((p) => statusOf(p) === "CONFIRMED").length;
  console.log(`Fuller demo: ${finished.length} finished jobs, ${started.length - finished.length} running, ${upcoming} coming bookings, ${secondFields.length} second fields, ${rentals.length} tool rentals.`);
}

/**
 * Fills the smaller lists, so every page shows a good number of rows: breakdowns, parts, service records,
 * messages, leaves, past pay, subsidy claims and rain readings. Fixed ids, so re-runs add nothing twice.
 */
async function seedTopUp({ operators, persistedFarmers, districtIds, machines }: {
  operators: { id: string; name: string; hourlyPay: number }[];
  persistedFarmers: { id: string; name: string; phone: string }[];
  districtIds: Map<string, string>;
  machines: { id: string; name: string; type: MachineType }[];
}) {
  const byName = (name: string) => machines.find((m) => m.name === name)!;
  const at = (days: number, hour = 10) => new Date(Date.now() - days * 86_400_000 + (hour - 10) * 3_600_000);

  // ---- Spare parts: a fuller store, two of them running low ----
  const parts = [
    { key: "hydraulic-oil", name: "Hydraulic oil 10 L", machineType: null, stock: 6, minStock: 2 },
    { key: "fuel-filter", name: "Fuel filter", machineType: "TRACTOR_ROTAVATOR" as const, stock: 5, minStock: 3 },
    { key: "drill-tine", name: "Seed drill tine", machineType: "SEED_DRILL" as const, stock: 2, minStock: 4 },
    { key: "reaper-blade", name: "Straw reaper blade set", machineType: "STRAW_REAPER" as const, stock: 3, minStock: 2 },
    { key: "tyre-tube", name: "Tractor tyre tube", machineType: "TRACTOR_ROTAVATOR" as const, stock: 4, minStock: 2 },
    { key: "battery", name: "12 V battery", machineType: null, stock: 1, minStock: 2 },
    { key: "grease", name: "Grease 1 kg", machineType: null, stock: 10, minStock: 3 },
  ];
  await prisma.sparePart.createMany({ data: parts.map(({ key, ...part }) => ({ id: seedId(`part:${key}`), ...part })), skipDuplicates: true });
  const partId = (key: string) => seedId(`part:${key}`);

  // ---- Breakdowns: six fixed ones in the history, and one being fixed now on the harvester in service ----
  const fixed = [
    { key: "t3-belt", machine: "Tractor 3", days: 40, text: "Fan belt slipping, engine heating", part: "fuel-filter", fixAfter: 1 },
    { key: "sd2-tine", machine: "Seed Drill 2", days: 33, text: "Two tines broke on stony ground", part: "drill-tine", fixAfter: 0.5 },
    { key: "t5-tyre", machine: "Tractor 5", days: 26, text: "Rear tyre puncture on the field road", part: "tyre-tube", fixAfter: 0.3 },
    { key: "sr1-blade", machine: "Straw Reaper 1", days: 20, text: "Blades blunt, straw not cutting clean", part: "reaper-blade", fixAfter: 1 },
    { key: "t1-battery", machine: "Tractor 1", days: 12, text: "Would not start in the morning", part: "battery", fixAfter: 0.2 },
    { key: "t6-hydraulic", machine: "Tractor 6", days: 6, text: "Rotavator would not lift, hydraulic oil low", part: "hydraulic-oil", fixAfter: 0.4 },
  ];
  await prisma.breakdown.createMany({
    data: [
      ...fixed.map((b, i) => ({
        id: seedId(`breakdown:${b.key}`), machineId: byName(b.machine).id, reportedBy: operators[(i + 1) % operators.length].id,
        at: at(b.days, 9), description: b.text, partId: partId(b.part), status: "FIXED" as const, fixedAt: at(b.days - b.fixAfter, 15),
      })),
      { id: seedId("breakdown:harvester-1:service"), machineId: byName("Combine Harvester 1").id, reportedBy: operators[4 % operators.length].id, at: at(1, 8), description: "Air filter choked with dust, engine losing power", partId: seedId("part:air-filter"), status: "OPEN" as const },
    ],
    skipDuplicates: true,
  });

  // ---- Service records: every tractor, drill and reaper has had a service ----
  await prisma.serviceRecord.createMany({
    data: machines.filter((m) => m.type !== "HARVESTER").map((m, i) => ({
      id: seedId(`service2:${m.id}`), machineId: m.id, atHours: m.type === "TRACTOR_ROTAVATOR" ? 300 + i * 25 : 0,
      date: at(20 + i * 7), notes: m.type === "TRACTOR_ROTAVATOR" ? "Oil, oil filter and greasing before the Rabi season" : "Greased and checked before sowing",
    })),
    skipDuplicates: true,
  });

  // ---- Messages: the last ten days of texts to farmers ----
  const fill = (lang: "hi" | "en", event: string, vars: Record<string, unknown>) =>
    (templates as Record<string, Record<"hi" | "en", string>>)[event][lang].replace(/\{(\w+)\}/g, (_m, k: string) => {
      const v = vars[k];
      if (v === undefined) throw new Error(`needs ${k}`);
      return typeof v === "object" && v ? (v as Record<string, string>)[lang] : String(v);
    });
  const render = (event: string, vars: Record<string, unknown>) => ({ textHi: fill("hi", event, vars), textEn: fill("en", event, vars) });
  const kinds: [string, Record<string, unknown>][] = [
    ["BOOKING_CONFIRMED", { machine: machineLabel.TRACTOR_ROTAVATOR, token: 6004, date: dateText(at(-1)), time: timeText(at(-1, 8)) }],
    ["TOKEN_ISSUED", { machine: machineLabel.SEED_DRILL, token: 8003 }],
    ["OPERATOR_ON_WAY", { machine: machineLabel.TRACTOR_ROTAVATOR, operatorName: "Gautham", token: 6002 }],
    ["JOB_OTP", { otp: "4821" }],
    ["BILL_READY", { amount: "3,300", link: "http://localhost:5173/bill/demo" }],
    ["PAYMENT_RECEIVED", { amount: "2,200", balance: "0" }],
    ["PAYMENT_REMINDER", { amount: "4,400", link: "http://localhost:5173/bill/demo", days: 34 }],
    ["TOOL_OVERDUE", { tool: "SPR-05", days: 2 }],
    ["DEPOSIT_REFUND", { tool: "PMP-03", amount: "1,000" }],
    ["RAIN_DELAY", { machine: machineLabel.SEED_DRILL, token: 8001, date: dateText(at(-2)), time: timeText(at(-2, 13)) }],
    ["BREAKDOWN_NEW_TIME", { machine: machineLabel.TRACTOR_ROTAVATOR, token: 6007, date: dateText(at(-3)), time: timeText(at(-3, 8)) }],
    ["STUBBLE_WARNING", {}],
  ];
  const messages = [];
  for (let i = 0; i < 24; i++) {
    const [event, vars] = kinds[i % kinds.length];
    const farmer = persistedFarmers[(i * 13 + 2) % persistedFarmers.length];
    try {
      const text = render(event, { farmerName: farmer.name, ...vars });
      messages.push({ id: seedId(`message:topup:${i}`), farmerId: farmer.id, phone: farmer.phone, event, ...text, channel: (i % 3 ? "SMS" : "WHATSAPP") as "SMS" | "WHATSAPP", status: (i === 7 ? "FAILED" : "SENT") as "SENT" | "FAILED", createdAt: at(i * 0.4, 9 + (i % 8)) });
    } catch {
      // A template that needs other details is skipped.
    }
  }
  await prisma.message.createMany({ data: messages, skipDuplicates: true });

  // ---- Operator leave: past leaves and one coming ----
  const leaves = [
    [2, -30, -29, "Sick, fever"], [3, -22, -22, "Bank work in town"], [4, -15, -13, "Sister's wedding"],
    [5, -9, -9, "Child unwell"], [6, -4, -4, "Mandi visit for own crop"], [7, 5, 6, "Village fair"],
  ] as const;
  await prisma.operatorLeave.createMany({
    data: leaves.map(([op, from, to, reason], i) => ({
      id: seedId(`leave:topup:${i}`), operatorId: operators[op % operators.length].id, from: at(-from, 6), to: at(-to, 20), reason,
    })),
    skipDuplicates: true,
  });

  // ---- Operator pay: the five weeks before last week, everyone paid ----
  const IST = 330 * 60_000;
  const ist = new Date(Date.now() + IST);
  const thisMonday = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - ((ist.getUTCDay() + 6) % 7)) - IST;
  const pay = [];
  for (let week = 2; week <= 6; week++) {
    const from = new Date(thisMonday - week * 7 * 86_400_000);
    const to = new Date(from.getTime() + 7 * 86_400_000 - 1);
    for (const [i, op] of operators.entries()) {
      const hours = 30 + ((i * 7 + week * 3) % 16);
      pay.push({ id: seedId(`pay:${op.id}:week-${week}`), operatorId: op.id, periodFrom: from, periodTo: to, hours, amount: hours * op.hourlyPay, paidAt: new Date(to.getTime() + 86_400_000) });
    }
  }
  await prisma.operatorPayment.createMany({ data: pay, skipDuplicates: true });

  // ---- Subsidy claims: one per machine group ----
  await prisma.subsidyClaim.createMany({
    data: [
      { id: seedId("subsidy:tractor-1"), machineId: byName("Tractor 1").id, scheme: "SMAM", amount: 340000, status: "RECEIVED" as const, appliedAt: at(300), approvedAt: at(240), receivedAt: at(200) },
      { id: seedId("subsidy:tractor-3"), machineId: byName("Tractor 3").id, scheme: "SMAM", amount: 340000, status: "APPROVED" as const, appliedAt: at(150), approvedAt: at(60) },
      { id: seedId("subsidy:seed-drill-1"), machineId: byName("Seed Drill 1").id, scheme: "MP e-Krishi Yantra Anudan", amount: 38000, status: "RECEIVED" as const, appliedAt: at(200), approvedAt: at(160), receivedAt: at(120) },
      { id: seedId("subsidy:straw-reaper-1"), machineId: byName("Straw Reaper 1").id, scheme: "CRM (crop residue)", amount: 150000, status: "APPLIED" as const, appliedAt: at(25) },
      { id: seedId("subsidy:seed-drill-3"), machineId: byName("Seed Drill 3").id, scheme: "SMAM", amount: 38000, status: "APPLIED" as const, appliedAt: at(8) },
    ],
    skipDuplicates: true,
  });

  // ---- Rain: light winter showers this month ----
  const rain = [["Indore", 18, 4], ["Dewas", 16, 3], ["Indore", 9, 2], ["Dewas", 7, 5], ["Indore", 3, 1]] as const;
  await prisma.rainReading.createMany({
    data: rain.filter(([d]) => districtIds.get(d)).map(([d, days, mm]) => ({ id: seedId(`rain:topup:${d}:${days}`), districtId: districtIds.get(d)!, date: at(days, 6), mm })),
    skipDuplicates: true,
  });
}
