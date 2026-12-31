import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { defaultIfEmpty, map, shareReplay, tap, type Observable } from 'rxjs';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { PracticeReturn } from '../../../../core/practice/practice-return';
import type { EntityReference } from '../../../../shared/entity-detail/entity-reference';
import {
  DiscardChangesDialog,
  openDiscardChangesDialog,
} from '../../../../shared/discard-changes-dialog/discard-changes-dialog';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { Guidance } from '../../../../shared/guidance/guidance';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { StayPayments } from '../../components/stay-payments/stay-payments';
import { StayLitter } from '../../components/stay-litter/stay-litter';
import { CapturedQuoteBreakdown } from '../../components/captured-quote-breakdown/captured-quote-breakdown';
import { AgreedAmountCorrectionDialog } from '../../components/agreed-amount-correction-dialog/agreed-amount-correction-dialog';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { StayStatusReads } from '../../services/stay-status-reads';
import { formatPesos } from '../../utils/stay-money.util';
import { calendarReturnUrl } from '../../utils/stay-return-url';
import { getStayStatus } from '../../utils/stay-status.util';

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-stay-pricing-page',
  imports: [
    ContextHelp,
    SectionHelp,
    MatButton,
    UiStateComponent,
    StayLitter,
    StayPayments,
    CapturedQuoteBreakdown,
  ],
  templateUrl: './stay-pricing-page.html',
  styleUrl: './stay-pricing-page.scss',
  host: { '(window:beforeunload)': 'confirmDocumentExit($event)' },
})
export class StayPricingPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(StayApiService);
  private readonly dialog = inject(MatDialog);
  private readonly authSession = inject(AuthSessionService);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly feedback = new FormFeedback();
  private readonly payments = viewChild(StayPayments);
  private verifyingRegistration = false;
  private unverifiedExit?: MatDialogRef<DiscardChangesDialog, boolean>;
  private readonly stayId = this.route.snapshot.paramMap.get('id');
  private readonly origin = this.captureOrigin();
  private readonly originInfo = this.router.getCurrentNavigation()?.extras.info as
    | Pick<EntityReference, 'calendarStayMarker'>
    | undefined;
  private parked = false;
  private writing = false;
  private readonly statusReads = new StayStatusReads();
  private statusRefreshTimer?: ReturnType<typeof setTimeout>;
  readonly guidance = inject(Guidance);
  readonly text = this.i18n.text;
  readonly dateLocale = this.i18n.dateLocale;
  readonly stay = signal<Stay | null>(null);
  readonly paymentStay = computed(() => this.stay()!);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly refreshPhase = signal<'loading' | 'failed' | null>(null);
  readonly correctionOpen = signal(false);
  readonly paymentMutationLocked = signal(false);
  readonly isAdmin = computed(() => this.authSession.hasRole('ADMIN'));

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.statusReads.cancel();
      clearTimeout(this.statusRefreshTimer);
    });
    inject(PracticeReturn)
      .parkingChanges(this.route)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((parked) => {
        this.parked = parked;
        if (parked) {
          this.statusReads.cancel();
          clearTimeout(this.statusRefreshTimer);
        } else if (this.loading()) this.load();
        else if (this.stay()) this.refreshStay();
      });
    foregroundReturns(this.document)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshStay('return'));
    this.authSession.sessionResumed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshStay('return'));
    this.load();
  }

  load(background = false): void {
    if (this.parked) return;
    if (!this.stayId) {
      this.loadFailed.set(true);
      this.loading.set(false);
      return;
    }
    clearTimeout(this.statusRefreshTimer);
    this.loading.set(true);
    this.loadFailed.set(false);
    this.statusReads.replace(this.api.getStayById(this.stayId, background), {
      next: (stay) => {
        this.stay.set(stay);
        this.refreshPhase.set(this.statusReads.refreshQueued ? 'loading' : null);
        this.loading.set(false);
        if (!this.statusReads.refreshQueued) this.scheduleStatusRefresh(stay.statusRefreshDelay);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  onStayChanged(stay: Stay): void {
    const status = this.stay()?.status;
    // A payment response can arrive after the server has already confirmed closure.
    this.stay.set(status === 'CHECKED_OUT' || status === 'CANCELLED' ? { ...stay, status } : stay);
  }

  private scheduleStatusRefresh(delay?: number): void {
    clearTimeout(this.statusRefreshTimer);
    if (!this.parked && delay !== undefined && this.authSession.hasRole('STAFF')) {
      this.statusRefreshTimer = setTimeout(() => this.refreshStay('status'), delay);
    }
  }

  retryRefresh(): void {
    if (this.refreshPhase() !== 'loading') this.refreshStay();
  }

  verifyPaymentRegistration(): void {
    this.verifyingRegistration = true;
    this.retryRefresh();
  }

  private finishRefresh(phase: 'failed' | null): void {
    this.refreshPhase.set(phase);
    if (!this.verifyingRegistration) return;
    if (phase === null) this.verifyingRegistration = false;
    // The operator requested the history. A failed read needs the retry
    // action instead. Leave focus alone if they already moved elsewhere.
    this.feedback.report(
      phase === 'failed'
        ? '[data-refresh-error] [role="alert"]'
        : '[data-unconfirmed-registration] [role="alert"]',
      () => this.document.activeElement === this.document.body,
    );
  }

  onWriteStateChanged(writing: boolean): void {
    const finished = this.writing && !writing;
    this.writing = writing;
    if (finished && this.refreshPhase() === 'loading') this.refreshStay();
  }

  confirmPaymentNavigation(destination: string): boolean | Observable<boolean> {
    if (!this.authSession.authenticated()) {
      this.payments()?.closePaymentAction();
      if (this.unverifiedExit?.getState() === MatDialogState.OPEN) this.unverifiedExit.close();
      return true;
    }
    // An idle lock keeps the draft in place for the returning account.
    if (this.authSession.idle.locked()) return false;

    const paymentDecision = this.payments()?.confirmNavigation() ?? true;
    const decision =
      paymentDecision === true && this.verifyingRegistration
        ? this.confirmUnverifiedRegistrationExit()
        : paymentDecision;
    if (typeof decision === 'boolean') return decision;

    const navigation = this.router.currentNavigation();
    return decision.pipe(
      defaultIfEmpty(false),
      tap((discard) => {
        if (discard && navigation && this.router.currentNavigation()?.id !== navigation.id) {
          // A second Back action can supersede the guard while the confirmation remains open.
          void this.router.navigateByUrl(destination, navigation.extras);
        }
      }),
      shareReplay(1),
    );
  }

  protected confirmDocumentExit(event: BeforeUnloadEvent): void {
    if (this.verifyingRegistration && this.authSession.authenticated()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }

  private confirmUnverifiedRegistrationExit(): boolean | Observable<boolean> {
    if (this.unverifiedExit) return false;
    const copy = this.text();
    const canRetry = this.refreshPhase() === 'failed';
    const confirmation = openDiscardChangesDialog(this.dialog, {
      title: copy.stays.payments.leaveUnconfirmedRegistration,
      message:
        this.payments()?.unconfirmedRegistrationMessage() ??
        copy.stays.payments.registrationOutcomeUnknown,
      stayLabel: canRetry ? copy.entityDetail.retry : copy.entityDetail.cancel,
      leaveLabel: copy.stays.payments.leaveWithoutChecking,
    });
    this.unverifiedExit = confirmation;
    return confirmation.afterClosed().pipe(
      takeUntilDestroyed(this.destroyRef),
      map((leave) => {
        this.unverifiedExit = undefined;
        if (leave === false && canRetry && this.refreshPhase() === 'failed') this.retryRefresh();
        return leave === true;
      }),
    );
  }

  private refreshStay(reason: 'action' | 'status' | 'return' = 'action'): void {
    const statusOnly = reason === 'status';
    const id = this.stayId;
    if (this.parked || !id || (statusOnly && this.refreshPhase() !== null)) return;
    if (!statusOnly && this.stay()) {
      clearTimeout(this.statusRefreshTimer);
      this.refreshPhase.set('loading');
    }
    if (!statusOnly && this.writing) return;

    this.statusReads.afterCurrent(() => {
      if (this.loadFailed() && !statusOnly) {
        this.load(reason === 'return');
        return;
      }
      const current = this.stay();
      if (!current || (statusOnly && this.refreshPhase() !== null)) return;
      this.statusReads.replace(this.api.getStayById(id, reason !== 'action'), {
        next: (refreshed) => {
          if (this.statusReads.refreshQueued || (statusOnly && this.refreshPhase() !== null))
            return;
          if (statusOnly) {
            const latest = this.stay();
            if (latest && refreshed.status)
              this.onStayChanged({ ...latest, status: refreshed.status });
          } else {
            this.stay.set(refreshed);
            this.finishRefresh(null);
          }
          this.scheduleStatusRefresh(refreshed.statusRefreshDelay);
        },
        error: () => {
          if (!statusOnly && !this.statusReads.refreshQueued) this.finishRefresh('failed');
        },
      });
    });
  }

  correctAgreement(trigger?: EventTarget | null): void {
    const stay = this.stay();
    if (
      !stay ||
      (stay.agreedAmount === null && !stay.pricePending) ||
      !this.isAdmin() ||
      this.refreshPhase() !== null ||
      this.correctionOpen() ||
      this.paymentMutationLocked()
    )
      return;
    this.correctionOpen.set(true);
    this.dialog
      .open(AgreedAmountCorrectionDialog, {
        data: {
          ...stay,
          currentStay: this.stay.asReadonly(),
          confirmation: this.refreshPhase.asReadonly(),
          retryConfirmation: () => this.retryRefresh(),
          writeStateChange: (writing: boolean) => this.onWriteStateChanged(writing),
        },
        panelClass: 'cw-full-dialog',
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
        autoFocus: 'first-tabbable',
        restoreFocus: false,
      })
      .afterClosed()
      .subscribe((updated: Stay | 'reload' | undefined) => {
        this.correctionOpen.set(false);
        if (updated === 'reload') this.refreshStay();
        else if (updated) this.onStayChanged(updated);
        this.onWriteStateChanged(false);
        setTimeout(() => {
          const currentTrigger = document.querySelector<HTMLElement>(
            '[data-pricing-action="correct-agreement"]',
          );
          (currentTrigger ?? (trigger instanceof HTMLElement ? trigger : null))?.focus();
        });
      });
  }
  back(): void {
    if (this.origin && this.originInfo?.calendarStayMarker) {
      void this.router.navigateByUrl(this.origin, {
        info: { calendarStayMarker: this.originInfo.calendarStayMarker },
        scroll: 'manual',
      });
    } else {
      void (this.origin
        ? this.router.navigateByUrl(this.origin)
        : this.router.navigate(['/stays']));
    }
  }
  formatAmount(value: string | null | undefined): string {
    return value == null
      ? this.text().stays.pricing.unavailable
      : formatPesos(value, this.i18n.formattingLocale());
  }

  formatDate(value: string): string {
    return this.businessTime.formatLocalDateTime(value, this.dateLocale(), 'short');
  }
  status(stay: Stay): string {
    return this.text().stays.status[getStayStatus(stay, this.businessTime.currentLocalDateTime())];
  }
  catNames(stay: Stay): string {
    return stay.cats.map((cat) => cat.name).join(', ') || this.text().stays.emptyValue;
  }
  private captureOrigin(): string | null {
    const calendarOrigin = calendarReturnUrl(
      this.router,
      this.route.snapshot.queryParamMap?.get('returnUrl'),
    );
    if (calendarOrigin) return calendarOrigin;
    const state: unknown = this.router.getCurrentNavigation()?.extras.state;
    if (!state || typeof state !== 'object' || !('stayPricingOrigin' in state)) return null;
    const origin = (state as { stayPricingOrigin?: unknown }).stayPricingOrigin;
    if (typeof origin !== 'string' || !origin.startsWith('/') || origin.startsWith('//'))
      return null;
    try {
      return this.router.serializeUrl(this.router.parseUrl(origin)) === origin ? origin : null;
    } catch {
      return null;
    }
  }
}
