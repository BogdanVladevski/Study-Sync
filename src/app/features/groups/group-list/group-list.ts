import { Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GroupSummary } from '../../../core/groups/group.model';
import { countdownLabel, daysUntil } from '../../../shared/dates';

/** Presentational list of groups. Knows nothing about Supabase; it just renders its input. */
@Component({
  selector: 'app-group-list',
  imports: [RouterLink, DatePipe],
  templateUrl: './group-list.html',
  styleUrl: './group-list.scss',
})
export class GroupList {
  readonly groups = input.required<GroupSummary[]>();

  protected readonly countdownLabel = countdownLabel;
  protected readonly daysUntil = daysUntil;

  protected initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }
}
