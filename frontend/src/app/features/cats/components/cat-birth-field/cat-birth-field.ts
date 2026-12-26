import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import type { IncompleteTemporalDraft } from '../../../../shared/temporal-picker/temporal-segments';
import { Component, inject, input, model, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { fieldErrorMatcher } from '../../../../shared/forms/form-field-error';

@Component({
  selector: 'app-cat-birth-field',
  imports: [TemporalPicker, FormsModule, MatCheckbox, MatError, MatFormField, MatInput, MatLabel],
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
  private readonly dateEditor = viewChild(TemporalPicker);
  readonly text = inject(I18nService).text;
  readonly birthDate = model.required<string>();
  readonly birthYear = model.required<string>();
  readonly yearOnly = model.required<boolean>();
  readonly error = input<string | null>(null);
  readonly disabled = input(false);
  readonly restoredDraft = input<IncompleteTemporalDraft>();
  readonly errorStateMatcher = fieldErrorMatcher(this.error);

  get badInput(): boolean {
    return this.dateEditor()?.badInput ?? false;
  }

  captureIncompleteDraft(): IncompleteTemporalDraft | undefined {
    return this.dateEditor()?.captureIncompleteDraft();
  }

  changePrecision(yearOnly: boolean): void {
    this.birthYear.set(yearOnly && !this.badInput ? this.birthDate().split('-', 1)[0] : '');
    this.yearOnly.set(yearOnly);
  }
}
