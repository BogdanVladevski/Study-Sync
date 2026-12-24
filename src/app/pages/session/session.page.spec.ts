import { TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { SessionPage } from './session.page';
import { SessionService } from '../../core/sessions/session.service';
import { AvailabilityService } from '../../core/availability/availability.service';
import { AuthService } from '../../core/auth/auth.service';
import { Session } from '../../core/sessions/session.model';

const session: Session = {
  id: 's1', groupId: 'g1', startTime: '2027-01-05T13:00:00.000Z', durationMinutes: 60,
  topic: 'Graphs', location: 'Library', createdBy: 'u2',
  rsvps: [{ memberId: 'm2', status: 'going' }],
};

async function setup(setRsvp: (id: string, status: string) => Promise<void>) {
  const members = signal([
    { id: 'm1', userId: 'u1', displayName: 'Ana' },
    { id: 'm2', userId: 'u2', displayName: 'Bo' },
    { id: 'm3', userId: 'u3', displayName: 'Cy' },
  ]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { userId: signal('u1') } },
      {
        provide: SessionService,
        useValue: { get: vi.fn(async () => session), setRsvp: vi.fn(setRsvp), watchRsvps: () => () => {} },
      },
      {
        provide: AvailabilityService,
        useValue: {
          members,
          me: computed(() => members()[0]),
          slotsByMember: signal(new Map()),
          loading: signal(false),
          load: vi.fn(async () => {}),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SessionPage);
  fixture.componentRef.setInput('id', 'g1');
  fixture.componentRef.setInput('sessionId', 's1');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('.rsvp__btn')].find((b) => b.textContent!.includes(label))!;
  const list = (title: string) =>
    [...el.querySelectorAll('.rsvp__lists > div')].find((d) => d.querySelector('dt')!.textContent!.startsWith(title))!
      .querySelector('dd')!.textContent!;
  return { fixture, el, button, list, service: TestBed.inject(SessionService) };
}

describe('SessionPage RSVPs', () => {
  it('shows who is going and who has not answered', async () => {
    const { list, button } = await setup(async () => {});
    expect(list('Going')).toContain('Bo');
    expect(list('No answer')).toContain('Ana');
    expect(list('No answer')).toContain('Cy');
    expect(button("I'm going").getAttribute('aria-pressed')).toBe('false');
  });

  it('saves my answer and shows it straight away', async () => {
    const { fixture, list, button, service } = await setup(async () => {});
    button("I'm going").click();
    await fixture.whenStable();

    expect(service.setRsvp).toHaveBeenCalledWith('s1', 'going');
    expect(list('Going')).toContain('Ana');
    expect(list('No answer')).not.toContain('Ana');
    expect(button("I'm going").getAttribute('aria-pressed')).toBe('true');
  });

  it('rolls back and shows an error if the answer is refused', async () => {
    const { fixture, el, list, button } = await setup(async () => {
      throw new Error('denied');
    });
    button("Can't make it").click();
    await fixture.whenStable();

    expect(list("Can't make it")).not.toContain('Ana');
    expect(list('No answer')).toContain('Ana');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain("Couldn't save your answer");
  });
});
