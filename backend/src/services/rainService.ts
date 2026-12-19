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

/** Every district, also the ones without a reading. */
export async function rainTotals() {
  const districts = await prisma.district.findMany({
    select: { id: true, name: true, rainReadings: { where: { date: { gte: monsoonStart() } }, select: { mm: true } } },
    orderBy: { name: "asc" },
  });
  return districts.map(({ id, name, rainReadings }) => ({
    districtId: id,
    districtName: name,
    mm: Math.round(rainReadings.reduce((sum, r) => sum + r.mm.toNumber(), 0) * 100) / 100,
  }));
}

export const rainLog = () => prisma.rainReading.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }] });

export async function waitingCounts() {
  const rows = await prisma.booking.findMany({
    where: { status: "WAITING_RAIN" },
    select: { field: { select: { districtId: true } } },
  });
  const counts = new Map<string, number>();
  for (const { field } of rows) counts.set(field.districtId, (counts.get(field.districtId) ?? 0) + 1);
  return [...counts].map(([districtId, count]) => ({ districtId, count }));
}
