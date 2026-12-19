import type { AreaUnit, Crop } from "@prisma/client";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";
import { toAcres } from "./units";

export interface FieldInput {
  farmerId: string;
  name: string;
  villageId: string;
  districtId: string;
  enteredValue: number;
  enteredUnit: AreaUnit;
  crop: Crop;
}

/** The district sets the bigha size and the rain total, so it must be the village's own district. */
async function checkDistrict(villageId: string, districtId: string) {
  const [village, district] = await Promise.all([
    prisma.village.findUnique({ where: { id: villageId } }),
    prisma.district.findUnique({ where: { id: districtId } }),
  ]);
  if (!village) throw new HttpError(404, "Village not found", { villageId: "not found" });
  if (!district) throw new HttpError(404, "District not found", { districtId: "not found" });
  if (village.districtId !== districtId) {
    throw new HttpError(400, `${village.name} is not in ${district.name}`, { districtId: "Does not match the village" });
  }
  return district;
}

export async function createField(data: FieldInput) {
  if (!(await prisma.farmer.findUnique({ where: { id: data.farmerId } }))) {
    throw new HttpError(404, "Farmer not found", { farmerId: "not found" });
  }
  const district = await checkDistrict(data.villageId, data.districtId);
  const acres = toAcres(data.enteredValue, data.enteredUnit, district.bighaToAcre);
  return prisma.field.create({ data: { ...data, acres } });
}

export async function updateField(id: string, data: Partial<Omit<FieldInput, "farmerId">>) {
  const field = await prisma.field.findUnique({ where: { id } });
  if (!field) throw new HttpError(404, "Field not found");

  const next = { ...field, ...data };
  const district = await checkDistrict(next.villageId, next.districtId);
  // Renaming a field must not change its size, even if the district's bigha was edited since.
  const resized = [data.enteredValue, data.enteredUnit, data.districtId].some((v) => v !== undefined);
  const acres = resized ? toAcres(next.enteredValue, next.enteredUnit, district.bighaToAcre) : undefined;
  return prisma.field.update({ where: { id }, data: { ...data, acres } });
}
