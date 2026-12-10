import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { StayPayments } from '../../components/stay-payments/stay-payments';
import { StayLitter } from '../../components/stay-litter/stay-litter';
import { CapturedQuoteBreakdown } from '../../components/captured-quote-breakdown/captured-quote-breakdown';
import { AgreedAmountCorrectionDialog } from '../../components/agreed-amount-correction-dialog/agreed-amount-correction-dialog';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { calendarReturnUrl } from '../../utils/stay-return-url';
import { getStayStatus } from '../../utils/stay-status.util';

@Component({
  selector: 'app-stay-pricing-page',
  imports: [MatButton, UiStateComponent, StayLitter, StayPayments, CapturedQuoteBreakdown],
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
  private readonly stayId = this.route.snapshot.paramMap.get('id');
  private readonly origin = this.captureOrigin();
  readonly text = this.i18n.text;
  readonly dateLocale = this.i18n.dateLocale;
  readonly stay = signal<Stay | null>(null);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly correctionOpen = signal(false);
  readonly paymentMutationLocked = signal(false);
  readonly isAdmin = computed(() => this.authSession.hasRole('ADMIN'));

  constructor() {
    this.load();
  }

  load(): void {
    if (!this.stayId) {
      this.loadFailed.set(true);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    this.api.getStayById(this.stayId).subscribe({
      next: (stay) => {
        this.stay.set(stay);
        this.loading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  onStayChanged(stay: Stay): void {
    this.stay.set(stay);
  }
  correctAgreement(trigger?: EventTarget | null): void {
    const stay = this.stay();
    if (
      !stay ||
      (stay.agreedAmount === null && !stay.pricePending) ||
      !this.isAdmin() ||
      this.correctionOpen() ||
      this.paymentMutationLocked()
    )
      return;
    this.correctionOpen.set(true);
    this.dialog
      .open(AgreedAmountCorrectionDialog, {
        data: stay,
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
