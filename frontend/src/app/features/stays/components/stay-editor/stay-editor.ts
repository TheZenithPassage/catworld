import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { formatPesos } from '../../utils/stay-money.util';
import { stayFormError } from '../../utils/stay-form-error';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { Choice } from '../../../../shared/forms/choice.directive';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { STAY_BOOKING_TRANSLATIONS } from '../../models/stay-booking.translations';
import type { StayQuotePreview } from '../../models/stay-quote.model';
import {
  VaccineConflictDialog,
  VaccineConflictDialogData,
} from '../../components/vaccine-conflict-dialog/vaccine-conflict-dialog';
import {
  isVaccineConflictError,
  Stay,
  UpdateStayRequest,
  VaccineConflictResponse,
} from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { canModifyStay } from '../../utils/stay-status.util';
import { quoteWithCapturedLitter } from '../../utils/stay-pricing-preview.util';

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-stay-editor',
  imports: [
    TemporalPicker,
    ContextHelp,
    FormsModule,
    MatButton,
    MatCheckbox,
    Choice,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    UiStateComponent,
  ],
  templateUrl: './stay-editor.html',
  styleUrl: '../../pages/stay-create-page/stay-create-page.scss',
})
export class StayEditor {
  private readonly stayApiService = inject(StayApiService);
  private readonly i18nService = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly dialog = inject(MatDialog);
  private readonly feedback = new FormFeedback();

