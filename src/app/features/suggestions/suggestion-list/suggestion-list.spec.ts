import { TestBed } from '@angular/core/testing';
import { SuggestionList } from './suggestion-list';
import { Suggestion } from '../../../core/scheduling/suggest';
import { Member } from '../../../core/availability/availability.model';
import { slotIndex } from '../../../core/scheduling/slots';

const members: Member[] = [
  { id: 'a', userId: 'ua', displayName: 'Ana' },
  { id: 'b', userId: 'ub', displayName: 'Bogdan' },
  { id: 'c', userId: 'uc', displayName: 'Cveta' },
];

const tuesday1400: Suggestion = {
  day: 1,
  startSlot: slotIndex(1, 28),
  endSlot: slotIndex(1, 31), // 90 minutes
  attendees: ['a', 'b'],
  busy: [],
  notFilledIn: ['c'],
  penalty: 0,
};

async function render(suggestions: Suggestion[], canSchedule = false) {
  const fixture = TestBed.createComponent(SuggestionList);
  fixture.componentRef.setInput('suggestions', suggestions);
  fixture.componentRef.setInput('members', members);
  fixture.componentRef.setInput('weekStart', '2026-12-14');
  fixture.componentRef.setInput('minAttendees', 2);
  fixture.componentRef.setInput('canSchedule', canSchedule);
  const scheduled: Suggestion[] = [];
  fixture.componentInstance.schedule.subscribe((s) => scheduled.push(s));
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, scheduled };
}

/** { "Can come": "Ana, Bogdan", ... } from the dt/dd pairs of one suggestion. */
function people(item: Element): Record<string, string> {
  return Object.fromEntries(
    [...item.querySelectorAll('dl > div')].map((row) => [
      row.querySelector('dt')!.textContent!.trim(),
      row.querySelector('dd')!.textContent!.trim(),
    ]),
  );
}

describe('SuggestionList', () => {
  it('shows when, who can come and who has not filled in, by name', async () => {
    const { el } = await render([tuesday1400]);
    const item = el.querySelector('li')!;
    const text = item.textContent!.replace(/\s+/g, ' ');

    expect(item.querySelector('h3')?.textContent).toBe('Tuesday 15 Dec');
    expect(text).toContain('14:00–15:30');
    // Nobody is busy, so there's no "Can't come" row.
    expect(people(item)).toEqual({ 'Can come': 'Ana, Bogdan', 'Not filled in': 'Cveta' });
  });

  it('lists busy members under "Can\'t come"', async () => {
    const { el } = await render([{ ...tuesday1400, attendees: ['a'], busy: ['b'], notFilledIn: [] }]);
    expect(people(el.querySelector('li')!)["Can't come"]).toBe('Bogdan');
  });

  it('reads 24:00 for a session that ends at midnight', async () => {
    const { el } = await render([{ ...tuesday1400, startSlot: slotIndex(1, 46), endSlot: slotIndex(2, 0) }]);
    expect(el.textContent).toContain('23:00–24:00');
  });

  it('explains why there are no suggestions', async () => {
    const { el } = await render([]);
    expect(el.textContent).toContain('No time this week works for at least 2 people');
  });

  it('emits the suggestion when "Schedule this" is clicked, if scheduling is enabled', async () => {
    expect((await render([tuesday1400])).el.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();

    const { el, scheduled } = await render([tuesday1400], true);
    el.querySelector('button')!.click();
    expect(scheduled).toEqual([tuesday1400]);
  });
});
