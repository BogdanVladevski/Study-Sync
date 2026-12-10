import { countdownLabel, daysUntil } from './dates';

describe('daysUntil', () => {
  it('counts calendar days, ignoring the time of day', () => {
    expect(daysUntil('2026-12-11', new Date(2026, 11, 10, 23, 59))).toBe(1);
    expect(daysUntil('2026-12-10', new Date(2026, 11, 10, 0, 1))).toBe(0);
  });

  it('crosses the new year and goes negative after the date', () => {
    expect(daysUntil('2027-01-20', new Date(2026, 11, 10))).toBe(41);
    expect(daysUntil('2026-12-01', new Date(2026, 11, 10))).toBe(-9);
  });

  it('is not thrown off by a daylight-saving change (last Sunday of March)', () => {
    expect(daysUntil('2027-03-29', new Date(2027, 2, 27))).toBe(2);
  });
});

describe('countdownLabel', () => {
  it('reads naturally', () => {
    expect(countdownLabel(0)).toBe('today');
    expect(countdownLabel(1)).toBe('tomorrow');
    expect(countdownLabel(41)).toBe('in 41 days');
    expect(countdownLabel(-3)).toBe('passed');
  });
});
