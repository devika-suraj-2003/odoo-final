import "dotenv/config";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient, type AreaUnit, type Crop, type MachineType, type Role, type Season, type Unit } from "@prisma/client";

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

  for (const machineType of machineTypes) {
    for (const season of seasons) {
      const unit: Unit = machineType === "TRACTOR_ROTAVATOR" ? "HOUR" : "ACRE";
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

  const purchasePrices: Record<MachineType, number> = { TRACTOR_ROTAVATOR: 850000, SEED_DRILL: 95000, HARVESTER: 2400000, STRAW_REAPER: 300000 };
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

  console.log("Seed data is ready (safe to run again).");
}

main()
  .catch((error: unknown) => {
    console.error("Prisma seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
