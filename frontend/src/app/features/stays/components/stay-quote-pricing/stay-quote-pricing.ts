import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { Observable, Subject, takeUntil } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { FormFeedback } from '../../../../shared/forms/form-field-error';
import { ContextHelp } from '../../../../shared/guidance/context-help';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  INITIAL_NIGHTLY_RATE_PERIOD,
  nightlyRatePeriodLabel,
} from '../../../nightly-rates/models/nightly-reference-rate.model';
import {
  StayQuoteBasis,
  StayQuoteDraft,
  StayQuoteLitterMode,
  StayQuotePreview,
  StayQuotePreviewRequest,
  StayQuoteRoundingChoice,
  StayQuoteRoundingSelection,
  StayQuoteInputs,
} from '../../models/stay-quote.model';
import { isStalePricingConfirmationError } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { formatPesos, isValidWholeMoney, sameWholeMoney } from '../../utils/stay-money.util';
import { formatLitterQuantity } from '../../utils/stay-quantity.util';
import { STAY_QUOTE_TRANSLATIONS, StayQuoteReason } from './stay-quote.translations';

type QuoteField =
  | 'rate'
  | 'special'
  | 'nightly'
  | 'litterMode'
  | 'litterAmount'
  | 'litterQuantity'
  | 'estimate'
  | 'manualTotal'
  | 'reason'
  | 'otherReason'
  | 'adjustment'
  | 'preview';
type QuoteIssue = { field: QuoteField; message: string };
type QuoteReference = Omit<StayQuotePreviewRequest, 'adjustmentAmount' | 'adjustmentReason'>;
type ReferenceAmountField = 'nightly' | 'litterAmount';
type ManualTotalEdit = {
  reference: QuoteReference | null;
  value: string;
} & (
  | { phase: 'applying'; adjustment: string }
  | { phase: 'editing' | 'waiting' | 'reconfirm' | 'invalid'; referenceOnly?: boolean }
);

function sameQuoteReference(before: QuoteReference | null, after: QuoteReference | null): boolean {
  if (before === after) return true;
  if (before === null || after === null) return false;
  const keys = Object.keys(before) as (keyof QuoteReference)[];
  return (
    keys.length === Object.keys(after).length && keys.every((key) => before[key] === after[key])
  );
}

@Component({
  selector: 'app-stay-quote-pricing',
  host: {
    '(document:pointerdown)': 'failureReveal = null',
    '(document:keydown)': 'failureReveal = null',
    '(document:input)': 'failureReveal = null',
    '(window:blur)': 'failureReveal = null',
  },
  imports: [ContextHelp, MatButton, MatFormField, MatHint, MatInput, MatLabel, UiStateComponent],
  templateUrl: './stay-quote-pricing.html',
  styleUrl: './stay-quote-pricing.scss',
})
export class StayQuotePricing implements OnInit {
  private readonly i18n = inject(I18nService);
  private readonly stayApi = inject(StayApiService);
  private readonly feedback = new FormFeedback();

  readonly basis = input.required<StayQuoteBasis | null>();
  readonly initialRequest = input<StayQuotePreviewRequest | null>();
  readonly initialPreview = input<StayQuotePreview | null>();
  readonly initialInputs = input<StayQuoteInputs>();
  readonly initialShowBreakdown = input(false);
  readonly firstPrice = input(false);
  readonly pendingAgreement = input(false);
  readonly rounded = output<StayQuoteRoundingSelection | null>();
  readonly previewQuote = input<(request: StayQuotePreviewRequest) => Observable<StayQuotePreview>>(
    (request) => this.stayApi.previewQuote(request),
  );
  readonly draftChange = output<StayQuoteDraft | null>();

  readonly copy = computed(() => STAY_QUOTE_TRANSLATIONS[this.i18n.language()]);
  readonly specialNightlyAmount = signal('');
  readonly useSpecialRate = signal(false);
  readonly litterMode = signal<StayQuoteLitterMode>('OMITTED');
  readonly litterAmount = signal('');
  readonly litterQuantity = signal('');
  readonly litterEstimateRepriced = signal(false);
  private readonly confirmedAdjustment = signal('0');
  readonly reasonChoice = signal<StayQuoteReason | ''>('');
  readonly otherReason = signal('');
  readonly showRounding = signal(false);
  readonly showCustomTotal = signal(false);
  readonly showBreakdown = signal(false);

