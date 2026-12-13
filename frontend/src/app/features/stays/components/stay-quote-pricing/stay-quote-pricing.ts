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
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { Observable } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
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
import { StayApiService } from '../../services/stay-api.service';
import { formatPesos, isValidWholeMoney } from '../../utils/stay-money.util';
import { STAY_QUOTE_TRANSLATIONS, StayQuoteReason } from './stay-quote.translations';

@Component({
  selector: 'app-stay-quote-pricing',
  imports: [MatButton, MatFormField, MatInput, MatLabel, UiStateComponent],
  templateUrl: './stay-quote-pricing.html',
  styleUrl: './stay-quote-pricing.scss',
})
export class StayQuotePricing implements OnInit {
  private readonly i18n = inject(I18nService);
  private readonly stayApi = inject(StayApiService);

  readonly basis = input.required<StayQuoteBasis | null>();
  readonly initialRequest = input<StayQuotePreviewRequest | null>();
  readonly initialPreview = input<StayQuotePreview | null>();
  readonly initialInputs = input<StayQuoteInputs>();
  readonly initialShowBreakdown = input(false);
  readonly firstPrice = input(false);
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
  readonly adjustment = signal('0');
  readonly reasonChoice = signal<StayQuoteReason | ''>('');
  readonly otherReason = signal('');
  readonly showRounding = signal(false);
  readonly showCustomTotal = signal(false);
  readonly showBreakdown = signal(false);
  readonly invalidManualTotal = signal(false);

  private readonly selectedRate = signal<StayQuoteInputs['selectedRate']>(null);
  private readonly result = signal<StayQuoteDraft | null>(null);
  private readonly refreshCount = signal(0);
  private acceptedLitterAmount: string | null = null;
  readonly loading = signal(false);
  readonly error = signal<'loadError' | 'invalidAmounts' | null>(null);

  readonly selectedRateEffectiveFrom = computed(() => {
    const selection = this.selectedRate();
    return selection?.stay === this.stayKey(this.basis()) ? selection.effectiveFrom : '';
  });
  readonly selectedLitterMode = computed(() =>
    this.litterMode() === 'ESTIMATE_ACCEPTED' ? 'ESTIMATE_PENDING' : this.litterMode(),
  );
  readonly hasAdjustment = computed(() => this.adjustment() !== '0');
  readonly reason = computed(() => {
    const choice = this.reasonChoice();
    if (choice === 'other') return this.otherReason().trim();
    return choice ? this.copy().reasons[choice] : '';
  });

  private readonly request = computed<StayQuotePreviewRequest | null>(() => {
    const basis = this.basis();
    if (!basis) return null;

    const nightly = this.useSpecialRate() ? this.specialNightlyAmount().trim() : '';
    if (nightly && !isValidWholeMoney(nightly)) return null;

    const mode = this.litterMode();
    const litterAmount = this.litterAmount().trim();
    if (mode === 'AMOUNT' && litterAmount && !isValidWholeMoney(litterAmount)) return null;

    const estimateSelected = mode === 'ESTIMATE_PENDING' || mode === 'ESTIMATE_ACCEPTED';
    const quantity = this.litterQuantity().trim().replace(',', '.');
    if (estimateSelected && quantity && !/^\d{1,19}(\.\d{1,3})?$/.test(quantity)) return null;
    if (estimateSelected && quantity && Number(quantity) <= 0) return null;

    return {
      ...basis,
      ...(this.selectedRateEffectiveFrom()
        ? { selectedRateEffectiveFrom: this.selectedRateEffectiveFrom() }
        : {}),
      ...(nightly ? { specialNightlyAmount: nightly } : {}),
      litterMode: mode === 'AMOUNT' && !litterAmount ? 'OMITTED' : mode,
      ...(mode === 'AMOUNT' && litterAmount ? { litterAmount } : {}),
      ...(estimateSelected && quantity ? { litterQuantityKg: quantity } : {}),
      ...(this.hasAdjustment() ? { adjustmentAmount: this.adjustment() } : {}),
      ...(this.hasAdjustment() && this.reason() ? { adjustmentReason: this.reason() } : {}),
    };
  });

  readonly invalidAmounts = computed(() => Boolean(this.basis()) && !this.request());
  readonly latestPreview = computed(() => this.result()?.preview ?? null);
  readonly preview = computed(() => {
    const result = this.result();
    return result?.request === this.request() ? (result?.preview ?? null) : null;
  });
  readonly rateChoiceRequired = computed(() => {
    const preview = this.preview();
    return preview?.rateTie && !preview.selectedRateEffectiveFrom && preview.nightlyAmount === null;
  });
  readonly draft = computed<StayQuoteDraft | null>(() => {
    const result = this.result();
    if (
      !result ||
      !this.preview() ||
      this.loading() ||
      this.error() ||
      (result.preview.total === null && (!this.firstPrice() || this.rateChoiceRequired())) ||
      (this.useSpecialRate() && !this.specialNightlyAmount().trim()) ||
      (this.litterMode() === 'AMOUNT' && !this.litterAmount().trim()) ||
      this.litterMode() === 'ESTIMATE_PENDING' ||
      (this.hasAdjustment() && !this.reason()) ||
      this.invalidManualTotal()
    ) {
      return null;
    }
    return result;
  });

