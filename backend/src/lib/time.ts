// Times are stored in UTC, but "today", "this month" and working hours mean Indian time.
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const IST_OFFSET = 5.5 * HOUR;

export const addMinutes = (at: Date, minutes: number) => new Date(at.getTime() + minutes * MINUTE);

/** The same moment shifted so that the getUTC... methods read Indian time. */
const ist = (at: Date) => new Date(at.getTime() + IST_OFFSET);

/** Start and end (exclusive) of the IST day that contains `at`. */
export function istDay(at = new Date()) {
  const start = Math.floor((at.getTime() + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
  return { start: new Date(start), end: new Date(start + DAY) };
}

/** A yyyy-mm-dd filter as the IST day it names. */
export const istDate = (date: string) => istDay(new Date(`${date}T00:00:00+05:30`));

/** 1 to 12 */
export const istMonth = (at = new Date()) => ist(at).getUTCMonth() + 1;

export function istParts(at: Date) {
  const d = ist(at);
  return { day: d.getUTCDate(), month: d.getUTCMonth() + 1, hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

/** When the season that contains `at` began: 1 June or 1 November (IST). */
export function seasonStart(at = new Date()) {
  const month = istMonth(at);
  if (month >= 6 && month <= 10) return monsoonStart(at);
  const year = ist(at).getUTCFullYear() - (month < 6 ? 1 : 0);
  return new Date(Date.UTC(year, 10, 1) - IST_OFFSET);
}

/** The latest 1 June (IST) at or before `at`. */
export function monsoonStart(at = new Date()) {
  const year = ist(at).getUTCFullYear() - (istMonth(at) < 6 ? 1 : 0);
  return new Date(Date.UTC(year, 5, 1) - IST_OFFSET);
}

/** Monday to Sunday (IST) around `at`. The end is exclusive. */
export function istWeek(at = new Date()) {
  const today = istDay(at).start;
  const sinceMonday = (ist(at).getUTCDay() + 6) % 7;
  const start = new Date(today.getTime() - sinceMonday * DAY);
  return { start, end: new Date(start.getTime() + 7 * DAY) };
}

/** The IST calendar month that contains `at`. The end is exclusive. */
export function istMonthSpan(at = new Date()) {
  const d = ist(at);
  const first = (add: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1) - IST_OFFSET);
  return { start: first(0), end: first(1) };
}

export const istYear = (at: Date) => ist(at).getUTCFullYear();

/** "2026-06-20", the day in India. */
export const istDateText = (at: Date) => ist(at).toISOString().slice(0, 10);