  readonly text = this.i18nService.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18nService.language() === 'en' ? 'en' : 'es'],
  );
  readonly entity = input.required<Stay>();
  readonly editAllowed = input(true);
  readonly showCancel = input(false);
  readonly saved = output<Stay>();
  readonly cancelled = output<void>();
  readonly submittingChanged = output<boolean>();

  readonly ownerName = signal('');
  readonly catNames = signal('');

  readonly startAt = signal('');
  readonly endAt = signal('');
  readonly endBeforeActualArrival = signal(false);
  readonly notes = signal('');
  readonly arrivalTransferRequired = signal(false);
  readonly departureTransferRequired = signal(false);
  readonly transferWaived = signal(false);
  readonly transferAssistanceActive = signal(false);
  readonly hasTransferLeg = computed(
    () => this.arrivalTransferRequired() || this.departureTransferRequired(),
  );
  private readonly transferLegsMissing = computed(
    () => this.transferAssistanceActive() && !this.hasTransferLeg(),
  );
  protected readonly transferErrorVisible = computed(
    () => this.feedback.attempted() && this.transferLegsMissing(),
  );
  readonly pricingRequested = signal(false);
  readonly pricingPreview = signal<StayQuotePreview | null>(null);
  readonly previewLoading = signal(false);
  readonly previewError = createLanguageResetError(this.i18nService.language);
  readonly datesValid = computed(
    () =>
      Boolean(this.startAt() && this.endAt()) &&
      Date.parse(this.endAt() + 'Z') > Date.parse(this.startAt() + 'Z') &&
      !this.arrivalDayChanged(),
  );
  readonly submitting = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly notesError = createLanguageResetError(this.i18nService.language);
  readonly notesErrorStateMatcher: ErrorStateMatcher = {
    isErrorState: () => this.notesError() !== null,
  };

  updateNotes(value: string): void {
    this.notes.set(value);
    this.notesError.set(value.length > 10000 ? this.text().stays.edit.errors.notesTooLong : null);
  }
  readonly stayLoaded = signal(false);
  readonly stay = signal<Stay | null>(null);
  readonly canEditStay = computed(() => {
    const current = this.stay();
    return current !== null && canModifyStay(current, this.businessTime.currentLocalDateTime());
  });
  readonly lockedArrivalDay = computed(() => {
    const current = this.stay();
    return current?.status === 'CHECKED_IN' ? current.startAt.slice(0, 10) : null;
  });
  readonly arrivalDayChanged = computed(() => {
    const day = this.lockedArrivalDay();
    return day !== null && !!this.startAt() && this.startAt().slice(0, 10) !== day;
  });
  readonly saveDisabled = computed(
    () =>
      !this.canEditStay() ||
      !this.editAllowed() ||
      this.submitting() ||
      !this.datesValid() ||
      this.endBeforeActualArrival(),
  );

  private get stayId(): string {
    return this.entity().stayId;
  }
  private previewRequestSequence = 0;

  constructor() {
    effect(() => {
      const entity = this.entity();
      untracked(() => this.setFormValues(entity));
    });
  }

  submit(): void {
    if (this.submitting()) return;
    this.error.set(null);
    this.notesError.set(null);

    if (this.notes().length > 10000) {
      this.notesError.set(this.text().stays.edit.errors.notesTooLong);
      return;
    }

    if (!this.stayLoaded()) {
      this.showError(this.text().stays.edit.errors.dataNotLoaded);
      return;
    }

    if (!this.canEditStay() || !this.editAllowed()) {
      this.showError(this.text().stays.edit.errors.closedCannotBeModified);
      return;
    }

    if (!this.stayId) {
      this.showError(this.text().stays.edit.errors.stayIdMissing);
      return;
    }

    if (!this.startAt() || !this.endAt()) {
      this.showError(this.text().stays.edit.errors.datesRequired);
      return;
    }

    if (this.arrivalDayChanged()) {
      this.showError(this.text().stays.edit.errors.arrivalDayLocked);
      return;
    }

    if (Date.parse(this.endAt() + 'Z') <= Date.parse(this.startAt() + 'Z')) {
      this.showError(this.text().stays.edit.errors.endAfterStart);
      return;
    }

    if (this.endBeforeActualArrival()) return;
    if (this.transferLegsMissing()) {
      this.feedback.report('.transfer-options input', () => this.transferErrorVisible());
      return;
    }

    const request: UpdateStayRequest = {
      startAt: this.startAt(),
      endAt: this.endAt(),
      notes: this.notes().trim() || null,
      overrideVaccineConflicts: false,
      ...this.transferInputs(),
      keepAgreedPrice: true,
    };

    this.saveStay(request, true, this.currentEditBasis());
  }

  private saveStay(request: UpdateStayRequest, showVaccineConflict: boolean, basis: string): void {
    if (!this.editAllowed()) {
      this.showError(this.text().stays.edit.errors.closedCannotBeModified);
      return;
    }
    if (!this.stayId) {
      this.showError(this.text().stays.edit.errors.stayIdMissing);
      return;
    }

    this.setSubmitting(true);

    this.stayApiService.updateStay(this.stayId, request).subscribe({
      next: (updated) => {
        this.setSubmitting(false);
        this.stay.set(updated);
        this.saved.emit(updated);
      },
      error: (error: unknown) => {
        if (showVaccineConflict && isVaccineConflictError(error)) {
          this.setSubmitting(false);
          this.openVaccineConflictDialog(error.error, request, basis);
          return;
        }

        if (this.isEndBeforeActualArrivalError(error)) {
          this.endBeforeActualArrival.set(true);
        } else {
          this.showError(
            error instanceof HttpErrorResponse && error.status === 403
              ? this.text().stays.pricing.errors.adminRequired
              : this.getApiErrorMessage(error, this.text().stays.edit.errors.updateFailed),
          );
        }
        this.setSubmitting(false);
      },
    });
  }

  private openVaccineConflictDialog(
    conflict: VaccineConflictResponse,
    request: UpdateStayRequest,
    basis: string,
  ): void {
    const canOverride = this.authSessionService.hasRole('ADMIN');
    const data: VaccineConflictDialogData = {
      violations: conflict.violations,
      canOverride,
    };

    this.dialog
      .open<VaccineConflictDialog, VaccineConflictDialogData, boolean>(VaccineConflictDialog, {
        data,
        width: '36rem',
        maxWidth: 'calc(100vw - 2rem)',
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (
          confirmed !== true ||
          !canOverride ||
          this.submitting() ||
          !this.authSessionService.hasRole('ADMIN') ||
          basis !== this.currentEditBasis()
        ) {
          return;
        }

        this.saveStay({ ...request, overrideVaccineConflicts: true }, false, basis);
      });
  }

  private setFormValues(stay: Stay): void {
    this.stay.set(stay);
    this.stayLoaded.set(true);
    this.ownerName.set(stay.ownerName);
    this.catNames.set(stay.cats.map((cat) => cat.name).join(', '));
    this.startAt.set(this.toDateTimeLocalValue(stay.startAt));
    this.endAt.set(this.toDateTimeLocalValue(stay.endAt));
    this.notes.set(stay.notes ?? '');
    this.arrivalTransferRequired.set(Boolean(stay.arrivalTransferRequired));
    this.departureTransferRequired.set(Boolean(stay.departureTransferRequired));
    this.transferAssistanceActive.set(this.hasTransferLeg());
    this.transferWaived.set(this.hasTransferLeg() && Boolean(stay.transferWaived));
    this.feedback.report(null);
    this.pricingRequested.set(false);
    this.onScheduleChange();
  }

  onStartAtChange(value: string): void {
    this.startAt.set(value);
    this.onScheduleChange();
  }

  onEndAtChange(value: string): void {
    this.endAt.set(value);
    this.onScheduleChange();
  }

  onTransferAssistanceChange(active: boolean): void {
    this.transferAssistanceActive.set(active);
    if (active) return;

    const hadTransfer = this.hasTransferLeg();
    this.arrivalTransferRequired.set(false);
    this.departureTransferRequired.set(false);
    this.transferWaived.set(false);
    this.feedback.report(null);
    if (hadTransfer) this.onScheduleChange();
  }

  onTransferChange(kind: 'arrival' | 'departure' | 'waived', value: boolean): void {
    if (!this.transferAssistanceActive()) return;
    if (kind === 'arrival') this.arrivalTransferRequired.set(value);
    else if (kind === 'departure') this.departureTransferRequired.set(value);
    else if (this.hasTransferLeg()) this.transferWaived.set(value);
    if (!this.hasTransferLeg()) this.transferWaived.set(false);
    this.onScheduleChange();
  }

  requestCurrentPricing(): void {
    this.pricingRequested.set(true);
    this.refreshPricingPreview();
  }

  formatMoney(value: string): string {
    return formatPesos(value, this.i18nService.formattingLocale());
  }

  private onScheduleChange(): void {
    this.endBeforeActualArrival.set(false);
    this.refreshPricingPreview();
  }

  private refreshPricingPreview(): void {
    const sequence = ++this.previewRequestSequence;
    const stay = this.stay();
    this.pricingPreview.set(null);
    this.previewError.set(null);
    this.previewLoading.set(false);
    if (!stay || !this.pricingRequested() || !this.datesValid()) return;

    this.previewLoading.set(true);
    this.stayApiService
      .previewQuote(
        quoteWithCapturedLitter(stay, {
          startAt: this.startAt(),
          endAt: this.endAt(),
          catCount: stay.catIds.length,
          ...this.transferInputs(),
        }),
      )
      .subscribe({
        next: (preview) => {
          if (sequence !== this.previewRequestSequence) return;
          this.pricingPreview.set(preview);
          this.previewLoading.set(false);
        },
        error: () => {
          if (sequence !== this.previewRequestSequence) return;
          this.previewLoading.set(false);
          this.previewError.set(this.text().stays.pricing.errors.previewFailed);
        },
      });
  }

  private isEndBeforeActualArrivalError(error: unknown): boolean {
    return (
      error instanceof HttpErrorResponse && error.error?.code === 'STAY_END_BEFORE_ACTUAL_ARRIVAL'
    );
  }

  private currentEditBasis(): string {
    return JSON.stringify([
      this.stayId,
      this.startAt(),
      this.endAt(),
      this.notes(),
      this.transferAssistanceActive(),
      this.transferInputs(),
    ]);
  }

  private transferInputs(): Record<string, boolean> {
    const stay = this.stay();
    const hadTransfer = stay?.arrivalTransferRequired || stay?.departureTransferRequired;
    return {
      ...(this.arrivalTransferRequired() || stay?.arrivalTransferRequired
        ? { arrivalTransferRequired: this.arrivalTransferRequired() }
        : {}),
      ...(this.departureTransferRequired() || stay?.departureTransferRequired
        ? { departureTransferRequired: this.departureTransferRequired() }
        : {}),
      ...(this.transferWaived() || (stay?.transferWaived && (hadTransfer || this.hasTransferLeg()))
        ? { transferWaived: this.transferWaived() }
        : {}),
    };
  }

  private toDateTimeLocalValue(value: string): string {
    return value.slice(0, 16);
  }

  private showError(message: string): void {
    this.error.set(message);
  }

  private setSubmitting(value: boolean): void {
    this.submitting.set(value);
    this.submittingChanged.emit(value);
  }

  private getApiErrorMessage(error: unknown, fallbackMessage: string): string {
    return stayFormError(error, fallbackMessage, this.text());
  }
}
