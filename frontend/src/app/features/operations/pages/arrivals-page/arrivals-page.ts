import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { filter, fromEvent, Subscription } from 'rxjs';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { CAT_INTAKE_TRANSLATIONS } from '../../../../core/i18n/translations/cat-intake.translations';
import { OPERATIONS_ARRIVALS_TRANSLATIONS } from '../../../../core/i18n/translations/operations-arrivals.translations';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import type { EntityType } from '../../../../shared/entity-detail/entity-reference';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  CatIntakeInvitationDialog,
  CatIntakeInvitationDialogData,
} from '../../../cat-intake/cat-intake-invitation-dialog';
import type { CatIntakePreparationReturn } from '../../../cat-intake/cat-intake-models';
import { vaccineConflictLabels } from '../../../stays/models/vaccine-conflict-label';
import { calendarReturnUrl } from '../../../stays/utils/stay-return-url';
import {
  isPreparationHorizon,
  preparationRefreshDelay,
  PreparationVaccineWarning,
  UpcomingPreparationService,
  UpcomingStay,
} from '../../services/upcoming-preparation.service';

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-arrivals-page',
  imports: [
    ContextHelp,
    SectionHelp,
    HelpTarget,
    MatButton,
    MatFormField,
    MatSuffix,
    MatLabel,
    MatInput,
    RouterLink,
    UiStateComponent,
  ],
  templateUrl: './arrivals-page.html',
  styleUrl: './arrivals-page.scss',
})
export class ArrivalsPage {
  private readonly preparation = inject(UpcomingPreparationService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly details = inject(EntityDetailDialogService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  private readonly cards = viewChildren<ElementRef<HTMLElement>>('arrivalCard');
  private readonly preparationReview = (
    this.router.currentNavigation()?.extras.info as
      | { preparationReview?: CatIntakePreparationReturn }
      | undefined
  )?.preparationReview;
  readonly reviewedStayId = this.preparationReview?.stayId;
  private pendingFocusId = this.reviewedStayId;
  private request?: Subscription;
  private refreshTimer?: ReturnType<typeof setTimeout>;

  readonly copy = computed(() => OPERATIONS_ARRIVALS_TRANSLATIONS[this.i18n.language()]);
  readonly reviewNotice = computed(() => {
    const review = this.preparationReview;
    if (!review?.notice) return null;
    const notice = CAT_INTAKE_TRANSLATIONS[this.i18n.language()].review[review.notice];
    return review.catName ? `${review.catName} · ${notice}` : notice;
  });
  readonly stays = signal<UpcomingStay[]>([]);
  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  readonly reviewedStayVisible = computed(
    () => this.state() === 'ready' && this.stays().some((stay) => stay.id === this.reviewedStayId),
  );
  readonly reviewedArrivalRemoved = computed(() => {
    const review = this.preparationReview;
    return review?.notice === 'approved' && this.state() === 'ready' && !this.reviewedStayVisible();
  });
  readonly daysAhead = signal(this.preparation.readDaysAhead());
  readonly invalidDaysAhead = computed(() => !isPreparationHorizon(this.daysAhead()));
  readonly returnUrl =
    calendarReturnUrl(this.router, this.route.snapshot.queryParamMap.get('returnUrl')) ??
    '/calendar';
  readonly calendarLink = this.router.parseUrl(this.returnUrl);

  constructor() {
    this.loadPreparation();
    this.destroyRef.onDestroy(() => clearTimeout(this.refreshTimer));
    fromEvent(this.document, 'visibilitychange')
      .pipe(
        filter(() => this.document.visibilityState === 'visible'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.loadPreparation(false, true));
    inject(AuthSessionService)
      .sessionResumed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadPreparation(true, true));
  }

  loadPreparation(showLoading = true, background = false): void {
    clearTimeout(this.refreshTimer);
    this.request?.unsubscribe();
    if (showLoading) this.state.set('loading');
    this.request = this.preparation
      .load(undefined, background)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const stays = response.body ?? [];
          this.stays.set(stays);
          this.state.set('ready');
          this.resumeReview();
          const delay = preparationRefreshDelay(response);
          if (delay !== undefined) {
            this.refreshTimer = setTimeout(() => this.loadPreparation(false, true), delay);
          }
        },
        error: () => this.state.set('error'),
      });
  }

  private resumeReview(): void {
    const stayId = this.pendingFocusId;
    if (!stayId) return;
    this.pendingFocusId = undefined;
    afterNextRender(
      () => {
        if (this.document.activeElement !== this.document.body) return;
        const card = this.cards().find(
          ({ nativeElement }) => nativeElement.dataset['stayId'] === stayId,
        )?.nativeElement;
        const reviews = Array.from(
          card?.querySelectorAll<HTMLAnchorElement>('[data-review-id]') ?? [],
        );
        const reviewId = this.preparationReview?.reviewId;
        const original = this.preparationReview?.notice
          ? undefined
          : reviews.find((link) => link.dataset['reviewId'] === reviewId);
        const pending = reviews.find((link) => link.dataset['reviewId'] !== reviewId);
        const health = card?.querySelector<HTMLElement>('.cat-with-pending .detail-link');
        (original ?? pending ?? health ?? this.title()?.nativeElement)?.focus();
      },
      { injector: this.injector },
    );
  }

  refreshManually(): void {
    if (this.state() !== 'loading') this.loadPreparation();
  }

  changeDaysAhead(value: string): void {
    this.daysAhead.set(value);
    if (this.invalidDaysAhead() || value === this.preparation.readDaysAhead()) return;
    this.preparation.saveDaysAhead(value);
    this.loadPreparation();
  }

  openDetail(entityType: EntityType, entityId: string): void {
    this.details
      .open({ entityType, entityId, returnUrl: this.returnUrl })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadPreparation(false));
  }

  canRequestEvidence(stay: UpcomingStay): boolean {
    return stay.canInvite && stay.cats.some((cat) => cat.vaccineWarnings.length > 0);
  }

  openInvitation(stay: UpcomingStay): void {
    if (!this.canRequestEvidence(stay)) return;
    this.dialog.open(CatIntakeInvitationDialog, {
      panelClass: 'cw-full-dialog',
      data: {
        ownerId: stay.owner.id,
        ownerName: stay.owner.fullName,
        stayId: stay.id,
      } satisfies CatIntakeInvitationDialogData,
      width: '32rem',
      maxWidth: '95vw',
    });
  }

  formatLocalDateTime(value: string): string {
    return this.businessTime.formatLocalDateTime(value, this.i18n.dateLocale());
  }

  formatInstant(value: string): string {
    return this.businessTime.formatInstant(value, this.i18n.dateLocale());
  }

  vaccineWarning(warning: PreparationVaccineWarning): string {
    const { vaccine, reason } = vaccineConflictLabels(
      warning,
      this.i18n.text().stays.vaccineConflict,
      this.i18n.dateLocale(),
    );
    return `${vaccine} · ${reason}`;
  }
}
