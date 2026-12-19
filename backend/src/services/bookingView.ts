// The Booking shape from API.md. Every endpoint that returns a booking uses this.
import type { Prisma } from "@prisma/client";

export const bookingInclude = {
  farmer: { select: { name: true, phone: true } },
  field: { select: { name: true, acres: true, village: { select: { id: true, name: true } } } },
  machine: { select: { name: true } },
  tractor: { select: { name: true } },
  operator: { select: { name: true } },
  // Never send the OTP: the operator must get it from the farmer.
  job: { omit: { otp: true } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function toBooking({ farmer, field, machine, tractor, operator, job, ...booking }: BookingRow) {
  return {
    ...booking,
    farmerName: farmer.name,
    farmerPhone: farmer.phone,
    villageId: field.village.id,
    villageName: field.village.name,
    fieldName: field.name,
    fieldAcres: field.acres,
    machineName: machine?.name ?? null,
    tractorName: tractor?.name ?? null,
    operatorName: operator?.name ?? null,
    job,
  };
}