  private readonly selectedRate = signal<StayQuoteInputs['selectedRate']>(null);
  private readonly referenceEdited = signal(false);
  private readonly referenceAmountEdit = signal<{
    field: ReferenceAmountField;
    value: string;
  } | null>(null);
  private readonly litterQuantityEdit = signal<{ original: string; value: string } | null>(null);
  private readonly manualTotalEdit = signal<ManualTotalEdit | null>(null);
  private readonly result = signal<StayQuoteDraft | null>(null);
  private readonly refreshCount = signal(0);
  private readonly suspended = signal(false);
  private readonly stopPreview = new Subject<void>();
  private readonly recheckingReference = signal<StayQuoteDraft | null>(null);
  private acceptedLitterAmount: string | null = null;
  readonly loading = signal(false);
  readonly error = signal<'loadError' | 'invalidAmounts' | 'unavailable' | null>(null);
  readonly unavailable = computed(() => this.error() === 'unavailable');
  protected failureReveal: {
    origin: HTMLButtonElement;
    focused: Element | null;
    scrollContainer: Element | null;
    scrollTop: number;
  } | null = null;

  readonly selectedRateEffectiveFrom = computed(() => {
    const selection = this.selectedRate();
    return selection?.stay === this.stayKey(this.basis()) ? selection.effectiveFrom : '';
  });
  readonly selectedLitterMode = computed(() =>
    this.litterMode() === 'ESTIMATE_ACCEPTED' ? 'ESTIMATE_PENDING' : this.litterMode(),
  );
  readonly adjustment = computed(() => {
    const edit = this.completeQuoteReference() ? this.currentManualTotalEdit() : null;
    if (edit?.phase === 'applying') return edit.adjustment;
    return edit?.referenceOnly ? '0' : this.confirmedAdjustment();
  });
  readonly hasAdjustment = computed(() => this.adjustment() !== '0');
  readonly reason = computed(() => {
    const choice = this.reasonChoice();
    if (choice === 'discount' && !this.adjustment().startsWith('-')) return '';
    if (choice === 'other') return this.otherReason().trim();
    return choice ? this.copy().reasons[choice] : '';
  });

  private readonly nightly = computed(() =>
    this.useSpecialRate() ? this.specialNightlyAmount().trim() : '',
  );
  private readonly manualLitter = computed(() =>
    this.litterMode() === 'AMOUNT' ? this.litterAmount().trim() : '',
  );
  private readonly estimateQuantity = computed(() =>
    this.selectedLitterMode() === 'ESTIMATE_PENDING'
      ? this.litterQuantity().trim().replace(',', '.')
      : '',
  );
  private readonly missingSpecialRate = computed(() => this.useSpecialRate() && !this.nightly());
  private readonly missingLitterAmount = computed(
    () => this.litterMode() === 'AMOUNT' && !this.manualLitter(),
  );

  private readonly invalidInput = computed<QuoteIssue | null>(() => {
    const labels = this.copy();
    const nightly = this.nightly();
    if (nightly && !isValidWholeMoney(nightly)) {
      return { field: 'nightly', message: labels.specialNightlyAmountInvalid };
    }
    const amount = this.manualLitter();
    if (amount && !isValidWholeMoney(amount)) {
      return { field: 'litterAmount', message: labels.litterAmountInvalid };
    }
    const quantity = this.estimateQuantity();
    if (
      !this.litterQuantityEdit() &&
      quantity &&
      (!/^\d{1,19}(\.\d{1,3})?$/.test(quantity) || Number(quantity) <= 0)
    ) {
      return { field: 'litterQuantity', message: labels.litterQuantityInvalid };
    }
    return null;
  });

