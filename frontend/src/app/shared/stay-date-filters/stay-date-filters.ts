import { TemporalPicker } from '../temporal-picker/temporal-picker';
import { HelpTarget } from '../guidance/guidance';
import { ContextHelp } from '../guidance/context-help';
import { describeStayDates } from './stay-date-description';
import {
  afterEveryRender,
  Component,
  ChangeDetectorRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule, NgModel } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormField, MatLabel, MatError } from '@angular/material/form-field';
import { MatSelect, MatSelectTrigger } from '@angular/material/select';
import { MatOption } from '@angular/material/core';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  DATE_MATCH_MODES,
  StayDateFilters,
  StayDateMatchMode,
  isStayDateRangeValid,
} from './stay-date-filter.model';

type Boundary = 'dateFrom' | 'dateTo';
type DateInputState = 'EMPTY' | 'EDITING' | 'VALID' | 'INVALID';

@Component({
  selector: 'app-stay-date-filters',
  imports: [
    TemporalPicker,
    HelpTarget,
    ContextHelp,
    FormsModule,
    MatFormField,
    MatLabel,
    MatError,
    MatSelect,
    MatSelectTrigger,
    MatOption,
  ],
  templateUrl: './stay-date-filters.html',
  styleUrl: './stay-date-filters.scss',
})
export class StayDateFiltersComponent {
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly i18n = inject(I18nService);
  readonly text = this.i18n.text;
  readonly filters = input<StayDateFilters>({ dateMatchMode: 'OVERLAPS' });
  readonly filtersChange = output<StayDateFilters>();
  readonly modes = DATE_MATCH_MODES;
  private readonly fromInput = viewChild<TemporalPicker>('fromInput');
  private readonly toInput = viewChild<TemporalPicker>('toInput');
  private readonly fromModel = viewChild<NgModel>('fromModel');
  private readonly toModel = viewChild<NgModel>('toModel');
  readonly submitted = signal(false);
  readonly dateStates = signal<Record<Boundary, DateInputState>>({
    dateFrom: 'EMPTY',
    dateTo: 'EMPTY',
  });
  readonly outOfRange = signal({ dateFrom: false, dateTo: false });
  constructor() {
    // Include model/route writes after NgModel has updated the native controls.
    afterEveryRender(() => {
      this.syncNativeStates();
      // A resolved failed attempt must not arm errors for the next editing cycle.
      if (this.submitted() && this.isDraftUsable()) this.submitted.set(false);
    });
  }
  readonly reversed = computed(
    () =>
      this.dateStates().dateFrom === 'VALID' &&
      this.dateStates().dateTo === 'VALID' &&
      !isStayDateRangeValid(this.filters()),
  );
  readonly modeAvailable = computed(
    () =>
      !this.isUnusable('dateFrom') &&
      !this.isUnusable('dateTo') &&
      !this.reversed() &&
      (this.dateStates().dateFrom === 'VALID' || this.dateStates().dateTo === 'VALID'),
  );
  readonly fromMatcher: ErrorStateMatcher = {
    isErrorState: () => this.submitted() && this.isUnusable('dateFrom'),
  };
  readonly toMatcher: ErrorStateMatcher = {
    isErrorState: () => this.submitted() && (this.isUnusable('dateTo') || this.reversed()),
  };
  readonly explanations = computed(() => {
    if (!this.modeAvailable()) return null;
    const { dateFrom, dateTo } = this.filters();
    const format = (value: string) => {
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(0);
      date.setFullYear(year, month - 1, day);
      return new Intl.DateTimeFormat(this.i18n.dateLocale(), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(date);
    };
    const describe = (mode: StayDateMatchMode) =>
      describeStayDates(
        { dateFrom, dateTo, dateMatchMode: mode },
        this.text().stays.filters.dateHelp,
        format,
      );
    return {
      OVERLAPS: describe('OVERLAPS'),
      STAY_WITHIN_RANGE: describe('STAY_WITHIN_RANGE'),
      RANGE_WITHIN_STAY: describe('RANGE_WITHIN_STAY'),
    };
  });

  dateInput(field: Boundary, value: string): void {
    const previousState = this.dateStates()[field];
    this.syncNativeStates();
    if (previousState === this.dateStates()[field] && value === (this.filters()[field] ?? ''))
      return;
    const next = { ...this.dateDraft(), [field]: value };
    if (this.dateStates().dateFrom === 'EMPTY' && this.dateStates().dateTo === 'EMPTY')
      next.dateMatchMode = 'OVERLAPS';
    this.filtersChange.emit(next);
  }

  setMode(mode: StayDateMatchMode): void {
    this.filtersChange.emit({ ...this.dateDraft(), dateMatchMode: mode });
  }

  clear(): void {
    this.fromModel()?.control.reset('', { emitEvent: false });
    this.toModel()?.control.reset('', { emitEvent: false });
    this.submitted.set(false);
    this.syncNativeStates();
    this.changeDetector.markForCheck();
    this.filtersChange.emit({ dateFrom: '', dateTo: '', dateMatchMode: 'OVERLAPS' });
  }

  private dateDraft(): StayDateFilters {
    const { dateFrom, dateTo, dateMatchMode = 'OVERLAPS' } = this.filters();
    return { dateFrom, dateTo, dateMatchMode };
  }

  validate(): boolean {
    this.changeDetector.markForCheck();
    this.syncNativeStates();
    const valid = this.isDraftUsable();
    this.submitted.set(!valid);
    return valid;
  }

  private isDraftUsable(): boolean {
    return !this.isUnusable('dateFrom') && !this.isUnusable('dateTo') && !this.reversed();
  }

  private isUnusable(field: Boundary): boolean {
    return this.dateStates()[field] === 'EDITING' || this.dateStates()[field] === 'INVALID';
  }

  private syncNativeStates(): void {
    for (const [field, ref] of [
      ['dateFrom', this.fromInput()],
      ['dateTo', this.toInput()],
    ] as const) {
      if (!ref) continue;
      const { value, validity } = ref.field;
      const state: DateInputState = value
        ? validity.valid
          ? 'VALID'
          : 'INVALID'
        : ref.badInput
          ? 'EDITING'
          : validity.valid
            ? 'EMPTY'
            : 'INVALID';
      const outside = Boolean(validity.rangeUnderflow || validity.rangeOverflow);
      if (this.dateStates()[field] !== state)
        this.dateStates.update((current) => ({ ...current, [field]: state }));
      if (this.outOfRange()[field] !== outside)
        this.outOfRange.update((current) => ({ ...current, [field]: outside }));
    }
  }
}
