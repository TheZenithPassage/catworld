import {
  Component,
  ElementRef,
  Injectable,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  DateAdapter,
  MAT_DATE_LOCALE,
  NativeDateAdapter,
  provideNativeDateAdapter,
} from '@angular/material/core';
import {
  MatCalendar,
  MatCalendarCellClassFunction,
  MatCalendarHeader,
  MatDatepickerIntl,
} from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TEMPORAL_TRANSLATIONS } from '../../core/i18n/translations/temporal.translations';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../core/time/business-time.service';
import { candidate, Parts } from './temporal-segments';

export interface TemporalDialogData {
  parts: Parts;
  field: HTMLInputElement;
  label: string;
  reference?: string;
  target?: string;
  guidance?: 'target' | 'navigate';
}

type Part = 'date' | 'hour' | 'minute' | 'keypad';

function calendarLabels() {
  const intl = new MatDatepickerIntl();
  if (inject(I18nService).language() === 'es') {
    Object.assign(intl, {
      calendarLabel: 'Calendario',
      prevMonthLabel: 'Mes anterior',
      nextMonthLabel: 'Mes siguiente',
      prevYearLabel: 'Año anterior',
      nextYearLabel: 'Año siguiente',
      prevMultiYearLabel: 'Años anteriores',
      nextMultiYearLabel: 'Años siguientes',
      switchToMonthViewLabel: 'Elegir fecha',
      switchToMultiYearViewLabel: 'Elegir año',
      formatYearRangeLabel: (start: string, end: string) => `De ${start} a ${end}`,
    });
  }
  return intl;
}

// Calendar dates represent wall dates in the facility's calendar.
function day(value = '') {
  const match = /^(\d{4,})-(\d{2})(?:-(\d{2}))?(?:T|$)/.exec(value);
  if (!match) return null;
  const [, year, month, date = '1'] = match;
  const result = new Date(0);
  result.setFullYear(Number(year), Number(month) - 1, Number(date));
  result.setHours(0, 0, 0, 0);
  // A partial draft may contain e.g. 31 February. Date would roll it into March.
  return result.getFullYear() === Number(year) &&
    result.getMonth() === Number(month) - 1 &&
    result.getDate() === Number(date)
    ? result
    : null;
}

const calendarMonth = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const two = (n: number) => String(n).padStart(2, '0');

@Injectable()
class FacilityCalendar extends NativeDateAdapter {
  private readonly time = inject(BusinessTimeService);
  override today() {
    return day(this.time.currentLocalDateTime())!;
  }
  override getDayOfWeekNames(style: 'long' | 'short' | 'narrow') {
    // One letter would make Tuesday and Wednesday identical in Spanish.
    return style === 'narrow'
      ? super.getDayOfWeekNames('short').map((name) => name.slice(0, 2))
      : super.getDayOfWeekNames(style);
  }
  override getFirstDayOfWeek() {
    return 1;
  }
}

@Component({
  selector: 'app-temporal-calendar-header',
  styleUrl: './temporal-calendar-header.scss',
  imports: [MatButton, MatIconButton],
  template: `
    <div class="calendar-navigation">
      <button
        mat-button
        type="button"
        class="calendar-period"
        [attr.aria-label]="visiblePeriod + ', ' + switchViewLabel"
        (click)="toggleView()"
      >
        {{ visiblePeriod }}<span class="period-caret" aria-hidden="true"></span>
      </button>
      <button
        mat-icon-button
        type="button"
        class="calendar-arrow"
        [attr.aria-label]="prevButtonLabel"
        [class.temporal-target]="navigation === -1"
        [disabled]="!previousEnabled()"
        (click)="previousClicked()"
      >
        <span class="calendar-chevron previous" aria-hidden="true"></span>
      </button>
      <button
        mat-icon-button
        type="button"
        class="calendar-arrow"
        [attr.aria-label]="nextButtonLabel"
        [class.temporal-target]="navigation === 1"
        [disabled]="!nextEnabled()"
        (click)="nextClicked()"
      >
        <span class="calendar-chevron" aria-hidden="true"></span>
      </button>
    </div>
    @if (navigation && target) {
      <p class="calendar-destination">{{ text.findMonth(monthFormat.format(target)) }}</p>
    }
  `,
})
class TemporalCalendarHeader extends MatCalendarHeader<Date> {
  private readonly data = inject<TemporalDialogData>(MAT_DIALOG_DATA);
  private readonly i18n = inject(I18nService);
  private readonly monthOnly = this.data.field.type === 'month';
  protected readonly text = TEMPORAL_TRANSLATIONS[this.i18n.language()];
  protected readonly target = this.data.guidance === 'navigate' ? day(this.data.target) : null;
  protected readonly monthFormat = new Intl.DateTimeFormat(this.i18n.formattingLocale(), {
    month: 'long',
    year: 'numeric',
  });

