import { Component, computed, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { GroupService } from '../../core/groups/group.service';

/**
 * App navigation: brand, "My groups", and quick links to each group.
 * On narrow screens it collapses into a top bar (see sidebar.scss).
 */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  private readonly auth = inject(AuthService);
  protected readonly groups = inject(GroupService);

  /** First 8 chars of my anonymous id, so people can tell browsers apart. */
  protected readonly shortId = computed(() => this.auth.userId()?.slice(0, 8) ?? '');

  constructor() {
    // The sidebar renders before any route guard has signed us in, and the
    // anon role can't read groups. So wait until there is a user, then load.
    effect(() => {
      if (this.auth.userId()) void this.groups.loadMyGroups();
    });
  }

  protected initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }
}
