import { Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { FirstPriceDecision, FirstPriceReasonCode } from '../../models/stay.model';
import { isValidWholeMoney, sameWholeMoney } from '../../utils/stay-money.util';

export function firstPriceRequestDecision(
  decision: FirstPriceDecision,
  suggestion: string | null,
  carryQuote = false,
): FirstPriceDecision | null {
  const { agreedAmount, reasonCode, reason } = decision;
  if (!isValidWholeMoney(agreedAmount)) return null;
  if (suggestion === null || sameWholeMoney(agreedAmount, suggestion)) return { agreedAmount };
  if (carryQuote) return { agreedAmount, reasonCode: 'QUOTE_CARRIED' };
  if (!reasonCode || (reasonCode === 'OTHER' && !reason?.trim())) return null;
  if (reasonCode === 'DISCOUNT' && BigInt(agreedAmount) > BigInt(suggestion)) return null;
  return {
    agreedAmount,
    reasonCode,
    ...(reasonCode === 'OTHER' ? { reason: reason?.trim() } : {}),
  };
}

@Component({
  selector: 'app-first-price-fields',
  imports: [FormsModule, MatButton, MatFormField, MatInput, MatLabel, MatOption, MatSelect],
  styles: [':host { display: grid; gap: .5rem; }', 'button { justify-self: start; }'],
  template: `
    @let copy = text().stays.pricing;
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{ copy.agreement }}</mat-label>
      <input
        matInput
        inputmode="numeric"
        [disabled]="disabled()"
        [ngModel]="decision().agreedAmount"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="changeAmount($event)"
      />
    </mat-form-field>
    @if (suggestion(); as amount) {
      <button
        mat-stroked-button
        type="button"
        [disabled]="disabled()"
        (click)="changeAmount(amount)"
      >
        {{ copy.useSuggestedAmount }}
      </button>
    }
    @if (decision().agreedAmount && !amountValid()) {
      <p role="status">{{ copy.errors.invalidAmount }}</p>
    }
    @if (needsReason()) {
      @if (carryQuote()) {
        <p>{{ bookingText().quoteCarried }}</p>
      } @else {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ copy.reason }}</mat-label>
          <mat-select
            [disabled]="disabled()"
            [ngModel]="decision().reasonCode"
            [ngModelOptions]="{ standalone: true }"
            (ngModelChange)="changeReasonCode($event)"
          >
            @for (code of reasonOptions(); track code) {
              <mat-option [value]="code">{{ bookingText()[code] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (decision().reasonCode === 'OTHER') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ copy.correctionReason }}</mat-label>
            <textarea
              matInput
              rows="2"
              [disabled]="disabled()"
              [ngModel]="decision().reason ?? ''"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="changeReason($event)"
            ></textarea>
          </mat-form-field>
        }
      }
    }
  `,
})
export class FirstPriceFields {
  private readonly i18n = inject(I18nService);
  readonly text = this.i18n.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'],
  );
  readonly decision = model.required<FirstPriceDecision>();
  readonly suggestion = input<string | null>(null);
  readonly carryQuote = input(false);
  readonly disabled = input(false);
  readonly amountValid = computed(() => isValidWholeMoney(this.decision().agreedAmount));
  readonly needsReason = computed(() => {
    const suggestion = this.suggestion();
    return (
      suggestion !== null &&
      this.amountValid() &&
      !sameWholeMoney(this.decision().agreedAmount, suggestion)
    );
  });
  readonly reasonOptions = computed<FirstPriceReasonCode[]>(() => {
    const suggestion = this.suggestion();
    const codes: FirstPriceReasonCode[] = ['ROUNDING', 'SPECIAL_PRICE'];
    if (
      suggestion !== null &&
      this.amountValid() &&
      BigInt(this.decision().agreedAmount) < BigInt(suggestion)
    ) {
      codes.push('DISCOUNT');
    }
    return [...codes, 'OTHER'];
  });

  changeAmount(agreedAmount: string): void {
    this.decision.set({ agreedAmount });
  }

  changeReasonCode(reasonCode: FirstPriceReasonCode): void {
    this.decision.update(({ agreedAmount }) => ({ agreedAmount, reasonCode }));
  }

  changeReason(reason: string): void {
    this.decision.update((decision) => ({ ...decision, reason }));
  }
}