  protected get visiblePeriod() {
    return this.calendar.currentView === 'month'
      ? this.monthFormat.format(this.calendar.activeDate)
      : this.periodButtonText;
  }

  protected get switchViewLabel() {
    if (!this.monthOnly) return this.periodButtonLabel;
    return this.calendar.currentView === 'year' ? this.text.chooseYear : this.text.chooseMonth;
  }

  protected get navigation() {
    if (!this.target || this.calendar.currentView !== 'month') return 0;
    return Math.sign(calendarMonth(this.target) - calendarMonth(this.calendar.activeDate));
  }

  protected toggleView() {
    if (this.monthOnly) {
      this.calendar.currentView = this.calendar.currentView === 'year' ? 'multi-year' : 'year';
    } else {
      this.currentPeriodClicked();
    }
  }
}

@Component({
  selector: 'app-temporal-dialog',
  host: { '(keydown.escape)': 'cancel($event)', '(keydown)': 'typeMinute($event)' },
  imports: [MatDialogModule, MatCalendar, MatButton],
  providers: [
    provideNativeDateAdapter(),
    { provide: DateAdapter, useClass: FacilityCalendar },
    { provide: MAT_DATE_LOCALE, useFactory: () => inject(I18nService).formattingLocale() },
    { provide: MatDatepickerIntl, useFactory: calendarLabels },
  ],
  templateUrl: './temporal-dialog.html',
  styleUrl: './temporal-dialog.scss',
  encapsulation: ViewEncapsulation.None,
})
export class TemporalDialog {
  private readonly ref = inject(MatDialogRef<TemporalDialog>);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly calendar = viewChild<MatCalendar<Date>>(MatCalendar);
  private readonly i18n = inject(I18nService);
  protected readonly data = inject<TemporalDialogData>(MAT_DIALOG_DATA);
  protected readonly text = TEMPORAL_TRANSLATIONS[this.i18n.language()];
  protected readonly calendarHeader = TemporalCalendarHeader;

  private readonly field = this.data.field;
  private readonly type = this.field.type;
  protected readonly monthOnly = this.type === 'month';
  protected readonly hasDate = this.type !== 'time';
  protected readonly hasTime = this.type === 'time' || this.type === 'datetime-local';
  protected readonly min = this.hasDate ? day(this.field.min) : null;
  protected readonly max = this.hasDate ? day(this.field.max) : null;
  protected readonly reference = day(this.data.reference);
  protected readonly selected = signal(
    this.hasDate ? day(this.field.value || candidate('date', this.data.parts)) : null,
  );

  private readonly target = this.data.guidance === 'navigate' ? undefined : this.data.target;
  private readonly targetDate = day(this.target);
  private readonly initialTime = this.clockPart(this.field.value);
  private readonly draft = this.data.parts;
  protected readonly targetHour = this.clockPart(this.target).slice(0, 2);
  protected readonly targetMinute = this.clockPart(this.target).slice(3, 5);
  protected readonly calendarStart = signal(this.targetDate ?? this.selected() ?? this.reference);

