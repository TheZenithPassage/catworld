import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { Component, ElementRef, inject, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatSuffix, MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';

export function parseBirthYear(value: string): number | null {
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= 1000 && year <= new Date().getFullYear() ? year : null;
}

@Component({
  selector: 'app-cat-birth-field',
  imports: [
    TemporalPicker,
    MatSuffix,
    FormsModule,
    MatCheckbox,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
  ],
  templateUrl: './cat-birth-field.html',
  styles: [
    `
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        min-width: 0;
        gap: 0.25rem 0.5rem;
      }

      mat-form-field {
        flex: 1 1 11rem;
        min-width: 0;
      }

      mat-checkbox {
        max-width: 8rem;
        margin-block-start: 0.35rem;
      }
    `,
  ],
})
export class CatBirthField {
  protected readonly dateField = viewChild<ElementRef<HTMLInputElement>>('birthDateInput');
  readonly text = inject(I18nService).text;
  readonly birthDate = model.required<string>();
  readonly birthYear = model.required<string>();
  readonly yearOnly = model.required<boolean>();
  readonly error = model<string | null>(null);
  readonly disabled = input(false);
  readonly errorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.error() !== null,
  };

  changePrecision(yearOnly: boolean): void {
    if (yearOnly && !this.birthYear() && this.birthDate()) {
      this.birthYear.set(this.birthDate().slice(0, 4));
    }
    this.yearOnly.set(yearOnly);
    this.error.set(null);
  }
}
