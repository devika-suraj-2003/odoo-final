import { RAIN_THRESHOLD_MM } from "../lib/config";
import { prisma, type Db } from "../lib/prisma";
import { monsoonStart } from "../lib/time";

/** Millimetres in the district since the latest 1 June before `at`. */
export async function seasonRain(districtId: string, at = new Date(), tx: Db = prisma): Promise<number> {
  const { _sum } = await tx.rainReading.aggregate({
    where: { districtId, date: { gte: monsoonStart(at) } },
    _sum: { mm: true },
  });
  return _sum.mm?.toNumber() ?? 0;
}

export const enoughRain = async (districtId: string, at?: Date, tx?: Db) =>
  (await seasonRain(districtId, at, tx)) >= RAIN_THRESHOLD_MM;
