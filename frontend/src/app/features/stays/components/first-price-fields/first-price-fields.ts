import { Component, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuoteDraft, StayQuoteRoundingSelection } from '../../models/stay-quote.model';
import type { FirstPriceDecision, FirstPriceReasonCode } from '../../models/stay.model';
import { formatPesos, isValidWholeMoney, sameWholeMoney } from '../../utils/stay-money.util';
import type { StayQuotePricing } from '../stay-quote-pricing/stay-quote-pricing';

type FirstPriceIssue = 'amount' | 'reason' | 'otherReason' | 'floor';

function firstPriceIssue(
  decision: FirstPriceDecision,
  suggestion: string | null,
  carryQuote: boolean,
  minimumAmount?: string,
): FirstPriceIssue | null {
  const { agreedAmount, reasonCode, reason } = decision;
  if (!isValidWholeMoney(agreedAmount)) return 'amount';
  if (minimumAmount !== undefined && BigInt(agreedAmount) < BigInt(minimumAmount)) return 'floor';
  if (suggestion === null || sameWholeMoney(agreedAmount, suggestion) || carryQuote) return null;
  if (!reasonCode || (reasonCode === 'DISCOUNT' && BigInt(agreedAmount) > BigInt(suggestion))) {
    return 'reason';
  }
  return reasonCode === 'OTHER' && !reason?.trim() ? 'otherReason' : null;
}

function firstPriceRequestDecision(
  decision: FirstPriceDecision,
  suggestion: string | null,
  carryQuote = false,
): FirstPriceDecision | null {
  if (firstPriceIssue(decision, suggestion, carryQuote)) return null;
  const { agreedAmount, reasonCode, reason } = decision;
  if (suggestion === null || sameWholeMoney(agreedAmount, suggestion)) return { agreedAmount };
  if (carryQuote) return { agreedAmount, reasonCode: 'QUOTE_CARRIED' };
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
  readonly carried = computed(() => this.carriesAgainst(this.suggestion()));
  readonly request = computed(
    () =>
      this.quote() && firstPriceRequestDecision(this.decision(), this.suggestion(), this.carried()),
  );
  chosen = false;
  previous?: StayQuoteDraft;
  invalidEntry = false;
  private readonly quotedAdjustment = signal<bigint | null>(null);
  private readonly chosenAdjustment = signal<bigint | null>(null);

  get adjustment(): string | null {
    return this.chosenAdjustment()?.toString() ?? null;
  }

  get fromQuote(): boolean {
    return this.quotedAdjustment() !== null;
  }

  carriesAgainst(suggestion: string | null): boolean {
    const { agreedAmount } = this.decision();
    const adjustment = this.quotedAdjustment();
    // A new reference can make the original quote's reason inapplicable without erasing it.
    return (
      adjustment !== null &&
      suggestion !== null &&
      isValidWholeMoney(agreedAmount) &&
      BigInt(agreedAmount) - BigInt(suggestion) !== adjustment
    );
  }

  restore(
    decision: FirstPriceDecision,
    chosen: boolean,
    previous?: StayQuoteDraft,
    quotedAdjustment: string | null = null,
    invalidEntry = false,
    chosenAdjustment?: string | null,
  ): void {
    this.previous = previous;
    this.chosen = chosen;
    this.quotedAdjustment.set(quotedAdjustment === null ? null : BigInt(quotedAdjustment));
    const restoredAdjustment = chosenAdjustment === undefined ? quotedAdjustment : chosenAdjustment;
    this.chosenAdjustment.set(restoredAdjustment === null ? null : BigInt(restoredAdjustment));
    this.invalidEntry = invalidEntry;
    this.decision.set(decision);
  }

  choose(decision: FirstPriceDecision, newReference = false): void {
    const previousAmount = this.decision().agreedAmount;
    const reference = this.previous?.preview.subtotal ?? this.suggestion();
    if (
      newReference ||
      previousAmount !== decision.agreedAmount ||
      this.chosenAdjustment() === null
    ) {
      this.chosenAdjustment.set(
        isValidWholeMoney(decision.agreedAmount) && reference !== null
          ? BigInt(decision.agreedAmount) - BigInt(reference)
          : null,
      );
    }
    this.quotedAdjustment.set(null);
    this.invalidEntry = !isValidWholeMoney(decision.agreedAmount);
    this.chosen = true;
    this.decision.set(decision);
  }

  round(selection: StayQuoteRoundingSelection | null): void {
    if (!selection) {
      this.quotedAdjustment.set(null);
      this.chosenAdjustment.set(null);
      this.chosen = false;
      this.invalidEntry = false;
      this.decision.set({ agreedAmount: this.suggestion() ?? '' });
      return;
    }
    // Rounding can be offered before the estimate is ready for commitment.
    this.previous = selection.reference;
    this.choose({ agreedAmount: selection.total, reasonCode: 'ROUNDING' }, true);
    const roundingBase = selection.reference.preview.rounding?.baseAmount;
    if (roundingBase !== undefined && roundingBase !== null) {
      this.chosenAdjustment.set(BigInt(selection.total) - BigInt(roundingBase));
    }
  }

  refresh(): void {
    this.chosen = true;
    this.quote.set(null);
  }

  validate(quotePricing: StayQuotePricing, fields: FirstPriceFields, focusPending = true): boolean {
    const draft = quotePricing.validate({ focusPending });
    if (!draft) return false;
    if (draft !== this.quote()) this.update(draft);
    return fields.validate(this.decision(), this.suggestion(), this.carried()) && !!this.request();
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
    // Replacing an expired period only refreshes the reference, even if a tie
    // requires the operator to identify the new period before saving.
    const changedRate =
      before.selectedRateEffectiveFrom !== after.selectedRateEffectiveFrom &&
      (!before.selectedRateEffectiveFrom ||
        now.rateOptions.some(
          (option) => option.effectiveFrom === before.selectedRateEffectiveFrom,
        ));
    const accommodationChanged =
      before.startAt !== after.startAt ||
      before.endAt !== after.endAt ||
      before.catCount !== after.catCount ||
      before.specialNightlyAmount !== after.specialNightlyAmount ||
      changedRate;
    const adjustment = this.chosenAdjustment();
    if (accommodationChanged && adjustment !== null && now.subtotal !== null) {
      // A tariff refresh can leave the chosen total different from the latest reference.
      // An explicit accommodation change uses the new reference and deliberate adjustment.
      this.decision.set({
        ...decision,
        agreedAmount: (BigInt(now.subtotal) + adjustment).toString(),
      });
      return;
    }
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
    if (delta !== 0n) {
      this.decision.set({
        ...decision,
        agreedAmount: (BigInt(decision.agreedAmount) + delta).toString(),
      });
    }
  }
}

