import { Component, input, output } from '@angular/core';

/**
 * One consistent way to show the state of any async operation:
 * loading -> error (with Retry) -> empty -> the projected content.
 * Priority is in that order, so a reload that fails still shows the error.
 *
 * Usage:
 *   <app-async-state [loading]="x.loading()" [error]="x.error()"
 *                    [empty]="x.items().length === 0" emptyText="Nothing yet."
 *                    (retry)="x.load()">
 *     ...content...
 *   </app-async-state>
 */
@Component({
  selector: 'app-async-state',
  templateUrl: './async-state.html',
  styleUrl: './async-state.scss',
})
export class AsyncState {
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly empty = input(false);
  readonly loadingText = input('Loading…');
  readonly emptyText = input('Nothing here yet.');

  readonly retry = output<void>();
}
