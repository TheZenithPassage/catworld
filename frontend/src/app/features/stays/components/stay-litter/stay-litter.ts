import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';
import {
  StayCatSummary,
  StayLitterBreakdown,
  StayLitterChoice,
  StayLitterChoices,
} from '../../models/stay.model';
import { formatPesos } from '../../utils/stay-money.util';

@Component({
  selector: 'app-stay-litter',
  imports: [FormsModule, MatButton, MatFormField, MatInput, MatLabel],
  templateUrl: './stay-litter.html',
  styleUrl: './stay-litter.scss',
})
export class StayLitter {
  private readonly i18n = inject(I18nService);
  private readonly decimalSeparator = computed(
    () =>
      new Intl.NumberFormat(this.i18n.formattingLocale())
        .formatToParts(0.1)
        .find((part) => part.type === 'decimal')?.value ?? '.',
  );

  readonly copy = computed(() => this.i18n.text().stays.pricing.litter);
  readonly unavailable = computed(() => this.i18n.text().stays.pricing.unavailable);
  readonly litter = input.required<StayLitterBreakdown>();
  readonly cats = input.required<StayCatSummary[]>();
  readonly editable = input(false);
  readonly collapseKnownChoices = input(false);
  readonly disabled = input(false);
  readonly updating = input(false);
  readonly choices = input<StayLitterChoices>({});
  readonly choiceChange = output<{ catId: string; choice: StayLitterChoice }>();
  readonly editingCat = signal<string | null>(null);
  readonly options = ['OWN', 'HALF', 'ONE'] as const;
  readonly rows = computed(() => {
    const records = new Map(this.litter().cats.map((cat) => [cat.catId, cat]));
    return this.cats().flatMap(({ catId, name }) => {
      const record = records.get(catId);
      return record ? [{ ...record, name }] : [];
    });
  });

  selectChoice(catId: string, choice: StayLitterChoice): void {
    if (this.collapseKnownChoices()) this.editingCat.set(catId);
    this.choiceChange.emit({ catId, choice });
  }

  formatAmount(value: string): string {
    return formatPesos(value, this.i18n.formattingLocale());
  }

  format(value: string): string {
    return value.replace('.', this.decimalSeparator());
  }
}
