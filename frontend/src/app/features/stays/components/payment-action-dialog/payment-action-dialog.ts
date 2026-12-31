import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  signal,
  type Signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogState,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { filter, map, merge, type Observable } from 'rxjs';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import {
  DiscardChangesDialog,
  openDiscardChangesDialog,
} from '../../../../shared/discard-changes-dialog/discard-changes-dialog';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { PaymentRegistrationRequest, Stay, StayPayment } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { stayWriteOutcomeUnknown } from '../../utils/stay-form-error';
import { stayCatMembership } from '../../utils/stay-cat-membership';
import { formatPesos, sameWholeMoney } from '../../utils/stay-money.util';

export type PaymentActionDialogMode = 'register' | 'edit' | 'annul';
export type PaymentAvailability = 'loading' | 'failed' | 'forbidden' | null;
export type PaymentActionDialogResult = Stay | { verifyRegistration: PaymentRegistrationRequest };

export interface PaymentActionDialogData {
  stay: Stay;
  mode: PaymentActionDialogMode;
  payment?: StayPayment;
  currentStay?: Signal<Stay>;
  availability?: Signal<PaymentAvailability>;
  practice?: boolean;
  retryAvailability?: () => void;
  writeStateChange?: (writing: boolean) => void;
}

@Component({
  selector: 'app-payment-action-dialog',
  imports: [
    TemporalPicker,
    FormsModule,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatError,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    UiStateComponent,
  ],
  templateUrl: './payment-action-dialog.html',
  styleUrl: './payment-action-dialog.scss',
  host: {
    '(window:beforeunload)': 'confirmDocumentExit($event)',
    '[class.payment-error-layout]': 'expandForError()',
  },
})
export class PaymentActionDialog {
  private readonly api = inject(StayApiService);
  private readonly dialogRef = inject(MatDialogRef<PaymentActionDialog, PaymentActionDialogResult>);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dateField = viewChild(TemporalPicker);
  private confirmation?: MatDialogRef<DiscardChangesDialog, boolean>;
  readonly data = inject<PaymentActionDialogData>(MAT_DIALOG_DATA);
  private readonly i18n = inject(I18nService);
  private readonly feedback = new FormFeedback();
  private retryHadFocus = false;
  private submitHadFocus = false;
  readonly text = this.i18n.text;
  readonly currentStay = computed(() => this.data.currentStay?.() ?? this.data.stay);
  readonly currentPayment = computed(() =>
    this.data.currentStay
      ? this.currentStay().payments.find(
          ({ paymentId }) => paymentId === this.data.payment?.paymentId,
        )
      : this.data.payment,
  );
  readonly catNames = computed(
    () =>
      this.currentStay()
        .cats.map(({ name }) => name)
        .join(', ') || this.text().stays.emptyValue,
  );
  private readonly enteredAmount = signal<string | null>(null);
  private amountRejection: string | null = null;
  private readonly originalAmount = computed(() =>
    this.data.mode === 'edit' ? (this.currentPayment()?.amount ?? '') : '',
  );
  readonly amount = computed(() => this.enteredAmount() ?? this.originalAmount());
  readonly paymentDate = signal('');
  readonly note = signal('');
  readonly reason = signal('');
  readonly submitting = signal(false);
  readonly unconfirmedRegistration = signal<PaymentRegistrationRequest | null>(null);
  readonly availability = computed(() => this.data.availability?.() ?? null);
  readonly checkingRejectedBalance = signal(false);
  readonly paymentUnavailable = computed(
    () => this.data.mode !== 'register' && this.currentPayment()?.state !== 'ACTIVE',
  );
  private readonly originalStayDetails = this.stayDetails(this.data.stay);
  readonly stayChanged = computed(
    () => this.stayDetails(this.currentStay()) !== this.originalStayDetails,
  );
  private readonly originalContext = this.contextKey(this.data.stay, this.data.payment);
  private readonly reviewedContext = signal(this.originalContext);
  readonly currentContext = computed(() =>
    this.contextKey(this.currentStay(), this.currentPayment()),
  );
  readonly contextChanged = computed(() => this.currentContext() !== this.originalContext);
  readonly needsReview = computed(() => this.currentContext() !== this.reviewedContext());
  readonly submitDisabled = computed(
    () =>
      this.submitting() ||
      this.unconfirmedRegistration() !== null ||
      this.availability() !== null ||
      this.paymentUnavailable() ||
      this.stayChanged() ||
      this.needsReview(),
  );
  readonly attempted = this.feedback.attempted;
  readonly expandForError = signal(false);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly amountValid = computed(() => /^(?!0+$)\d{1,19}$/.test(this.amount()));
  readonly amountUnchanged = computed(
    () =>
      this.data.mode === 'edit' &&
      Boolean(this.currentPayment()) &&
      this.amountValid() &&
      sameWholeMoney(this.amount(), this.currentPayment()!.amount),
  );
  readonly attemptedMatcher: ErrorStateMatcher = {
    isErrorState: (control) => this.attempted() && Boolean(control?.invalid),
  };
  readonly amountMatcher: ErrorStateMatcher = {
    isErrorState: (control) =>
      this.attempted() && (Boolean(control?.invalid) || this.amountUnchanged()),
  };

