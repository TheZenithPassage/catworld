import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  MatCard,
  MatCardContent,
  MatCardHeader,
  MatCardSubtitle,
  MatCardTitle,
} from '@angular/material/card';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { finalize } from 'rxjs';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { formatRecordedPesos } from '../../../stays/utils/stay-money.util';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  INITIAL_NIGHTLY_RATE_PERIOD,
  NIGHTLY_REFERENCE_RATE_KEYS,
  NightlyReferenceRate,
  NightlyReferenceRateKey,
  NightlyReferenceRatePeriod,
  nightlyRatePeriodLabel,
} from '../../models/nightly-reference-rate.model';
import { NightlyReferenceRateApiService } from '../../services/nightly-reference-rate-api.service';
import { LitterRateApiService } from '../../services/litter-rate-api.service';
import { TransferRateApiService } from '../../services/transfer-rate-api.service';

type PendingAction = 'save' | 'clear';
type AmountField = 'transfer' | 'litter' | `${string}:${NightlyReferenceRateKey}`;
type ValidationErrorCode = 'required' | 'positiveWhole' | 'tooLong';
type PeriodErrorCode = 'invalidDate' | 'duplicateDate' | 'atLeastOneRate';
type RateEntries = Partial<Record<NightlyReferenceRateKey, string>>;

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-nightly-rate-management-page',
  imports: [
    TemporalPicker,
    SectionHelp,
    ContextHelp,
    FormsModule,
    MatButton,
    MatCard,
    MatCardContent,
    MatCardHeader,
    MatCardSubtitle,
    MatCardTitle,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    MatSelectTrigger,
    UiStateComponent,
  ],
  templateUrl: './nightly-rate-management-page.html',
  styleUrl: './nightly-rate-management-page.scss',
})
export class NightlyRateManagementPage {
  private readonly api = inject(NightlyReferenceRateApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly i18n = inject(I18nService);
  private readonly transferApi = inject(TransferRateApiService);
  private readonly litterApi = inject(LitterRateApiService);
  readonly text = this.i18n.text;

  readonly keys = NIGHTLY_REFERENCE_RATE_KEYS;
  readonly periods = signal<NightlyReferenceRatePeriod[]>([]);
  readonly selectedPeriod = signal(INITIAL_NIGHTLY_RATE_PERIOD);
  readonly newPeriod = signal<{ effectiveFrom: string; entries: RateEntries } | null>(null);
  readonly periodPending = signal(false);
  private readonly periodAttempted = signal(false);
  private readonly conflictingDate = signal<string | null>(null);
  private readonly periodValidationError = computed<PeriodErrorCode | null>(() => {
    const draft = this.newPeriod();
    if (!draft) return null;
    const { effectiveFrom, entries } = draft;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) || effectiveFrom <= INITIAL_NIGHTLY_RATE_PERIOD)
      return 'invalidDate';
    if (this.periods().some((period) => period.effectiveFrom === effectiveFrom))
      return 'duplicateDate';
    return this.keys.some((key) => entries[key]) ? null : 'atLeastOneRate';
  });
  readonly periodError = computed<PeriodErrorCode | null>(() => {
    if (!this.periodAttempted()) return null;
    const localError = this.periodValidationError();
    if (localError) return localError;
    return this.newPeriod()?.effectiveFrom === this.conflictingDate() ? 'duplicateDate' : null;
  });
  readonly newPeriodRateErrors = computed(() => {
    const errors: Partial<Record<NightlyReferenceRateKey, ValidationErrorCode>> = {};
    const draft = this.newPeriod();
    if (!draft || !this.periodAttempted()) return errors;
    for (const key of this.keys) {
      const amount = draft.entries[key];
      const error = amount ? this.validate(amount) : null;
      if (error) errors[key] = error;
    }
    return errors;
  });
  readonly rates = signal<Partial<Record<NightlyReferenceRateKey, string | null>>>({});
  private readonly editsByPeriod = signal<Record<string, RateEntries>>({});
  private readonly rateAttempts = signal<Partial<Record<NightlyReferenceRateKey, boolean>>>({});
  private readonly rejectedAmounts = signal<Partial<Record<AmountField, string>>>({});
  readonly loading = signal(true);
  readonly loadError = createLanguageResetError(this.i18n.language);
  readonly actionError = createLanguageResetError(this.i18n.language);
  readonly pending = signal<{ key: NightlyReferenceRateKey; action: PendingAction } | null>(null);
  readonly isAdmin = computed(() => this.auth.hasRole('ADMIN'));
  readonly transferRate = signal<string | null>(null);
  readonly transferEntry = signal('');
  readonly transferLoading = signal(true);
  readonly transferPending = signal<PendingAction | null>(null);
  private readonly transferAttempted = signal(false);
  readonly transferValidationError = computed(() =>
    this.amountError('transfer', this.transferEntry(), this.transferAttempted()),
  );
  readonly transferError = createLanguageResetError(this.i18n.language);
  readonly litterRate = signal<string | null>(null);
  readonly litterEntry = signal('');
  readonly litterLoading = signal(true);
  readonly litterPending = signal<PendingAction | null>(null);
  private readonly litterAttempted = signal(false);
  readonly litterValidationError = computed(() =>
    this.amountError('litter', this.litterEntry(), this.litterAttempted()),
  );
  readonly litterLoadError = signal(false);

  constructor() {
    this.loadRates();
    this.loadTransferRate();
    this.loadLitterRate();
  }

  loadLitterRate(): void {
    this.litterLoading.set(true);
    this.litterLoadError.set(false);
    this.litterApi
      .getCurrentRate()
      .pipe(finalize(() => this.litterLoading.set(false)))
      .subscribe({
        next: ({ litterRatePerKg }) => this.setLitterRate(litterRatePerKg),
        error: () => this.litterLoadError.set(true),
      });
  }

  saveLitterRate(): void {
    if (!this.isAdmin() || this.litterPending()) return;
    const value = this.litterEntry();
    const error = this.validate(value);
    if (error) {
      this.litterAttempted.set(true);
      this.focusLitterField();
      return;
    }
    this.actionError.set(null);
    this.litterAttempted.set(false);
    this.setRejectedAmount('litter', undefined);
    this.litterPending.set('save');
    this.litterApi
      .configureRate(value)
      .pipe(finalize(() => this.litterPending.set(null)))
      .subscribe({
        next: ({ litterRatePerKg }) => this.setLitterRate(litterRatePerKg),
        error: (error: unknown) =>
          this.handleAmountMutationError(error, 'litter', value, 'litter-rate', this.litterEntry),
      });
  }

  clearLitterRate(): void {
    if (!this.isAdmin() || this.litterPending()) return;
    this.actionError.set(null);
    this.litterPending.set('clear');
    this.litterApi
      .clearRate()
      .pipe(finalize(() => this.litterPending.set(null)))
      .subscribe({
        next: () => {
          this.setLitterRate(null);
          this.focusLitterField();
        },
        error: (error: unknown) => this.handleMutationError(error),
      });
  }

  private setLitterRate(value: string | null): void {
    this.litterRate.set(value);
    this.litterEntry.set(value ?? '');
    this.litterAttempted.set(false);
    this.setRejectedAmount('litter', undefined);
  }

  private focusLitterField(): void {
    setTimeout(() => document.getElementById('litter-rate')?.focus());
  }
  loadTransferRate(): void {
    this.transferLoading.set(true);
    this.transferAttempted.set(false);
    this.transferError.set(null);
    this.transferApi.getCurrentRate().subscribe({
      next: ({ transferRate }) => {
        this.transferRate.set(transferRate);
        this.transferEntry.set(transferRate ?? '');
        this.setRejectedAmount('transfer', undefined);
        this.transferLoading.set(false);
      },
      error: () => {
        this.transferLoading.set(false);
        this.transferError.set(this.text().nightlyRates.loadError);
      },
    });
  }
  saveTransferRate(): void {
    if (!this.isAdmin() || this.transferPending()) return;
    const value = this.transferEntry();
    const error = this.validate(value);
    if (error) {
      this.transferAttempted.set(true);
      setTimeout(() => document.getElementById('transfer-rate')?.focus());
      return;
    }
    this.actionError.set(null);
    this.transferAttempted.set(false);
    this.setRejectedAmount('transfer', undefined);
    this.transferPending.set('save');
    this.transferApi
      .configureRate(value)
      .pipe(finalize(() => this.transferPending.set(null)))
      .subscribe({
        next: () => this.loadTransferRate(),
        error: (error: unknown) =>
          this.handleAmountMutationError(
            error,
            'transfer',
            value,
            'transfer-rate',
            this.transferEntry,
          ),
      });
  }
  clearTransferRate(): void {
    if (!this.isAdmin() || this.transferPending()) return;
    this.actionError.set(null);
    this.transferPending.set('clear');
    this.transferApi
      .clearRate()
      .pipe(finalize(() => this.transferPending.set(null)))
      .subscribe({
        next: () => this.loadTransferRate(),
        error: (e: unknown) => this.handleMutationError(e),
      });
  }

  loadRates(afterMutation: NightlyReferenceRateKey | null = null): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.getPeriods().subscribe({
      next: (periods) => {
        const selected = periods.find((period) => period.effectiveFrom === this.selectedPeriod());
        const current = periods.find((period) => period.current);
        const next = this.periods().length ? (selected ?? current) : current;
        if (!next || periods.some((period) => !this.mapRates(period.rates))) {
          this.handleRateLoadError(afterMutation);
          return;
        }
        this.periods.set(periods);
        this.selectPeriod(next.effectiveFrom);
        this.loading.set(false);
        if (afterMutation !== null) this.focusField(afterMutation);
      },
      error: () => this.handleRateLoadError(afterMutation),
    });
  }

  selectPeriod(effectiveFrom: string): void {
    const period = this.periods().find((item) => item.effectiveFrom === effectiveFrom);
    if (!period) return;
    const mapped = this.mapRates(period.rates);
    if (!mapped) return;
    if (this.selectedPeriod() !== effectiveFrom) this.rateAttempts.set({});
    this.selectedPeriod.set(effectiveFrom);
    this.rates.set(mapped);
  }

  private readonly activePeriod = computed(() =>
    this.periods().find((item) => item.effectiveFrom === this.selectedPeriod()),
  );

  readonly selectedPeriodLabel = computed(() => {
    const period = this.activePeriod();
    return period ? this.periodLabel(period) : '';
  });

  readonly otherPeriodLabel = computed(() => {
    const period = this.activePeriod();
    if (!period || period.current) return null;
    const label = this.selectedPeriodLabel();
    return period.effectiveFrom === INITIAL_NIGHTLY_RATE_PERIOD
      ? label
      : `${this.text().nightlyRates.periods.effectiveFrom} ${label}`;
  });

  money(value: string | null): string | null {
    return formatRecordedPesos(value, this.i18n.formattingLocale());
  }

  periodLabel(period: NightlyReferenceRatePeriod): string {
    const copy = this.text().nightlyRates.periods;
    const label = nightlyRatePeriodLabel(
      period.effectiveFrom,
      copy.initial,
      this.i18n.dateLocale(),
    );
    return period.current ? `${label} (${copy.current})` : label;
  }

  startPeriod(): void {
    if (!this.isAdmin() || this.pending() || this.newPeriod()) return;
    const entries = Object.fromEntries(this.keys.map((key) => [key, this.rate(key) ?? '']));
    this.newPeriod.set({ effectiveFrom: '', entries });
    this.actionError.set(null);
    this.focusPeriodDate();
  }

  setEffectiveFrom(effectiveFrom: string): void {
    this.newPeriod.update((draft) => draft && { ...draft, effectiveFrom });
  }

  setNewPeriodRate(key: NightlyReferenceRateKey, amount: string): void {
    this.newPeriod.update(
      (draft) => draft && { ...draft, entries: { ...draft.entries, [key]: amount } },
    );
  }

  cancelPeriod(): void {
    this.newPeriod.set(null);
    this.periodAttempted.set(false);
    this.conflictingDate.set(null);
    setTimeout(() => document.getElementById('nightly-rate-add-period')?.focus());
  }

  savePeriod(): void {
    const draft = this.newPeriod();
    if (!draft || !this.isAdmin() || this.periodPending()) return;
    const { effectiveFrom, entries } = draft;
    this.periodAttempted.set(true);
    const periodError = this.periodValidationError();
    if (periodError) {
      if (periodError === 'atLeastOneRate') this.focusNewPeriodRate(this.keys[0]);
      else this.focusPeriodDate();
      return;
    }
    const invalidRate = this.keys.find((key) => this.newPeriodRateErrors()[key]);
    if (invalidRate) {
      this.focusNewPeriodRate(invalidRate);
      return;
    }

    const rates = Object.fromEntries(this.keys.map((key) => [key, entries[key] || null])) as Record<
      NightlyReferenceRateKey,
      string | null
    >;
    this.actionError.set(null);
    this.conflictingDate.set(null);
    this.periodPending.set(true);
    this.api
      .createPeriod(effectiveFrom, rates)
      .pipe(finalize(() => this.periodPending.set(false)))
      .subscribe({
        next: () => {
          this.cancelPeriod();
          if (this.selectedPeriod() !== effectiveFrom) this.rateAttempts.set({});
          this.selectedPeriod.set(effectiveFrom);
          this.loadRates();
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.conflictingDate.set(effectiveFrom);
            this.focusPeriodDate();
          } else {
            this.handleMutationError(error);
          }
        },
      });
  }

  private focusPeriodDate(): void {
    setTimeout(() => {
      document
        .getElementById('nightly-rate-effective-from')
        ?.closest('app-temporal-picker')
        ?.querySelector<HTMLInputElement>('input[data-part]')
        ?.focus();
    });
  }

  private focusNewPeriodRate(key: NightlyReferenceRateKey): void {
    setTimeout(() => document.getElementById(`newRate-${key}`)?.focus());
  }

  entry(key: NightlyReferenceRateKey): string {
    return this.editsByPeriod()[this.selectedPeriod()]?.[key] ?? this.rate(key) ?? '';
  }
  setEntry(key: NightlyReferenceRateKey, value: string): void {
    const period = this.selectedPeriod();
    this.editsByPeriod.update((edits) => ({
      ...edits,
      [period]: { ...edits[period], [key]: value },
    }));
  }
  rate(key: NightlyReferenceRateKey): string | null {
    return this.rates()[key] ?? null;
  }

  save(key: NightlyReferenceRateKey): void {
    if (!this.isAdmin() || this.pending() || this.newPeriod()) return;
    const value = this.entry(key);
    const error = this.validate(value);
    if (error) {
      this.rateAttempts.update((attempts) => ({ ...attempts, [key]: true }));
      this.focusField(key);
      return;
    }
    const period = this.selectedPeriod();
    const field = `${period}:${key}` as const;
    this.startMutation(key, 'save');
    this.setRejectedAmount(field, undefined);
    this.api
      .configureRate(period, key, value)
      .pipe(finalize(() => this.pending.set(null)))
      .subscribe({
        next: () => this.refreshChangedRate(key),
        error: (error: unknown) =>
          this.handleAmountMutationError(error, field, value, `nightly-rate-${key}`, () =>
            period === this.selectedPeriod() ? this.entry(key) : undefined,
          ),
      });
  }
  clear(key: NightlyReferenceRateKey): void {
    if (!this.isAdmin() || this.pending() || this.newPeriod()) return;
    this.startMutation(key, 'clear');
    this.api
      .clearRate(this.selectedPeriod(), key)
      .pipe(finalize(() => this.pending.set(null)))
      .subscribe({
        next: () => this.refreshChangedRate(key),
        error: (apiError: unknown) => this.handleMutationError(apiError),
      });
  }
  isPending(key: NightlyReferenceRateKey, action?: PendingAction): boolean {
    const pending = this.pending();
    return pending?.key === key && (!action || pending.action === action);
  }
  validationError(key: NightlyReferenceRateKey): string | null {
    return this.amountError(
      `${this.selectedPeriod()}:${key}`,
      this.entry(key),
      this.rateAttempts()[key] === true,
    );
  }

  private amountError(field: AmountField, value: string, attempted: boolean): string | null {
    const copy = this.text().nightlyRates;
    const code = attempted ? this.validate(value) : null;
    if (code) return copy.form.errors[code];
    return this.rejectedAmounts()[field] === value ? copy.errors.validation : null;
  }

  private setRejectedAmount(field: AmountField, value: string | undefined): void {
    this.rejectedAmounts.update((rejected) => {
      const next = { ...rejected };
      if (value === undefined) delete next[field];
      else next[field] = value;
      return next;
    });
  }

  private validate(value: string): ValidationErrorCode | null {
    if (!value) return 'required';
    if (!/^\d+$/.test(value) || /^0+$/.test(value)) return 'positiveWhole';
    if (value.length > 19) return 'tooLong';
    return null;
  }
  private mapRates(
    rates: NightlyReferenceRate[],
  ): Partial<Record<NightlyReferenceRateKey, string | null>> | null {
    const mapped: Partial<Record<NightlyReferenceRateKey, string | null>> = {};
    for (const rate of rates) {
      if (!this.keys.includes(rate.key) || rate.key in mapped) return null;
      mapped[rate.key] = rate.nightlyRate;
    }
    return this.keys.every((key) => key in mapped) ? mapped : null;
  }
  private refreshChangedRate(key: NightlyReferenceRateKey): void {
    const period = this.selectedPeriod();
    this.setRejectedAmount(`${period}:${key}`, undefined);
    this.editsByPeriod.update((edits) => {
      const currentEdits = { ...edits[period] };
      delete currentEdits[key];
      return { ...edits, [period]: currentEdits };
    });
    this.loadRates(key);
  }
  private handleRateLoadError(afterMutation: NightlyReferenceRateKey | null): void {
    this.loading.set(false);
    this.loadError.set(this.text().nightlyRates.loadError);
    if (afterMutation !== null) {
      this.actionError.set(this.text().nightlyRates.errors.refresh);
      this.focusFeedback();
    }
  }
  private startMutation(key: NightlyReferenceRateKey, action: PendingAction): void {
    this.actionError.set(null);
    this.rateAttempts.update((attempts) => ({ ...attempts, [key]: false }));
    this.pending.set({ key, action });
  }
  private handleAmountMutationError(
    error: unknown,
    field: AmountField,
    submitted: string,
    inputId: string,
    currentValue: () => string | undefined,
  ): void {
    // The single-amount PUT endpoints use 400 to reject their submitted amount.
    if (!(error instanceof HttpErrorResponse) || error.status !== 400) {
      this.handleMutationError(error);
      return;
    }
    this.setRejectedAmount(field, submitted);
    setTimeout(() => {
      const input = document.getElementById(inputId);
      const active = document.activeElement;
      if (active !== input && active?.matches('input, textarea, select')) return;
      if (currentValue() === submitted) input?.focus();
    });
  }

  private handleMutationError(error: unknown): void {
    const messages = this.text().nightlyRates.errors;
    let message = messages.mutation;
    if (error instanceof HttpErrorResponse) {
      if (error.status === 403) message = messages.forbidden;
      else if (error.status === 409) message = messages.conflict;
    }
    this.actionError.set(message);
    this.focusFeedback();
  }
  private focusField(key: NightlyReferenceRateKey): void {
    setTimeout(() => document.getElementById(`nightly-rate-${key}`)?.focus());
  }
  private focusFeedback(): void {
    setTimeout(() => document.getElementById('nightly-rate-action-error')?.focus());
  }
}
