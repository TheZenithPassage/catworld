import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  type Signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { tap, type Observable } from 'rxjs';

import { HelpTarget } from '../../../../shared/guidance/guidance';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { PracticeAccess } from '../../../../core/practice/practice-access';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import {
  isPermanentDeletionConfirmed,
  PermanentDeletionConfirmationDialog,
  type DeletionConfirmationBlock,
  type PermanentDeletionConfirmationDialogData,
  PermanentDeletionConfirmationResult,
} from '../../../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { PaymentRegistrationRequest, Stay, StayPayment } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { formatPesos } from '../../utils/stay-money.util';
import {
  PaymentActionDialog,
  type PaymentActionDialogData,
  type PaymentActionDialogResult,
  type PaymentAvailability,
} from '../payment-action-dialog/payment-action-dialog';

import { ContextHelp } from '../../../../shared/guidance/context-help';

function paymentSnapshot(stay: Stay): string {
  return JSON.stringify([
    stay.stayId,
    stay.updatedAt,
    stay.agreedAmount,
    stay.totalPaid,
    stay.remainingAmount,
    stay.pricePending,
    stay.payments,
  ]);
}

@Component({
  selector: 'app-stay-payments',
  imports: [ContextHelp, HelpTarget, MatButton, UiStateComponent],
  templateUrl: './stay-payments.html',
  styleUrl: './stay-payments.scss',
})
export class StayPayments {
  private readonly authSession = inject(AuthSessionService);
  private readonly api = inject(StayApiService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly practice = inject(PracticeAccess, { optional: true });
  private paymentAction?: MatDialogRef<PaymentActionDialog, PaymentActionDialogResult>;

  readonly stayRecord = input.required<Signal<Stay>>();
  readonly stay = computed(() => this.stayRecord()());
  readonly externalMutationLocked = input(false);
  readonly refresh = input<Signal<'loading' | 'failed' | null>>();
  readonly confirmation = computed(() => this.refresh()?.() ?? null);
  readonly retryConfirmation = output<void>();
  readonly verifyRegistration = output<void>();
  readonly stayChange = output<Stay>();
  readonly mutationLockChange = output<boolean>();
  readonly writeStateChange = output<boolean>();
  readonly text = this.i18n.text;
  readonly dateLocale = this.i18n.dateLocale;

  readonly submitting = signal(false);
  readonly removalDialogOpen = signal(false);
  readonly actionDialogOpen = signal(false);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly removalPayment = signal<StayPayment | null>(null);
  readonly removalReason = signal('');
  private readonly unconfirmedRegistration = signal<PaymentRegistrationRequest | null>(null);
  readonly unconfirmedRegistrationMessage = computed(() => {
    const registration = this.unconfirmedRegistration();
    if (!registration) return null;
    return this.text().stays.payments.findUnconfirmedRegistration(
      this.formatAmount(registration.amount),
      this.formatPaymentDate(registration.paymentDate),
      registration.note,
    );
  });
  readonly registrationSaved = signal<{
    stayId: string;
    balance: string | null;
    snapshot: string;
  } | null>(null);
  readonly visibleRegistration = computed(() => {
    const saved = this.registrationSaved();
    return saved && this.confirmation() === null && saved.snapshot === paymentSnapshot(this.stay())
      ? saved
      : null;
  });

  constructor() {
    effect(() => {
      const saved = this.registrationSaved();
      if (saved && !this.visibleRegistration()) this.registrationSaved.set(null);
    });
  }

  private removalReturnFocusSelector: string | null = null;
  private removalReturnFocusPaymentId: string | null = null;

  readonly isAdmin = computed(() => this.authSession.hasRole('ADMIN'));
  readonly firstActivePaymentId = computed(
    () => this.stay().payments.find((payment) => payment.state === 'ACTIVE')?.paymentId,
  );
  readonly canMutate = computed(() => {
    if (this.stay().agreedAmount === null && !this.stay().pricePending) return false;
    if (this.isAdmin()) return true;
    const status = this.stay().status;
    return this.authSession.hasRole('STAFF') && (status === 'RESERVED' || status === 'CHECKED_IN');
  });
  private readonly availability = computed<PaymentAvailability>(
    () => this.confirmation() ?? (this.canMutate() ? null : 'forbidden'),
  );
  readonly mutationLocked = computed(
    () =>
      this.externalMutationLocked() ||
      this.confirmation() !== null ||
      this.submitting() ||
      this.removalDialogOpen() ||
      this.actionDialogOpen(),
  );

  startRegister(trigger?: EventTarget | null): void {
    this.openActionDialog('register');
  }

  startEdit(payment: StayPayment, trigger?: EventTarget | null): void {
    this.openActionDialog('edit', payment);
  }

  startAnnul(payment: StayPayment, trigger?: EventTarget | null): void {
    this.openActionDialog('annul', payment);
  }

  remove(payment: StayPayment, trigger?: EventTarget | null): void {
    if (!this.isAdmin() || this.mutationLocked()) return;
    this.registrationSaved.set(null);

    const previousTarget = this.removalPayment();
    if (previousTarget?.paymentId !== payment.paymentId) {
      this.removalReason.set('');
    }
    this.removalPayment.set(payment);
    this.captureReturnFocus(trigger, 'remove', payment.paymentId);
    this.removalDialogOpen.set(true);
    this.mutationLockChange.emit(true);

    const copy = this.text().stays.payments;
    const confirmationBlock = () => this.removalConfirmationBlock(payment);
    this.dialog
      .open<
        PermanentDeletionConfirmationDialog,
        PermanentDeletionConfirmationDialogData,
        boolean | PermanentDeletionConfirmationResult
      >(PermanentDeletionConfirmationDialog, {
        data: {
          subject: `${copy.removingSubject} ${this.formatAmount(payment.amount)} · ${this.formatPaymentDate(payment.paymentDate)}`,
          reasonLabel: copy.removalReason,
          reasonRequiredMessage: copy.errors.reasonRequired,
          initialReason: this.removalReason(),
          confirmationBlock,
        },
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
      })
      .afterClosed()
      .subscribe((result) => {
        this.removalDialogOpen.set(false);
        if (!isPermanentDeletionConfirmed(result) || result === true || !result.reason) {
          this.clearRemovalAttempt(true);
          this.mutationLockChange.emit(false);
          return;
        }
        this.removalReason.set(result.reason);
        const block = confirmationBlock();
        if (block) {
          this.error.set(block.message);
          this.mutationLockChange.emit(false);
          return;
        }
        this.error.set(null);
        this.submitting.set(true);
        this.writeStateChange.emit(true);
        this.api
          .removePayment(this.stay().stayId, payment.paymentId, { reason: result.reason })
          .subscribe({
            next: (stay) => {
              this.removalPayment.set(null);
              this.removalReason.set('');
              this.completeRemoval(stay);
            },
            error: (error: unknown) => this.failRemoval(error),
          });
      });
  }

  retryRemoval(): void {
    if (this.mutationLocked()) return;
    const previous = this.removalPayment();
    if (!previous) return;
    const current = this.stay().payments.find(({ paymentId }) => paymentId === previous.paymentId);
    if (current) this.remove(current);
    else {
      this.clearRemovalAttempt(true);
      this.error.set(this.text().stays.payments.targetChanged);
    }
  }

  abandonRemoval(): void {
    this.clearRemovalAttempt(true);
    this.error.set(null);
  }

  dismissError(): void {
    this.error.set(null);
    this.restoreRemovalFocus();
  }

  formatRegisteredAt(value: string): string {
    return this.businessTime.formatInstant(value, this.dateLocale());
  }

  formatPaymentDate(value: string): string {
    return formatLocalDate(value, this.dateLocale());
  }

  formatAmount(value: string | null): string {
    return value === null
      ? this.text().stays.pricing.unavailable
      : formatPesos(value, this.i18n.formattingLocale());
  }

  private completeRemoval(stay: Stay): void {
    this.submitting.set(false);
    this.stayChange.emit(stay);
    this.writeStateChange.emit(false);
    this.restoreRemovalFocus();
    this.mutationLockChange.emit(false);
  }

  private failRemoval(error: unknown): void {
    this.submitting.set(false);
    this.error.set(this.errorMessage(error));
    this.writeStateChange.emit(false);
    this.mutationLockChange.emit(false);
  }

  private captureReturnFocus(
    trigger: EventTarget | null | undefined,
    action: 'remove',
    paymentId?: string,
  ): void {
    let selector = paymentId
      ? `[data-payment-id="${paymentId}"][data-payment-action="${action}"]`
      : `[data-payment-action="${action}"]`;
    if (trigger instanceof HTMLElement && !trigger.matches(selector)) {
      selector = '';
    }
    this.removalReturnFocusSelector = selector || null;
    this.removalReturnFocusPaymentId = paymentId ?? null;
  }

  private openActionDialog(mode: 'register' | 'edit' | 'annul', payment?: StayPayment): void {
    if (!this.canMutate() || this.mutationLocked()) return;
    this.registrationSaved.set(null);
    if (mode === 'register') this.unconfirmedRegistration.set(null);
    this.clearRemovalAttempt(false);
    this.error.set(null);
    this.actionDialogOpen.set(true);
    this.mutationLockChange.emit(true);
    const selector = payment
      ? `[data-payment-id="${payment.paymentId}"][data-payment-action="${mode}"]`
      : '[data-payment-action="register"]';
    const action = this.dialog.open<
      PaymentActionDialog,
      PaymentActionDialogData,
      PaymentActionDialogResult
    >(PaymentActionDialog, {
      data: {
        stay: this.stay(),
        mode,
        payment,
        currentStay: this.stay,
        availability: this.availability,
        practice: typeof this.practice?.current === 'object',
        retryAvailability: () => this.retryConfirmation.emit(),
        writeStateChange: (writing: boolean) => this.writeStateChange.emit(writing),
      },
      panelClass: mode === 'annul' ? [] : 'cw-full-dialog',
      width: '36rem',
      maxWidth: 'calc(100vw - 2rem)',
      autoFocus: 'first-tabbable',
      closeOnNavigation: false,
      restoreFocus: false,
    });
    this.paymentAction = action;
    action
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.paymentAction = undefined;
        this.actionDialogOpen.set(false);
        const verification = result && 'verifyRegistration' in result;
        if (verification) {
          this.unconfirmedRegistration.set(result.verifyRegistration);
          this.verifyRegistration.emit();
        } else if (result) {
          if (mode === 'register') {
            this.registrationSaved.set({
              stayId: result.stayId,
              balance: result.remainingAmount,
              snapshot: paymentSnapshot(result),
            });
          }
          this.stayChange.emit(result);
        }
        this.writeStateChange.emit(false);
        this.mutationLockChange.emit(false);
        if (!verification)
          this.restoreActionFocus(selector, payment?.paymentId, mode === 'register');
      });
  }

  confirmNavigation(): boolean | Observable<boolean> {
    const action = this.paymentAction;
    if (!action) return true;
    if (action.getState() !== MatDialogState.OPEN)
      return !action.componentInstance.unconfirmedRegistration();

    const decision = action.componentInstance.canDismiss();
    if (decision === true) action.close();
    if (typeof decision === 'boolean') return decision;
    return decision.pipe(
      tap((discard) => {
        if (discard) action.close();
      }),
    );
  }

  closePaymentAction(): void {
    if (this.paymentAction?.getState() === MatDialogState.OPEN) this.paymentAction.close();
  }

  private removalConfirmationBlock(payment: StayPayment): DeletionConfirmationBlock | null {
    const copy = this.text();
    if (this.confirmation() === 'loading')
      return { kind: 'loading', message: copy.stays.pricingPage.refreshing };
    if (this.confirmation() === 'failed')
      return {
        kind: 'error',
        message: copy.stays.pricingPage.refreshFailed,
        actionLabel: copy.entityDetail.retry,
        retry: () => this.retryConfirmation.emit(),
      };
    const current = this.stay().payments.find(({ paymentId }) => paymentId === payment.paymentId);
    return JSON.stringify(current) !== JSON.stringify(payment)
      ? { kind: 'error', message: copy.stays.payments.targetChanged }
      : null;
  }

  private restoreActionFocus(selector: string, paymentId?: string, preventScroll = false): void {
    setTimeout(() => {
      const target = document.querySelector<HTMLElement>(selector);
      const row = paymentId
        ? document.querySelector<HTMLElement>(`[data-payment-row-id="${paymentId}"]`)
        : null;
      const destination =
        target ?? row ?? document.querySelector<HTMLElement>('[data-payment-action="register"]');
      const active = document.activeElement;
      if (
        preventScroll &&
        active instanceof HTMLElement &&
        active !== document.body &&
        active !== document.documentElement &&
        active !== destination &&
        active.isConnected
      )
        return;
      destination?.focus({ preventScroll });
    });
  }

  private restoreRemovalFocus(
    selector = this.removalReturnFocusSelector,
    paymentId = this.removalReturnFocusPaymentId,
  ): void {
    setTimeout(() => {
      const target = selector ? document.querySelector<HTMLElement>(selector) : null;
      const row = paymentId
        ? document.querySelector<HTMLElement>(`[data-payment-row-id="${paymentId}"]`)
        : null;
      (
        target ??
        row ??
        document.querySelector<HTMLElement>('[data-payment-action="register"]')
      )?.focus();
    });
  }

  private clearRemovalAttempt(restoreFocus: boolean): void {
    const selector = this.removalReturnFocusSelector;
    const paymentId = this.removalReturnFocusPaymentId;
    this.removalPayment.set(null);
    this.removalReason.set('');
    if (restoreFocus) this.restoreRemovalFocus(selector, paymentId);
  }

  private errorMessage(error: unknown): string {
    const copy = this.text().stays.payments.errors;
    if (!(error instanceof HttpErrorResponse)) return copy.generic;
    if (error.status === 403) return copy.permission;
    if (error.status === 404) return copy.missing;
    if (error.status === 409) {
      const message = this.backendMessage(error).toLowerCase();
      if (message.includes('payment total exceeds the supported monetary amount'))
        return copy.totalLimit;
      if (message.includes('exceed')) return copy.overpayment;
      if (message.includes('below') || message.includes('active payment')) return copy.activeFloor;
      return copy.conflict;
    }
    if (error.status === 400) return copy.validation;
    return copy.generic;
  }

  private backendMessage(error: HttpErrorResponse): string {
    if (typeof error.error === 'string') return error.error;
    if (error.error && typeof error.error === 'object') {
      return Object.values(error.error as Record<string, unknown>)
        .filter((value): value is string => typeof value === 'string')
        .join(' ');
    }
    return '';
  }
}