  constructor() {
    effect(() => {
      if (!this.checkingRejectedBalance()) return;
      const state = this.availability();
      if (state === 'failed' || state === 'forbidden' || state === null) {
        const selector =
          state === 'failed'
            ? '[data-payment-refresh-failed] [role="alert"]'
            : state === 'forbidden' || this.paymentUnavailable() || this.stayChanged()
              ? '[data-payment-unavailable] [role="alert"]'
              : this.needsReview()
                ? '[data-payment-review] [role="alert"]'
                : '[data-practice="payment-form-error"] [role="alert"]';
        this.feedback.report(selector, () => {
          const active = this.document.activeElement;
          const shouldFocus =
            (!!active &&
              this.host.contains(active) &&
              (active.matches('button[type="submit"]') ||
                !!active.closest('[data-payment-refresh-failed]'))) ||
            ((this.retryHadFocus || this.submitHadFocus) && active === this.document.body);
          this.retryHadFocus = false;
          this.submitHadFocus = false;
          return shouldFocus;
        });
      }
      if (state === null) {
        this.checkingRejectedBalance.set(false);
      }
    });
    this.dialogRef.disableClose = true;
    merge(
      this.dialogRef.backdropClick(),
      this.dialogRef.keydownEvents().pipe(filter((event) => event.key === 'Escape')),
    )
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        event.preventDefault();
        this.dismiss();
      });
    this.dialogRef
      .beforeClosed()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.confirmation?.close(false));
  }

  dismiss(): void {
    const decision = this.canDismiss();
    if (decision === true) this.dialogRef.close();
    else if (decision !== false) {
      decision.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((discard) => {
        if (discard) this.dialogRef.close();
      });
    }
  }

  canDismiss(): boolean | Observable<boolean> {
    if (
      this.submitting() ||
      this.unconfirmedRegistration() ||
      this.confirmation ||
      this.dialogRef.getState() !== MatDialogState.OPEN
    )
      return false;
    if (!this.hasDraft() || this.data.practice) return true;
    const confirmation = openDiscardChangesDialog(this.dialog);
    this.confirmation = confirmation;
    confirmation
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => (this.confirmation = undefined));
    return confirmation
      .afterClosed()
      .pipe(
        map((discard) => discard === true && this.dialogRef.getState() === MatDialogState.OPEN),
      );
  }

  protected confirmDocumentExit(event: BeforeUnloadEvent): void {
    if (
      !this.data.practice &&
      this.dialogRef.getState() === MatDialogState.OPEN &&
      (this.submitting() || this.unconfirmedRegistration() || this.hasDraft())
    ) {
      event.preventDefault();
      event.returnValue = true;
    }
  }

  private hasDraft(): boolean {
    return Boolean(
      this.amount() !== this.originalAmount() ||
      this.paymentDate() ||
      this.dateField()?.empty === false ||
      this.note().trim() ||
      this.reason().trim(),
    );
  }

  formatAmount(value: string): string {
    return formatPesos(value, this.i18n.formattingLocale());
  }

  setAmount(amount: string): void {
    this.enteredAmount.set(amount);
    if (this.amountRejection !== null && amount !== this.amountRejection) {
      this.amountRejection = null;
      this.error.set(null);
    }
  }

  retryAvailability(): void {
    this.retryHadFocus = !!this.document.activeElement?.closest('[data-payment-refresh-failed]');
    this.data.retryAvailability?.();
  }

  reviewCurrentAmounts(visibleContext: string): void {
    if (
      this.availability() !== null ||
      this.paymentUnavailable() ||
      this.stayChanged() ||
      visibleContext !== this.currentContext()
    )
      return;
    const active = this.document.activeElement;
    const reviewing = !!active?.closest('[data-payment-review]');
    this.reviewedContext.set(visibleContext);
    if (reviewing) {
      this.feedback.report(
        this.data.mode === 'annul' ? '[name="paymentReason"]' : '[name="paymentAmount"]',
        () =>
          this.document.activeElement === this.document.body ||
          this.document.activeElement === active,
      );
    }
  }

  private stayDetails(stay: Stay): string {
    return JSON.stringify([stay.ownerId, stayCatMembership(stay.catIds), stay.startAt, stay.endAt]);
  }

  private contextKey(stay: Stay, payment?: StayPayment): string {
    return JSON.stringify([
      stay.pricePending === true,
      stay.agreedAmount,
      stay.totalPaid,
      stay.remainingAmount,
      payment,
    ]);
  }

  submit(): void {
    if (this.submitDisabled()) return;
    this.attempted.set(true);
    this.amountRejection = null;
    this.error.set(null);
    if (!this.valid()) {
      this.expandForError.set(true);
      this.feedback.revealFirstError();
      return;
    }
    const active = this.document.activeElement;
    this.submitHadFocus =
      active === this.document.body ||
      (!!active && this.host.contains(active) && active.matches('button[type="submit"]'));
    this.submitting.set(true);
    const payment = this.currentPayment();
    const submittedAmount = this.amount();
    const registration =
      this.data.mode === 'register'
        ? {
            amount: this.amount(),
            paymentDate: this.paymentDate(),
            note: this.note().trim() || null,
          }
        : null;
    const request = registration
      ? this.api.registerPayment(this.data.stay.stayId, registration)
      : this.data.mode === 'edit' && payment
        ? this.api.editPayment(this.data.stay.stayId, payment.paymentId, {
            amount: this.amount(),
            reason: this.reason().trim(),
          })
        : this.data.mode === 'annul' && payment
          ? this.api.annulPayment(this.data.stay.stayId, payment.paymentId, {
              reason: this.reason().trim(),
            })
          : null;
    if (!request) {
      this.submitting.set(false);
      return;
    }
    this.data.writeStateChange?.(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (stay) => this.dialogRef.close(stay),
      error: (error) => {
        this.submitting.set(false);
        this.expandForError.set(true);
        const refreshBalance =
          this.data.mode !== 'annul' &&
          this.isOverpaymentRejection(error) &&
          !!this.data.retryAvailability;
        if (registration && !this.data.practice && stayWriteOutcomeUnknown(error)) {
          this.unconfirmedRegistration.set(registration);
          this.feedback.report('[data-registration-outcome] [role="alert"]');
        } else {
          this.error.set(this.errorMessage(error));
          if (
            this.data.mode !== 'annul' &&
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            this.backendMessage(error.error).toLowerCase().includes('exceed')
          ) {
            this.amountRejection = submittedAmount;
          }
          if (!refreshBalance) {
            this.feedback.report(
              '[data-practice="payment-form-error"] [role="alert"]',
              () => !!this.error(),
            );
          }
        }
        this.data.writeStateChange?.(false);
        if (refreshBalance) {
          this.checkingRejectedBalance.set(true);
          this.data.retryAvailability?.();
        }
      },
    });
  }

  private valid(): boolean {
    if (this.data.mode !== 'annul' && !this.amountValid()) return false;
    if (this.data.mode === 'register') return Boolean(this.paymentDate());
    if (!this.currentPayment() || !this.reason().trim()) return false;
    return this.data.mode === 'annul' || !this.amountUnchanged();
  }

  private isOverpaymentRejection(error: unknown): boolean {
    if (!(error instanceof HttpErrorResponse) || error.status !== 409) return false;
    const message = this.backendMessage(error.error).toLowerCase();
    return (
      message.includes('exceed') &&
      !message.includes('payment total exceeds the supported monetary amount')
    );
  }
  private errorMessage(error: unknown): string {
    const copy = this.text().stays.payments.errors;
    if (!(error instanceof HttpErrorResponse)) return copy.generic;
    if (error.status === 403) return copy.permission;
    if (error.status === 404) return copy.missing;
    if (error.status === 400) return copy.validation;
    if (error.status === 409) {
      const value = this.backendMessage(error.error).toLowerCase();
      if (value.includes('payment total exceeds the supported monetary amount'))
        return copy.totalLimit;
      if (this.isOverpaymentRejection(error)) {
        if (this.data.mode === 'register') return copy.registerOverpayment;
        if (this.data.mode === 'edit') return copy.editOverpayment;
        return copy.overpayment;
      }
      if (value.includes('below') || value.includes('active payment')) return copy.activeFloor;
      return copy.conflict;
    }
    return copy.generic;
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
