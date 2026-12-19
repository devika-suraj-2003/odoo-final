// Business numbers in one place.
import type { MachineType } from "@prisma/client";

/** Acres per hour. Tractors are booked by the hour, so theirs is only used if a rate card says ACRE. */
export const WORK_RATE: Record<MachineType, number> = {
  SEED_DRILL: 2,
  HARVESTER: 2.5,
  STRAW_REAPER: 3,
  TRACTOR_ROTAVATOR: 1,
};

/** These are pulled, so a booking also takes a TRACTOR_ROTAVATOR. */
export const NEEDS_TRACTOR: MachineType[] = ["SEED_DRILL", "STRAW_REAPER"];

/** IST hours used when the app suggests a time. A manager may still book outside them. */
export const WORKING_HOURS = { open: 6, close: 19 };
export const SLOT_STEP_MINUTES = 30;
export const NEXT_FREE_DAYS = 7;

/** Used when two villages have no VillageDistance row, so a missing row never means "no travel". */
export const DEFAULT_TRAVEL_MINUTES = 60;

/** Soybean is sown after this much rain since 1 June. */
export const RAIN_THRESHOLD_MM = 100;
