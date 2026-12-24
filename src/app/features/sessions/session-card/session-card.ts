import { Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Session } from '../../../core/sessions/session.model';
import { countdownLabel, daysUntil, toLocalIsoDate } from '../../../shared/dates';

/** One confirmed session in the upcoming list. Links to its details page. */
@Component({
  selector: 'app-session-card',
  imports: [DatePipe, RouterLink],
  templateUrl: './session-card.html',
  styleUrl: './session-card.scss',
})
export class SessionCard {
  readonly session = input.required<Session>();

  protected readonly start = computed(() => new Date(this.session().startTime));
  protected readonly end = computed(
    () => new Date(this.start().getTime() + this.session().durationMinutes * 60_000),
  );
  protected readonly going = computed(() => this.session().rsvps.filter((r) => r.status === 'going').length);
  protected readonly when = computed(() => countdownLabel(daysUntil(toLocalIsoDate(this.start()))));
}
