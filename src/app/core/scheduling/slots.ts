// Slot arithmetic for the weekly grid. Pure TypeScript, no Angular imports,
// so the scheduling algorithm (later) and its tests can use it directly.
//
// A week has 7 days x 48 half-hours = 336 slots.
// index = day * 48 + halfHour, where day 0 = Monday and halfHour 0 = 00:00-00:30.
// So Monday 00:00 = 0, Tuesday 14:00 = 48 + 28 = 76, Sunday 23:30 = 335.
// This matches the `valid_slots` check in the database migration.

export const SLOTS_PER_DAY = 48;
export const DAYS_PER_WEEK = 7;
export const SLOTS_PER_WEEK = SLOTS_PER_DAY * DAYS_PER_WEEK;

/** The grid shows 07:00-23:00 by default; slots outside it are still valid. */
export const FIRST_VISIBLE_HALF_HOUR = 14; // 07:00
export const END_VISIBLE_HALF_HOUR = 46; // 23:00 (exclusive)

export const DAY_NAMES = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const;

export function slotIndex(day: number, halfHour: number): number {
  return day * SLOTS_PER_DAY + halfHour;
}

export function dayOf(slot: number): number {
  return Math.floor(slot / SLOTS_PER_DAY);
}

export function halfHourOf(slot: number): number {
  return slot % SLOTS_PER_DAY;
}

/** "14:00" for halfHour 28. halfHour 48 gives "24:00" (end of day). */
export function timeLabel(halfHour: number): string {
  const h = Math.floor(halfHour / 2);
  return `${String(h).padStart(2, '0')}:${halfHour % 2 ? '30' : '00'}`;
}

/** "Tuesday 14:00–14:30", used in ARIA labels. */
export function slotLabel(slot: number): string {
  const half = halfHourOf(slot);
  return `${DAY_NAMES[dayOf(slot)]} ${timeLabel(half)}–${timeLabel(half + 1)}`;
}

/**
 * Monday of the week containing `date`, as a local `YYYY-MM-DD` string.
 * Uses local calendar fields (not toISOString, which converts to UTC and can
 * shift the date by one around midnight).
 */
export function weekStartOf(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // getDay(): Sunday = 0 ... Saturday = 6. Days since Monday: (getDay() + 6) % 7.
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return toIsoDate(monday);
}

/** Adds whole weeks to a `YYYY-MM-DD` Monday. */
export function addWeeks(weekStart: string, weeks: number): string {
  const d = fromIsoDate(weekStart);
  d.setDate(d.getDate() + weeks * 7);
  return toIsoDate(d);
}

/** The local Date of `day` (0 = Monday) in the given week. */
export function dateOfDay(weekStart: string, day: number): Date {
  const d = fromIsoDate(weekStart);
  d.setDate(d.getDate() + day);
  return d;
}

function fromIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toIsoDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Local start time of `slot` in the given week, e.g. Tuesday 14:00.
 * Built from calendar fields (not by adding milliseconds), so a daylight-saving
 * change during the week can't shift it by an hour.
 */
export function slotStartDate(weekStart: string, slot: number): Date {
  const d = dateOfDay(weekStart, dayOf(slot));
  const half = halfHourOf(slot);
  d.setHours(Math.floor(half / 2), (half % 2) * 30, 0, 0);
  return d;
}