  constructor() {
    effect(() => {
      const basis = this.basis();
      const selectedRate = this.selectedRate();
      if (basis && selectedRate && selectedRate.stay !== this.stayKey(basis))
        this.selectedRate.set(null);
    });

    effect((onCleanup) => {
      const request = this.request();
      const previewQuote = this.previewQuote();
      this.refreshCount();
      this.error.set(null);
      this.loading.set(Boolean(request));
      if (!request) return;

      const subscription = previewQuote(request).subscribe({
        next: (preview) => {
          if (request !== this.request()) return;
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
        },
        error: (error: unknown) => {
          this.loading.set(false);
          if (
            error instanceof HttpErrorResponse &&
            error.status === 409 &&
            request.selectedRateEffectiveFrom
          ) {
            this.selectedRate.set(null);
            return;
          }
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 400
              ? 'invalidAmounts'
              : 'loadError',
          );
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
      this.specialNightlyAmount.set(saved.specialNightlyAmount);
      this.litterMode.set(saved.litterMode);
      this.litterAmount.set(saved.litterAmount);
      this.litterQuantity.set(saved.litterQuantity);
      this.acceptedLitterAmount = saved.acceptedLitterAmount;
      this.litterEstimateRepriced.set(saved.litterEstimateRepriced);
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
    const acceptedEstimate = previous?.litterMode === 'ESTIMATE_ACCEPTED' ? previous : null;
    this.acceptedLitterAmount = acceptedEstimate?.litterAmount ?? null;
    this.litterMode.set(
      request.litterMode === 'ESTIMATE_ACCEPTED' && this.acceptedLitterAmount === null
        ? 'ESTIMATE_PENDING'
        : (request.litterMode ?? 'OMITTED'),
    );
    this.litterAmount.set(request.litterAmount ?? '');
    this.litterQuantity.set(
      request.litterQuantityKg ?? acceptedEstimate?.litterEstimate?.quantityKg ?? '',
    );
    // At agreement time the decision owns the adjustment. Request only the reference.
    if (this.firstPrice()) return;
    this.adjustment.set(request.adjustmentAmount ?? '0');
    this.showCustomTotal.set(this.hasAdjustment());
    this.restoreReason(request.adjustmentReason);
  }

  // Inputs can be newer than the last preview while a date is incomplete or a request is in flight.
  captureInputs(): StayQuoteInputs {
    return {
      selectedRate: this.selectedRate(),
      useSpecialRate: this.useSpecialRate(),
      specialNightlyAmount: this.specialNightlyAmount(),
      litterMode: this.litterMode(),
      litterAmount: this.litterAmount(),
      litterQuantity: this.litterQuantity(),
      acceptedLitterAmount: this.acceptedLitterAmount,
      litterEstimateRepriced: this.litterEstimateRepriced(),
    };
  }

  refresh(): void {
    this.result.set(null);
    this.refreshCount.update((count) => count + 1);
  }

  selectRate(effectiveFrom: string): void {
    this.selectedRate.set(
      effectiveFrom ? { stay: this.stayKey(this.basis()), effectiveFrom } : null,
    );
  }

  selectLitter(mode: string): void {
    this.litterEstimateRepriced.set(false);
    this.litterMode.set(mode as StayQuoteLitterMode);
    this.showRounding.set(false);
  }

  updateLitterQuantity(value: string): void {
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
    if (this.litterMode() === 'AMOUNT' && !this.litterAmount().trim()) {
      this.litterMode.set('ESTIMATE_PENDING');
    }
    this.showRounding.set(true);
  }

  applyRounding(choice: StayQuoteRoundingChoice | null): void {
    const reference = this.result();
    if (!reference || !this.preview()) return;
    if (this.litterMode() === 'ESTIMATE_PENDING') this.acceptEstimate();
    if (this.firstPrice()) {
      this.rounded.emit(choice ? { total: choice.total, reference } : null);
      this.showRounding.set(false);
      return;
    }
    const amount = choice?.adjustmentAmount ?? '0';
    this.adjustment.set(amount);
    this.reasonChoice.set(amount === '0' ? '' : 'rounding');
    this.invalidManualTotal.set(false);
    this.showRounding.set(false);
  }

  updateTotal(value: string): void {
    const subtotal = this.preview()?.subtotal;
    const valid = subtotal != null && isValidWholeMoney(value.trim());
    this.invalidManualTotal.set(!valid);
    if (!valid) return;
    const adjustment = BigInt(value.trim()) - BigInt(subtotal);
    this.adjustment.set(adjustment.toString());
    if (adjustment > 0n && this.reasonChoice() === 'discount') this.reasonChoice.set('');
  }

  clearAdjustment(): void {
    this.adjustment.set('0');
    this.reasonChoice.set('');
    this.invalidManualTotal.set(false);
    this.showCustomTotal.set(false);
  }

  selectReason(choice: string): void {
    this.reasonChoice.set(choice as StayQuoteReason | '');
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
    return new Intl.NumberFormat(this.i18n.formattingLocale(), { maximumFractionDigits: 3 }).format(
      Number(value),
    );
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
