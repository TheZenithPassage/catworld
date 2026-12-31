import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';

import { STAY_BOOKING_TRANSLATIONS } from '../../../stays/models/stay-booking.translations';
import { formatRecordedPesos } from '../../../stays/utils/stay-money.util';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import { nightlyRatePeriodLabel } from '../../../nightly-rates/models/nightly-reference-rate.model';
import { NightlyReferenceRateKey } from '../../../nightly-rates/models/nightly-reference-rate.model';
import {
  SensitiveEconomicActivityEvent,
  SensitiveStayContext,
} from '../../models/sensitive-economic-activity';

@Component({
  selector: 'app-sensitive-activity-detail-dialog',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  templateUrl: './sensitive-activity-detail-dialog.html',
  styleUrl: './sensitive-activity-detail-dialog.scss',
})
export class SensitiveActivityDetailDialog {
  readonly event = inject<SensitiveEconomicActivityEvent>(MAT_DIALOG_DATA);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  readonly text = this.i18n.text;

  eventLabel(): string {
    return this.text().sensitiveActivity.events[this.event.eventType];
  }

  categoryLabel(category: NightlyReferenceRateKey): string {
    return this.text().sensitiveActivity.categories[category];
  }

  money(value: string | null, fallback = this.text().sensitiveActivity.unavailable): string {
    return formatRecordedPesos(value, this.i18n.formattingLocale()) ?? fallback;
  }

  overrideReason(reason: string): string {
    switch (reason) {
      case 'DISCOUNT':
      case 'ROUNDING':
      case 'SPECIAL_PRICE':
      case 'QUOTE_CARRIED':
        return STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'][reason];
      default:
        return reason;
    }
  }

  yesNo(value: boolean): string {
    return value ? this.text().sensitiveActivity.yes : this.text().sensitiveActivity.no;
  }

  formatInstant(value: string): string {
    return this.businessTime.formatInstant(value, this.i18n.dateLocale());
  }

  formatPaymentDate(value: string): string {
    return formatLocalDate(value, this.i18n.dateLocale());
  }

  ratePeriodLabel(value: string): string {
    return nightlyRatePeriodLabel(
      value,
      this.text().nightlyRates.periods.initial,
      this.i18n.dateLocale(),
    );
  }

  formatStayDateTime(value: string): string {
    return this.businessTime.formatLocalDateTime(value, this.i18n.dateLocale());
  }

  catsLabel(cats: SensitiveStayContext['cats']): string {
    return cats.map((cat) => cat.name).join(', ');
  }

  /* Historical totals are producer-derived immutable evidence; no client arithmetic. */
  legacySuggestedAmount(event: { retainedNightlyRate: string; numberOfNights: number }): string {
    const negative = event.retainedNightlyRate.startsWith('-');
    const unsigned = negative ? event.retainedNightlyRate.slice(1) : event.retainedNightlyRate;
    const [whole, fraction = ''] = unsigned.split('.');
    const product = BigInt(`${whole}${fraction}`) * BigInt(event.numberOfNights);
    const scaled = product.toString().padStart(fraction.length + 1, '0');
    const amount = fraction.length
      ? `${scaled.slice(0, -fraction.length)}.${scaled.slice(-fraction.length)}`
      : scaled;
    return negative && product !== 0n ? `-${amount}` : amount;
  }
}
