import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { GroupService } from '../../core/groups/group.service';
import { GroupDetails } from '../../core/groups/group.model';
import { AvailabilityService } from '../../core/availability/availability.service';
import { addWeeks, dateOfDay, weekStartOf } from '../../core/scheduling/slots';
import { AsyncState } from '../../shared/async-state/async-state';
import { GroupHeatmap } from '../../features/availability/group-heatmap/group-heatmap';
import { MemberList } from '../../features/availability/member-list/member-list';
import { countdownLabel, daysUntil } from '../../shared/dates';
import { AvailabilityGrid } from '../../features/availability/availability-grid/availability-grid';

/** "/groups/:id": my editable availability, the group heatmap, invite link and members. */
@Component({
  selector: 'app-group-page',
  imports: [AsyncState, DatePipe, AvailabilityGrid, GroupHeatmap, MemberList],
  templateUrl: './group.page.html',
  styleUrl: './group.page.scss',
})
export class GroupPage {
  private readonly groups = inject(GroupService);
  protected readonly availability = inject(AvailabilityService);

  /** Bound from the :id route param (withComponentInputBinding). */
  readonly id = input.required<string>();

  // Page-local state: only this page needs the details, so it doesn't live in the service.
  protected readonly group = signal<GroupDetails | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly daysUntil = daysUntil;
  protected readonly countdownLabel = countdownLabel;

  protected readonly thisWeek = weekStartOf(new Date());
  protected readonly weekStart = signal(this.thisWeek);

  constructor() {
    // Re-runs when :id changes (navigating group -> group reuses this component).
    effect(() => void this.load(this.id()));
    // Re-runs when the group or the week changes.
    effect(() => void this.availability.load(this.id(), this.weekStart()));
    // Don't lose an edit made just before leaving the page.
    inject(DestroyRef).onDestroy(() => void this.availability.flush());
  }

  protected async load(id = this.id()): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.group.set(await this.groups.getGroup(id));
    } catch {
      this.error.set("Couldn't load this group.");
    } finally {
      this.loading.set(false);
    }
  }

  protected reloadAvailability(): void {
    void this.availability.load(this.id(), this.weekStart());
  }

  protected changeWeek(delta: number): void {
    this.weekStart.update((w) => addWeeks(w, delta));
  }

  protected goToThisWeek(): void {
    this.weekStart.set(this.thisWeek);
  }

  protected weekEnd(): Date {
    return dateOfDay(this.weekStart(), 6);
  }

  protected weekStartDate(): Date {
    return dateOfDay(this.weekStart(), 0);
  }

  protected inviteLink(group: GroupDetails): string {
    return `${location.origin}/join/${group.inviteCode}`;
  }

  protected async copyInvite(group: GroupDetails): Promise<void> {
    await navigator.clipboard.writeText(this.inviteLink(group));
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }
}
