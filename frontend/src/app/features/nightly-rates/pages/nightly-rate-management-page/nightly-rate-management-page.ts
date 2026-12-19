import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent, MatCardHeader, MatCardTitle } from '@angular/material/card';
import { MatSuffix, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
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
type ValidationErrorCode = 'required' | 'positiveWhole' | 'tooLong';
type PeriodErrorCode = 'invalidDate' | 'duplicateDate' | 'atLeastOneRate';
type RateEntries = Partial<Record<NightlyReferenceRateKey, string>>;

import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-nightly-rate-management-page',
  imports: [
    TemporalPicker,
    MatSuffix,
    SectionHelp,
    ContextHelp,
    FormsModule,
    MatButton,
    MatCard,
    MatCardContent,
    MatCardHeader,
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
  readonly periodError = signal<PeriodErrorCode | null>(null);
  readonly newPeriodRateErrors = signal<
    Partial<Record<NightlyReferenceRateKey, ValidationErrorCode>>
  >({});
  readonly rates = signal<Partial<Record<NightlyReferenceRateKey, string | null>>>({});
  private readonly editsByPeriod = signal<Record<string, RateEntries>>({});
  readonly validationErrors = signal<Partial<Record<NightlyReferenceRateKey, ValidationErrorCode>>>(
    {},
  );
  readonly loading = signal(true);
  readonly loadError = createLanguageResetError(this.i18n.language);
  readonly actionError = createLanguageResetError(this.i18n.language);
  readonly pending = signal<{ key: NightlyReferenceRateKey; action: PendingAction } | null>(null);
  readonly isAdmin = computed(() => this.auth.hasRole('ADMIN'));
  readonly transferRate = signal<string | null>(null);
  readonly transferEntry = signal('');
  readonly transferLoading = signal(true);
  readonly transferPending = signal<PendingAction | null>(null);
  readonly transferValidationError = signal<ValidationErrorCode | null>(null);
  readonly transferError = createLanguageResetError(this.i18n.language);
  readonly litterRate = signal<string | null>(null);
  readonly litterEntry = signal('');
  readonly litterLoading = signal(true);
  readonly litterPending = signal<PendingAction | null>(null);
  readonly litterValidationError = signal<ValidationErrorCode | null>(null);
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

  setLitterEntry(value: string): void {
    this.litterEntry.set(value);
    this.litterValidationError.set(null);
    this.actionError.set(null);
  }

  saveLitterRate(): void {
    if (!this.isAdmin() || this.litterPending()) return;
    const value = this.litterEntry();
    const error = this.validate(value);
    if (error) {
      this.litterValidationError.set(error);
      this.focusLitterField();
      return;
    }
    this.actionError.set(null);
    this.litterPending.set('save');
    this.litterApi
      .configureRate(value)
      .pipe(finalize(() => this.litterPending.set(null)))
      .subscribe({
        next: ({ litterRatePerKg }) => this.setLitterRate(litterRatePerKg),
        error: (error: unknown) => this.handleMutationError(error),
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
    this.litterValidationError.set(null);
  }

  private focusLitterField(): void {
    setTimeout(() => document.getElementById('litter-rate')?.focus());
  }
  loadTransferRate(): void {
    this.transferLoading.set(true);
    this.transferError.set(null);
    this.transferApi.getCurrentRate().subscribe({
      next: ({ transferRate }) => {
        this.transferRate.set(transferRate);
        this.transferEntry.set(transferRate ?? '');
        this.transferLoading.set(false);
      },
      error: () => {
        this.transferLoading.set(false);
        this.transferError.set(this.text().nightlyRates.loadError);
      },
    });
  }
  saveTransferRate(): void {
    const error = this.validate(this.transferEntry());
    if (!this.isAdmin() || this.transferPending()) return;
    if (error) {
      this.transferValidationError.set(error);
      setTimeout(() => document.getElementById('transfer-rate')?.focus());
      return;
    }
    this.transferPending.set('save');
    this.transferApi
      .configureRate(this.transferEntry())
      .pipe(finalize(() => this.transferPending.set(null)))
      .subscribe({
        next: () => this.loadTransferRate(),
        error: (e: unknown) => this.handleMutationError(e),
      });
  }
  clearTransferRate(): void {
    if (!this.isAdmin() || this.transferPending()) return;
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
    this.selectedPeriod.set(effectiveFrom);
    this.rates.set(mapped);
    this.validationErrors.set({});
  }

  readonly selectedPeriodLabel = computed(() => {
    const period = this.periods().find((item) => item.effectiveFrom === this.selectedPeriod());
    return period ? this.periodLabel(period) : '';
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
    setTimeout(() => document.getElementById('nightly-rate-effective-from')?.focus());
  }

  setEffectiveFrom(effectiveFrom: string): void {
    this.newPeriod.update((draft) => draft && { ...draft, effectiveFrom });
    this.periodError.set(null);
  }

  setNewPeriodRate(key: NightlyReferenceRateKey, amount: string): void {
    this.newPeriod.update(
      (draft) => draft && { ...draft, entries: { ...draft.entries, [key]: amount } },
    );
    this.newPeriodRateErrors.update((errors) => ({ ...errors, [key]: undefined }));
    this.periodError.set(null);
  }

  cancelPeriod(): void {
    this.newPeriod.set(null);
    this.periodError.set(null);
    this.newPeriodRateErrors.set({});
    setTimeout(() => document.getElementById('nightly-rate-add-period')?.focus());
  }

  savePeriod(): void {
    const draft = this.newPeriod();
    if (!draft || !this.isAdmin() || this.periodPending()) return;
    const { effectiveFrom, entries } = draft;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ||
      effectiveFrom <= INITIAL_NIGHTLY_RATE_PERIOD
    ) {
      this.periodError.set('invalidDate');
      return;
    }
    if (this.periods().some((period) => period.effectiveFrom === effectiveFrom)) {
      this.periodError.set('duplicateDate');
      return;
    }
    if (!this.keys.some((key) => entries[key])) {
      this.periodError.set('atLeastOneRate');
      return;
    }
    const errors: Partial<Record<NightlyReferenceRateKey, ValidationErrorCode>> = {};
    for (const key of this.keys) {
      const amount = entries[key];
      const error = amount ? this.validate(amount) : null;
      if (error) errors[key] = error;
    }
    this.newPeriodRateErrors.set(errors);
    if (Object.keys(errors).length) return;

    const rates = Object.fromEntries(this.keys.map((key) => [key, entries[key] || null])) as Record<
      NightlyReferenceRateKey,
      string | null
    >;
    this.actionError.set(null);
    this.periodPending.set(true);
    this.api
      .createPeriod(effectiveFrom, rates)
      .pipe(finalize(() => this.periodPending.set(false)))
      .subscribe({
        next: () => {
          this.cancelPeriod();
          this.selectedPeriod.set(effectiveFrom);
          this.loadRates();
        },
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.periodError.set('duplicateDate');
          } else {
            this.handleMutationError(error);
          }
        },
      });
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
    this.validationErrors.update((errors) => ({ ...errors, [key]: undefined }));
    this.actionError.set(null);
  }
  rate(key: NightlyReferenceRateKey): string | null {
    return this.rates()[key] ?? null;
  }

  save(key: NightlyReferenceRateKey): void {
    if (!this.isAdmin() || this.pending() || this.newPeriod()) return;
    const value = this.entry(key);
    const error = this.validate(value);
    if (error) {
      this.validationErrors.update((errors) => ({ ...errors, [key]: error }));
      this.focusField(key);
      return;
    }
    this.startMutation(key, 'save');
    this.api
      .configureRate(this.selectedPeriod(), key, value)
      .pipe(finalize(() => this.pending.set(null)))
      .subscribe({
        next: () => this.refreshChangedRate(key),
        error: (apiError: unknown) => this.handleMutationError(apiError),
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
    const code = this.validationErrors()[key];
    return code ? this.text().nightlyRates.form.errors[code] : null;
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
    this.validationErrors.update((errors) => ({ ...errors, [key]: undefined }));
    this.pending.set({ key, action });
  }
  private handleMutationError(error: unknown): void {
    const messages = this.text().nightlyRates.errors;
    let message = messages.mutation;
    if (error instanceof HttpErrorResponse) {
      if (error.status === 400) message = messages.validation;
      else if (error.status === 403) message = messages.forbidden;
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