@Component({
  selector: 'app-first-price-fields',
  imports: [
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
  ],
  styles: [
    ':host { display: grid; gap: .5rem; }',
    'button { justify-self: start; }',
    'mat-hint { color: var(--mat-sys-error); }',
  ],
  template: `
    @let copy = text().stays.pricing;
    <mat-form-field appearance="outline" subscriptSizing="dynamic" data-practice="agreement-amount">
      <mat-label>{{ copy.finalPrice }}</mat-label>
      <input
        matInput
        data-price-field="amount"
        inputmode="numeric"
        [disabled]="disabled()"
        [ngModel]="decision().agreedAmount"
        [ngModelOptions]="{ standalone: true }"
        (ngModelChange)="changeAmount($event)"
      />
      @if (amountValidation(); as message) {
        <mat-hint role="alert">{{ message }}</mat-hint>
      }
    </mat-form-field>
    @if (suggestion(); as amount) {
      @if (!amountValid() || needsReason()) {
        <button
          mat-stroked-button
          type="button"
          [disabled]="disabled() || referencePending()"
          [disabledInteractive]="referencePending() && !disabled()"
          (click)="!referencePending() && changeAmount(amount)"
        >
          {{ copy.useSuggestedAmount(formatAmount(amount)) }}
        </button>
      }
    }
    @if (needsReason()) {
      @if (carryQuote()) {
        <p>{{ bookingText().quoteCarried }}</p>
      } @else {
        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          floatLabel="always"
          data-practice="agreement-reason"
        >
          <mat-label>{{ copy.reason }}</mat-label>
          <mat-select
            data-price-field="reason"
            [attr.data-practice-value]="decision().reasonCode"
            [disabled]="disabled()"
            [ngModel]="decision().reasonCode"
            [ngModelOptions]="{ standalone: true }"
            (ngModelChange)="changeReasonCode($event)"
          >
            @for (code of reasonOptions(); track code) {
              <mat-option [value]="code">{{ bookingText()[code] }}</mat-option>
            }
          </mat-select>
          @if (visibleIssue() === 'reason') {
            <mat-hint role="alert">{{ copy.errors.reasonRequired }}</mat-hint>
          }
        </mat-form-field>
        @if (decision().reasonCode === 'OTHER') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ bookingText().otherReason }}</mat-label>
            <textarea
              matInput
              data-price-field="otherReason"
              rows="2"
              [disabled]="disabled()"
              [ngModel]="decision().reason ?? ''"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="changeReason($event)"
            ></textarea>
            @if (visibleIssue() === 'otherReason') {
              <mat-hint role="alert">{{ bookingText().otherReasonRequired }}</mat-hint>
            }
          </mat-form-field>
        }
      }
    }
  `,
})
export class FirstPriceFields {
  private readonly i18n = inject(I18nService);
  private readonly feedback = new FormFeedback();
  readonly text = this.i18n.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'],
  );
  readonly decision = model.required<FirstPriceDecision>();
  readonly suggestion = input<string | null>(null);
  readonly carryQuote = input(false);
  readonly disabled = input(false);
  readonly referencePending = input(false);
  readonly minimumAmount = input<string>();
  readonly visibleIssue = computed(() =>
    this.feedback.attempted() && !this.disabled()
      ? firstPriceIssue(this.decision(), this.suggestion(), this.carryQuote(), this.minimumAmount())
      : null,
  );
  readonly amountValidation = computed(() => {
    if (this.visibleIssue() === 'floor') return this.text().stays.payments.errors.activeFloor;
    if (
      this.visibleIssue() === 'amount' ||
      (!this.disabled() && this.decision().agreedAmount && !this.amountValid())
    ) {
      return this.text().stays.pricing.errors.invalidAmount;
    }
    return null;
  });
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

  validate(decision: FirstPriceDecision, suggestion: string | null, carryQuote: boolean): boolean {
    const issue = firstPriceIssue(decision, suggestion, carryQuote, this.minimumAmount());
    const field = issue === 'floor' ? 'amount' : issue;
    this.feedback.report(field ? `[data-price-field="${field}"]` : null);
    return issue === null;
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
