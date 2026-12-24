/**
 * RSVPs: pure helpers, no Angular imports (like core/scheduling), so they are
 * easy to unit test.
 */

export type RsvpStatus = 'going' | 'not_going';

/** One member's answer for one session (a row of `rsvps`). */
export interface Rsvp {
  memberId: string;
  status: RsvpStatus;
}

export interface RsvpSummary<T> {
  going: T[];
  notGoing: T[];
  noAnswer: T[];
}

/**
 * Splits the group's current members by their answer, keeping the members'
 * order. Driven by the member list, not the RSVP list, so:
 *  - members who haven't answered show up as "no answer";
 *  - an answer from someone who has since left the group is ignored.
 */
export function summarizeRsvps<T extends { id: string }>(members: readonly T[], rsvps: readonly Rsvp[]): RsvpSummary<T> {
  const byMember = new Map(rsvps.map((r) => [r.memberId, r.status]));
  const summary: RsvpSummary<T> = { going: [], notGoing: [], noAnswer: [] };
  for (const m of members) {
    const status = byMember.get(m.id);
    if (status === 'going') summary.going.push(m);
    else if (status === 'not_going') summary.notGoing.push(m);
    else summary.noAnswer.push(m);
  }
  return summary;
}

/** Returns the list with `memberId`'s answer set to `status` (added or replaced). */
export function withRsvp(rsvps: readonly Rsvp[], memberId: string, status: RsvpStatus): Rsvp[] {
  return [...rsvps.filter((r) => r.memberId !== memberId), { memberId, status }];
}
