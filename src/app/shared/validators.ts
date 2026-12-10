import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Like Validators.required, but also rejects whitespace-only input.
 * (`required` treats "   " as filled in; the database would then reject the
 * trimmed empty name and the user would only see a generic error.)
 */
export function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { blank: true };
}
