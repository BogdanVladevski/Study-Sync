import { Component, input } from '@angular/core';

// Temporary shell; the grid, heatmap and suggestions are added in later steps.
@Component({
  selector: 'app-group-page',
  template: `<h1>Group</h1><p>Group <code>{{ id() }}</code></p>`,
})
export class GroupPage {
  /** Bound from the :id route param (withComponentInputBinding). */
  readonly id = input.required<string>();
}
