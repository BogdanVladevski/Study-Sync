import { addWeeks, dateOfDay, slotIndex, slotLabel, slotStartDate, timeLabel, weekStartOf } from './slots';

describe('slot arithmetic', () => {
  it('numbers slots from Monday 00:00 = 0 to Sunday 23:30 = 335', () => {
    expect(slotIndex(0, 0)).toBe(0);
    expect(slotIndex(1, 28)).toBe(76); // Tuesday 14:00
    expect(slotIndex(6, 47)).toBe(335);
  });

  it('labels slots for screen readers', () => {
    expect(slotLabel(76)).toBe('Tuesday 14:00–14:30');
    expect(slotLabel(335)).toBe('Sunday 23:30–24:00');
    expect(timeLabel(15)).toBe('07:30');
  });
});

describe('weekStartOf', () => {
  it('returns the same day for a Monday', () => {
    expect(weekStartOf(new Date(2026, 11, 14))).toBe('2026-12-14');
  });

  it('goes back to Monday from a Sunday (Sunday is the last day, not the first)', () => {
    expect(weekStartOf(new Date(2026, 11, 20, 23, 59))).toBe('2026-12-14');
  });

  it('crosses month and year boundaries', () => {
    expect(weekStartOf(new Date(2027, 0, 1))).toBe('2026-12-28'); // Friday 1 Jan 2027
  });
});

describe('week navigation', () => {
  it('adds weeks across a year boundary', () => {
    expect(addWeeks('2026-12-28', 1)).toBe('2027-01-04');
    expect(addWeeks('2027-01-04', -1)).toBe('2026-12-28');
  });

  it('gives the date of each day in a week', () => {
    expect(dateOfDay('2026-12-28', 6).getDate()).toBe(3); // Sunday 3 Jan
  });
});

describe('slotStartDate', () => {
  it('gives the local date and time a slot starts', () => {
    const d = slotStartDate('2026-12-14', slotIndex(1, 29)); // Tuesday 14:30
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 15, 14, 30]);
  });
});
