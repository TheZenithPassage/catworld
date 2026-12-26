import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { filter, fromEvent, Subscription } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { OPERATIONS_ARRIVALS_TRANSLATIONS } from '../../../../core/i18n/translations/operations-arrivals.translations';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import type { EntityType } from '../../../../shared/entity-detail/entity-reference';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  CatIntakeInvitationDialog,
  CatIntakeInvitationDialogData,
} from '../../../cat-intake/cat-intake-invitation-dialog';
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
  private request?: Subscription;
  private refreshTimer?: ReturnType<typeof setTimeout>;

  readonly copy = computed(() => OPERATIONS_ARRIVALS_TRANSLATIONS[this.i18n.language()]);
  readonly stays = signal<UpcomingStay[]>([]);
  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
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
      .subscribe(() => this.loadPreparation(false));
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
          this.stays.set(response.body ?? []);
          this.state.set('ready');
          const delay = preparationRefreshDelay(response);
          if (delay !== undefined) {
            this.refreshTimer = setTimeout(() => this.loadPreparation(false, true), delay);
          }
        },
        error: () => this.state.set('error'),
      });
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
