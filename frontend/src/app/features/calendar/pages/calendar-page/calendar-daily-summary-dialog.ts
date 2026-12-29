import { StayGuide } from '../../../../core/creation-flow/stay-guide';
import {
  afterNextRender,
  ElementRef,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  OnDestroy,
  signal,
  Signal,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
} from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { Subscription, timer } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  preparationRefreshDelay,
  PreparationVaccineWarning,
  UpcomingPreparationService,
  UpcomingStay,
} from '../../../operations/services/upcoming-preparation.service';
import { vaccineConflictLabels } from '../../../stays/models/vaccine-conflict-label';
import { CalendarDailyMovement, CalendarDailyMovementKind } from './calendar-daily-aggregate';

export type CalendarStaysLoadState = 'loading' | 'ready' | 'error';

export interface CalendarDailySummaryData {
  date: string;
  returnUrl: string;
  reviewId?: string;
  count: Signal<number>;
  stays: Signal<Record<CalendarDailyMovementKind, CalendarDailyMovement[]>>;
  staysHiddenByFilters: Signal<boolean>;
  staysLoadState: Signal<CalendarStaysLoadState>;
  retryStays(): void;
  openStay(stayId: string): void;
  onPreparationUpdated(): void;
}

@Component({
  selector: 'app-calendar-daily-summary-dialog',
  imports: [
    MatButton,
    MatIconButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    RouterLink,
    UiStateComponent,
  ],
  templateUrl: './calendar-daily-summary-dialog.html',
  styleUrl: './calendar-daily-summary-dialog.scss',
  encapsulation: ViewEncapsulation.None,
  host: {
    '[attr.data-practice-day-dialog]': 'data.date',
  },
})
export class CalendarDailySummaryDialog implements OnDestroy {
  readonly guide = inject(StayGuide);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly data = inject<CalendarDailySummaryData>(MAT_DIALOG_DATA);

  private readonly i18nService = inject(I18nService);
  private readonly time = inject(BusinessTimeService);
  private readonly preparation = inject(UpcomingPreparationService);
  private readonly entityDetails = inject(EntityDetailDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private pendingReviewId = this.data.reviewId;
  private request?: Subscription;
  private refresh?: Subscription;

  readonly movementKinds = ['arrival', 'departure', 'continuing'] as const;
  readonly staysHiddenByFilters = computed(
    () => this.data.staysLoadState() === 'ready' && this.data.staysHiddenByFilters(),
  );
  readonly preparationError = signal(false);
  private readonly preparationRows = signal<UpcomingStay[]>([]);
  readonly actionableStays = computed(() => {
    const groups = this.data.stays();
    const stayIds = new Set(
      this.movementKinds.flatMap((kind) => groups[kind].map(({ stay }) => stay.stayId)),
    );
    return this.preparationRows().filter((stay) => stayIds.has(stay.id));
  });
  readonly bookingParams = { startAt: this.data.date, returnUrl: this.data.returnUrl };

  readonly text = this.i18nService.text;
  readonly formattedDate = computed(() =>
    new Intl.DateTimeFormat(this.i18nService.dateLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(this.data.date)),
  );
  readonly totalLabel = computed(() => {
    const translations = this.text().calendar.dailySummary;
    const count = this.data.count();
    const visibleOnly = this.staysHiddenByFilters();
    const singular = visibleOnly ? translations.visibleSingular : translations.totalSingular;
    const plural = visibleOnly ? translations.visiblePlural : translations.totalPlural;

    return (count === 1 ? singular : plural).replace('{{count}}', String(count));
  });

  constructor() {
    this.loadPreparation();
    if (this.guide.saved()) {
      afterNextRender(() =>
        this.host.nativeElement
          .querySelector('.guided-arrival')
          ?.scrollIntoView?.({ block: 'center', behavior: 'instant' }),
      );
    }
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.refresh?.unsubscribe();
  }

  loadPreparation(background = false): void {
    this.request?.unsubscribe();
    this.refresh?.unsubscribe();
    this.preparationError.set(false);
    this.request = this.preparation.loadDay(this.data.date, background).subscribe({
      next: (response) => {
        this.preparationRows.set(response.body ?? []);
        this.resumeReview();
        const delay = preparationRefreshDelay(response);
        if (delay !== undefined)
          this.refresh = timer(delay).subscribe(() => this.loadPreparation(true));
      },
      error: () => {
        this.preparationRows.set([]);
        this.preparationError.set(true);
        this.resumeReview();
      },
    });
  }

  private resumeReview(): void {
    const reviewId = this.pendingReviewId;
    if (!reviewId) return;
    this.pendingReviewId = undefined;
    afterNextRender(
      () => {
        const panel = this.host.nativeElement;
        const { activeElement, body } = panel.ownerDocument;
        const close = panel.querySelector<HTMLButtonElement>('.daily-summary-close');
        if (activeElement !== body && activeElement !== panel.closest('[role="dialog"]')) {
          return;
        }
        const review = Array.from(
          panel.querySelectorAll<HTMLAnchorElement>('[data-review-id]'),
        ).find((link) => link.dataset['reviewId'] === reviewId);
        (review ?? close)?.focus();
      },
      { injector: this.injector },
    );
  }

  scheduledTime(value: string): string {
    return this.time.formatLocalTime(value, this.i18nService.dateLocale());
  }

  catNames(movement: CalendarDailyMovement): string {
    return movement.stay.cats.map((cat) => cat.name).join(', ');
  }

  vaccineLabel(warning: PreparationVaccineWarning): string {
    const { vaccine, reason } = vaccineConflictLabels(
      warning,
      this.text().stays.vaccineConflict,
      this.i18nService.dateLocale(),
    );
    return `${vaccine} · ${reason}`;
  }

  openCat(catId: string): void {
    this.entityDetails
      .open({ entityType: 'cat', entityId: catId, returnUrl: this.data.returnUrl })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadPreparation();
        this.data.onPreparationUpdated();
      });
  }
}
