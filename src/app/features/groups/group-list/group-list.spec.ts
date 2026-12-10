import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { GroupList } from './group-list';
import { GroupSummary } from '../../../core/groups/group.model';

const groups: GroupSummary[] = [
  { id: 'g1', name: 'Algorithms', course: 'CS201', examDate: '2027-01-20', memberCount: 4 },
  { id: 'g2', name: 'Databases', course: '', examDate: null, memberCount: 1 },
];

describe('GroupList', () => {
  it('links each group to its page with member count and exam date', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(GroupList);
    fixture.componentRef.setInput('groups', groups);
    await fixture.whenStable();

    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('a');
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/groups/g1');
    expect(links[0].textContent).toContain('4 members');
    expect(links[0].textContent).toContain('20 Jan 2027');
    // singular, and no exam date shown when unset
    expect(links[1].textContent).toContain('1 member');
    expect(links[1].textContent).not.toContain('exam');
  });
});
