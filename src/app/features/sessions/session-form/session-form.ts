import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { SessionService } from '../../../core/sessions/session.service';
import { Session } from '../../../core/sessions/session.model';
import { notBlank } from '../../../shared/validators';

/** What the group page passes in when "Schedule this" is clicked. */
export interface SessionFormData {
  groupId: string;
  start: Date;
  durationMinutes: number;
  attendeeNames: string[];
}

/**
 * Confirms a suggestion as a session: topic + location.
 * Opened in a CDK Dialog, which traps focus inside, closes on Escape and
 * returns focus to the button that opened it. Closes with the created Session.
 */
@Component({
  selector: 'app-session-form',
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './session-form.html',
  styleUrl: './session-form.scss',
})
export class SessionForm {
  protected readonly data = inject<SessionFormData>(DIALOG_DATA);
  private readonly dialogRef = inject<DialogRef<Session>>(DialogRef);
  private readonly sessions = inject(SessionService);

  protected readonly end = new Date(this.data.start.getTime() + this.data.durationMinutes * 60_000);

  protected readonly form = inject(NonNullableFormBuilder).group({
    topic: ['', [notBlank, Validators.maxLength(120)]],
    location: ['', Validators.maxLength(120)],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const { topic, location } = this.form.getRawValue();
      const session = await this.sessions.create({
        groupId: this.data.groupId,
        start: this.data.start,
        durationMinutes: this.data.durationMinutes,
        topic: topic.trim(),
        location: location.trim(),
      });
      this.dialogRef.close(session);
    } catch {
      this.error.set("Couldn't save the session. Please try again.");
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.dialogRef.close();
  }
}
