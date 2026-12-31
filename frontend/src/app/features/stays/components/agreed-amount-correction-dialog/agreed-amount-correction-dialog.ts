import { HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  type Signal,
  viewChild,
} from '@angular/core';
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
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CapturedQuoteBreakdown } from '../captured-quote-breakdown/captured-quote-breakdown';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import { FirstPriceFields, FirstPriceEditor } from '../first-price-fields/first-price-fields';
import { StayLitter } from '../stay-litter/stay-litter';
import { QuoteAction } from '../stay-quote-pricing/quote-action';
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
import { stayCatMembership } from '../../utils/stay-cat-membership';
import { formatPesos, sameWholeMoney } from '../../utils/stay-money.util';
import { quoteWithCapturedLitter, stayQuoteBasis } from '../../utils/stay-pricing-preview.util';

type PreviewState =
  | { status: 'loading' | 'error' | 'no-longer-pending' }
  | { status: 'loaded'; price: PendingPricePreview };

export type AgreedAmountCorrectionDialogData = Stay & {
  currentStay?: Signal<Stay | null>;
  confirmation?: Signal<'loading' | 'failed' | null>;
  retryConfirmation?: () => void;
  writeStateChange?: (writing: boolean) => void;
};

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
    MatHint,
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
  host: { '[class.correction-error-layout]': 'expandForError()' },
})
export class AgreedAmountCorrectionDialog {
  private readonly api = inject(StayApiService);
  private readonly ref = inject(MatDialogRef<AgreedAmountCorrectionDialog, Stay | 'reload'>);
  readonly stay = inject<AgreedAmountCorrectionDialogData>(MAT_DIALOG_DATA);
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly feedback = new FormFeedback();
  private readonly quotePricing = viewChild(StayQuotePricing);
  private readonly content = viewChild(MatDialogContent, { read: ElementRef<HTMLElement> });
  protected readonly quoteAction = new QuoteAction(() => this.quotePricing()?.draft() ?? null);
  private readonly firstPriceFields = viewChild(FirstPriceFields);
  readonly firstPriceUnavailable = computed(() => this.quotePricing()?.unavailable() ?? false);
  readonly text = this.i18n.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18n.language() === 'en' ? 'en' : 'es'],
  );
  readonly firstPrice = this.stay.firstPricePending === true;
  protected readonly priceSubmitStatus = computed(() => {
    if (!this.firstPrice) return null;
    const state = this.quotePricing()?.priceActionState();
    const copy = this.bookingText();
    if (state === 'update') return copy.updatePriceOnSubmit;
    if (state === 'calculating') return copy.updatingPrice;
    const amount = this.price.request()?.agreedAmount;
    return state === 'review' && amount !== undefined
      ? copy.updatedPrice(this.formatAmount(amount))
      : null;
  });
  readonly currentStay = computed(() => this.stay.currentStay?.() ?? this.stay);
  readonly confirmation = computed(() => this.stay.confirmation?.() ?? null);
  private readonly originalBasis = this.contextBasis(this.stay);
  readonly contextUnavailable = computed(
    () => this.contextBasis(this.currentStay()) !== this.originalBasis,
  );
  private readonly originalAmounts = this.amountsKey(this.stay);
  private readonly reviewedAmounts = signal(this.originalAmounts);
  readonly currentAmounts = computed(() => this.amountsKey(this.currentStay()));
  readonly amountsChanged = computed(() => this.currentAmounts() !== this.originalAmounts);
  readonly needsReview = computed(() => this.currentAmounts() !== this.reviewedAmounts());
  readonly confirmationBlocked = computed(
    () => this.confirmation() !== null || this.contextUnavailable() || this.needsReview(),
  );
  readonly price = new FirstPriceEditor();
  readonly waiveTransfer = signal(Boolean(stayQuoteBasis(this.stay).transferWaived));
  readonly quoteBasis = computed(() => ({
    ...stayQuoteBasis(this.stay),
    transferWaived: this.waiveTransfer(),
  }));
  private readonly referenceAmount = signal<string | null>(null);
  readonly correctionSuggestion = computed(() => {
    const reference = this.referenceAmount();
    return reference !== null && !sameWholeMoney(reference, this.currentStay().agreedAmount ?? '')
      ? reference
      : null;
  });
  readonly previewFirstPrice = (request: StayQuotePreviewRequest) =>
    this.api.previewFirstPrice(this.stay.stayId, request);
  readonly pricePending = signal(false);
  private readonly enteredAmount = signal<string | null>(null);
  private readonly rejectedAmount = signal<string | null>(null);
  readonly expandForError = signal(false);
  readonly amount = computed(() => this.enteredAmount() ?? this.currentStay().agreedAmount ?? '');
  readonly updatedAmountNeedsEntry = computed(
    () =>
      !this.stay.pricePending &&
      !this.pricePending() &&
      this.enteredAmount() === null &&
      this.currentStay().agreedAmount !== this.stay.agreedAmount,
  );
  readonly reason = signal('');
  readonly attempted = signal(false);
  readonly submitting = signal(false);
  readonly previewState = signal<PreviewState>({ status: 'loading' });
  readonly previewRefreshing = signal(false);
  readonly litterChoices = signal<StayLitterChoices>({});
  private previewSequence = 0;
  readonly error = createLanguageResetError(this.i18n.language);
  readonly visibleError = computed(() =>
    this.pricePending() && this.rejectedAmount() !== null ? null : this.error(),
  );
  readonly preview = computed(() => {
    const state = this.previewState();
    return state.status === 'loaded' ? state.price : null;
  });
  readonly amountValid = computed(() => /^\d{1,19}$/.test(this.amount()));
  readonly changed = computed(() => {
    const amount = this.currentStay().agreedAmount;
    return (
      this.pricePending() ||
      (this.amountValid() && (amount === null || !sameWholeMoney(this.amount(), amount)))
    );
  });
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
  readonly reasonMatcher: ErrorStateMatcher = {
    isErrorState: () => this.attempted() && this.reasonRequired() && !this.reason().trim(),
  };

  constructor() {
    effect(() => {
      const rejected = this.rejectedAmount();
      if (this.firstPrice && rejected !== null && this.price.decision().agreedAmount !== rejected) {
        this.rejectedAmount.set(null);
        this.error.set(null);
      }
    });
    effect(() => {
      const state = this.confirmation();
      const selector =
        state === 'failed'
          ? '[data-agreement-refresh-failed] [role="alert"]'
          : state === null && this.needsReview()
            ? '[data-agreement-review] [role="alert"]'
            : null;
      if (selector) {
        this.feedback.report(selector, () => {
          const active = this.document.activeElement;
          return !!active?.closest(
            '[data-practice="agreement-form-error"], app-agreed-amount-correction-dialog button[type="submit"]',
          );
        });
      }
    });
    if (this.stay.pricePending && !this.firstPrice) this.loadPreview();
    if (!this.stay.pricePending) {
      this.api
        .previewQuote(quoteWithCapturedLitter(this.stay))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: ({ total }) => this.referenceAmount.set(total),
          error: () => this.referenceAmount.set(null),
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

  setAmount(amount: string): void {
    this.enteredAmount.set(amount);
    if (this.rejectedAmount() !== null && amount !== this.rejectedAmount()) {
      this.rejectedAmount.set(null);
      this.error.set(null);
    }
  }

  reviewCurrentAmounts(visibleAmounts: string): void {
    if (
      this.confirmation() !== null ||
      this.contextUnavailable() ||
      visibleAmounts !== this.currentAmounts()
    )
      return;
    const active = this.document.activeElement;
    const reviewing = !!active?.closest('[data-agreement-review]');
    this.reviewedAmounts.set(visibleAmounts);
    if (reviewing) {
      this.feedback.report(
        this.firstPrice
          ? '[data-price-field="amount"]'
          : this.pricePending()
            ? '[name="correctionReason"]'
            : '[name="agreedAmount"]',
        () =>
          this.document.activeElement === this.document.body ||
          this.document.activeElement === active,
      );
    }
    if (this.stay.pricePending && !this.firstPrice) this.loadPreview();
  }

  private contextBasis(stay: Stay): string {
    return JSON.stringify([
      stay.ownerId,
      stayCatMembership(stay.catIds),
      stayQuoteBasis(stay),
      stay.pricePending === true,
      stay.firstPricePending === true,
      stay.agreedAmount === null,
      stay.originalAgreedAmount,
      stay.quotePricing,
      stay.litter,
      stay.suggestedAmount,
    ]);
  }

  private amountsKey(stay: Stay): string {
    return JSON.stringify([stay.agreedAmount, stay.totalPaid, stay.remainingAmount]);
  }

  protected priceSubmitClick(event: MouseEvent): void {
    if (!this.firstPrice) return;
    const pricing = this.quotePricing();
    if (this.quoteAction.changed(event) || pricing?.priceEditing() || pricing?.calculating()) {
      event.preventDefault();
      this.submit(event.currentTarget as HTMLButtonElement);
    }
  }

  submit(updateFrom?: HTMLButtonElement): void {
    if (this.confirmationBlocked() || this.updatedAmountNeedsEntry()) return;
    if (this.firstPrice) {
      this.agreeFirstPrice(updateFrom);
      return;
    }
    const preview = this.preview();
    if (this.submitting() || (this.stay.pricePending && (!preview || this.previewRefreshing())))
      return;
    this.attempted.set(true);
    if (
      (!this.pricePending() && !this.amountValid()) ||
      (this.reasonRequired() && !this.reason().trim())
    ) {
      this.expandForError.set(true);
      this.feedback.revealFirstError();
      return;
    }
    this.rejectedAmount.set(null);
    this.error.set(null);
    const submittedAmount = this.amount();
    const reason = this.stay.pricePending && !this.reasonRequired() ? null : this.reason().trim();
    this.submitting.set(true);
    this.ref.disableClose = true;
    this.stay.writeStateChange?.(true);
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
          this.stay.writeStateChange?.(false);
          this.expandForError.set(true);
          if (preview && isStalePricingConfirmationError(error)) {
            this.error.set(this.text().stays.pricing.staleUpdate);
            this.loadPreview();
            this.feedback.report(
              '[data-practice="agreement-form-error"] [role="alert"]',
              () => !!this.error(),
            );
            return;
          }
          this.error.set(this.errorMessage(error));
          if (!this.pricePending() && this.isAmountFloorError(error)) {
            this.rejectedAmount.set(submittedAmount);
            this.stay.retryConfirmation?.();
          }
          this.feedback.report(
            '[data-practice="agreement-form-error"] [role="alert"]',
            () => !!this.error(),
          );
        },
      });
  }

  private agreeFirstPrice(updateFrom?: HTMLButtonElement): void {
    if (this.submitting() || this.firstPriceUnavailable()) return;
    const pricing = this.quotePricing();
    const fields = this.firstPriceFields();
    if (!pricing || !fields) return;
    const updatingPrice = pricing.priceEditing() || pricing.calculating();
    const valid = this.price.validate(pricing, fields, !pricing.priceActionState());
    if (updateFrom) {
      pricing.revealFailureAfterRecalculation(updateFrom, this.content()?.nativeElement);
    }
    if (!valid || updateFrom || updatingPrice) return;
    const draft = this.price.quote();
    const pricingDecision = this.price.request();
    if (!draft || !pricingDecision) return;
    this.rejectedAmount.set(null);
    this.error.set(null);
    this.submitting.set(true);
    this.ref.disableClose = true;
    this.stay.writeStateChange?.(true);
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
          this.stay.writeStateChange?.(false);
          const stale = isStalePricingConfirmationError(error);
          this.error.set(stale ? this.text().stays.pricing.staleUpdate : this.errorMessage(error));
          if (stale) {
            this.price.refresh();
            this.quotePricing()?.refresh();
          } else if (this.isAmountFloorError(error)) {
            this.rejectedAmount.set(pricingDecision.agreedAmount);
            this.stay.retryConfirmation?.();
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
      return this.isAmountFloorError(error)
        ? this.text().stays.payments.errors.activeFloor
        : this.text().stays.payments.errors.conflict;
    }
    return copy.correctionFailed;
  }
  private isAmountFloorError(error: unknown): boolean {
    if (!(error instanceof HttpErrorResponse) || error.status !== 409) return false;
    const message = this.backendMessage(error.error).toLowerCase();
    return message.includes('below') || message.includes('active payment');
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