  private readonly quoteReference = computed<QuoteReference | null>(() => {
    const basis = this.basis();
    if (!basis || this.litterQuantityEdit() || this.invalidInput()) return null;
    const nightly = this.nightly();
    const mode = this.litterMode();
    const litterAmount = this.manualLitter();
    const quantity = this.estimateQuantity();

    return {
      ...basis,
      ...(this.selectedRateEffectiveFrom()
        ? { selectedRateEffectiveFrom: this.selectedRateEffectiveFrom() }
        : {}),
      ...(nightly ? { specialNightlyAmount: nightly } : {}),
      litterMode: mode === 'AMOUNT' && !litterAmount ? 'OMITTED' : mode,
      ...(mode === 'AMOUNT' && litterAmount ? { litterAmount } : {}),
      ...(quantity ? { litterQuantityKg: quantity } : {}),
    };
  });

  private readonly completeQuoteReference = computed(() =>
    this.missingSpecialRate() ||
    this.missingLitterAmount() ||
    this.litterMode() === 'ESTIMATE_PENDING'
      ? null
      : this.quoteReference(),
  );

  private readonly request = computed<StayQuotePreviewRequest | null>(() => {
    const reference = this.quoteReference();
    if (!reference) return null;
    return {
      ...reference,
      ...(this.hasAdjustment() ? { adjustmentAmount: this.adjustment() } : {}),
      ...(this.hasAdjustment() && this.reason() ? { adjustmentReason: this.reason() } : {}),
    };
  });

  readonly referencePending = computed(() => {
    const reference = this.recheckingReference();
    return reference !== null && reference.request === this.request();
  });
  readonly latestPreview = computed(() => this.result()?.preview ?? null);
  readonly preview = computed(() => {
    const result = this.result();
    return result?.request === this.request() ? (result?.preview ?? null) : null;
  });
  readonly calculating = computed(
    () => !!this.request() && (this.loading() || (!this.preview() && !this.error())),
  );
  protected readonly displayedPreview = computed(() =>
    this.referencePending() ? (this.recheckingReference()?.preview ?? null) : this.preview(),
  );
  readonly displayedLitterQuantity = computed(
    () =>
      this.litterQuantityEdit()?.value ??
      (this.litterQuantity() || this.displayedPreview()?.litterEstimate?.quantityKg || ''),
  );
  private readonly currentManualTotalEdit = computed(() => {
    const edit = this.manualTotalEdit();
    return edit &&
      (edit.reference === null || sameQuoteReference(edit.reference, this.completeQuoteReference()))
      ? edit
      : null;
  });
  private readonly staleManualTotalEdit = computed(() => {
    const edit = this.manualTotalEdit();
    return (
      !!edit &&
      this.completeQuoteReference() !== null &&
      (edit.phase === 'reconfirm' || !this.currentManualTotalEdit())
    );
  });
  readonly manualTotalNeedsConfirmation = computed(
    () =>
      this.staleManualTotalEdit() &&
      (this.preview()?.subtotal != null ||
        (this.error() === 'invalidAmounts' && this.confirmedAdjustment() !== '0')),
  );
  readonly manualTotalUnresolved = computed(() => this.manualTotalEdit() !== null);
  readonly priceEditing = computed(() => {
    const quantity = this.litterQuantityEdit();
    return (
      this.referenceAmountEdit() !== null ||
      (quantity !== null && quantity.value !== quantity.original) ||
      this.manualTotalEdit()?.phase === 'editing'
    );
  });
  readonly priceActionState = computed(() => {
    if (this.priceEditing()) return 'update';
    if (!this.referenceEdited()) return null;
    if (this.calculating()) return 'calculating';
    return this.draft() ? 'review' : null;
  });
  readonly displayedManualTotal = computed(
    () => this.manualTotalEdit()?.value ?? this.latestPreview()?.total ?? '',
  );
  readonly rateChoiceRequired = computed(() => {
    const preview = this.preview();
    return preview?.rateTie && !preview.selectedRateEffectiveFrom && preview.nightlyAmount === null;
  });
  private readonly manualTotalIssue = computed<QuoteIssue | null>(() => {
    const labels = this.copy();
    if (this.manualTotalNeedsConfirmation()) {
      const message =
        this.error() === 'invalidAmounts'
          ? `${labels.invalidAmounts} ${labels.manualTotalReferenceChanged}`
          : labels.manualTotalReferenceChanged;
      return { field: 'manualTotal', message };
    }
    if (this.currentManualTotalEdit()?.phase === 'invalid') {
      return { field: 'manualTotal', message: labels.manualTotalInvalid };
    }
    return null;
  });
  private readonly issue = computed<QuoteIssue | null>(() => {
    const labels = this.copy();
    const invalid = this.invalidInput();
    if (invalid) return invalid;
    if (this.missingSpecialRate()) {
      return { field: 'nightly', message: labels.specialNightlyAmountInvalid };
    }
    if (this.missingLitterAmount()) {
      return { field: 'litterAmount', message: labels.litterAmountPending };
    }
    const manualTotal = this.manualTotalIssue();
    if (manualTotal) return manualTotal;
    const error = this.error();
    if (error === 'invalidAmounts' && this.hasAdjustment()) {
      return {
        field: this.showCustomTotal() ? 'manualTotal' : 'adjustment',
        message: labels.invalidAmounts,
      };
    }
    if (error) return { field: 'preview', message: labels[error] };
    const preview = this.preview();
    if (!preview || this.loading()) return { field: 'preview', message: labels.loading };
    if (this.rateChoiceRequired()) return { field: 'rate', message: labels.rateTie };
    if (this.litterMode() === 'ESTIMATE_PENDING') {
      return preview.litterEstimate?.amount == null
        ? { field: 'litterMode', message: labels.litterEstimateUnavailable }
        : {
            field: 'estimate',
            message: this.litterEstimateRepriced()
              ? labels.litterEstimateRepriced
              : labels.litterEstimatePending,
          };
    }
    if (preview.total === null && !this.firstPrice()) {
      return preview.nightlyAmount === null
        ? { field: 'special', message: labels.rateMissing }
        : { field: 'preview', message: labels.invalidAmounts };
    }
    if (this.hasAdjustment() && !this.reason()) {
      return this.reasonChoice() === 'other'
        ? { field: 'otherReason', message: labels.otherReasonRequired }
        : { field: 'reason', message: labels.reasonRequired };
    }
    return null;
  });
  readonly draft = computed(() =>
    this.issue() || this.priceEditing() || this.manualTotalUnresolved() ? null : this.result(),
  );

