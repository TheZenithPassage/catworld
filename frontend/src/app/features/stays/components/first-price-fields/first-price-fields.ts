import { Component, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuoteDraft, StayQuoteRoundingSelection } from '../../models/stay-quote.model';
import type { FirstPriceDecision, FirstPriceReasonCode } from '../../models/stay.model';
import { formatPesos, isValidWholeMoney, sameWholeMoney } from '../../utils/stay-money.util';

function firstPriceRequestDecision(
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

// The reference comes from the server. Only this editor decides the amount sent for agreement.
export class FirstPriceEditor {
  readonly decision = signal<FirstPriceDecision>({ agreedAmount: '' });
  readonly quote = signal<StayQuoteDraft | null>(null);
  readonly suggestion = computed(() => this.quote()?.preview.subtotal ?? null);
  readonly carried = computed(() => this.decision().reasonCode === 'QUOTE_CARRIED');
  readonly request = computed(
    () =>
      this.quote() && firstPriceRequestDecision(this.decision(), this.suggestion(), this.carried()),
  );
  chosen = false;
  previous?: StayQuoteDraft;
  invalidEntry = false;
  private quotedAdjustment: bigint | null = null;

  get fromQuote(): boolean {
    return this.quotedAdjustment !== null;
  }

  restore(
    decision: FirstPriceDecision,
    chosen: boolean,
    previous?: StayQuoteDraft,
    quotedAdjustment: string | null = null,
    invalidEntry = false,
  ): void {
    this.previous = previous;
    this.chosen = chosen;
    this.quotedAdjustment = quotedAdjustment === null ? null : BigInt(quotedAdjustment);
    this.invalidEntry = invalidEntry;
    this.decision.set(decision);
  }

  choose(decision: FirstPriceDecision): void {
    this.quotedAdjustment = null;
    this.invalidEntry = !isValidWholeMoney(decision.agreedAmount);
    this.chosen = true;
    this.decision.set(decision);
  }

  round(selection: StayQuoteRoundingSelection | null): void {
    if (!selection) {
      this.quotedAdjustment = null;
      this.chosen = false;
      this.invalidEntry = false;
      this.decision.set({ agreedAmount: this.suggestion() ?? '' });
      return;
    }
    // Rounding can be offered before the estimate is ready for commitment.
    this.previous = selection.reference;
    this.choose({ agreedAmount: selection.total, reasonCode: 'ROUNDING' });
  }

  refresh(): void {
    this.chosen = true;
    this.quote.set(null);
  }

  update(draft: StayQuoteDraft | null): void {
    this.quote.set(draft);
    if (!draft) return;
    const previous = this.previous;
    this.previous = draft;
    if (!this.chosen) {
      this.decision.set({ agreedAmount: draft.preview.subtotal ?? '' });
      return;
    }

    const decision = this.decision();
    // Leave invalid user input untouched. A computed negative total can recover when an
    // extra is restored, but is never a valid request while negative.
    if (!previous || this.invalidEntry || !/^-?\d+$/.test(decision.agreedAmount)) return;
    const before = previous.request;
    const after = draft.request;
    const was = previous.preview;
    const now = draft.preview;
    // The preview drops an expired selection automatically. Switching back to the
    // default is an operator edit only if the previous option is still available.
    const changedRate =
      before.selectedRateEffectiveFrom !== after.selectedRateEffectiveFrom &&
      (after.selectedRateEffectiveFrom !== undefined ||
        now.rateOptions.some(
          (option) => option.effectiveFrom === before.selectedRateEffectiveFrom,
        ));
    const accommodationChanged =
      before.startAt !== after.startAt ||
      before.endAt !== after.endAt ||
      before.catCount !== after.catCount ||
      before.specialNightlyAmount !== after.specialNightlyAmount ||
      changedRate;
    const transferChanged =
      !!before.arrivalTransferRequired !== !!after.arrivalTransferRequired ||
      !!before.departureTransferRequired !== !!after.departureTransferRequired ||
      !!before.transferWaived !== !!after.transferWaived;

    // Only explicit edits move the agreed figure. A refreshed tariff alone is a new reference.
    const previousLitter = was.rounding?.includesLitterEstimate
      ? was.litterEstimate?.amount
      : was.litterAmount;
    let delta = BigInt(now.litterAmount ?? '0') - BigInt(previousLitter ?? '0');
    if (transferChanged) delta += BigInt(now.transferAmount) - BigInt(was.transferAmount);
    if (
      accommodationChanged &&
      now.accommodationAmount !== null &&
      was.accommodationAmount !== null
    ) {
      delta += BigInt(now.accommodationAmount) - BigInt(was.accommodationAmount);
    }
    const agreedAmount = (BigInt(decision.agreedAmount) + delta).toString();
    // The original adjustment keeps the comparison anchored even if a tariff
    // disappears temporarily and the intervening preview has no subtotal.
    if (
      this.quotedAdjustment !== null &&
      now.subtotal !== null &&
      BigInt(now.subtotal) !== BigInt(agreedAmount) - this.quotedAdjustment
    ) {
      this.decision.set({ agreedAmount, reasonCode: 'QUOTE_CARRIED' });
    } else if (delta !== 0n) {
      this.decision.set({ ...decision, agreedAmount });
    }
  }
}

@Component({
  selector: 'app-first-price-fields',
  imports: [FormsModule, MatButton, MatFormField, MatInput, MatLabel, MatOption, MatSelect],
  styles: [':host { display: grid; gap: .5rem; }', 'button { justify-self: start; }'],
  template: `
    @let copy = text().stays.pricing;
    <mat-form-field appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{ copy.finalPrice }}</mat-label>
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
      @if (!amountValid() || needsReason()) {
        <button
          mat-stroked-button
          type="button"
          [disabled]="disabled()"
          (click)="changeAmount(amount)"
        >
          {{ copy.useSuggestedAmount(formatAmount(amount)) }}
        </button>
      }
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
            <mat-label>{{ bookingText().otherReason }}</mat-label>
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

  formatAmount(value: string): string {
    return formatPesos(value, this.i18n.formattingLocale());
  }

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
