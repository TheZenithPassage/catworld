import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  TemplateRef,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import {
  EntityDetailUpdate,
  EntityReference,
} from '../../../../shared/entity-detail/entity-reference';
import { StayDetailResponse } from '../../../../shared/entity-detail/relationship.models';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { ScheduledStayDetail, StayApiService } from '../../services/stay-api.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { StayStatusReads } from '../../services/stay-status-reads';
import { Stay } from '../../models/stay.model';
import { stayConfirmationResult } from '../../utils/stay-confirmation';
import { formatPesos } from '../../utils/stay-money.util';
import type { StayMovementType } from '../../models/stay-movement.model';
import { StayEditor } from '../stay-editor/stay-editor';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import {
  MatDialog,
  MatDialogActions,
  MatDialogContent,
  MatDialogTitle,
  MatDialogClose,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { filter } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import {
  StayCancellationDialog,
  StayCancellationDialogData,
  type StayCancellationResult,
} from '../stay-cancellation-dialog/stay-cancellation-dialog';
import {
  PermanentDeletionConfirmationDialog,
  PermanentDeletionConfirmationDialogData,
  isPermanentDeletionConfirmed,
} from '../../../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { deletionErrorMessage } from '../../../../shared/permanent-deletion/deletion-error';

import { ContextHelp } from '../../../../shared/guidance/context-help';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { STAY_MEMORIES_TRANSLATIONS } from '../../../../core/i18n/translations/stay-memories.translations';
import {
  StayMemoriesDialog,
  type StayMemoriesDialogData,
} from '../stay-memories-dialog/stay-memories-dialog';

@Component({
  selector: 'app-stay-detail',
  imports: [
    ContextHelp,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatDialogClose,
    DeceasedMarker,
    MatButton,
    MatProgressSpinner,
    NgTemplateOutlet,
    UiStateComponent,
    StayEditor,
  ],
  host: {
    '[attr.aria-busy]': 'loading() || operationalLoading()',
    '[attr.inert]': 'loading() && detail() ? "" : null',
  },
  templateUrl: './stay-detail.html',
  styleUrls: [
    '../../../../shared/entity-detail/entity-detail-presenter.scss',
    './stay-detail.scss',
  ],
})
export class StayDetail {
  readonly editor = viewChild(StayEditor);
  private readonly api = inject(StayApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly runtime = inject(RuntimeConfigService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly i18n = inject(I18nService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private statusRefreshTimer?: ReturnType<typeof setTimeout>;
  private readonly statusReads = new StayStatusReads();
  private readonly pricingChecking = signal(false);
  private detailGeneration = 0;
  private operationalGeneration = 0;
  private pricingGeneration = 0;
  private cancellationContextGeneration = 0;
  private deletionGeneration = 0;
  private loadedEntityId: string | null = null;
  readonly entityId = input.required<string>();
  readonly editing = input.required<boolean>();
  readonly practice = input(false);
  readonly openedInPractice = input(false);
  readonly memoriesDialog = signal<MatDialogRef<StayMemoriesDialog> | null>(null);
  private movementInfoRef?: MatDialogRef<unknown>;
  readonly selectedLeg = signal<StayMovementType>('ARRIVAL');
  readonly editRequested = output<void>();
  readonly pricingRequested = output<void>();
  readonly cancelRequested = output<void>();
  readonly saveCompleted = output<void>();
  readonly navigate = output<EntityReference>();
  readonly openCats = output<void>();
  readonly updated = output<EntityDetailUpdate>();
  readonly submittingChanged = output<boolean>();
  readonly deletionCompleted = output<EntityReference>();
  readonly refreshingChanged = output<boolean>();
  readonly contentSettled = output<void>();
  readonly text = this.i18n.text;
  readonly detail = signal<StayDetailResponse | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly operationalStay = signal<Stay | null>(null);
  readonly operationalLoading = signal(false);
  readonly operationalError = signal(false);
  readonly pricingStay = signal<Stay | null>(null);
  readonly pricingError = signal(false);
  readonly cancellationContextLoading = signal(false);
  readonly cancellationContextError = signal(false);
  readonly deleting = signal(false);
  readonly actionsDisabled = computed(() => this.loading() || this.deleting());
  private readonly canAccessMemories = computed(
    () =>
      this.runtime.publicSiteEditing() &&
      !this.runtime.demoMode() &&
      !this.practice() &&
      !this.openedInPractice() &&
      this.auth.hasRole('ADMIN'),
  );
  readonly memoriesAvailable = computed(() => {
    const stay = this.detail();
    return (
      this.canAccessMemories() &&
      stay?.stayId === this.entityId() &&
      stay.status === 'CHECKED_OUT' &&
      !this.error() &&
      !this.editing()
    );
  });
  readonly memoriesAction = computed(() => STAY_MEMORIES_TRANSLATIONS[this.i18n.language()].open);
  readonly editAvailable = computed(() => {
    const stay = this.detail();
    return stay?.stayId === this.entityId() && !this.error() && stay.canEdit === true;
  });
  readonly pricingAvailable = computed(() => {
    const pricing = this.pricingStay();
    return (
      this.detail()?.stayId === this.entityId() &&
      !this.error() &&
      pricing?.stayId === this.entityId() &&
      (pricing.agreedAmount !== null || pricing.pricePending)
    );
  });
  protected readonly balance = computed(() => {
    if (this.pricingChecking()) return null;
    const pricing = this.pricingStay();
    if (!this.pricingAvailable() || !pricing) return null;
    if (pricing.pricePending) return this.text().stays.pricing.pricePending;
    return pricing.remainingAmount == null
      ? null
      : formatPesos(pricing.remainingAmount, this.i18n.formattingLocale());
  });
  readonly deletionError = createLanguageResetError(this.i18n.language);
  readonly movementTypes = ['ARRIVAL', 'DEPARTURE'] as const;
  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.statusRefreshTimer);
      this.statusReads.cancel();
      this.movementInfoRef?.close();
      this.memoriesDialog()?.close();
      this.detailGeneration++;
      this.pricingGeneration++;
      this.invalidateCancellationContext();
      this.invalidateOperational();
      this.deletionGeneration++;
    });
    foregroundReturns(this.document)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshStatus());
    this.auth.sessionResumed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.invalidateCancellationContext();
      this.load(this.entityId(), true);
    });
    effect(() => {
      const id = this.entityId();
      this.invalidateOperational();
      this.invalidateCancellationContext();
      if (this.loadedEntityId !== id) this.detail.set(null);
      this.load(id);
    });
    effect(() => {
      const id = this.entityId();
      if (this.editing()) this.loadOperational(id);
      else this.invalidateOperational();
    });
    effect(() => {
      const ref = this.memoriesDialog();
      if (ref?.getState() !== MatDialogState.OPEN) return;
      const account = this.auth.authenticated()?.accountId;
      const id = this.entityId();
      const stay = this.detail();
      if (
        !this.canAccessMemories() ||
        ref.componentInstance.data.accountId !== account ||
        ref.componentInstance.data.stayId !== id ||
        (stay?.stayId === id && stay.status !== 'CHECKED_OUT')
      ) {
        untracked(() => ref.close());
      }
    });
  }

  openMemories(): void {
    const user = this.auth.authenticated();
    if (
      !user ||
      !this.memoriesAvailable() ||
      this.actionsDisabled() ||
      this.auth.idle.locked() ||
      this.memoriesDialog()
    )
      return;
    const stay = this.detail()!;
    const data = {
      stayId: this.entityId(),
      accountId: user.accountId,
      staySummary: `${stay.cats.items.map((cat) => cat.name).join(', ')} — ${stay.owner.fullName} — ${this.date(stay.startAt)} – ${this.date(stay.endAt)}`,
    };
    const ref = this.dialog.open<StayMemoriesDialog, StayMemoriesDialogData>(StayMemoriesDialog, {
      data,
      panelClass: 'cw-full-dialog',
      width: '36rem',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
      autoFocus: 'first-heading',
      closeOnNavigation: false,
      disableClose: true,
    });
    this.memoriesDialog.set(ref);
    ref
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.memoriesDialog.set(null));
  }

  hasMemoriesDialog(): boolean {
    return this.memoriesDialog()?.getState() === MatDialogState.OPEN;
  }
  load(id = this.entityId(), background = false): void {
    clearTimeout(this.statusRefreshTimer);
    this.pricingGeneration++;
    this.pricingStay.set(null);
    this.pricingChecking.set(false);
    this.pricingError.set(false);
    const generation = ++this.detailGeneration;
    const refreshing = this.loadedEntityId === id && this.detail() !== null;
    this.loading.set(true);
    this.refreshingChanged.emit(refreshing);
    this.error.set(false);
    this.statusReads.replace(this.api.getStayDetail(id, background), {
      next: (detail) => {
        if (generation !== this.detailGeneration || id !== this.entityId()) return;
        this.applyDetail(detail);
        this.loadedEntityId = id;
        this.loading.set(false);
        this.refreshingChanged.emit(false);
        this.contentSettled.emit();
        this.loadPricingGate(id, background);
      },
      error: () => {
        if (generation === this.detailGeneration && id === this.entityId()) {
          this.error.set(true);
          this.loading.set(false);
          this.refreshingChanged.emit(false);
          this.contentSettled.emit();
        }
      },
    });
  }
  private refreshStatus(source: 'return' | 'timer' = 'return'): void {
    const activeId = this.entityId();
    if (
      source === 'return' &&
      this.loadedEntityId === activeId &&
      !this.loading() &&
      !this.error()
    ) {
      // The status read does not include payments made while this tab was away.
      this.loadPricingGate(activeId, true);
    }
    this.statusReads.afterCurrent((queued) => {
      const id = this.entityId();
      if (this.loading()) return;
      if (this.error()) {
        this.load(id, true);
        return;
      }
      if (this.loadedEntityId !== id) {
        if (queued) this.load(id, true);
        return;
      }

      this.statusReads.replace(this.api.getStayDetail(id, true), {
        next: (detail) => {
          if (id === this.entityId()) this.applyDetail(detail);
        },
        // A background read failure keeps an open editor and its draft visible.
        error: () => undefined,
      });
    });
  }
  private applyDetail(detail: ScheduledStayDetail): void {
    this.detail.set(detail);
    this.error.set(false);
    clearTimeout(this.statusRefreshTimer);
    if (detail.statusRefreshDelay !== undefined) {
      this.statusRefreshTimer = setTimeout(
        () => this.refreshStatus('timer'),
        detail.statusRefreshDelay,
      );
    }
  }
  private loadPricingGate(id: string, background = false): void {
    const generation = ++this.pricingGeneration;
    // Keep an available pricing entry point mounted while confirming the displayed balance.
    this.pricingChecking.set(true);
    this.pricingError.set(false);
    this.api
      .getStayById(id, background)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stay) => {
          if (generation === this.pricingGeneration && id === this.entityId()) {
            this.pricingStay.set(stay);
            this.pricingChecking.set(false);
          }
        },
        error: () => {
          if (generation === this.pricingGeneration && id === this.entityId()) {
            this.pricingStay.set(null);
            this.pricingChecking.set(false);
            this.pricingError.set(true);
          }
        },
      });
  }
  openMovementDetails(type: StayMovementType, template: TemplateRef<unknown>): void {
    this.selectedLeg.set(type);
    this.movementInfoRef = this.dialog.open(template, {
      panelClass: 'cw-full-dialog',
      width: '32rem',
      maxWidth: 'calc(100vw - 2rem)',
    });
  }
  actualDate(value: string): string {
    return this.businessTime.formatInstant(value, this.i18n.dateLocale());
  }
  canDelete(detail: StayDetailResponse): boolean {
    const stay = this.pricingStay();
    return !this.pricingChecking() && stay?.stayId === detail.stayId && stay.canDelete === true;
  }
  confirmPermanentDeletion(detail: StayDetailResponse): void {
    if (this.deleting() || this.cancellationContextLoading()) return;
    const stay = this.pricingStay();
    if (!stay || !this.canDelete(detail)) return;
    const subject = `${stay.cats.map((cat) => cat.name).join(', ')} — ${stay.ownerName} — ${this.date(stay.startAt)} – ${this.date(stay.endAt)}`;
    const confirmation = this.dialog.open<
      PermanentDeletionConfirmationDialog,
      PermanentDeletionConfirmationDialogData
    >(PermanentDeletionConfirmationDialog, {
      data: { subject },
      width: '34rem',
      maxWidth: 'calc(100vw - 2rem)',
    });
    stayConfirmationResult(confirmation, this.auth.sessionResumed, this.destroyRef)
      .pipe(filter(isPermanentDeletionConfirmed))
      .subscribe(() => this.deletePermanently(stay.stayId));
  }
  private deletePermanently(stayId: string): void {
    if (this.deleting() || this.cancellationContextLoading()) return;
    this.invalidateCancellationContext();
    const generation = ++this.deletionGeneration;
    this.deleting.set(true);
    this.deletionError.set(null);
    this.submittingChanged.emit(true);
    this.api.deleteStay(stayId).subscribe({
      next: () => this.completeDeletion(generation, stayId),
      error: (error: unknown) => {
        if (generation !== this.deletionGeneration || stayId !== this.entityId()) return;
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.completeDeletion(generation, stayId);
          return;
        }
        this.deleting.set(false);
        this.submittingChanged.emit(false);
        this.deletionError.set(deletionErrorMessage(error, this.text().deletion));
      },
    });
  }
  private completeDeletion(generation: number, stayId: string): void {
    if (generation !== this.deletionGeneration || stayId !== this.entityId()) return;
    this.deleting.set(false);
    this.submittingChanged.emit(false);
    this.deletionCompleted.emit({ entityType: 'stay', entityId: stayId });
  }
  cancelStay(detail: StayDetailResponse): void {
    if (!detail.canCancel || this.cancellationContextLoading() || this.deleting()) return;
    const completeStay = this.pricingChecking() ? null : this.pricingStay();
    if (completeStay?.stayId === detail.stayId) {
      this.cancellationContextError.set(false);
      this.openCancellationDialog(detail, completeStay);
      return;
    }

    const generation = ++this.cancellationContextGeneration;
    const pricingGeneration = this.pricingGeneration;
    const stayId = detail.stayId;
    this.cancellationContextLoading.set(true);
    this.cancellationContextError.set(false);
    this.api.getStayById(stayId).subscribe({
      next: (stay) => {
        if (
          generation !== this.cancellationContextGeneration ||
          stayId !== this.entityId() ||
          stay.stayId !== stayId
        )
          return;
        if (pricingGeneration === this.pricingGeneration) {
          this.pricingGeneration++;
          this.pricingError.set(false);
          this.pricingStay.set(stay);
          this.pricingChecking.set(false);
        }
        this.cancellationContextLoading.set(false);
        this.openCancellationDialog(detail, stay);
      },
      error: () => {
        if (generation !== this.cancellationContextGeneration || stayId !== this.entityId()) return;
        this.cancellationContextLoading.set(false);
        this.cancellationContextError.set(true);
      },
    });
  }
  private openCancellationDialog(detail: StayDetailResponse, stay: Stay): void {
    const data: StayCancellationDialogData = {
      stayId: detail.stayId,
      catNames: stay.cats.map((cat) => cat.name),
      ownerName: detail.owner.fullName,
      startAt: detail.startAt,
      endAt: detail.endAt,
    };
    const confirmation = this.dialog.open<
      StayCancellationDialog,
      StayCancellationDialogData,
      StayCancellationResult
    >(StayCancellationDialog, {
      data,
      width: '34rem',
      maxWidth: 'calc(100vw - 2rem)',
    });
    const cancellationDialog = confirmation.componentInstance;
    confirmation
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        const recheck = result === 'recheck' || cancellationDialog?.noLongerReserved();
        if (result !== true && !recheck) return;
        this.load(detail.stayId, recheck);
        if (result === true) this.updated.emit({ entityType: 'stay', entityId: detail.stayId });
      });
  }
  private invalidateCancellationContext(): void {
    this.cancellationContextGeneration++;
    this.cancellationContextLoading.set(false);
    this.cancellationContextError.set(false);
  }
  date(value: string): string {
    return this.businessTime.formatLocalDateTime(value, this.i18n.dateLocale());
  }
  status(value: StayDetailResponse['status']): string {
    const key =
      value === 'RESERVED'
        ? 'reserved'
        : value === 'CHECKED_IN'
          ? 'checked-in'
          : value === 'CHECKED_OUT'
            ? 'checked-out'
            : 'cancelled';
    return this.text().stays.status[key];
  }
  loadOperational(id = this.entityId()): void {
    const generation = ++this.operationalGeneration;
    this.operationalStay.set(null);
    this.operationalLoading.set(true);
    this.operationalError.set(false);
    this.api.getStayById(id).subscribe({
      next: (stay) => {
        if (generation !== this.operationalGeneration || id !== this.entityId() || !this.editing())
          return;
        if (stay.stayId !== id) {
          this.operationalError.set(true);
          this.operationalLoading.set(false);
          return;
        }
        this.operationalStay.set(stay);
        this.operationalLoading.set(false);
      },
      error: () => {
        if (generation !== this.operationalGeneration || id !== this.entityId() || !this.editing())
          return;
        this.operationalError.set(true);
        this.operationalLoading.set(false);
      },
    });
  }
  private invalidateOperational(): void {
    this.operationalGeneration++;
    this.operationalStay.set(null);
    this.operationalLoading.set(false);
    this.operationalError.set(false);
  }
  saved(stay: Stay): void {
    this.operationalStay.set(null);
    this.updated.emit(stay);
    this.saveCompleted.emit();
    this.load();
  }
}