  constructor() {
    effect(() => {
      const basis = this.basis();
      const selectedRate = this.selectedRate();
      if (basis && selectedRate && selectedRate.stay !== this.stayKey(basis))
        this.selectedRate.set(null);
    });

    effect((onCleanup) => {
      if (this.suspended()) return;
      const request = this.request();
      const previewQuote = this.previewQuote();
      const refreshCount = this.refreshCount();
      this.error.set(null);
      this.loading.set(Boolean(request));
      if (!request) return;

      const stillCurrent = () => request === this.request() && refreshCount === this.refreshCount();
      const read = previewQuote(request).pipe(takeUntil(this.stopPreview));
      const subscription = read.subscribe({
        next: (preview) => {
          if (!stillCurrent()) return;
          this.recheckingReference.set(null);
          if (
            request.litterMode === 'ESTIMATE_ACCEPTED' &&
            preview.litterAmount !== this.acceptedLitterAmount
          ) {
            this.acceptedLitterAmount = null;
            this.litterEstimateRepriced.set(true);
            this.litterMode.set('ESTIMATE_PENDING');
            return;
          }
          this.result.set({ request, preview });
          this.loading.set(false);
          untracked(() => {
            const manualTotal = this.currentManualTotalEdit();
            if (manualTotal?.phase === 'waiting' && this.completeQuoteReference()) {
              this.updateTotal(manualTotal.value);
            } else if (manualTotal?.phase === 'applying') {
              if (
                preview.total !== null &&
                sameWholeMoney(preview.total, manualTotal.value.trim())
              ) {
                this.confirmManualAdjustment(manualTotal.adjustment);
              } else {
                this.manualTotalEdit.set({ ...manualTotal, phase: 'reconfirm' });
              }
            }
            if (!this.calculating()) this.finishRecalculation(this.manualTotalNeedsConfirmation());
          });
        },
        error: (error: unknown) => {
          if (!stillCurrent()) return;
          if (
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            request.selectedRateEffectiveFrom
          ) {
            const previous = this.referencePending() ? this.recheckingReference() : null;
            this.selectedRate.set(null);
            const replacement = this.request();
            if (previous && replacement) {
              this.recheckingReference.set({ request: replacement, preview: previous.preview });
            }
            return;
          }
          this.loading.set(false);
          if (
            this.pendingAgreement() &&
            (isStalePricingConfirmationError(error) ||
              (error instanceof HttpErrorResponse && [403, 404].includes(error.status)))
          ) {
            this.error.set('unavailable');
          } else {
            const invalidAmounts = error instanceof HttpErrorResponse && error.status === 400;
            if (invalidAmounts && untracked(() => this.recoverManualTotalReference())) return;
            this.error.set(invalidAmounts ? 'invalidAmounts' : 'loadError');
          }
          untracked(() => this.finishRecalculation(true));
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });

    effect(() => {
      const draft = this.draft();
      untracked(() => this.draftChange.emit(draft));
    });
  }

  ngOnInit(): void {
    this.showBreakdown.set(this.initialShowBreakdown());
    const saved = this.initialInputs();
    if (saved) {
      this.selectedRate.set(saved.selectedRate);
      this.useSpecialRate.set(saved.useSpecialRate);
      this.specialNightlyAmount.set(saved.useSpecialRate ? saved.specialNightlyAmount : '');
      this.litterMode.set(saved.litterMode);
      if (saved.litterMode === 'AMOUNT') this.litterAmount.set(saved.litterAmount);
      if (this.selectedLitterMode() === 'ESTIMATE_PENDING') {
        this.litterQuantity.set(saved.litterQuantity);
        this.litterEstimateRepriced.set(saved.litterEstimateRepriced);
      }
      if (saved.litterMode === 'ESTIMATE_ACCEPTED') {
        this.acceptedLitterAmount = saved.acceptedLitterAmount;
      }
      return;
    }
    const request = this.initialRequest();
    if (!request) return;
    if (request.selectedRateEffectiveFrom) {
      this.selectRate(request.selectedRateEffectiveFrom);
    }
    this.specialNightlyAmount.set(request.specialNightlyAmount ?? '');
    this.useSpecialRate.set(Boolean(request.specialNightlyAmount));
    const previous = this.initialPreview();
    const acceptedEstimate =
      request.litterMode === 'ESTIMATE_ACCEPTED' && previous?.litterMode === 'ESTIMATE_ACCEPTED'
        ? previous
        : null;
    this.acceptedLitterAmount = acceptedEstimate?.litterAmount ?? null;
    this.litterMode.set(
      request.litterMode === 'ESTIMATE_ACCEPTED' && this.acceptedLitterAmount === null
        ? 'ESTIMATE_PENDING'
        : (request.litterMode ?? 'OMITTED'),
    );
    if (this.litterMode() === 'AMOUNT') this.litterAmount.set(request.litterAmount ?? '');
    if (this.selectedLitterMode() === 'ESTIMATE_PENDING') {
      this.litterQuantity.set(
        request.litterQuantityKg ?? acceptedEstimate?.litterEstimate?.quantityKg ?? '',
      );
    }
    // At agreement time the decision owns the adjustment. Request only the reference.
    if (this.firstPrice()) return;
    this.confirmedAdjustment.set(request.adjustmentAmount ?? '0');
    this.showCustomTotal.set(this.hasAdjustment());
    if (this.hasAdjustment()) this.restoreReason(request.adjustmentReason);
  }

  // Inputs can be newer than the last preview while a date is incomplete or a request is in flight.
  captureInputs(): StayQuoteInputs {
    const amount = this.referenceAmountEdit();
    const edit = this.litterQuantityEdit();
    const changedQuantity = edit !== null && edit.value !== edit.original;
    return {
      selectedRate: this.selectedRate(),
      useSpecialRate: this.useSpecialRate(),
      specialNightlyAmount:
        amount?.field === 'nightly' ? amount.value : this.specialNightlyAmount(),
      litterMode: changedQuantity ? 'ESTIMATE_PENDING' : this.litterMode(),
      litterAmount: amount?.field === 'litterAmount' ? amount.value : this.litterAmount(),
      litterQuantity: changedQuantity ? edit.value : this.litterQuantity(),
      acceptedLitterAmount: changedQuantity ? null : this.acceptedLitterAmount,
      litterEstimateRepriced: !changedQuantity && this.litterEstimateRepriced(),
    };
  }

  refresh(): void {
    this.failureReveal = null;
    this.result.set(null);
    this.refreshCount.update((count) => count + 1);
  }

  setPreviewSuspended(suspended: boolean): void {
    this.failureReveal = null;
    this.suspended.set(suspended);
    // A parked view may not run its effects until it is attached again.
    if (suspended) this.stopPreview.next();
    else this.refreshReference();
  }

  refreshReference(): void {
    const draft = this.draft();
    if (draft) this.recheckingReference.set(draft);
    this.refresh();
  }

  revealFailureAfterRecalculation(
    origin: HTMLButtonElement,
    scrollContainer = origin.ownerDocument.scrollingElement,
  ): (() => void) | undefined {
    if (!this.calculating()) return;
    const reveal = {
      origin,
      focused: origin.ownerDocument.activeElement,
      scrollContainer,
      scrollTop: scrollContainer?.scrollTop ?? 0,
    };
    this.failureReveal = reveal;
    // The calling action can deliberately scroll to its waiting feedback after rendering it.
    return () => {
      if (this.failureReveal === reveal && this.calculating()) {
        reveal.scrollTop = scrollContainer?.scrollTop ?? 0;
      }
    };
  }

  private finishRecalculation(revealIssue: boolean): void {
    const reveal = this.failureReveal;
    if (!reveal) return;
    const { origin, focused, scrollContainer, scrollTop } = reveal;
    const document = origin.ownerDocument;
    const issue = revealIssue ? this.issue() : null;
    // Compare before rendering the result, since the changed layout can move the viewport.
    if (
      !issue ||
      document.activeElement !== focused ||
      (scrollContainer?.scrollTop ?? 0) !== scrollTop
    ) {
      this.failureReveal = null;
      return;
    }

    this.feedback.report(`[data-quote-field="${issue.field}"]`, () => {
      if (this.failureReveal !== reveal) return false;
      this.failureReveal = null;
      const active = document.activeElement;
      const disabledOriginLostFocus =
        origin.disabled && focused === origin && active === document.body;
      return (
        origin.isConnected &&
        (active === focused || disabledOriginLostFocus) &&
        this.issue()?.field === issue.field
      );
    });
  }

  validate({ focusPending = true } = {}): StayQuoteDraft | null {
    const amount = this.referenceAmountEdit();
    if (amount) this.commitReferenceAmount(amount.field, amount.value);
    const quantity = this.litterQuantityEdit();
    if (quantity) this.updateLitterQuantity(quantity.value);
    this.commitManualTotalEdit();
    const issue = this.issue();
    const showIssue = issue && (focusPending || issue.field !== 'preview' || !this.calculating());
    this.feedback.report(
      showIssue ? `[data-quote-field="${issue.field}"]` : null,
      () => this.issue()?.field === issue?.field,
    );
    return this.draft();
  }

  fieldValidation(field: QuoteField): string | null {
    const issue = this.feedback.attempted()
      ? this.issue()
      : (this.invalidInput() ?? this.manualTotalIssue());
    return issue?.field === field ? issue.message : null;
  }

  selectRate(effectiveFrom: string): void {
    this.selectedRate.set(
      effectiveFrom ? { stay: this.stayKey(this.basis()), effectiveFrom } : null,
    );
  }

  clearSpecialRate(): void {
    if (this.referenceAmountEdit()?.field === 'nightly') this.referenceAmountEdit.set(null);
    this.useSpecialRate.set(false);
    this.specialNightlyAmount.set('');
  }

  selectLitter(mode: string): void {
    if (this.referenceAmountEdit()?.field === 'litterAmount') this.referenceAmountEdit.set(null);
    this.litterQuantityEdit.set(null);
    if (mode !== 'AMOUNT') this.litterAmount.set('');
    if (mode !== 'ESTIMATE_PENDING') this.litterQuantity.set('');
    this.acceptedLitterAmount = null;
    this.litterEstimateRepriced.set(false);
    this.litterMode.set(mode as StayQuoteLitterMode);
    this.showRounding.set(false);
  }

  editReferenceAmount(field: ReferenceAmountField, value: string): void {
    const current = field === 'nightly' ? this.specialNightlyAmount() : this.litterAmount();
    this.referenceAmountEdit.set(value === current ? null : { field, value });
  }

  commitReferenceAmount(field: ReferenceAmountField, value: string, event?: Event): void {
    if (this.referenceAmountEdit()?.field === field) this.referenceAmountEdit.set(null);
    const amount = field === 'nightly' ? this.specialNightlyAmount : this.litterAmount;
    const changed = value !== amount();
    // Enter finishes this field edit before the containing form can submit.
    if (changed || (event instanceof KeyboardEvent && event.repeat) || this.calculating())
      event?.preventDefault();
    if (changed) this.referenceEdited.set(true);
    amount.set(value);
  }

  editLitterQuantity(value: string): void {
    const original = this.litterQuantityEdit()?.original ?? this.displayedLitterQuantity();
    this.litterQuantityEdit.set({ original, value });
  }

  updateLitterQuantity(value: string, event?: Event): void {
    const original = this.litterQuantityEdit()?.original ?? this.displayedLitterQuantity();
    this.litterQuantityEdit.set(null);
    if (
      value !== original ||
      (event instanceof KeyboardEvent && event.repeat) ||
      this.calculating()
    )
      event?.preventDefault();
    if (value === original) return;
    this.referenceEdited.set(true);
    this.acceptedLitterAmount = null;
    this.litterEstimateRepriced.set(false);
    this.litterQuantity.set(value);
    this.litterMode.set('ESTIMATE_PENDING');
  }

  acceptEstimate(): void {
    const estimate = this.preview()?.litterEstimate;
    if (estimate?.amount != null) {
      this.acceptedLitterAmount = estimate.amount;
      this.litterEstimateRepriced.set(false);
      this.litterQuantity.set(estimate.quantityKg);
      this.litterMode.set('ESTIMATE_ACCEPTED');
    }
  }

  openRounding(): void {
    if (this.missingLitterAmount()) {
      this.selectLitter('ESTIMATE_PENDING');
    }
    this.showRounding.set(true);
  }

  applyRounding(choice: StayQuoteRoundingChoice | null): void {
    const reference = this.result();
    if (!reference || !this.preview()) return;
    this.manualTotalEdit.set(null);
    if (this.litterMode() === 'ESTIMATE_PENDING') this.acceptEstimate();
    if (this.firstPrice()) {
      this.rounded.emit(choice ? { total: choice.total, reference } : null);
      this.showRounding.set(false);
      return;
    }
    const amount = choice?.adjustmentAmount ?? '0';
    this.confirmedAdjustment.set(amount);
    this.selectReason(amount === '0' ? '' : 'rounding');
    this.showRounding.set(false);
  }

  editManualTotal(value: string): void {
    const reference = this.completeQuoteReference() ?? this.manualTotalEdit()?.reference ?? null;
    const edit = this.currentManualTotalEdit();
    const referenceOnly = edit?.phase !== 'applying' && edit?.referenceOnly;
    this.manualTotalEdit.set({ reference, value, phase: 'editing', referenceOnly });
  }

  commitManualTotalEdit(): void {
    const edit = this.currentManualTotalEdit();
    if (edit?.phase === 'editing') this.updateTotal(edit.value);
  }

  confirmManualTotal(): void {
    const edit = this.manualTotalEdit();
    if (!edit || !this.manualTotalNeedsConfirmation()) return;
    this.applyManualTotal(edit.value);
  }

  updateTotal(value: string): void {
    const edit = this.manualTotalEdit();
    if (this.staleManualTotalEdit() && edit?.value === value) return;
    this.applyManualTotal(value);
  }

  private applyManualTotal(value: string): void {
    const completeReference = this.completeQuoteReference();
    const edit = this.currentManualTotalEdit();
    const referenceOnly =
      (edit?.phase !== 'applying' && edit?.referenceOnly) ||
      (this.error() === 'invalidAmounts' && this.confirmedAdjustment() !== '0');
    const preview = completeReference ? this.preview() : null;
    const subtotal = preview?.subtotal;
    const reference =
      subtotal === null && preview?.nightlyAmount === null
        ? null
        : (completeReference ?? this.manualTotalEdit()?.reference ?? null);
    if (!isValidWholeMoney(value.trim())) {
      this.manualTotalEdit.set({ reference, value, phase: 'invalid', referenceOnly });
      return;
    }
    if (subtotal == null) {
      this.manualTotalEdit.set({ reference, value, phase: 'waiting', referenceOnly });
      return;
    }
    const adjustment = (BigInt(value.trim()) - BigInt(subtotal)).toString();
    if (adjustment === this.adjustment()) this.confirmManualAdjustment(adjustment);
    else this.manualTotalEdit.set({ reference, value, phase: 'applying', adjustment });
  }

  private confirmManualAdjustment(adjustment: string): void {
    this.confirmedAdjustment.set(adjustment);
    if (adjustment === '0' || (!adjustment.startsWith('-') && this.reasonChoice() === 'discount')) {
      this.selectReason('');
    }
    this.manualTotalEdit.set(null);
  }

  private recoverManualTotalReference(): boolean {
    if (!this.completeQuoteReference()) return false;
    const edit = this.currentManualTotalEdit();
    if (edit?.phase === 'applying') {
      this.manualTotalEdit.set({ ...edit, phase: 'reconfirm', referenceOnly: true });
      return edit.adjustment !== '0';
    }
    if (
      (edit?.phase === 'waiting' || edit?.phase === 'reconfirm') &&
      !edit.referenceOnly &&
      this.confirmedAdjustment() !== '0'
    ) {
      this.manualTotalEdit.set({ ...edit, referenceOnly: true });
      return true;
    }
    return false;
  }

  clearAdjustment(): void {
    this.confirmedAdjustment.set('0');
    this.selectReason('');
    this.manualTotalEdit.set(null);
    this.showCustomTotal.set(false);
  }

  selectReason(choice: string): void {
    this.reasonChoice.set(choice as StayQuoteReason | '');
    if (choice !== 'other') this.otherReason.set('');
  }

  formatMoney(value: string, signed = false): string {
    return formatPesos(value, this.i18n.formattingLocale(), signed);
  }

  ratePeriodLabel(effectiveFrom: string): string {
    const label = nightlyRatePeriodLabel(
      effectiveFrom,
      this.i18n.text().nightlyRates.periods.initial,
      this.i18n.dateLocale(),
    );
    return effectiveFrom === INITIAL_NIGHTLY_RATE_PERIOD ? label : this.copy().effectiveFrom(label);
  }

  formatQuantity(value: string): string {
    return formatLitterQuantity(value, this.i18n.formattingLocale());
  }

  private stayKey(basis: StayQuoteBasis | null): string {
    return basis ? [basis.startAt, basis.endAt, basis.catCount].join('|') : '';
  }

  private restoreReason(reason?: string): void {
    if (!reason) return;
    for (const labels of [STAY_QUOTE_TRANSLATIONS.es, STAY_QUOTE_TRANSLATIONS.en]) {
      const quickReason = (['rounding', 'special', 'discount'] as const).find(
        (choice) => labels.reasons[choice] === reason,
      );
      if (quickReason) {
        this.reasonChoice.set(quickReason);
        return;
      }
    }
    this.reasonChoice.set('other');
    this.otherReason.set(reason);
  }
}
