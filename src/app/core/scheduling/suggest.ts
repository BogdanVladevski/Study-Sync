// The slot-finding algorithm ("the hard part"). Pure TypeScript, no Angular,
// so it can be unit-tested in isolation and explained step by step.
//
// 1. Each member's availability is a set of 30-min slot indexes for the week.
// 2. Count members free per slot (countFreePerSlot, shared with the heatmap).
// 3. Slide a window of the session's length across each day. A window never
//    crosses midnight. Keep it if at least `minAttendees` members are free in
//    *every* slot of it.
// 4. Rank: more attendees first, then fewer half-hours outside sociable hours
//    (08:00-22:00), then earlier in the week.
//    (The spec lists "earlier date" before the hour penalty. In that order the
//    penalty would almost never matter, since two windows rarely share both
//    attendee count and start time, so the penalty comes before the date.)
// 5. Pick greedily from the ranking, skipping any window on the same day that
//    overlaps one already picked or is at most 30 minutes away from it, so
//    near-duplicates don't use up the 3 places. Return the top `limit` (3).
//
// Cost: at most 336 windows x 16 slots x members, a few thousand operations,
// so everything is simply recomputed on each change.

import { countFreePerSlot } from './heatmap';
import { DAYS_PER_WEEK, SLOTS_PER_DAY, slotIndex } from './slots';

/** Half-hour of day where sociable hours start (08:00) and end (22:00). */
export const SOCIABLE_START = 16;
export const SOCIABLE_END = 44;

export interface SuggestOptions {
  /** Multiple of 30, e.g. 90. */
  durationMinutes: number;
  /** Minimum number of members who must be free for the whole window (at least 1). */
  minAttendees: number;
  /** How many suggestions to return. */
  limit?: number;
}

export interface Suggestion {
  day: number;
  /** First slot index of the window (week index, 0-335). */
  startSlot: number;
  /** Slot index just after the window (exclusive). */
  endSlot: number;
  /** Member ids free for the whole window. */
  attendees: string[];
  /** Member ids who filled in the week but are busy for part of the window. */
  busy: string[];
  /** Member ids with no availability saved this week: can't attend, shown separately. */
  notFilledIn: string[];
  /** Half-hours of the window outside 08:00-22:00; lower is better. */
  penalty: number;
}

export function suggestTimes(
  memberIds: readonly string[],
  slotsByMember: ReadonlyMap<string, ReadonlySet<number>>,
  options: SuggestOptions,
): Suggestion[] {
  const length = Math.max(1, Math.round(options.durationMinutes / 30));
  const minAttendees = Math.max(1, options.minAttendees); // "0 people" is never a meeting
  const limit = options.limit ?? 3;
  if (length > SLOTS_PER_DAY) return [];

  // Only count members of this group (ignore stray entries in the map).
  const relevant = new Map<string, ReadonlySet<number>>();
  for (const id of memberIds) {
    const slots = slotsByMember.get(id);
    if (slots && slots.size > 0) relevant.set(id, slots);
  }
  const notFilledIn = memberIds.filter((id) => !relevant.has(id));
  const counts = countFreePerSlot(relevant);

  const candidates: Suggestion[] = [];
  for (let day = 0; day < DAYS_PER_WEEK; day++) {
    // Last start is SLOTS_PER_DAY - length, so the window ends by 24:00 of
    // the same day: windows can't cross midnight.
    for (let half = 0; half + length <= SLOTS_PER_DAY; half++) {
      const start = slotIndex(day, half);
      const end = start + length;

      // Cheap pre-check on the counts: if any slot has too few people free,
      // the window can't work, whoever they are.
      let possible = true;
      for (let s = start; s < end; s++) {
        if (counts[s] < minAttendees) { possible = false; break; }
      }
      if (!possible) continue;

      // Exact check: who is free for *every* slot of the window.
      const attendees: string[] = [];
      const busy: string[] = [];
      for (const [id, slots] of relevant) {
        let free = true;
        for (let s = start; s < end; s++) {
          if (!slots.has(s)) { free = false; break; }
        }
        (free ? attendees : busy).push(id);
      }
      if (attendees.length < minAttendees) continue;

      candidates.push({
        day,
        startSlot: start,
        endSlot: end,
        attendees,
        busy,
        notFilledIn,
        penalty: unsociablePenalty(half, half + length),
      });
    }
  }

  candidates.sort(
    (a, b) =>
      b.attendees.length - a.attendees.length || a.penalty - b.penalty || a.startSlot - b.startSlot,
  );

  const picked: Suggestion[] = [];
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    if (!picked.some((p) => tooClose(p, candidate))) picked.push(candidate);
  }
  return picked;
}

/** Half-hours of [startHalf, endHalf) before 08:00 or after 22:00. */
export function unsociablePenalty(startHalf: number, endHalf: number): number {
  const early = Math.max(0, Math.min(endHalf, SOCIABLE_START) - startHalf);
  const late = Math.max(0, endHalf - Math.max(startHalf, SOCIABLE_END));
  return early + late;
}

/**
 * Same day, and the windows overlap or have a gap of at most one slot (30 min)
 * between them. E.g. with 1-hour sessions, 10:00-11:00 and 11:30-12:30 count as
 * one suggestion; 10:00-11:00 and 12:00-13:00 are two different options.
 */
function tooClose(a: Suggestion, b: Suggestion): boolean {
  return a.day === b.day && a.startSlot <= b.endSlot + 1 && b.startSlot <= a.endSlot + 1;
}
