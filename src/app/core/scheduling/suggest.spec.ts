import { suggestTimes, unsociablePenalty } from './suggest';
import { slotIndex } from './slots';

/** Slots from `from` (inclusive) to `to` (exclusive) on one day, as half-hours. */
function range(day: number, fromHalf: number, toHalf: number): number[] {
  return Array.from({ length: toHalf - fromHalf }, (_, i) => slotIndex(day, fromHalf + i));
}

const H = (hour: number) => hour * 2; // 14 -> half-hour 28
const MON = 0;
const TUE = 1;

describe('suggestTimes', () => {
  it('returns nothing when nobody is free', () => {
    const result = suggestTimes(['a', 'b'], new Map(), { durationMinutes: 60, minAttendees: 1 });
    expect(result).toEqual([]);
  });

  it('returns nothing when no window reaches the minimum attendance', () => {
    const slots = new Map([
      ['a', new Set(range(MON, H(10), H(12)))],
      ['b', new Set(range(TUE, H(10), H(12)))],
    ]);
    expect(suggestTimes(['a', 'b'], slots, { durationMinutes: 60, minAttendees: 2 })).toEqual([]);
  });

  it('requires attendees to be free for every slot of the window', () => {
    // b is free 14:00-14:30 only, so a 60-min session at 14:00 is a only.
    const slots = new Map([
      ['a', new Set(range(MON, H(14), H(15)))],
      ['b', new Set(range(MON, H(14), H(14) + 1))],
    ]);
    const [best] = suggestTimes(['a', 'b'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(best.startSlot).toBe(slotIndex(MON, H(14)));
    expect(best.attendees).toEqual(['a']);
    expect(best.busy).toEqual(['b']);
  });

  it('never suggests a window that crosses midnight', () => {
    // Free Monday 23:00-24:00 and Tuesday 00:00-01:00: two hours in a row,
    // but a 2-hour session would cross midnight.
    const slots = new Map([['a', new Set([...range(MON, H(23), H(24)), ...range(TUE, 0, H(1))])]]);
    expect(suggestTimes(['a'], slots, { durationMinutes: 120, minAttendees: 1 })).toEqual([]);
    // A 1-hour session fits on each side of midnight.
    expect(suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 })).toHaveLength(2);
  });

  it('allows a window that ends exactly at midnight', () => {
    const slots = new Map([['a', new Set(range(MON, H(23), H(24)))]]);
    const [only] = suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(only.startSlot).toBe(slotIndex(MON, H(23)));
    expect(only.endSlot).toBe(slotIndex(TUE, 0));
  });

  it('ranks more attendees first, even if later in the week', () => {
    const slots = new Map([
      ['a', new Set([...range(MON, H(10), H(11)), ...range(TUE, H(10), H(11))])],
      ['b', new Set(range(TUE, H(10), H(11)))],
    ]);
    const [best] = suggestTimes(['a', 'b'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(best.day).toBe(TUE);
    expect(best.attendees).toEqual(['a', 'b']);
  });

  it('prefers sociable hours over an earlier but very early slot', () => {
    // Same attendees on Monday 06:00 and Tuesday 10:00.
    const slots = new Map([['a', new Set([...range(MON, H(6), H(7)), ...range(TUE, H(10), H(11))])]]);
    const [best, second] = suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(best.day).toBe(TUE);
    expect(second.day).toBe(MON);
    expect(second.penalty).toBe(2);
  });

  it('breaks remaining ties by the earlier date', () => {
    const slots = new Map([['a', new Set([...range(TUE, H(10), H(11)), ...range(MON, H(15), H(16))])]]);
    const [best] = suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(best.day).toBe(MON);
  });

  it('counts overlapping and 30-minutes-apart candidates as one suggestion', () => {
    // One free block 10:00-13:00 gives 1-hour windows at 10:00, 10:30, 11:00, 11:30, 12:00.
    // 10:30, 11:00 and 11:30 overlap 10:00-11:00 or start within 30 min of its end,
    // so they're dropped. 12:00-13:00 is a different option (an hour later), so it stays.
    const slots = new Map([['a', new Set(range(MON, H(10), H(13)))]]);
    const result = suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(result.map((s) => s.startSlot)).toEqual([slotIndex(MON, H(10)), slotIndex(MON, H(12))]);
  });

  it('keeps the better of two overlapping candidates', () => {
    // 10:00-11:00 has a+b; 10:30-11:30 has only a. Keep 10:00 (more attendees).
    const slots = new Map([
      ['a', new Set(range(MON, H(10), H(12)))],
      ['b', new Set(range(MON, H(10), H(11)))],
    ]);
    const result = suggestTimes(['a', 'b'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(result[0].startSlot).toBe(slotIndex(MON, H(10)));
    expect(result[0].attendees).toEqual(['a', 'b']);
    expect(result.some((s) => s.startSlot === slotIndex(MON, H(10) + 1))).toBe(false);
  });

  it('returns at most 3 separate suggestions', () => {
    const slots = new Map([
      ['a', new Set([0, 1, 2, 3, 4].flatMap((day) => range(day, H(10), H(11))))],
    ]);
    expect(suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 })).toHaveLength(3);
  });

  it('lists members who have not filled in the week as "not filled in", not as busy', () => {
    const slots = new Map([['a', new Set(range(MON, H(10), H(11)))], ['b', new Set<number>()]]);
    const [best] = suggestTimes(['a', 'b', 'c'], slots, { durationMinutes: 60, minAttendees: 1 });
    expect(best.attendees).toEqual(['a']);
    expect(best.busy).toEqual([]);
    expect(best.notFilledIn).toEqual(['b', 'c']);
  });

  it('treats a minimum of 0 attendees as 1 (an empty meeting is not a suggestion)', () => {
    expect(suggestTimes(['a'], new Map(), { durationMinutes: 30, minAttendees: 0 })).toEqual([]);
  });

  it('ignores availability of people who are not in the member list', () => {
    const slots = new Map([['stranger', new Set(range(MON, H(10), H(11)))]]);
    expect(suggestTimes(['a'], slots, { durationMinutes: 60, minAttendees: 1 })).toEqual([]);
  });
});

describe('unsociablePenalty', () => {
  it('counts half-hours before 08:00 and after 22:00', () => {
    expect(unsociablePenalty(H(10), H(12))).toBe(0);
    expect(unsociablePenalty(H(7), H(9))).toBe(2); // 07:00-08:00
    expect(unsociablePenalty(H(21), H(23))).toBe(2); // 22:00-23:00
    expect(unsociablePenalty(H(6), H(23))).toBe(6);
  });
});
