import { Component, inject, OnInit, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { notBlank } from '../../shared/validators';
import { Router } from '@angular/router';
import { GroupService } from '../../core/groups/group.service';
import { AsyncState } from '../../shared/async-state/async-state';
import { GroupList } from '../../features/groups/group-list/group-list';

/** "/": the groups I'm in, plus a form to start a new one. */
@Component({
  selector: 'app-home-page',
  imports: [ReactiveFormsModule, AsyncState, GroupList],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage implements OnInit {
  protected readonly groups = inject(GroupService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [notBlank, Validators.maxLength(80)]],
    course: ['', Validators.maxLength(80)],
    examDate: [''],
    displayName: ['', [notBlank, Validators.maxLength(40)]],
  });

  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);

  ngOnInit(): void {
    void this.groups.loadMyGroups();
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched(); // reveal the validation messages
      return;
    }
    const { name, course, examDate, displayName } = this.form.getRawValue();

    this.creating.set(true);
    this.createError.set(null);
    try {
      const id = await this.groups.create({
        name: name.trim(),
        course: course.trim(),
        examDate: examDate || null,
        displayName: displayName.trim(),
      });
      await this.router.navigate(['/groups', id]);
    } catch {
      this.createError.set("Couldn't create the group. Please try again.");
    } finally {
      this.creating.set(false);
    }
  }
}
