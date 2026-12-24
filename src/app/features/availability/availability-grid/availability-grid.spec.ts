import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AvailabilityGrid } from './availability-grid';
import { slotIndex } from '../../../core/scheduling/slots';

const MON_0700 = slotIndex(0, 14);
const MON_0730 = slotIndex(0, 15);
const TUE_0700 = slotIndex(1, 14);

async function render(slots: number[], editable: boolean, days?: number[]) {
  const fixture = TestBed.createComponent(AvailabilityGrid);
  if (days) fixture.componentRef.setInput('days', days);
  fixture.componentRef.setInput('slots', new Set(slots));
  fixture.componentRef.setInput('editable', editable);
  fixture.componentRef.setInput('weekStart', '2026-12-14');
  const emitted: ReadonlySet<number>[] = [];
  fixture.componentInstance.slotsChange.subscribe((s) => emitted.push(s));
  await fixture.whenStable();

  const el = fixture.nativeElement as HTMLElement;
  const cell = (slot: number) => el.querySelector<HTMLElement>(`[data-slot="${slot}"]`)!;
  const key = async (k: string, shiftKey = false) => {
    el.querySelector('[role=grid]')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));
    await fixture.whenStable();
  };
  const releaseShift = async () => {
    fixture.nativeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    await fixture.whenStable();
  };
  // Like the real parent: feed emitted slots back in as the new input.
  fixture.componentInstance.slotsChange.subscribe((s) => fixture.componentRef.setInput('slots', s));
  const pointer = async (type: string, target: EventTarget, init: PointerEventInit = {}) => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, ...init }));
    await fixture.whenStable();
  };
  return { el, cell, key, pointer, emitted, releaseShift };
}

describe('AvailabilityGrid', () => {
  // The drag test fakes document.elementFromPoint; don't leak that into other tests.
  afterEach(() => Reflect.deleteProperty(document, 'elementFromPoint'));

  it('labels every cell with day, time and state', async () => {
    const { cell } = await render([MON_0700], true);
    expect(cell(MON_0700).getAttribute('aria-label')).toBe('Monday 07:00–07:30, free');
    expect(cell(TUE_0700).getAttribute('aria-label')).toBe('Tuesday 07:00–07:30, not free');
    expect(cell(MON_0700).getAttribute('aria-selected')).toBe('true');
  });

  describe('keyboard', () => {
    it('keeps exactly one cell in the Tab order and moves it with arrows', async () => {
      const { el, cell, key } = await render([], true);
      expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
      expect(cell(MON_0700).tabIndex).toBe(0);

      await key('ArrowRight');
      expect(cell(TUE_0700).tabIndex).toBe(0);
      expect(document.activeElement).toBe(cell(TUE_0700));

      await key('ArrowLeft');
      await key('ArrowDown');
      expect(cell(MON_0730).tabIndex).toBe(0);
    });

    it('does not move past the edges of the grid', async () => {
      const { cell, key } = await render([], true);
      await key('ArrowUp'); // already at 07:00
      await key('ArrowLeft'); // already at Monday
      expect(cell(MON_0700).tabIndex).toBe(0);
    });

    it('selects a rectangle with Shift+arrows, spreading the anchor cell\'s state', async () => {
      const { key, emitted } = await render([], true);
      await key(' '); // Monday 07:00 free (the anchor)
      await key('ArrowDown', true); // + Monday 07:30
      await key('ArrowRight', true); // + Tuesday 07:00 and 07:30

      const last = [...emitted.at(-1)!].sort((a, b) => a - b);
      expect(last).toEqual([MON_0700, MON_0730, TUE_0700, slotIndex(1, 15)].sort((a, b) => a - b));
    });

    it('shrinks the range again when arrowing back, restoring the cells', async () => {
      const { key, emitted } = await render([], true);
      await key(' ');
      await key('ArrowRight', true);
      await key('ArrowLeft', true);
      expect([...emitted.at(-1)!]).toEqual([MON_0700]);
    });

    it('clears a range when the anchor cell is not free', async () => {
      const { key, emitted } = await render([MON_0730, TUE_0700], true);
      // Anchor Monday 07:00 is not free, so the range is cleared.
      await key('ArrowDown', true);
      await key('ArrowRight', true);
      expect([...emitted.at(-1)!]).toEqual([]);
    });

    it('starts a new range after Shift is released', async () => {
      const { key, emitted, releaseShift } = await render([], true);
      await key(' ');
      await key('ArrowDown', true); // range 1: Mon 07:00-07:30 free
      await releaseShift();
      await key('ArrowRight'); // move to Tue 07:30 (not free) without Shift
      await key('ArrowUp', true); // range 2 anchored at Tue 07:30 (not free): clears Tue 07:00-07:30
      expect([...emitted.at(-1)!].sort((a, b) => a - b)).toEqual([MON_0700, MON_0730]);
    });

    it('toggles the focused slot with Space', async () => {
      const { key, emitted } = await render([TUE_0700], true);
      await key(' ');
      expect([...emitted[0]].sort()).toEqual([MON_0700, TUE_0700].sort());
    });
  });

  describe('pointer', () => {
    it('marks a slot free with a click (press + release)', async () => {
      const { cell, pointer, emitted } = await render([], true);
      await pointer('pointerdown', cell(MON_0700));
      await pointer('pointerup', document);
      expect([...emitted[0]]).toEqual([MON_0700]);
    });

    it('drags from a free cell to erase every cell passed over', async () => {
      const { el, cell, pointer, emitted } = await render([MON_0700, MON_0730, TUE_0700], true);
      // jsdom has no layout, so tell it which cell is "under the pointer".
      document.elementFromPoint = vi.fn(() => cell(MON_0730));

      await pointer('pointerdown', cell(MON_0700)); // starts on a free cell -> erase mode
      await pointer('pointermove', el.querySelector('[role=grid]')!);
      await pointer('pointerup', document);

      expect([...emitted[0]]).toEqual([TUE_0700]);
      expect(emitted).toHaveLength(1); // one emit per drag, not per cell
    });
  });

  describe('one-day view (mobile)', () => {
    it('renders only the chosen day and keeps keyboard focus inside it', async () => {
      const WED_0700 = slotIndex(2, 14);
      const { el, cell, key } = await render([], true, [2]);

      expect(el.querySelectorAll('[role=columnheader]')).toHaveLength(2); // time + Wednesday
      expect(cell(MON_0700)).toBeNull();
      // The Tab stop moved from the hidden Monday to Wednesday.
      expect(cell(WED_0700).tabIndex).toBe(0);

      await key('ArrowLeft');
      await key('ArrowRight');
      expect(cell(WED_0700).tabIndex).toBe(0); // no hidden day to move to
    });
  });

  describe('read-only (another member\'s data)', () => {
    it('shows the slots but ignores pointer and keyboard edits', async () => {
      const { el, cell, key, pointer, emitted } = await render([MON_0700], false);

      expect(el.querySelector('[role=grid]')!.getAttribute('aria-readonly')).toBe('true');
      expect(cell(MON_0700).classList).toContain('cell--free');

      await pointer('pointerdown', cell(TUE_0700));
      await pointer('pointerup', document);
      await key(' ');
      await key('Enter');

      expect(emitted).toHaveLength(0);
      expect(cell(TUE_0700).classList).not.toContain('cell--free');
    });

    it('can still be explored with the arrow keys', async () => {
      const { cell, key } = await render([], false);
      await key('ArrowRight');
      expect(cell(TUE_0700).tabIndex).toBe(0);
    });
  });
});
