import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionCard } from './session-card';

describe('SessionCard', () => {
  it('links to the session and shows time, place, countdown and how many are going', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SessionCard);
    const start = new Date();
    start.setDate(start.getDate() + 3);
    start.setHours(14, 0, 0, 0);
    fixture.componentRef.setInput('session', {
      id: 's1', groupId: 'g1', startTime: start.toISOString(), durationMinutes: 60,
      topic: 'Graphs', location: 'Library', createdBy: 'u1',
      rsvps: [
        { memberId: 'm1', status: 'going' },
        { memberId: 'm2', status: 'not_going' },
        { memberId: 'm3', status: 'going' },
      ],
    });
    await fixture.whenStable();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/groups/g1/sessions/s1');
    expect(link.textContent).toContain('Graphs');
    expect(link.textContent).toContain('14:00–15:00');
    expect(link.textContent).toContain('Library');
    expect(link.textContent).toContain('in 3 days');
    expect(link.textContent).toContain('2 going'); // "can't make it" isn't counted
  });
});
