import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

// Temporary: proves anonymous sign-in works. Replaced by GroupList in the next step.
@Component({
  selector: 'app-home-page',
  template: `
    <h1>My groups</h1>
    <p>Signed in anonymously as <code>{{ auth.userId()?.slice(0, 8) }}</code>.</p>
  `,
})
export class HomePage {
  protected readonly auth = inject(AuthService);
}
