import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CapturedQuoteBreakdown } from '../captured-quote-breakdown/captured-quote-breakdown';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import { FirstPriceFields, FirstPriceEditor } from '../first-price-fields/first-price-fields';
import { StayLitter } from '../stay-litter/stay-litter';
import { StayQuotePricing } from '../stay-quote-pricing/stay-quote-pricing';
import type { StayQuotePreviewRequest } from '../../models/stay-quote.model';
import {
  isStalePricingConfirmationError,
  PendingPricePreview,
  PendingPricePreviewRequest,
  Stay,
  StayLitterChoice,
  StayLitterChoices,
} from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { formatPesos, sameWholeMoney } from '../../utils/stay-money.util';
import { quoteWithCapturedLitter, stayQuoteBasis } from '../../utils/stay-pricing-preview.util';

type PreviewState =
  | { status: 'loading' | 'error' | 'no-longer-pending' }
  | { status: 'loaded'; price: PendingPricePreview };

@Component({
  selector: 'app-agreed-amount-correction-dialog',
  imports: [
    FormsModule,
    MatButton,
    MatCheckbox,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    FirstPriceFields,
    CapturedQuoteBreakdown,
    StayLitter,
    StayQuotePricing,
    UiStateComponent,
  ],
  templateUrl: './agreed-amount-correction-dialog.html',
  styleUrl: './agreed-amount-correction-dialog.scss',
})
export class AgreedAmountCorrectionDialog {
  private readonly api = inject(StayApiService);
  private readonly ref = inject(MatDialogRef<AgreedAmountCorrectionDialog, Stay | 'reload'>);
  readonly stay = inject<Stay>(MAT_DIALOG_DATA);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly feedback = new FormFeedback();
  private readonly quotePricing = viewChild(StayQuotePricing);
  private readonly firstPriceFields = viewChild(FirstPriceFields);
  readonly firstPriceUnavailable = computed(() => this.quotePricing()?.unavailable() ?? false);
  readonly text = this.i18n.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'],
  );
  readonly firstPrice = this.stay.firstPricePending === true;
  readonly price = new FirstPriceEditor();
  readonly waiveTransfer = signal(Boolean(stayQuoteBasis(this.stay).transferWaived));
  readonly quoteBasis = computed(() => ({
    ...stayQuoteBasis(this.stay),
    transferWaived: this.waiveTransfer(),
  }));
  readonly correctionSuggestion = signal<string | null>(null);
  readonly previewFirstPrice = (request: StayQuotePreviewRequest) =>
    this.api.previewFirstPrice(this.stay.stayId, request);
  readonly pricePending = signal(false);
  readonly amount = signal(this.stay.agreedAmount ?? '');
  readonly reason = signal('');
  readonly attempted = signal(false);
  readonly submitting = signal(false);
  readonly previewState = signal<PreviewState>({ status: 'loading' });
  readonly previewRefreshing = signal(false);
  readonly litterChoices = signal<StayLitterChoices>({});
  private previewSequence = 0;
  readonly error = createLanguageResetError(this.i18n.language);
  readonly preview = computed(() => {
    const state = this.previewState();
    return state.status === 'loaded' ? state.price : null;
  });
  readonly amountValid = computed(() => /^\d{1,19}$/.test(this.amount()));
  readonly changed = computed(
    () =>
      this.pricePending() ||
      (this.amountValid() &&
        (this.stay.agreedAmount === null ||
          !sameWholeMoney(this.amount(), this.stay.agreedAmount))),
  );
  readonly reasonRequired = computed(() => {
    if (!this.stay.pricePending) return this.changed();
    const preview = this.preview();
    return (
      preview !== null &&
      (preview.previouslyAgreed ||
        (this.amountValid() &&
          preview.suggestedAmount !== null &&
          !sameWholeMoney(this.amount(), preview.suggestedAmount)))
    );
  });
  readonly matcher: ErrorStateMatcher = {
    isErrorState: (control) => this.attempted() && Boolean(control?.invalid),
  };

  constructor() {
    if (this.stay.pricePending && !this.firstPrice) this.loadPreview();
    if (!this.stay.pricePending) {
      this.api
        .previewQuote(quoteWithCapturedLitter(this.stay))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ total }) => {
            if (total !== null && !sameWholeMoney(total, this.stay.agreedAmount ?? '')) {
              this.correctionSuggestion.set(total);
            }
          },
          error: () => this.correctionSuggestion.set(null),
        });
    }
  }

  loadPreview(): void {
    const sequence = ++this.previewSequence;
    const inputs = this.litterInputs();
    const request = Object.keys(inputs).length
      ? this.api.previewPendingPrice(this.stay.stayId, inputs)
      : this.api.previewPendingPrice(this.stay.stayId);
    if (this.preview()) this.previewRefreshing.set(true);
    else this.previewState.set({ status: 'loading' });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (price) => {
        if (sequence !== this.previewSequence) return;
        this.previewState.set({ status: 'loaded', price });
        this.previewRefreshing.set(false);
      },
      error: (error) => {
        if (sequence !== this.previewSequence) return;
        this.previewState.set({
          status: isStalePricingConfirmationError(error) ? 'no-longer-pending' : 'error',
        });
        this.previewRefreshing.set(false);
      },
    });
  }

  changeLitterChoice({ catId, choice }: { catId: string; choice: StayLitterChoice }): void {
    this.litterChoices.update((choices) => ({ ...choices, [catId]: choice }));
    this.loadPreview();
  }

  private litterInputs(): PendingPricePreviewRequest {
    const litterChoices = this.litterChoices();
    return Object.keys(litterChoices).length ? { litterChoices } : {};
  }

  formatAmount(value: string | null): string {
    return value === null
      ? this.text().stays.pricing.unavailable
      : formatPesos(value, this.i18n.formattingLocale());
  }

  submit(): void {
    if (this.firstPrice) {
      this.agreeFirstPrice();
      return;
    }
    const preview = this.preview();
    if (this.submitting() || (this.stay.pricePending && (!preview || this.previewRefreshing())))
      return;
    this.attempted.set(true);
    this.error.set(null);
    if (
      (!this.pricePending() && !this.amountValid()) ||
      (this.reasonRequired() && !this.reason().trim())
    )
      return;
    const reason = this.stay.pricePending && !this.reasonRequired() ? null : this.reason().trim();
    this.submitting.set(true);
    this.ref.disableClose = true;
    this.api
      .correctAgreedAmount(
        this.stay.stayId,
        this.pricePending()
          ? { pricePending: true, reason: this.reason().trim() }
          : {
              agreedAmount: this.amount(),
              reason: reason || null,
              ...(preview
                ? { expectedPendingPriceVersion: preview.version, ...this.litterInputs() }
                : {}),
            },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stay) => this.ref.close(stay),
        error: (error) => {
          this.submitting.set(false);
          this.ref.disableClose = false;
          if (preview && isStalePricingConfirmationError(error)) {
            this.error.set(this.text().stays.pricing.staleUpdate);
            this.loadPreview();
            return;
          }
          this.error.set(this.errorMessage(error));
        },
      });
  }

  private agreeFirstPrice(): void {
    if (this.submitting() || this.firstPriceUnavailable()) return;
    const pricing = this.quotePricing();
    const fields = this.firstPriceFields();
    if (!pricing || !fields || !this.price.validate(pricing, fields)) return;
    const draft = this.price.quote();
    const pricingDecision = this.price.request();
    if (!draft || !pricingDecision) return;
    this.error.set(null);
    this.submitting.set(true);
    this.ref.disableClose = true;
    this.api
      .agreeFirstPrice(this.stay.stayId, {
        quote: draft.request,
        quoteVersion: draft.preview.version,
        pricingDecision,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stay) => this.ref.close(stay),
        error: (error) => {
          this.submitting.set(false);
          this.ref.disableClose = false;
          const stale = isStalePricingConfirmationError(error);
          this.error.set(stale ? this.text().stays.pricing.staleUpdate : this.errorMessage(error));
          if (stale) {
            this.price.refresh();
            this.quotePricing()?.refresh();
          }
          this.feedback.report('[data-first-price-error]');
        },
      });
  }
  private errorMessage(error: unknown): string {
    const copy = this.text().stays.pricing.errors;
    if (!(error instanceof HttpErrorResponse)) return copy.correctionFailed;
    if (error.status === 403) return this.text().stays.payments.errors.permission;
    if (error.status === 404) return this.text().stays.payments.errors.missing;
    if (error.status === 409) {
      const message = this.backendMessage(error.error).toLowerCase();
      return message.includes('below') || message.includes('active payment')
        ? this.text().stays.payments.errors.activeFloor
        : this.text().stays.payments.errors.conflict;
    }
    return copy.correctionFailed;
  }
  private backendMessage(body: unknown): string {
    if (typeof body === 'string') return body;
    if (body && typeof body === 'object') {
      return Object.values(body as Record<string, unknown>)
        .filter((value): value is string => typeof value === 'string')
        .join(' ');
    }
    return '';
  }
}
