import { Component, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  DAYS_PER_WEEK, DAY_NAMES, END_VISIBLE_HALF_HOUR, FIRST_VISIBLE_HALF_HOUR,
  dateOfDay, dayOf, halfHourOf, slotIndex, slotLabel, timeLabel,
} from '../../../core/scheduling/slots';

type DragMode = 'add' | 'remove';

/**
 * Weekly grid of 30-minute slots: shows a set of slots and, when `editable`,
 * lets the user change it. Presentational: it never saves anything itself;
 * it emits the new set via `slotsChange` and the parent decides what to do.
 *
 * Pointer: one Pointer Events code path for mouse, touch and pen. Pressing a
 * cell decides the mode for the whole drag: pressing a free cell paints "free",
 * pressing a selected cell erases. Cells passed over during the drag follow that mode.
 *
 * Keyboard: roving tabindex (only the focused cell is in the Tab order), so
 * Tab moves past the grid in one step and arrows move inside it. Space/Enter toggles.
 * Shift+arrows select a range: the cell where you pressed Shift is the anchor,
 * and its state (free / not free) is spread over the rectangle from the anchor
 * to the focused cell. Mark one cell with Space, then Shift+arrow to extend it.
 */
@Component({
  selector: 'app-availability-grid',
  imports: [DatePipe],
  templateUrl: './availability-grid.html',
  styleUrl: './availability-grid.scss',
  host: {
    // Finish a drag even if the pointer is released outside the grid.
    '(document:pointerup)': 'endDrag()',
    '(document:pointercancel)': 'endDrag()',
    // Releasing Shift ends a keyboard range selection.
    '(keyup.shift)': 'rangeAnchor = null',
  },
})
export class AvailabilityGrid {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly slots = input.required<ReadonlySet<number>>();
  readonly editable = input(false);
  /** Monday `YYYY-MM-DD`, used to show dates in the column headers. */
  readonly weekStart = input.required<string>();
  /** Accessible name of the grid, e.g. "My availability". */
  readonly label = input('Availability');

  readonly slotsChange = output<ReadonlySet<number>>();

  constructor() {
    // If the focused cell's day is hidden (e.g. a different day tab on mobile),
    // move the Tab stop to the same time on the first visible day.
    effect(() => {
      const days = this.days();
      const focused = this.focusedSlot();
      if (!days.includes(dayOf(focused))) {
        this.focusedSlot.set(slotIndex(days[0] ?? 0, halfHourOf(focused)));
      }
    });
  }

  /** Which days (0 = Monday) to show: all 7 on desktop, one on phones. */
  readonly days = input<readonly number[]>(ALL_DAYS);
  protected readonly halfHours = Array.from(
    { length: END_VISIBLE_HALF_HOUR - FIRST_VISIBLE_HALF_HOUR },
    (_, i) => FIRST_VISIBLE_HALF_HOUR + i,
  );
  protected readonly dayNames = DAY_NAMES;
  protected readonly timeLabel = timeLabel;
  protected readonly slotIndex = slotIndex;

  /** The one cell with tabindex=0. Starts at Monday 07:00. */
  protected readonly focusedSlot = signal(slotIndex(0, FIRST_VISIBLE_HALF_HOUR));

  /** Start of a Shift+arrow range: the anchor cell, its state, and the slots before the range. */
  protected rangeAnchor: { slot: number; free: boolean; base: ReadonlySet<number> } | null = null;

  /** While dragging, edits go into a draft that is emitted once on release. */
  private readonly drag = signal<{ mode: DragMode; draft: Set<number> } | null>(null);

  /** What the cells show: the drag draft if dragging, otherwise the input. */
  protected readonly shown = computed<ReadonlySet<number>>(() => this.drag()?.draft ?? this.slots());

  protected dateOf(day: number): Date {
    return dateOfDay(this.weekStart(), day);
  }

  protected isToday(day: number): boolean {
    return this.dateOf(day).toDateString() === new Date().toDateString();
  }

  protected cellLabel(slot: number): string {
    return `${slotLabel(slot)}, ${this.shown().has(slot) ? 'free' : 'not free'}`;
  }

