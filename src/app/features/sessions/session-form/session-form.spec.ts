import { TestBed } from '@angular/core/testing';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { vi } from 'vitest';
import { SessionForm, SessionFormData } from './session-form';
import { SessionService } from '../../../core/sessions/session.service';

const data: SessionFormData = {
  groupId: 'g1',
  start: new Date(2026, 11, 15, 14, 0),
  durationMinutes: 90,
  attendeeNames: ['Ana', 'Bogdan'],
};

async function setup() {
  const create = vi.fn(async () => ({ id: 's1' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
      { provide: SessionService, useValue: { create } },
    ],
  });
  const fixture = TestBed.createComponent(SessionForm);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const type = (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { el, create, close, type, submit };
}

describe('SessionForm', () => {
  it('shows the chosen time and who is free', async () => {
    const { el } = await setup();
    expect(el.querySelector('.when')?.textContent).toContain('Tuesday 15 December, 14:00–15:30');
    expect(el.textContent).toContain('Free then: Ana, Bogdan');
  });

  it('saves the suggestion with the trimmed topic and location, then closes', async () => {
    const { create, close, type, submit } = await setup();
    type('sf-topic', '  Past exam 2025  ');
    type('sf-location', ' Library ');
    await submit();

    expect(create).toHaveBeenCalledWith({
      groupId: 'g1',
      start: data.start,
      durationMinutes: 90,
      topic: 'Past exam 2025',
      location: 'Library',
    });
    expect(close).toHaveBeenCalledWith({ id: 's1' });
  });

  it('requires a topic', async () => {
    const { el, create, submit } = await setup();
    await submit();
    expect(create).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter a topic');
  });
});
