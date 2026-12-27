import { Component, computed, inject, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { CatProfileOptionField } from '../../../../shared/cat-profile-options/cat-profile-option-field';
import type { CatProfileOption } from '../../../../shared/cat-profile-options/cat-profile-options.service';
import { catLitterChoice, catOwnLitterDetail } from '../../utils/cat-litter-label';
import { CatLitterPreference } from '../../models/cat.model';

@Component({
  selector: 'app-cat-care-fields',
  imports: [FormsModule, MatFormField, MatHint, MatInput, MatLabel, CatProfileOptionField],
  templateUrl: './cat-care-fields.html',
  styles: [':host { display: contents; }', 'mat-form-field { width: 100%; min-width: 0; }'],
})
export class CatCareFields {
  readonly text = inject(I18nService).text;
  readonly disabled = input(false);
  readonly litterBrand = model.required<string>();
  readonly litterPreference = model<CatLitterPreference | null>();
  readonly litterOptionId = input<string>();
  readonly legacyLitter = input('');
  readonly selectionUnavailable = input(false);
  readonly selectionChanged = input(false);
  readonly litterTextEdited = output<string>();
  readonly litterOptionChosen = output<CatProfileOption>();
  readonly litterSelectionCleared = output<void>();
  readonly choice = computed(() => {
    const preference = this.litterPreference();
    return preference === undefined
      ? catLitterChoice(this.litterBrand())
      : (preference?.toLowerCase() ?? '');
  });
  readonly ownDetail = computed(() =>
    this.litterPreference() === 'OWN' ? this.litterBrand() : catOwnLitterDetail(this.litterBrand()),
  );
  changeChoice(choice: 'shared' | 'own' | ''): void {
    if (choice === this.choice()) return;
    this.litterPreference.set(choice === 'own' ? 'OWN' : choice === 'shared' ? 'SHARED' : null);
    this.litterBrand.set(choice === '' ? this.legacyLitter() : '');
    this.litterSelectionCleared.emit();
  }

  changeOwnDetail(detail: string): void {
    this.litterPreference.set('OWN');
    this.litterTextEdited.emit(detail);
  }

  chooseOwnDetail(option: CatProfileOption): void {
    this.litterPreference.set('OWN');
    this.litterOptionChosen.emit(option);
  }
}
