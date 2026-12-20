// Owner: Gautham. Rates and bigha sizes. The other numbers are fixed in lib/config.
import { MachineType, Season, type Unit } from "@prisma/client";
import { HOURLY, RAIN_THRESHOLD_MM, TOOL_DEPOSIT, TOOL_RATE } from "../lib/config";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { seasonFor } from "./pricingService";

export interface SettingsInput {
  rates?: Partial<Record<Season, Partial<Record<MachineType, number>>>>;
  bigha?: { districtId: string; bighaToAcre: number }[];
}

export async function getSettings() {
  const [cards, districts] = await Promise.all([
    prisma.rateCard.findMany(),
    prisma.district.findMany({ orderBy: { name: "asc" } }),
  ]);
  const ratesOf = (season: Season) => {
    const rate = (type: MachineType) => cards.find((c) => c.season === season && c.machineType === type)?.rate ?? null;
    return Object.fromEntries(Object.values(MachineType).map((type) => [type, rate(type)]));
  };
  return {
    season: seasonFor(),
    rates: { KHARIF: ratesOf("KHARIF"), RABI: ratesOf("RABI") },
    toolRate: TOOL_RATE,
    deposit: TOOL_DEPOSIT,
    rainThreshold: RAIN_THRESHOLD_MM,
    bigha: districts.map(({ id, name, bighaToAcre }) => ({ districtId: id, name, bighaToAcre })),
  };
}

const unitOf = (type: MachineType): Unit => (HOURLY.includes(type) ? "HOUR" : "ACRE");

export async function saveSettings({ rates = {}, bigha = [] }: SettingsInput) {
  await prisma.$transaction(async (tx) => {
    for (const season of Object.values(Season)) {
      for (const machineType of Object.values(MachineType)) {
        const rate = rates[season]?.[machineType];
        if (rate === undefined) continue;
        await tx.rateCard.upsert({
          where: { machineType_season: { machineType, season } },
          create: { machineType, season, unit: unitOf(machineType), rate },
          update: { rate },
        });
      }
    }
    for (const { districtId, bighaToAcre } of bigha) {
      const { count } = await tx.district.updateMany({ where: { id: districtId }, data: { bighaToAcre } });
      if (!count) throw new HttpError(404, "District not found", { districtId: "not found" });
    }
  });
  return getSettings();
}
