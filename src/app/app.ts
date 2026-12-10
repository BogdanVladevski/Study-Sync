import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

/** Root shell: a header plus the routed page. All real UI lives in feature components. */
@Component({
  imports: [RouterOutlet, RouterLink],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {}
