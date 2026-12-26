import { Component, computed, inject, input } from '@angular/core';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuotePricingSnapshot } from '../../models/stay.model';
import { formatPesos } from '../../utils/stay-money.util';
import { formatLitterQuantity } from '../../utils/stay-quantity.util';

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
      .breakdown {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0.75rem;
        padding: clamp(0.65rem, 3cqi, 1rem);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      dl {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem 1rem;
      }
      dl > div {
        flex: 1 1 8.5rem;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      dt {
        color: var(--color-text-muted);
        margin-bottom: 0.25rem;
        font-size: 0.875rem;
      }
      dd {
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
  private readonly businessTime = inject(BusinessTimeService);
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

  formatDate(value: string): string {
    return this.businessTime.formatLocalDateTime(value, this.i18n.dateLocale(), 'short');
  }

  formatMoney(value: string | null, signed = false): string {
    if (value === null) return this.text().stays.pricing.unavailable;
    return formatPesos(value, this.i18n.formattingLocale(), signed);
  }

  formatQuantity(value: string): string {
    return formatLitterQuantity(value, this.i18n.formattingLocale());
  }
}
