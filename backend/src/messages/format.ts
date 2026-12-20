// Values for the {machine}, {date} and {time} placeholders.
import type { MachineType } from "@prisma/client";
import { istParts } from "../lib/time";

/** A placeholder value that differs between the Hindi and the English text. */
export interface Translated {
  hi: string;
  en: string;
}

export const machineLabel: Record<MachineType, Translated> = {
  TRACTOR_ROTAVATOR: { hi: "ट्रैक्टर-रोटावेटर", en: "tractor with rotavator" },
  TRACTOR: { hi: "सिर्फ ट्रैक्टर", en: "tractor only" },
  SEED_DRILL: { hi: "सीड ड्रिल", en: "seed drill" },
  HARVESTER: { hi: "हार्वेस्टर", en: "harvester" },
  STRAW_REAPER: { hi: "स्ट्रॉ रीपर", en: "straw reaper" },
};

/** "2,700" */
export const rupees = (amount: number) => amount.toLocaleString("en-IN");

/** The farmer's public bill page. */
export const billLink = (billToken: string) =>
  `${process.env.APP_URL || process.env.CORS_ORIGIN || "http://localhost:5173"}/bill/${billToken}`;

/** "20/6" */
export function dateText(at: Date) {
  const { day, month } = istParts(at);
  return `${day}/${month}`;
}

function partOfDay(hour: number) {
  if (hour >= 4 && hour < 12) return "सुबह";
  if (hour >= 12 && hour < 16) return "दोपहर";
  if (hour >= 16 && hour < 20) return "शाम";
  return "रात";
}

/** "सुबह 6:00" (the Hindi template adds बजे) and "6:00 AM" */
export function timeText(at: Date): Translated {
  const { hour, minute } = istParts(at);
  const clock = `${hour % 12 || 12}:${String(minute).padStart(2, "0")}`;
  return { hi: `${partOfDay(hour)} ${clock}`, en: `${clock} ${hour < 12 ? "AM" : "PM"}` };
}
