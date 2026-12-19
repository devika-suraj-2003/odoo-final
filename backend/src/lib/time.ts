// Times are stored in UTC, but "today" and "this month" mean the Indian day.
const IST_OFFSET = 5.5 * 3_600_000;
const DAY = 86_400_000;

/** Start and end (exclusive) of the IST day that contains `at`. */
export function istDay(at = new Date()) {
  const start = Math.floor((at.getTime() + IST_OFFSET) / DAY) * DAY - IST_OFFSET;
  return { start: new Date(start), end: new Date(start + DAY) };
}

/** 1 to 12 */
export const istMonth = (at = new Date()) => new Date(at.getTime() + IST_OFFSET).getUTCMonth() + 1;
