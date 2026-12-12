import { Component, computed, inject, input } from '@angular/core';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuotePricingSnapshot } from '../../models/stay.model';

@Component({
  selector: 'app-captured-quote-breakdown',
  templateUrl: './captured-quote-breakdown.html',
  styles: [
    `
      section {
        display: grid;
        gap: 0.75rem;
      }
      h3,
      dl,
      dd {
        margin: 0;
      }
      dl {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
        gap: 0.75rem 1rem;
        padding: 1rem;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      dt {
        color: var(--color-text-muted);
        margin-bottom: 0.25rem;
        font-size: 0.875rem;
      }
      dd {
        overflow-wrap: anywhere;
        font-variant-numeric: tabular-nums;
      }
      dd:first-of-type {
        font-weight: 650;
      }
    `,
  ],
})
export class CapturedQuoteBreakdown {
  private readonly i18n = inject(I18nService);
  readonly captured = input.required<StayQuotePricingSnapshot>();
  readonly originalAgreedAmount = input<string | null>(null);
  readonly text = this.i18n.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'],
  );
  readonly originalAmount = computed(() => {
    const recordedAmount = this.originalAgreedAmount();
    if (recordedAmount !== null) return recordedAmount;
    const { adjustmentAmount, subtotal } = this.captured();
    return subtotal === null
      ? null
      : (BigInt(subtotal) + BigInt(adjustmentAmount ?? '0')).toString();
  });

  formatMoney(value: string | null, signed = false): string {
    if (value === null) return this.text().stays.pricing.unavailable;
    return new Intl.NumberFormat(this.i18n.formattingLocale(), {
      style: 'currency',
      currency: 'ARS',
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: 0,
      signDisplay: signed ? 'exceptZero' : 'auto',
    }).format(BigInt(value));
  }

  formatQuantity(value: string): string {
    return new Intl.NumberFormat(this.i18n.formattingLocale()).format(Number(value));
  }
}
