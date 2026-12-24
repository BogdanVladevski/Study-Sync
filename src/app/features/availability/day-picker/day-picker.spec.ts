import { TestBed } from '@angular/core/testing';
import { DayPicker } from './day-picker';

describe('DayPicker', () => {
  it('marks the selected day as pressed and emits the clicked day', async () => {
    const fixture = TestBed.createComponent(DayPicker);
    fixture.componentRef.setInput('weekStart', '2026-12-14');
    fixture.componentRef.setInput('selected', 1);
    const picked: number[] = [];
    fixture.componentInstance.selectedChange.subscribe((d) => picked.push(d));
    await fixture.whenStable();

    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    expect(buttons).toHaveLength(7);
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[1].getAttribute('aria-label')).toBe('Tuesday 15 December');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');

    buttons[4].click();
    expect(picked).toEqual([4]);
  });
});
