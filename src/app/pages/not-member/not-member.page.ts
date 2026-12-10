import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-member-page',
  imports: [RouterLink],
  template: `
    <section class="card center-card" aria-labelledby="not-member-heading">
      <span class="center-card__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="10.5" width="16" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
      </span>
      <h1 id="not-member-heading">You're not a member of this group</h1>
      <p class="subtitle">
        Ask someone in the group for the invite link. If you joined before on another
        device or cleared your browser data, you'll need to join again: your
        identity is stored in this browser.
      </p>
      <p class="center-card__action"><a routerLink="/" class="btn">Back to my groups</a></p>
    </section>
  `,
})
export class NotMemberPage {}
