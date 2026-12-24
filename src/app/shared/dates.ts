/**
 * Whole calendar days from `today` until the local date `isoDate` (YYYY-MM-DD).
 * 0 = today, negative = in the past. Compares calendar dates (both at local
 * midnight) so the time of day doesn't matter, and rounds to absorb the
 * 23/25-hour days around daylight-saving changes.
 */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

/** "today", "tomorrow", "in 12 days", or "passed". */
export function countdownLabel(days: number): string {
  if (days < 0) return 'passed';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** Local calendar date of `d` as `YYYY-MM-DD` (not toISOString, which is UTC). */
export function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
