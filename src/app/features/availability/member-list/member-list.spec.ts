import { TestBed } from '@angular/core/testing';
import { MemberList } from './member-list';
import { Member } from '../../../core/availability/availability.model';

const members: Member[] = [
  { id: 'a', userId: 'ua', displayName: 'Ana Petrova' },
  { id: 'b', userId: 'ub', displayName: 'Bogdan' },
];

describe('MemberList', () => {
  it('lists me first, marks who has filled in, and shows initials', async () => {
    const fixture = TestBed.createComponent(MemberList);
    fixture.componentRef.setInput('members', members);
    fixture.componentRef.setInput('slotsByMember', new Map([['a', new Set([1])]]));
    fixture.componentRef.setInput('myMemberId', 'b');
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());

    expect(rows[0]).toBe('B Bogdan (you) Not filled in');
    expect(rows[1]).toBe('AP Ana Petrova Filled in');
    expect(el.querySelector('.summary')?.textContent).toContain('1 of 2 filled in');
  });
});
