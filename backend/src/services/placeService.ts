import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";

export const listDistricts = () => prisma.district.findMany({ orderBy: { name: "asc" } });

export const listVillages = (districtId?: string) =>
  prisma.village.findMany({ where: { districtId }, orderBy: { name: "asc" } });

export async function distance(fromVillageId: string, toVillageId: string) {
  if (fromVillageId === toVillageId) {
    const village = await prisma.village.findUnique({ where: { id: fromVillageId } });
    if (!village) throw new HttpError(404, "Village not found");
    return { fromVillageId, toVillageId, km: 0, travelMinutes: 0 };
  }
  const row = await prisma.villageDistance.findUnique({
    where: { fromVillageId_toVillageId: { fromVillageId, toVillageId } },
  });
  if (!row) throw new HttpError(404, "No distance saved between these villages");
  return row;
}
