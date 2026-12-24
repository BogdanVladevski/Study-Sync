import { Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Member } from '../../../core/availability/availability.model';
import { Suggestion } from '../../../core/scheduling/suggest';
import { DAY_NAMES, dateOfDay, halfHourOf, timeLabel } from '../../../core/scheduling/slots';

interface SuggestionView {
  suggestion: Suggestion;
  date: Date;
  dayName: string;
  time: string;
  attendees: string[];
  busy: string[];
  notFilledIn: string[];
}

/**
 * The top suggested session times, with who can and can't come.
 * Presentational: suggestions are computed by the pure algorithm in
 * core/scheduling; this component only turns member ids into names.
 */
@Component({
  selector: 'app-suggestion-list',
  imports: [DatePipe],
  templateUrl: './suggestion-list.html',
  styleUrl: './suggestion-list.scss',
})
export class SuggestionList {
  readonly suggestions = input.required<Suggestion[]>();
  readonly members = input.required<Member[]>();
  readonly weekStart = input.required<string>();
  /** Shown in the empty message. */
  readonly minAttendees = input(1);

  /** Show the "Schedule this" button (the parent must handle `schedule`). */
  readonly canSchedule = input(false);
  /** "Schedule this" was clicked for a suggestion. */
  readonly schedule = output<Suggestion>();

  protected readonly views = computed<SuggestionView[]>(() => {
    const names = new Map(this.members().map((m) => [m.id, m.displayName]));
    const nameOf = (id: string) => names.get(id) ?? 'Unknown';
    return this.suggestions().map((s) => {
      const startHalf = halfHourOf(s.startSlot);
      return {
        suggestion: s,
        date: dateOfDay(this.weekStart(), s.day),
        dayName: DAY_NAMES[s.day],
        // End label from the length, so a session ending at midnight reads "24:00".
        time: `${timeLabel(startHalf)}–${timeLabel(startHalf + (s.endSlot - s.startSlot))}`,
        attendees: s.attendees.map(nameOf),
        busy: s.busy.map(nameOf),
        notFilledIn: s.notFilledIn.map(nameOf),
      };
    });
  });
}
