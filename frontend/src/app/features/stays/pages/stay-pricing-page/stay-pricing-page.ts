import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { PracticeReturn } from '../../../../core/practice/practice-return';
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
import { stayForegroundReturns, StayStatusReads } from '../../services/stay-status-reads';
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
  private readonly stayId = this.route.snapshot.paramMap.get('id');
  private readonly origin = this.captureOrigin();
  private parked = false;
  private readonly statusReads = new StayStatusReads();
  private statusRefreshTimer?: ReturnType<typeof setTimeout>;
  readonly guidance = inject(Guidance);
  readonly text = this.i18n.text;
  readonly dateLocale = this.i18n.dateLocale;
  readonly stay = signal<Stay | null>(null);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  private readonly recheck = signal<{ phase: 'loading' | 'failed'; fromPractice: boolean } | null>(
    null,
  );
  readonly refreshPhase = computed(() => this.recheck()?.phase ?? null);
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
        else if (this.stay()) this.refreshStatus('practice');
      });
    if (this.authSession.hasRole('STAFF')) {
      stayForegroundReturns(this.document)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.refreshStatus('foreground'));
    }
    this.load();
  }

  load(): void {
    if (this.parked) return;
    if (!this.stayId) {
      this.loadFailed.set(true);
      this.loading.set(false);
      return;
    }
    clearTimeout(this.statusRefreshTimer);
    this.loading.set(true);
    this.loadFailed.set(false);
    this.statusReads.replace(this.api.getStayById(this.stayId), {
      next: (stay) => {
        this.stay.set(stay);
        this.recheck.set(null);
        this.loading.set(false);
        this.scheduleStatusRefresh(stay.statusRefreshDelay);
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
      this.statusRefreshTimer = setTimeout(() => this.refreshStatus('timer'), delay);
    }
  }

  retryRefresh(): void {
    if (this.refreshPhase() === 'failed') this.refreshStatus();
  }

  private refreshStatus(trigger?: 'foreground' | 'practice' | 'timer'): void {
    this.statusReads.afterCurrent((queued) => {
      const currentCheck = this.recheck();
      const fromPractice = trigger === 'practice' || currentCheck?.fromPractice === true;
      const confirmingData = fromPractice || queued || currentCheck !== null;
      if (this.parked || !this.stayId || this.loading()) return;
      if (queued && this.loadFailed()) {
        this.load();
        return;
      }
      const status = this.stay()?.status;
      const staffHasOpenStay =
        this.authSession.hasRole('STAFF') && (status === 'RESERVED' || status === 'CHECKED_IN');
      if (!confirmingData && !staffHasOpenStay) return;

      if (confirmingData) {
        clearTimeout(this.statusRefreshTimer);
        this.recheck.set({ phase: 'loading', fromPractice });
      }
      this.statusReads.replace(this.api.getStayById(this.stayId, trigger === 'timer'), {
        next: (refreshed) => {
          if (fromPractice) {
            this.onStayChanged(refreshed);
          } else {
            const current = this.stay();
            if (current && refreshed.status)
              this.onStayChanged({ ...current, status: refreshed.status });
          }
          if (confirmingData && !this.statusReads.refreshQueued) this.recheck.set(null);
          this.scheduleStatusRefresh(refreshed.statusRefreshDelay);
        },
        error: () => {
          if (confirmingData && !this.statusReads.refreshQueued)
            this.recheck.set({ phase: 'failed', fromPractice });
        },
      });
    });
    if (trigger === 'foreground' && this.statusReads.refreshQueued && this.stay() && !this.parked) {
      clearTimeout(this.statusRefreshTimer);
      this.recheck.update((current) => ({
        phase: 'loading',
        fromPractice: current?.fromPractice ?? false,
      }));
    }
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
        data: stay,
        panelClass: 'cw-full-dialog',
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
        autoFocus: 'first-tabbable',
        restoreFocus: false,
      })
      .afterClosed()
      .subscribe((updated: Stay | 'reload' | undefined) => {
        this.correctionOpen.set(false);
        if (updated === 'reload') this.load();
        else if (updated) this.onStayChanged(updated);
        setTimeout(() => {
          const currentTrigger = document.querySelector<HTMLElement>(
            '[data-pricing-action="correct-agreement"]',
          );
          (currentTrigger ?? (trigger instanceof HTMLElement ? trigger : null))?.focus();
        });
      });
  }
  back(): void {
    void (this.origin ? this.router.navigateByUrl(this.origin) : this.router.navigate(['/stays']));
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
