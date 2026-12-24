import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AvailabilityService } from '../../core/availability/availability.service';
import { SessionService } from '../../core/sessions/session.service';
import { Session } from '../../core/sessions/session.model';
import { RsvpStatus, summarizeRsvps, withRsvp } from '../../core/sessions/rsvp';
import { slotIndex, weekStartOf } from '../../core/scheduling/slots';
import { AsyncState } from '../../shared/async-state/async-state';
import { countdownLabel, daysUntil, toLocalIsoDate } from '../../shared/dates';

/**
 * "/groups/:id/sessions/:sessionId": one session, who's coming (RSVPs, live),
 * and who said they're free for it (from the availability of that week).
 */
@Component({
  selector: 'app-session-page',
  imports: [AsyncState, DatePipe, RouterLink],
  templateUrl: './session.page.html',
  styleUrl: './session.page.scss',
})
export class SessionPage {
  private readonly sessions = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly availability = inject(AvailabilityService);

  readonly id = input.required<string>();
  readonly sessionId = input.required<string>();

  protected readonly session = signal<Session | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly deleteError = signal<string | null>(null);

  protected readonly start = computed(() => new Date(this.session()?.startTime ?? 0));
  protected readonly end = computed(
    () => new Date(this.start().getTime() + (this.session()?.durationMinutes ?? 0) * 60_000),
  );
  protected readonly isMine = computed(() => this.session()?.createdBy === this.auth.userId());
  protected readonly creator = computed(
    () => this.availability.members().find((m) => m.userId === this.session()?.createdBy)?.displayName ?? 'Someone',
  );
  /** Everyone's answers, split into going / not going / no answer. */
  protected readonly rsvps = computed(() => summarizeRsvps(this.availability.members(), this.session()?.rsvps ?? []));
  protected readonly myStatus = computed<RsvpStatus | null>(() => {
    const me = this.availability.me();
    return this.session()?.rsvps.find((r) => r.memberId === me?.id)?.status ?? null;
  });
  protected readonly rsvpSaving = signal(false);
  protected readonly rsvpError = signal<string | null>(null);

  protected readonly countdown = computed(() => countdownLabel(daysUntil(toLocalIsoDate(this.start()))));

  /** Members free for every half hour of the session, according to their grid. */
  protected readonly freeMembers = computed(() => {
    const session = this.session();
    if (!session) return [];
    const s = this.start();
    // getDay(): Sunday = 0, but our week starts on Monday = 0.
    const first = slotIndex((s.getDay() + 6) % 7, s.getHours() * 2 + Math.floor(s.getMinutes() / 30));
    const slots = Array.from({ length: Math.ceil(session.durationMinutes / 30) }, (_, i) => first + i);
    return this.availability
      .members()
      .filter((m) => {
        const mine = this.availability.slotsByMember().get(m.id);
        return !!mine && slots.every((x) => mine.has(x));
      })
      .map((m) => m.displayName);
  });
  protected readonly freeNames = computed(() => new Set(this.freeMembers()));

  constructor() {
    effect(() => void this.load(this.sessionId()));
    // Live answers: when anyone (including me in another tab) answers,
    // fetch the session again. untracked: only sessionId restarts this.
    effect((onCleanup) => {
      const id = this.sessionId();
      const stop = untracked(() => this.sessions.watchRsvps(id, () => void this.refreshRsvps(id)));
      onCleanup(stop);
    });
  }

  private async refreshRsvps(id: string): Promise<void> {
    try {
      const fresh = await this.sessions.get(id);
      if (id === this.sessionId()) this.session.update((s) => (s ? { ...s, rsvps: fresh.rsvps } : s));
    } catch {
      /* deleted meanwhile, or offline: keep what we show */
    }
  }

  /**
   * Answer "going" / "can't make it". Shown straight away (optimistic) and
   * rolled back if the database refuses or the request fails.
   */
  protected async answer(status: RsvpStatus): Promise<void> {
    const session = this.session();
    const me = this.availability.me();
    if (!session || !me || this.rsvpSaving()) return;
    const before = session.rsvps;
    this.session.set({ ...session, rsvps: withRsvp(before, me.id, status) });
    this.rsvpSaving.set(true);
    this.rsvpError.set(null);
    try {
      await this.sessions.setRsvp(session.id, status);
    } catch {
      this.session.update((s) => (s ? { ...s, rsvps: before } : s));
      this.rsvpError.set("Couldn't save your answer. Please try again.");
    } finally {
      this.rsvpSaving.set(false);
    }
  }

  protected async load(sessionId = this.sessionId()): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const session = await this.sessions.get(sessionId);
      this.session.set(session);
      // Availability of the week the session is in, to show who's free.
      void this.availability.load(this.id(), weekStartOf(new Date(session.startTime)));
    } catch {
      this.error.set("Couldn't load this session. It may have been deleted.");
    } finally {
      this.loading.set(false);
    }
  }

  protected async remove(): Promise<void> {
    if (!confirm('Delete this session for everyone?')) return;
    this.deleteError.set(null);
    try {
      await this.sessions.delete(this.sessionId());
      await this.router.navigate(['/groups', this.id()]);
    } catch {
      this.deleteError.set("Couldn't delete the session.");
    }
  }
}
