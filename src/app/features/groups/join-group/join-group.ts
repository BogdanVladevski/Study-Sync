import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { notBlank } from '../../../shared/validators';
import { Router, RouterLink } from '@angular/router';
import { GroupService } from '../../../core/groups/group.service';
import { InvalidInviteError } from '../../../core/groups/group.model';

/**
 * "/join/:inviteCode": joining needs only a display name.
 * We can't show the group's name before joining: RLS hides groups from
 * non-members, and adding a "preview by code" API would be one more way to read
 * group data, so we don't.
 */
@Component({
  selector: 'app-join-group',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './join-group.html',
  styleUrl: './join-group.scss',
})
export class JoinGroup {
  private readonly groups = inject(GroupService);
  private readonly router = inject(Router);

  /** From the :inviteCode route param. */
  readonly inviteCode = input.required<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    displayName: ['', [notBlank, Validators.maxLength(40)]],
  });
  protected readonly joining = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async join(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.joining.set(true);
    this.error.set(null);
    try {
      const name = this.form.controls.displayName.value.trim();
      const groupId = await this.groups.join(this.inviteCode(), name);
      // replaceUrl: Back from the group page shouldn't return to the join form.
      await this.router.navigate(['/groups', groupId], { replaceUrl: true });
    } catch (err) {
      this.error.set(
        err instanceof InvalidInviteError
          ? "This invite link isn't valid. Ask the group for a new one."
          : "Couldn't join the group. Check your connection and try again.",
      );
    } finally {
      this.joining.set(false);
    }
  }
}