  protected readonly part = signal<Part>(this.hasDate ? 'date' : 'hour');
  protected readonly hours = Array.from({ length: 24 }, (_, n) => two(n));
  protected readonly minutes = Array.from({ length: 12 }, (_, n) => two(n * 5));
  protected readonly digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'erase'];
  protected readonly hour = signal(
    this.initialTime.slice(0, 2) ||
      (/^([01]\d|2[0-3])$/.test(this.draft.hour) ? this.draft.hour : ''),
  );
  private readonly minute = signal(
    this.initialTime.slice(3, 5) || (/^[0-5]\d$/.test(this.draft.minute) ? this.draft.minute : ''),
  );
  protected readonly exactDigits = signal('');
  protected readonly displayedMinute = computed(() =>
    this.exactDigits().length === 2 ? this.exactDigits() : this.minute(),
  );
  protected readonly activeChoice = signal(this.hour() || '00');

  private readonly dateFormat = new Intl.DateTimeFormat(
    this.i18n.formattingLocale(),
    this.monthOnly
      ? { month: 'short', year: 'numeric' }
      : { day: '2-digit', month: '2-digit', year: 'numeric' },
  );

  protected readonly dateClass: MatCalendarCellClassFunction<Date> = (date, view) => {
    const classes: string[] = [];
    if (
      this.targetDate &&
      ((view === 'month' && date.getTime() === this.targetDate.getTime()) ||
        (view === 'year' &&
          this.monthOnly &&
          calendarMonth(date) === calendarMonth(this.targetDate)))
    ) {
      classes.push('temporal-date-target');
    }
    if (view === 'month' && date.getTime() === this.reference?.getTime()) {
      classes.push('temporal-reference');
    }
    return classes;
  };

  protected formatDate(date: Date | null) {
    return date ? this.dateFormat.format(date) : '—';
  }

  protected cancel(event: Event) {
    event.stopPropagation();
    this.ref.close();
  }

  protected selectDate(date: Date | null) {
    if (!date) return;
    this.selected.set(date);
    this.calendarStart.set(date);
    if (this.hasTime && (!this.hour() || !this.displayedMinute())) this.showPart('hour');
  }

  protected selectHour(hour: string) {
    this.hour.set(hour);
    this.showPart('minute');
  }

  protected selectMinute(minute: string) {
    this.minute.set(minute);
  }

  protected showPart(part: Part) {
    if (part === this.part()) {
      const calendar = this.calendar();
      const selected = this.selected();
      if (part === 'date' && calendar && selected) {
        calendar.activeDate = selected;
        calendar.currentView = this.monthOnly ? 'year' : 'month';
      }
      return;
    }
    if (this.part() === 'keypad') {
      this.minute.set(this.displayedMinute());
      this.exactDigits.set('');
    }

    this.part.set(part);
    if (part === 'hour') this.activeChoice.set(this.hour() || '00');
    if (part === 'minute') {
      this.activeChoice.set(this.minutes.includes(this.minute()) ? this.minute() : '00');
    }
    if (part === 'keypad') this.activeChoice.set('1');

    afterNextRender(
      () => {
        if (part !== this.part()) return;
        if (part === 'date') this.calendar()?.focusActiveCell();
        else {
          const buttons =
            this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.choice-grid button');
          Array.from(buttons)
            .find((button) => button.tabIndex === 0)
            ?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected moveChoice(event: KeyboardEvent) {
    const grid = event.currentTarget as HTMLElement;
    const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>('button'));
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;

    const columns = Number(getComputedStyle(grid).getPropertyValue('--choice-columns'));
    // Keep an empty keypad position in the geometry without including it in focus order.
    const positions = Array.from(grid.children);
    const current = positions.indexOf(buttons[index]);
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns,
      ArrowDown: columns,
    };
    let next: Element | undefined;
    if (event.key === 'Home') next = buttons[0];
    else if (event.key === 'End') next = buttons.at(-1);
    else if (event.key in offsets) {
      const offset = offsets[event.key];
      next = positions[current + offset];
      if (next && !(next instanceof HTMLButtonElement)) next = positions[current + offset * 2];
    } else return;

    event.preventDefault();
    if (next instanceof HTMLButtonElement) next.focus();
  }

  protected typeMinute(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const part = this.part();
    if (part !== 'minute' && part !== 'keypad') return;

    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      if (part === 'minute') this.showPart('keypad');
      this.enterDigit(event.key);
    } else if (event.key === 'Backspace' && part === 'keypad') {
      event.preventDefault();
      this.enterDigit('erase');
    }
  }

  protected digitAllowed(digit: string) {
    return digit === 'erase' || this.exactDigits().length === 1 || Number(digit) < 6;
  }

  protected enterDigit(digit: string) {
    if (digit === 'erase') this.exactDigits.update((previous) => previous.slice(0, -1));
    else if (this.digitAllowed(digit)) {
      this.exactDigits.update((previous) => (previous.length === 1 ? previous : '') + digit);
    }
  }

  protected readonly candidate = computed(() => {
    const date = this.selected();
    if (
      (this.hasDate && !date) ||
      (this.hasTime && (!this.hour() || !this.displayedMinute())) ||
      this.exactDigits().length === 1
    ) {
      return '';
    }
    let value = '';
    if (date) {
      value = `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}`;
      if (!this.monthOnly) value += '-' + two(date.getDate());
    }
    if (this.hasTime) {
      const clock = this.hour() + ':' + this.displayedMinute();
      const time = this.initialTime.startsWith(clock) ? this.initialTime : clock;
      value += (this.hasDate ? 'T' : '') + time;
    }
    return value;
  });

  protected readonly result = computed(() => {
    if (!this.candidate()) return null;
    // Use the field's native min, max and step rules for the final draft.
    const draft = this.field.cloneNode(false) as HTMLInputElement;
    draft.value = this.candidate();
    return draft.value && draft.validity.valid ? draft.value : null;
  });

  private clockPart(value = '') {
    return this.hasDate ? (value.split('T')[1] ?? '') : value;
  }
}
