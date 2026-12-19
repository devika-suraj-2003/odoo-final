import { Prisma, type AreaUnit } from "@prisma/client";
import { HttpError } from "../lib/errors";

type Num = Prisma.Decimal | number | string;

/** bighaToAcre is the district's own value: a bigha is 0.25 acre in Indore and 0.33 in Dewas. */
export function toAcres(enteredValue: Num, enteredUnit: AreaUnit, bighaToAcre: Num): Prisma.Decimal {
  const value = new Prisma.Decimal(enteredValue);
  const acres = (enteredUnit === "ACRE" ? value : value.times(bighaToAcre)).toDecimalPlaces(2);
  if (acres.lte(0)) throw new HttpError(400, "Field is too small", { enteredValue: "Must be more than 0 acres" });
  return acres;
}

/** Two decimals, the way acres, hours and litres are sent. */
export const round2 = (value: number) => Math.round(value * 100) / 100;
