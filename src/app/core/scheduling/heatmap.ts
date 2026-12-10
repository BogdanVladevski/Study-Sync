import { SLOTS_PER_WEEK } from './slots';

/**
 * How many members are free in each of the 336 slots of the week.
 * Feeds the heatmap now and the suggestion algorithm later.
 * Pure function: same input, same output, no Angular, easy to unit test.
 */
export function countFreePerSlot(slotsByMember: ReadonlyMap<string, ReadonlySet<number>>): number[] {
  const counts = new Array<number>(SLOTS_PER_WEEK).fill(0);
  for (const slots of slotsByMember.values()) {
    for (const slot of slots) {
      if (slot >= 0 && slot < SLOTS_PER_WEEK) counts[slot]++;
    }
  }
  return counts;
}

/**
 * Shade level 0-4 for a count: 0 = nobody, 4 = everyone, 1-3 = thirds in between.
 * Relative to group size, so "3 free" looks full in a group of 3 but not in a group of 8.
 */
export function shadeLevel(count: number, memberCount: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || memberCount <= 0) return 0;
  if (count >= memberCount) return 4;
  return Math.min(3, Math.ceil((count / memberCount) * 3)) as 1 | 2 | 3;
}
