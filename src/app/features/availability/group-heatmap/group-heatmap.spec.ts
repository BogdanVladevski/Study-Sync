import { TestBed } from '@angular/core/testing';
import { GroupHeatmap } from './group-heatmap';
import { Member } from '../../../core/availability/availability.model';
import { slotIndex } from '../../../core/scheduling/slots';

const TUE_1400 = slotIndex(1, 28);
const members: Member[] = [
  { id: 'a', userId: 'ua', displayName: 'Ana' },
  { id: 'b', userId: 'ub', displayName: 'Bogdan' },
  { id: 'c', userId: 'uc', displayName: 'Cveta' },
];

async function render(slotsByMember: Map<string, Set<number>>) {
  const fixture = TestBed.createComponent(GroupHeatmap);
  fixture.componentRef.setInput('members', members);
  fixture.componentRef.setInput('slotsByMember', slotsByMember);
  fixture.componentRef.setInput('weekStart', '2026-12-14');
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('GroupHeatmap', () => {
  it('shades a slot by how many members are free and names them', async () => {
    const el = await render(new Map([['a', new Set([TUE_1400])], ['b', new Set([TUE_1400])]]));
    const cell = el.querySelector(`td[aria-label^="Tuesday 14:00"]`)!;

    expect(cell.getAttribute('aria-label')).toBe('Tuesday 14:00–14:30: 2 of 3 free (Ana, Bogdan)');
    expect(cell.className).toBe('level-2'); // 2 of 3 = two thirds
    expect(cell.textContent?.trim()).toBe('2');
  });

  it('lists members who have not filled in this week', async () => {
    const el = await render(new Map([['a', new Set([TUE_1400])]]));
    expect(el.querySelector('.not-filled')?.textContent).toContain('Bogdan, Cveta');
  });
});
