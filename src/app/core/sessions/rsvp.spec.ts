import { Rsvp, summarizeRsvps, withRsvp } from './rsvp';

const ana = { id: 'm1', name: 'Ana' };
const bo = { id: 'm2', name: 'Bo' };
const cy = { id: 'm3', name: 'Cy' };

describe('summarizeRsvps', () => {
  it('splits members into going, not going and no answer, in member order', () => {
    const rsvps: Rsvp[] = [
      { memberId: 'm3', status: 'going' },
      { memberId: 'm1', status: 'going' },
      { memberId: 'm2', status: 'not_going' },
    ];
    const s = summarizeRsvps([ana, bo, cy], rsvps);
    expect(s.going).toEqual([ana, cy]);
    expect(s.notGoing).toEqual([bo]);
    expect(s.noAnswer).toEqual([]);
  });

  it('puts everyone under "no answer" when nobody has answered', () => {
    const s = summarizeRsvps([ana, bo], []);
    expect(s.noAnswer).toEqual([ana, bo]);
    expect(s.going).toEqual([]);
    expect(s.notGoing).toEqual([]);
  });

  it('ignores answers from people who are no longer members', () => {
    const s = summarizeRsvps([ana], [{ memberId: 'gone', status: 'going' }]);
    expect(s.going).toEqual([]);
    expect(s.noAnswer).toEqual([ana]);
  });
});

describe('withRsvp', () => {
  it('adds a new answer', () => {
    expect(withRsvp([], 'm1', 'going')).toEqual([{ memberId: 'm1', status: 'going' }]);
  });

  it('replaces an existing answer instead of adding a second one', () => {
    const before: Rsvp[] = [{ memberId: 'm1', status: 'going' }, { memberId: 'm2', status: 'going' }];
    const after = withRsvp(before, 'm1', 'not_going');
    expect(after).toHaveLength(2);
    expect(after).toContainEqual({ memberId: 'm1', status: 'not_going' });
    expect(before[0].status).toBe('going'); // input not mutated
  });
});
