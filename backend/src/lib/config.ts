// Business numbers in one place.
import type { MachineType } from "@prisma/client";

/** Acres per hour. Tractors are booked by the hour, so theirs is only used if a rate card says ACRE. */
export const WORK_RATE: Record<MachineType, number> = {
  SEED_DRILL: 2,
  HARVESTER: 2.5,
  STRAW_REAPER: 3,
  TRACTOR_ROTAVATOR: 1,
  TRACTOR: 1,
};

/** The fleet a booking type runs on: a tractor-only booking takes one of the tractors. */
export const fleetType = (type: MachineType): MachineType => (type === "TRACTOR" ? "TRACTOR_ROTAVATOR" : type);

/** Types booked by the hour. */
export const HOURLY: MachineType[] = ["TRACTOR_ROTAVATOR", "TRACTOR"];

/** These are pulled, so a booking also takes a TRACTOR_ROTAVATOR. */
export const NEEDS_TRACTOR: MachineType[] = ["SEED_DRILL", "STRAW_REAPER"];

/** IST hours used when the app suggests a time. A manager may still book outside them. */
export const WORKING_HOURS = { open: 6, close: 19 };
export const SLOT_STEP_MINUTES = 30;
export const NEXT_FREE_DAYS = 7;

/** Used when two villages have no VillageDistance row, so a missing row never means "no travel". */
export const DEFAULT_TRAVEL_MINUTES = 60;

/** A job bill is due this long after the farmer confirmed the job. */
export const PAYMENT_DAYS = 30;

/** Small tools: the same for every type. */
export const TOOL_RATE = 300;
export const TOOL_DEPOSIT = 1000;

/** On every bill, for the UPI QR code. */
export const UPI_ID = "dharti.agri@upi";

/** A fill this much above what the hours explain may be a leak or theft. */
export const DIESEL_LEAK = 0.2;

/** Share of the purchase price that the government pays back. */
export const SUBSIDY_SHARE = 0.4;

/** A request must be called back within this time. */
export const CALLBACK_HOURS = 2;

/** Wrong codes before the farmer has to confirm on the operator's screen. */
export const OTP_TRIES = 3;

/** Warn when the acres done differ from the saved field by more than this share. */
export const ACRES_WARNING = 0.2;

/** Soybean is sown after this much rain since 1 June. */
export const RAIN_THRESHOLD_MM = 100;

/** SMS code of the farmer app: how long it works, wrong tries allowed, and the wait before asking for another. */
export const FARMER_CODE = { minutes: 10, tries: 3, resendSeconds: 30 };
