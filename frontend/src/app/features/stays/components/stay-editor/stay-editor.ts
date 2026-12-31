import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { formatPesos } from '../../utils/stay-money.util';
import { stayFormError } from '../../utils/stay-form-error';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { Choice } from '../../../../shared/forms/choice.directive';
import {
  EditConflictReview,
  EditReviewChoice,
  EditReviewComparison,
  EditReviewState,
} from '../../../../shared/forms/edit-conflict-review';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { keepsMatchingDraftEdit } from '../../../../shared/forms/matching-draft-edit';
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
import { stayConfirmationResult } from '../../utils/stay-confirmation';
import { quoteWithCapturedLitter } from '../../utils/stay-pricing-preview.util';

import { ContextHelp } from '../../../../shared/guidance/context-help';

interface TransferDraft {
  arrival: boolean;
  departure: boolean;
  waived: boolean;
}

interface StayEditFields {
  startAt: string;
  endAt: string;
  notes: string;
  transfer: TransferDraft;
}

const STAY_EDIT_FIELDS = ['startAt', 'endAt', 'transfer', 'notes'] as const;
type EditFieldValue = StayEditFields[keyof StayEditFields];
type ConflictRow = EditReviewComparison & {
  key: keyof StayEditFields;
  draftValue: EditFieldValue;
  choiceRequired: boolean;
};
type ComparedChoice = { choice: EditReviewChoice; draft: EditFieldValue };

