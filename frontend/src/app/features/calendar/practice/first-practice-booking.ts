import { TemporalPicker } from '../../../shared/temporal-picker/temporal-picker';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../core/time/business-time.service';
import { FormFeedback } from '../../../shared/forms/form-field-error';
import type { PracticeCard } from '../../../shared/practice/practice-stage';
import { UiStateComponent } from '../../../shared/ui-state/ui-state';
import type { CreateCatRequest, Sex } from '../../cats/models/cat.model';
import type { CreateOwnerRequest } from '../../owners/models/owner.model';
import type { CreateStayRequest } from '../../stays/models/stay.model';
import type { CalendarPracticeRun, CalendarTask } from './calendar-practice-progress';
import { matchesPracticeName } from './calendar-practice-scenario';
import { FIRST_PRACTICE_BOOKING_TEXT } from './first-practice-booking.translations';

@Component({
  selector: 'app-first-practice-booking',
  imports: [
    TemporalPicker,
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    UiStateComponent,
  ],
  templateUrl: './first-practice-booking.html',
  styleUrl: './first-practice-booking.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstPracticeBooking {
  readonly run = input.required<CalendarPracticeRun>();
  readonly ownerId = input.required<string | null>();
  readonly catId = input.required<string | null>();
  readonly busy = input.required<boolean>();
  readonly preparationMessage = input<string | null>(null);
  readonly error = input.required<string | null>();
  readonly createOwner = output<CreateOwnerRequest>();
  readonly createCat = output<CreateCatRequest>();
  readonly createVisit = output<CreateStayRequest>();
  readonly pending = output<CalendarTask>();
  readonly instruction = output<PracticeCard>();

  private readonly i18n = inject(I18nService);
  private readonly time = inject(BusinessTimeService);
  private readonly feedback = new FormFeedback();
  private readonly activeGroup = viewChild<ElementRef<HTMLElement>>('activeGroup');
  private readonly completedRecords = viewChild<ElementRef<HTMLElement>>('completedRecords');

  protected readonly text = this.i18n.text;
  protected readonly copy = computed(() => FIRST_PRACTICE_BOOKING_TEXT[this.i18n.language()]);
  protected readonly task = computed(() => this.run().pending);
  protected readonly owner = computed(() => this.run().scenario.families.ana.owner);
  protected readonly cat = computed(() => this.run().scenario.families.ana.cats[0]);
  protected readonly sexLabel = computed(() =>
    this.cat().sex === 'FEMALE' ? this.text().cats.form.female : this.text().cats.form.male,
  );

  protected readonly ownerName = signal('');
  protected readonly catName = signal('');
  protected readonly sex = signal<Sex | ''>('');
  private readonly enteredStartAt = signal<string | null>(null);
  private readonly enteredEndAt = signal<string | null>(null);
  protected readonly booking = computed(() => this.run().scenario.firstVisit.booking);
  protected readonly startAt = computed(
    () => this.enteredStartAt() ?? this.recoveredDateTime('startAt'),
  );
  protected readonly endAt = computed(() => this.enteredEndAt() ?? this.recoveredDateTime('endAt'));

  private readonly ownerNameMatches = computed(() =>
    matchesPracticeName(this.ownerName(), this.owner().fullName),
  );
  private readonly catNameMatches = computed(() =>
    matchesPracticeName(this.catName(), this.cat().name),
  );
  private readonly sexMatches = computed(() => this.sex() === this.cat().sex);
  private readonly startMatches = computed(() => this.startAt() === this.booking().startAt);
  private readonly endMatches = computed(() => this.endAt() === this.booking().endAt);

  protected readonly ownerNameError = computed(() =>
    this.feedback.attempted() && !this.ownerNameMatches()
      ? this.copy().nameError(this.owner().fullName, this.text().owners.form.fullName)
      : null,
  );
  protected readonly catNameError = computed(() =>
    this.feedback.attempted() && !this.catNameMatches()
      ? this.copy().nameError(this.cat().name, this.text().cats.form.name)
      : null,
  );
  protected readonly sexError = computed(() =>
    this.feedback.attempted() && !this.sexMatches() ? this.copy().sexError(this.sexLabel()) : null,
  );
  protected readonly startError = computed(() =>
    this.feedback.attempted() && !this.startMatches()
      ? this.copy().arrivalError(this.cat().name, this.arrival())
      : null,
  );
  protected readonly endError = computed(() =>
    this.feedback.attempted() && !this.endMatches()
      ? this.copy().departureError(this.owner().fullName, this.cat().name, this.departure())
      : null,
  );
  protected readonly ownerNameErrorState: ErrorStateMatcher = {
    isErrorState: () => !!this.ownerNameError(),
  };
  protected readonly catNameErrorState: ErrorStateMatcher = {
    isErrorState: () => !!this.catNameError(),
  };
  protected readonly sexErrorState: ErrorStateMatcher = { isErrorState: () => !!this.sexError() };
  protected readonly startErrorState: ErrorStateMatcher = {
    isErrorState: () => !!this.startError(),
  };
  protected readonly endErrorState: ErrorStateMatcher = { isErrorState: () => !!this.endError() };

  private readonly arrival = computed(() => this.describeDateTime(this.booking().startAt));
  private readonly departure = computed(() => this.describeDateTime(this.booking().endAt));
  protected readonly nightsLabel = computed(() => {
    if (this.task() !== 'save-first-visit' || !this.startMatches() || !this.endMatches())
      return null;

    const { startAt, endAt } = this.booking();
    // Count calendar days, independent of the browser time zone and the hours chosen.
    const utcDay = (value: string) => Date.parse(value.slice(0, 10));
    const nights = (utcDay(endAt) - utcDay(startAt)) / 86_400_000;
    const label = this.text().stays.nights;
    return `${nights} ${nights === 1 ? label.singular : label.plural}`;
  });

  private readonly waitingFor = signal<CalendarTask | null>(null);
  private readonly instructionBody = computed(() => {
    const copy = this.copy();
    const labels = this.text();
    const waiting = this.waitingFor() === this.task() && this.busy();
    switch (this.task()) {
      case 'create-owner':
        if (waiting) return copy.afterOwner(this.owner().fullName, this.cat().name);
        return copy.ownerInstruction(this.owner().fullName, labels.owners.create.submit);
      case 'create-cat':
        if (waiting) return copy.afterCat(this.cat().name);
        return copy.catInstruction(this.cat().name, this.sexLabel(), labels.cats.create.submit);
      case 'choose-dates':
      case 'save-first-visit':
        if (waiting) return copy.afterBooking(this.cat().name);
        if (this.task() === 'save-first-visit' && this.startMatches() && this.endMatches()) {
          return copy.saveInstruction(this.cat().name, labels.stays.create.submit);
        }
        return this.startMatches()
          ? copy.departure(this.owner().fullName, this.cat().name, this.departure())
          : copy.arrival(this.owner().fullName, this.cat().name, this.arrival());
      default:
        return null;
    }
  });

  constructor() {
    // Keep fast saves in place. During a longer wait the action is already disabled.
    effect((onCleanup) => {
      if (!this.busy()) return;
      const task = this.task();
      const timer = setTimeout(() => this.waitingFor.set(task), 600);
      onCleanup(() => {
        clearTimeout(timer);
        this.waitingFor.set(null);
      });
    });
    afterRenderEffect({
      read: () => {
        const target = this.activeGroup()?.nativeElement;
        const body = this.instructionBody();
        if (target && body) {
          const copy = this.copy();
          const cat = this.cat().name;
          const fieldHints = {
            startAt: copy.arrivalHint(cat, this.arrival()),
            endAt: copy.departureHint(cat, this.departure()),
          };
          untracked(() =>
            this.instruction.emit({
              body,
              target,
              interactive: true,
              context: () => [this.completedRecords()?.nativeElement],
              fieldHints,
            }),
          );
        }
      },
    });
  }

  protected submitOwner(): void {
    if (this.busy()) return;
    const valid = this.ownerNameMatches();
    this.feedback.report(valid ? null : 'input[name="fullName"]');
    if (valid) this.createOwner.emit(this.owner());
  }

  protected submitCat(): void {
    const ownerId = this.ownerId();
    if (this.busy() || !ownerId) return;
    const invalidField = !this.catNameMatches()
      ? 'input[name="name"]'
      : !this.sexMatches()
        ? 'select[name="sex"]'
        : null;
    this.feedback.report(invalidField);
    if (!invalidField) this.createCat.emit({ ...this.cat(), ownerId });
  }

  protected editDateTime(field: 'startAt' | 'endAt', value: string): void {
    (field === 'startAt' ? this.enteredStartAt : this.enteredEndAt).set(value);
    this.recordDates();
  }

  protected submitVisit(): void {
    const ownerId = this.ownerId();
    const catId = this.catId();
    if (this.busy() || !ownerId || !catId) return;
    const invalidField = !this.startMatches()
      ? 'input[name="startAt"]'
      : !this.endMatches()
        ? 'input[name="endAt"]'
        : null;
    this.feedback.report(invalidField);
    if (invalidField) return;

    this.recordDates();
    this.createVisit.emit({
      ...this.booking(),
      startAt: this.startAt(),
      endAt: this.endAt(),
      ownerId,
      catIds: [catId],
    });
  }

  private recordDates(): void {
    if (this.task() === 'choose-dates' && this.startMatches() && this.endMatches()) {
      this.pending.emit('save-first-visit');
    }
  }

  private recoveredDateTime(field: 'startAt' | 'endAt'): string {
    return this.task() === 'save-first-visit' ? this.booking()[field] : '';
  }

  private describeDateTime(value: string): string {
    const locale = this.i18n.dateLocale();
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(value + 'Z'),
    );
    return this.copy().dateAndTime(date, this.time.formatLocalTime(value, locale));
  }
}
