import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-member-page',
  imports: [RouterLink],
  template: `
    <h1>You're not a member of this group</h1>
    <p>
      Ask someone in the group for the invite link. If you joined before on another
      device or cleared your browser data, you'll need to join again: your
      identity is stored in this browser.
    </p>
    <a routerLink="/">Back to my groups</a>
  `,
})
export class NotMemberPage {}
