import { Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { GroupService } from '../../core/groups/group.service';
import { GroupDetails } from '../../core/groups/group.model';
import { AsyncState } from '../../shared/async-state/async-state';

/** "/groups/:id": group header + invite link. Grid, heatmap, suggestions come next. */
@Component({
  selector: 'app-group-page',
  imports: [AsyncState, DatePipe],
  templateUrl: './group.page.html',
  styleUrl: './group.page.scss',
})
export class GroupPage {
  private readonly groups = inject(GroupService);

  /** Bound from the :id route param (withComponentInputBinding). */
  readonly id = input.required<string>();

  // Page-local state: only this page needs the details, so it doesn't live in the service.
  protected readonly group = signal<GroupDetails | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly copied = signal(false);

  constructor() {
    // Re-runs when :id changes (navigating group -> group reuses this component).
    effect(() => void this.load(this.id()));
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

  protected inviteLink(group: GroupDetails): string {
    return `${location.origin}/join/${group.inviteCode}`;
  }

  protected async copyInvite(group: GroupDetails): Promise<void> {
    await navigator.clipboard.writeText(this.inviteLink(group));
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }
}
