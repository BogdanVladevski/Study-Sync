import { Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DAYS_PER_WEEK, DAY_NAMES, dateOfDay } from '../../../core/scheduling/slots';

/**
 * Day switcher for the mobile layout: one button per day, the selected one
 * has aria-pressed="true". Toggle buttons rather than ARIA tabs, because one
 * picker controls two views at once (my grid and the heatmap), which doesn't
 * match the one-tab-one-panel tabs pattern.
 */
@Component({
  selector: 'app-day-picker',
  imports: [DatePipe],
  templateUrl: './day-picker.html',
  styleUrl: './day-picker.scss',
})
export class DayPicker {
  readonly weekStart = input.required<string>();
  readonly selected = input.required<number>();
  readonly selectedChange = output<number>();

  protected readonly days = Array.from({ length: DAYS_PER_WEEK }, (_, d) => d);
  protected readonly dayNames = DAY_NAMES;

  protected dateOf(day: number): Date {
    return dateOfDay(this.weekStart(), day);
  }
}
