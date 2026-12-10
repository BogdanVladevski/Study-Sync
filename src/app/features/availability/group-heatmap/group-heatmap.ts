import { Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Member } from '../../../core/availability/availability.model';
import { countFreePerSlot, shadeLevel } from '../../../core/scheduling/heatmap';
import {
  DAYS_PER_WEEK, DAY_NAMES, END_VISIBLE_HALF_HOUR, FIRST_VISIBLE_HALF_HOUR,
  dateOfDay, slotIndex, slotLabel, timeLabel,
} from '../../../core/scheduling/slots';

/**
 * Read-only overlay of everyone's availability: each slot is shaded by how
 * many members are free. A plain <table> (not an interactive grid), so
 * screen readers can navigate it with their normal table commands.
 */
@Component({
  selector: 'app-group-heatmap',
  imports: [DatePipe],
  templateUrl: './group-heatmap.html',
  styleUrl: './group-heatmap.scss',
})
export class GroupHeatmap {
  readonly members = input.required<Member[]>();
  readonly slotsByMember = input.required<ReadonlyMap<string, ReadonlySet<number>>>();
  readonly weekStart = input.required<string>();

  protected readonly days = Array.from({ length: DAYS_PER_WEEK }, (_, d) => d);
  protected readonly halfHours = Array.from(
    { length: END_VISIBLE_HALF_HOUR - FIRST_VISIBLE_HALF_HOUR },
    (_, i) => FIRST_VISIBLE_HALF_HOUR + i,
  );
  protected readonly dayNames = DAY_NAMES;
  protected readonly timeLabel = timeLabel;
  protected readonly slotIndex = slotIndex;
  protected readonly legend = [0, 1, 2, 3, 4] as const;

  protected readonly counts = computed(() => countFreePerSlot(this.slotsByMember()));

  /** Members with no saved availability this week: shown separately, not as "busy". */
  protected readonly notFilledIn = computed(() =>
    this.members()
      .filter((m) => (this.slotsByMember().get(m.id)?.size ?? 0) === 0)
      .map((m) => m.displayName)
      .join(', '),
  );

  protected level(slot: number): number {
    return shadeLevel(this.counts()[slot], this.members().length);
  }

  protected dateOf(day: number): Date {
    return dateOfDay(this.weekStart(), day);
  }

  /** "Tuesday 14:00–14:30: 2 of 3 free (Ana, Bogdan)" */
  protected cellLabel(slot: number): string {
    const free = this.members()
      .filter((m) => this.slotsByMember().get(m.id)?.has(slot))
      .map((m) => m.displayName);
    const summary = `${slotLabel(slot)}: ${free.length} of ${this.members().length} free`;
    return free.length ? `${summary} (${free.join(', ')})` : summary;
  }
}
