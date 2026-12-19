import type { Crop, MachineType, Season, Unit } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma, type Db } from "../lib/prisma";
import { istMonth } from "../lib/time";

export interface Rate {
  rate: number;
  unit: Unit;
  source: "GROUP" | "STANDARD";
}

export function seasonFor(crop: Crop, at = new Date()): Season {
  if (crop === "SOYBEAN") return "KHARIF";
  if (crop === "WHEAT") return "RABI";
  const month = istMonth(at);
  return month >= 6 && month <= 10 ? "KHARIF" : "RABI";
}

/** The group's agreed rate if it has one, otherwise the rate card. The unit always comes from the rate card. */
export async function getRate(
  machineType: MachineType,
  season: Season,
  groupId?: string | null,
  tx: Db = prisma,
): Promise<Rate> {
  const card = await tx.rateCard.findUnique({ where: { machineType_season: { machineType, season } } });
  if (!card) throw new HttpError(404, `No rate set for ${machineType} in ${season}`);

  const group = groupId
    ? await tx.groupRate.findUnique({ where: { groupId_machineType: { groupId, machineType } } })
    : null;
  return group
    ? { rate: group.rate, unit: card.unit, source: "GROUP" }
    : { rate: card.rate, unit: card.unit, source: "STANDARD" };
}
