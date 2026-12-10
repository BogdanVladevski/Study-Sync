import { countFreePerSlot, shadeLevel } from './heatmap';

describe('countFreePerSlot', () => {
  it('counts members free in each slot', () => {
    const counts = countFreePerSlot(
      new Map([
        ['a', new Set([0, 76])],
        ['b', new Set([76])],
      ]),
    );
    expect(counts).toHaveLength(336);
    expect(counts[0]).toBe(1);
    expect(counts[76]).toBe(2);
    expect(counts[77]).toBe(0);
  });

  it('is all zeros when nobody has filled anything in', () => {
    expect(countFreePerSlot(new Map()).every((c) => c === 0)).toBe(true);
  });
});

describe('shadeLevel', () => {
  it('is 0 for nobody and 4 only when everyone is free', () => {
    expect(shadeLevel(0, 5)).toBe(0);
    expect(shadeLevel(5, 5)).toBe(4);
    expect(shadeLevel(4, 5)).toBe(3);
  });

  it('is relative to the group size', () => {
    expect(shadeLevel(1, 2)).toBe(2);
    expect(shadeLevel(1, 9)).toBe(1);
  });
});