@Component({
  selector: 'app-stay-editor',
  imports: [
    TemporalPicker,
    ContextHelp,
    FormsModule,
    MatButton,
    MatCheckbox,
    Choice,
    EditConflictReview,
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
  private readonly destroyRef = inject(DestroyRef);
  private readonly feedback = new FormFeedback();

  readonly text = this.i18nService.text;
  readonly bookingText = computed(
    () => STAY_BOOKING_TRANSLATIONS[this.i18nService.language() === 'en' ? 'en' : 'es'],
  );
  readonly entity = input.required<Stay>();
  // The refreshed status can change without replacing the draft's original revision.
  readonly currentStay = input<Pick<Stay, 'status' | 'startAt'> | null>(null);
  readonly checkingStatus = input(false);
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
  protected readonly reviewState = signal<EditReviewState | null>(null);
  private readonly latestStay = signal<Stay | null>(null);
  private readonly reviewChoices = signal<Partial<Record<keyof StayEditFields, ComparedChoice>>>(
    {},
  );
  // Matching a saved value during review can still reflect a deliberate draft edit.
  private readonly matchingEdits = signal<ReadonlySet<keyof StayEditFields>>(new Set());
  // Selecting a leg after removing the whole transfer starts a new choice.
  private readonly transferWasRemoved = signal(false);
  private readonly restartsTransferSelection = computed(() => {
    const saved = this.stay();
    return (
      Boolean(saved?.arrivalTransferRequired || saved?.departureTransferRequired) &&
      this.transferWasRemoved() &&
      this.hasTransferLeg()
    );
  });
  private readonly closedReviewNotice =
    viewChild<ElementRef<HTMLParagraphElement>>('closedReviewNotice');
  protected readonly reviewClosed = computed(
    () => this.reviewState() !== null && (!this.canEditStay() || !this.editAllowed()),
  );
  protected readonly reviewComparisons = computed(() => this.compareEdit());
  protected readonly reviewReady = computed(
    () =>
      this.reviewState() === 'comparing' &&
      !this.checkingStatus() &&
      !this.reviewClosed() &&
      this.reviewComparisons().every((row) => !row.choiceRequired || row.choice !== undefined),
  );
  private readonly reviewPending = computed(() => {
    const state = this.reviewState();
    return state !== null && state !== 'ready';
  });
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
  readonly hasUnsavedChanges = computed(() => {
    const stay = this.stay();
    if (!stay) return false;
    const saved = this.savedFields(stay);
    const draft = this.draftFields();
    return (
      this.restartsTransferSelection() ||
      this.transferAssistanceActive() !== (saved.transfer.arrival || saved.transfer.departure) ||
      STAY_EDIT_FIELDS.some((key) => !this.sameEditValue(saved[key], draft[key]))
    );
  });
  readonly canEditStay = computed(() => {
    const current = this.latestStay() ?? this.stay();
    return current !== null && canModifyStay(current, this.businessTime.currentLocalDateTime());
  });
  readonly lockedArrivalDay = computed(() => {
    const current = this.currentStay() ?? this.stay();
    return current?.status === 'CHECKED_IN' ? current.startAt.slice(0, 10) : null;
  });
  readonly arrivalDayChanged = computed(() => {
    const day = this.lockedArrivalDay();
    return day !== null && !!this.startAt() && this.startAt().slice(0, 10) !== day;
  });
  readonly saveDisabled = computed(
    () => this.formLocked() || !this.datesValid() || this.endBeforeActualArrival(),
  );
  protected readonly formLocked = computed(
    () =>
      this.checkingStatus() ||
      this.submitting() ||
      this.reviewPending() ||
      !this.canEditStay() ||
      !this.editAllowed(),
  );

  private get stayId(): string {
    return this.entity().stayId;
  }
  private previewRequestSequence = 0;
  private reviewRequestSequence = 0;

  constructor() {
    afterRenderEffect(() => this.closedReviewNotice()?.nativeElement.focus());
    effect(() => {
      const entity = this.entity();
      untracked(() => this.setFormValues(entity));
    });
  }

  submit(): void {
    if (this.checkingStatus() || this.submitting() || this.reviewPending()) return;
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

    const revision = this.stay()?.editRevision;
    if (!revision) {
      this.reviewLatest();
      return;
    }
    const draft = this.draftFields();
    const request: UpdateStayRequest = {
      expectedEditRevision: revision,
      startAt: draft.startAt,
      endAt: draft.endAt,
      notes: draft.notes.trim() || null,
      overrideVaccineConflicts: false,
      ...this.transferInputs(),
      ...(this.restartsTransferSelection() ? { restartTransferSelection: true } : {}),
      keepAgreedPrice: true,
    };

    this.saveStay(request, true, this.currentEditBasis());
  }

  private saveStay(request: UpdateStayRequest, showVaccineConflict: boolean, basis: string): void {
    if (this.checkingStatus() || this.reviewPending()) return;
    if (!this.canEditStay() || !this.editAllowed()) {
      this.showError(this.text().stays.edit.errors.closedCannotBeModified);
      return;
    }
    if (!this.stayId) {
      this.showError(this.text().stays.edit.errors.stayIdMissing);
      return;
    }

    this.setSubmitting(true);

    this.stayApiService
      .updateStay(this.stayId, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.setSubmitting(false);
          this.matchingEdits.set(new Set());
          this.transferWasRemoved.set(false);
          this.stay.set(updated);
          this.saved.emit(updated);
        },
        error: (error: unknown) => {
          if (
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            (error.error?.code === 'STAY_EDIT_STALE' ||
              error.error === 'Closed stays cannot be modified')
          ) {
            this.setSubmitting(false);
            this.reviewLatest();
            return;
          }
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

    const confirmation = this.dialog.open<
      VaccineConflictDialog,
      VaccineConflictDialogData,
      boolean
    >(VaccineConflictDialog, {
      data,
      width: '36rem',
      maxWidth: 'calc(100vw - 2rem)',
    });
    stayConfirmationResult(
      confirmation,
      this.authSessionService.sessionResumed,
      this.destroyRef,
    ).subscribe((confirmed) => {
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
    this.reviewRequestSequence++;
    this.reviewState.set(null);
    this.latestStay.set(null);
    this.matchingEdits.set(new Set());
    this.transferWasRemoved.set(false);
    this.stay.set(stay);
    this.stayLoaded.set(true);
    this.ownerName.set(stay.ownerName);
    this.catNames.set(stay.cats.map((cat) => cat.name).join(', '));
    this.pricingRequested.set(false);
    this.setEditableValues(this.savedFields(stay));
  }

  private setEditableValues(fields: StayEditFields): void {
    this.startAt.set(fields.startAt);
    this.endAt.set(fields.endAt);
    this.updateNotes(fields.notes);
    this.arrivalTransferRequired.set(fields.transfer.arrival);
    this.departureTransferRequired.set(fields.transfer.departure);
    this.transferAssistanceActive.set(this.hasTransferLeg());
    this.transferWaived.set(fields.transfer.waived);
    this.feedback.report(null);
    this.onScheduleChange();
  }

  protected reviewLatest(): void {
    if (this.reviewClosed()) return;
    const sequence = ++this.reviewRequestSequence;
    this.reviewState.set('loading');
    this.latestStay.set(null);
    this.reviewChoices.set({});
    this.error.set(null);
    this.stayApiService
      .getStayById(this.stayId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stay) => {
          if (sequence !== this.reviewRequestSequence) return;
          this.latestStay.set(stay);
          if (!stay.editRevision) {
            this.reviewState.set('failed');
            return;
          }
          this.reviewState.set('comparing');
        },
        error: () => {
          if (sequence === this.reviewRequestSequence) this.reviewState.set('failed');
        },
      });
  }

  protected chooseComparedValue(
    event: { index: number; choice: EditReviewChoice },
    renderedRows: ConflictRow[],
  ): void {
    if (this.reviewClosed()) return;
    const row = renderedRows[event.index];
    if (row?.choiceRequired) {
      this.reviewChoices.update((choices) => ({
        ...choices,
        [row.key]: { choice: event.choice, draft: row.draftValue },
      }));
    }
  }

  protected applyReview(): void {
    const original = this.stay();
    const latest = this.latestStay();
    if (!original || !latest || !this.reviewReady()) return;
    const base = this.savedFields(original);
    const draft = this.draftFields();
    const saved = this.savedFields(latest);
    const useSaved = new Set(
      this.reviewComparisons()
        .filter((row) => !row.choiceRequired || row.choice === 'saved')
        .map((row) => row.key),
    );
    this.matchingEdits.set(
      new Set(
        STAY_EDIT_FIELDS.filter(
          (key) =>
            !useSaved.has(key) &&
            keepsMatchingDraftEdit(
              draft[key],
              base[key],
              saved[key],
              this.hasExplicitDraftChoice(key),
              this.sameEditValue,
            ),
        ),
      ),
    );
    if (useSaved.has('transfer')) this.transferWasRemoved.set(false);
    const resolve = <K extends keyof StayEditFields>(key: K): StayEditFields[K] => {
      return useSaved.has(key) ? saved[key] : draft[key];
    };
    this.stay.set(latest);
    this.setEditableValues({
      startAt: resolve('startAt'),
      endAt: resolve('endAt'),
      notes: resolve('notes'),
      transfer: resolve('transfer'),
    });
    this.latestStay.set(null);
    this.reviewState.set('ready');
  }

  private compareEdit(): ConflictRow[] {
    const latest = this.latestStay();
    const original = this.stay();
    if (!original || !latest) return [];

    const base = this.savedFields(original);
    const saved = this.savedFields(latest);
    const draft = this.draftFields();
    const { edit, pricing } = this.text().stays;
    const labels = {
      startAt: edit.startDateTime,
      endAt: edit.endDateTime,
      notes: edit.notes,
      transfer: pricing.transferAssistance,
    };
    return STAY_EDIT_FIELDS.flatMap((key) => {
      if (this.sameEditValue(saved[key], base[key]) || this.sameEditValue(saved[key], draft[key]))
        return [];
      const selected = this.reviewChoices()[key];
      return [
        {
          key,
          label: labels[key],
          saved: this.formatComparison(key, saved),
          draft: this.formatComparison(key, draft),
          draftValue: draft[key],
          choiceRequired:
            selected !== undefined ||
            this.hasExplicitDraftChoice(key) ||
            !this.sameEditValue(draft[key], base[key]),
          choice:
            selected && this.sameEditValue(selected.draft, draft[key])
              ? selected.choice
              : undefined,
        },
      ];
    });
  }

  private hasExplicitDraftChoice(key: keyof StayEditFields): boolean {
    return (
      this.matchingEdits().has(key) || (key === 'transfer' && this.restartsTransferSelection())
    );
  }

  private sameEditValue(first: EditFieldValue, second: EditFieldValue): boolean {
    if (typeof first === 'string' || typeof second === 'string') return first === second;
    return (
      first.arrival === second.arrival &&
      first.departure === second.departure &&
      first.waived === second.waived
    );
  }

  private formatComparison(key: keyof StayEditFields, fields: StayEditFields): string {
    if (key === 'notes') return fields.notes;
    if (key === 'transfer') {
      const { arrival, departure, waived } = fields.transfer;
      const { pricing, edit } = this.text().stays;
      if (!arrival && !departure) return edit.noTransfer;
      return [
        arrival && pricing.arrivalTransfer,
        departure && pricing.departureTransfer,
        waived ? pricing.transferWaived : edit.transferNotWaived,
      ]
        .filter(Boolean)
        .join('\n');
    }
    const dateTime = fields[key];
    if (!dateTime) return '';
    return (
      this.businessTime.formatLocalDateTime(dateTime, this.i18nService.dateLocale()) +
      dateTime.slice(16)
    );
  }

  private savedFields(stay: Stay): StayEditFields {
    const arrival = Boolean(stay.arrivalTransferRequired);
    const departure = Boolean(stay.departureTransferRequired);
    return {
      startAt: this.editableDate(stay.startAt),
      endAt: this.editableDate(stay.endAt),
      notes: stay.notes ?? '',
      transfer: {
        arrival,
        departure,
        waived: (arrival || departure) && Boolean(stay.transferWaived),
      },
    };
  }

  private draftFields(): StayEditFields {
    return {
      startAt: this.startAt(),
      endAt: this.endAt(),
      notes: this.notes(),
      transfer: {
        arrival: this.arrivalTransferRequired(),
        departure: this.departureTransferRequired(),
        waived: this.transferWaived(),
      },
    };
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
    if (hadTransfer) {
      this.transferWasRemoved.set(true);
      this.onScheduleChange();
    }
  }

  onTransferChange(kind: 'arrival' | 'departure' | 'waived', value: boolean): void {
    if (!this.transferAssistanceActive()) return;
    const hadTransfer = this.hasTransferLeg();
    if (kind === 'arrival') this.arrivalTransferRequired.set(value);
    else if (kind === 'departure') this.departureTransferRequired.set(value);
    else if (this.hasTransferLeg()) this.transferWaived.set(value);
    if (!this.hasTransferLeg()) {
      this.transferWaived.set(false);
      if (hadTransfer) this.transferWasRemoved.set(true);
    }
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
      this.stay()?.editRevision,
      this.startAt(),
      this.endAt(),
      this.notes(),
      this.transferAssistanceActive(),
      this.transferInputs(),
      this.restartsTransferSelection(),
    ]);
  }

  private transferInputs(): Record<string, boolean> {
    const stay = this.stay();
    return {
      ...(this.arrivalTransferRequired() || stay?.arrivalTransferRequired
        ? { arrivalTransferRequired: this.arrivalTransferRequired() }
        : {}),
      ...(this.departureTransferRequired() || stay?.departureTransferRequired
        ? { departureTransferRequired: this.departureTransferRequired() }
        : {}),
      ...(this.transferWaived() || stay?.transferWaived
        ? { transferWaived: this.transferWaived() }
        : {}),
    };
  }

  private editableDate(value: string): string {
    return /^:00(?:\.0+)?$/.test(value.slice(16)) ? value.slice(0, 16) : value;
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