  // ---- pointer -------------------------------------------------------------

  protected onPointerDown(event: PointerEvent, slot: number): void {
    if (!this.editable() || event.button !== 0) return;
    event.preventDefault(); // no text selection / native drag while painting

    // Touch pointers are implicitly "captured" by the element they started on,
    // so later events would all target that first cell. Releasing the capture
    // lets us find the cell under the finger as it moves.
    const target = event.target as Element;
    if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId);

    const mode: DragMode = this.slots().has(slot) ? 'remove' : 'add';
    this.drag.set({ mode, draft: new Set(this.slots()) });
    this.paint(slot);
    this.focusCell(slot);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.drag()) return;
    // elementFromPoint works the same for mouse and touch.
    const cell = document.elementFromPoint?.(event.clientX, event.clientY)?.closest<HTMLElement>('[data-slot]');
    if (cell && this.host.nativeElement.contains(cell)) this.paint(Number(cell.dataset['slot']));
  }

  protected endDrag(): void {
    const drag = this.drag();
    if (!drag) return;
    this.drag.set(null);
    if (!sameSet(drag.draft, this.slots())) this.slotsChange.emit(drag.draft);
  }

  private paint(slot: number): void {
    const drag = this.drag();
    if (!drag) return;
    const has = drag.draft.has(slot);
    if (drag.mode === 'add' && !has) drag.draft.add(slot);
    else if (drag.mode === 'remove' && has) drag.draft.delete(slot);
    else return;
    // New Set so the computed `shown` sees a changed value and re-renders.
    this.drag.set({ mode: drag.mode, draft: new Set(drag.draft) });
  }

  // ---- keyboard ------------------------------------------------------------

  protected onKeyDown(event: KeyboardEvent): void {
    const slot = this.focusedSlot();
    const day = dayOf(slot);
    const half = halfHourOf(slot);

    const moves: Record<string, [number, number]> = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault(); // don't scroll the page
      // Left/right move between the *visible* days only.
      const days = this.days();
      const nextDay = days[clamp(days.indexOf(day) + move[0], 0, days.length - 1)] ?? day;
      const nextHalf = clamp(half + move[1], FIRST_VISIBLE_HALF_HOUR, END_VISIBLE_HALF_HOUR - 1);
      const next = slotIndex(nextDay, nextHalf);
      if (event.shiftKey && this.editable()) {
        this.rangeAnchor ??= { slot, free: this.slots().has(slot), base: this.slots() };
        this.applyRange(this.rangeAnchor, next);
      } else {
        this.rangeAnchor = null;
      }
      this.focusCell(next);
      return;
    }

    if ((event.key === ' ' || event.key === 'Enter') && this.editable()) {
      event.preventDefault();
      const next = new Set(this.slots());
      if (next.has(slot)) next.delete(slot);
      else next.add(slot);
      this.slotsChange.emit(next);
    }
  }

  /** Set every cell in the rectangle anchor..to to the anchor's state. */
  private applyRange(anchor: { slot: number; free: boolean; base: ReadonlySet<number> }, to: number): void {
    // Start from the slots as they were when Shift was pressed, so shrinking
    // the range (arrowing back) restores the cells it no longer covers.
    const next = new Set(anchor.base);
    const [d1, d2] = [dayOf(anchor.slot), dayOf(to)].sort((a, b) => a - b);
    const [h1, h2] = [halfHourOf(anchor.slot), halfHourOf(to)].sort((a, b) => a - b);
    for (let d = d1; d <= d2; d++) {
      for (let h = h1; h <= h2; h++) {
        if (anchor.free) next.add(slotIndex(d, h));
        else next.delete(slotIndex(d, h));
      }
    }
    if (!sameSet(next, this.slots())) this.slotsChange.emit(next);
  }

  private focusCell(slot: number): void {
    this.focusedSlot.set(slot);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-slot="${slot}"]`)?.focus();
  }
}

const ALL_DAYS: readonly number[] = Array.from({ length: DAYS_PER_WEEK }, (_, d) => d);

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}
