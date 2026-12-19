import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  DateAdapter,
  MAT_DATE_LOCALE,
  NativeDateAdapter,
  provideNativeDateAdapter,
} from '@angular/material/core';
import { MatCalendar, MatDatepickerIntl } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../core/time/business-time.service';

const copy = {
  es: { hour: 'Hora', minute: 'Minutos', apply: 'Listo', cancel: 'Cancelar' },
  en: { hour: 'Hour', minute: 'Minutes', apply: 'Done', cancel: 'Cancel' },
};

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

// The calendar represents wall dates. Never round-trip them through the device's UTC offset.
function day(value: string) {
  const [year, month, date = 1] = value.split('T')[0].split('-').map(Number);
  if (!year || !month) return null;
  const result = new Date(0);
  result.setFullYear(year, month - 1, date);
  result.setHours(0, 0, 0, 0);
  return result;
}

@Injectable()
class FacilityCalendar extends NativeDateAdapter {
  private readonly time = inject(BusinessTimeService);
  override today() {
    return day(this.time.currentLocalDateTime())!;
  }
  override getFirstDayOfWeek() {
    return 1;
  }
}

const two = (n: number) => String(n).padStart(2, '0');

@Component({
  selector: 'app-temporal-dialog',
  host: { '(keydown.escape)': 'cancel($event)' },
  imports: [FormsModule, MatDialogModule, MatCalendar, MatButton, MatFormField, MatLabel, MatInput],
  providers: [
    provideNativeDateAdapter(),
    { provide: DateAdapter, useClass: FacilityCalendar },
    { provide: MAT_DATE_LOCALE, useFactory: () => inject(I18nService).formattingLocale() },
    { provide: MatDatepickerIntl, useFactory: calendarLabels },
  ],
  templateUrl: './temporal-dialog.html',
  styleUrl: './temporal-dialog.scss',
})
export class TemporalDialog {
  private readonly ref = inject(MatDialogRef<TemporalDialog>);
  protected readonly data = inject<{ field: HTMLInputElement; label: string }>(MAT_DIALOG_DATA);
  protected readonly text = copy[inject(I18nService).language()];
  private readonly field = this.data.field;
  private readonly type = this.field.getAttribute('type');
  protected readonly monthOnly = this.type === 'month';
  protected readonly hasDate = this.type !== 'time';
  protected readonly hasTime = this.type === 'time' || this.type === 'datetime-local';
  protected readonly min = day(this.field.min);
  protected readonly max = day(this.field.max);
  protected readonly selected = signal(day(this.field.value));
  private readonly initialTime = this.field.value.split('T').at(-1) ?? '';
  protected readonly hours = Array.from({ length: 24 }, (_, n) => two(n));
  protected readonly minutes = Array.from({ length: 60 }, (_, n) => two(n));
  protected readonly hour = signal(this.initialTime.slice(0, 2));
  protected readonly minute = signal(this.initialTime.slice(3, 5) || '00');

  protected cancel(event: Event) {
    // A calendar navigation tooltip may be the CDK's frontmost overlay.
    // Close just this editor even when the pointer is over one of its arrows.
    event.stopPropagation();
    this.ref.close();
  }

  protected readonly result = computed(() => {
    const date = this.selected();
    if ((this.hasDate && !date) || (this.hasTime && !this.hour())) return null;
    let value = '';
    if (date) {
      value = `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}`;
      if (!this.monthOnly) value += '-' + two(date.getDate());
    }
    if (this.hasTime) value += (this.hasDate ? 'T' : '') + this.hour() + ':' + this.minute();
    // Validate the draft with the same min, max and step as the original input.
    const draft = this.field.cloneNode(false) as HTMLInputElement;
    draft.value = value;
    return draft.value && draft.validity.valid ? draft.value : null;
  });
}
