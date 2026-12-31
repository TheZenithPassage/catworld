import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TemporalPicker } from './temporal-picker';
import { Part, TemporalType } from './temporal-segments';

@Component({
  imports: [TemporalPicker, MatFormField, MatLabel, FormsModule],
  template:
    '<mat-form-field><mat-label>Ingreso</mat-label><app-temporal-picker [type]="type" name="startAt" [(ngModel)]="value" [target]="target" [guidance]="guidance" /></mat-form-field>',
})
class BookingDate {
  readonly picker = viewChild.required(TemporalPicker);
  type: TemporalType = 'datetime-local';
  value = '';
  target = '2028-02-29T11:00';
  guidance: 'target' | 'navigate' = 'target';
}

describe('TemporalPicker', () => {
  async function setup(
    initial = '',
    guidance: 'target' | 'navigate' = 'target',
    type: TemporalType = 'datetime-local',
  ) {
    TestBed.configureTestingModule({
      imports: [BookingDate],
      providers: [provideNoopAnimations()],
    });
    const fixture = TestBed.createComponent(BookingDate);
    const host = fixture.componentInstance;
    host.value = initial;
    host.type = type;
    host.guidance = guidance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const segment = (part: Part) =>
      root.querySelector<HTMLInputElement>('[data-part="' + part + '"]')!;
    const edit = (part: Part, digits: string, inputType = 'insertText', data = digits.at(-1)) => {
      const input = segment(part);
      input.focus();
      input.value = digits;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
      fixture.detectChanges();
    };
    const paste = (part: Part, text: string) => {
      const event = new Event('paste', { cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
      segment(part).dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    const press = (part: Part, key: string, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key, shiftKey, cancelable: true });
      segment(part).dispatchEvent(event);
      return event.defaultPrevented;
    };
    const typeDigits = (digits: string, start?: Part) => {
      if (start) {
        segment(start).focus();
        segment(start).click();
      }
      for (const digit of digits) {
        const input = document.activeElement as HTMLInputElement;
        input.dispatchEvent(new KeyboardEvent('keydown', { key: digit, cancelable: true }));
        input.setRangeText(digit, input.selectionStart!, input.selectionEnd!, 'end');
        input.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'insertText', data: digit }),
        );
        fixture.detectChanges();
      }
    };
    const open = async () => {
      root.querySelector('button')!.click();
      await vi.waitFor(() => expect(document.querySelector('app-temporal-dialog')).not.toBeNull());
      await fixture.whenStable();
      return document.querySelector<HTMLElement>('app-temporal-dialog')!;
    };
    return { host, fixture, segment, edit, paste, press, typeDigits, open };
  }

  it.each([
    ['01', false],
    ['12', true],
  ])(
    'moves from a single-digit day to month %s, with or without a separator',
    async (month, separator) => {
      const { host, segment, edit } = await setup('2028-07-19T13:40');
      edit('day', '4');
      expect(segment('day').value).toBe('04');
      expect(document.activeElement).toBe(segment('month'));

      if (separator) {
        segment('month').dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
        expect(document.activeElement).toBe(segment('month'));
      }
      edit('month', month[0]);
      expect(document.activeElement).toBe(segment('month'));
      edit('month', month);
      expect(host.value).toBe('2028-' + month + '-04T13:40');
    },
  );

  it('lets the operator use Tab after a complete part or continue typing the next one', async () => {
    const { host, segment, edit, press } = await setup('2028-01-19T13:40');
    edit('month', '', 'deleteContentBackward');
    edit('day', '2');
    expect(segment('day').value).toBe('2');
    expect(document.activeElement).toBe(segment('day'));
    edit('day', '29');
    expect(document.activeElement).toBe(segment('day'));
    expect(press('day', 'Tab')).toBe(false);
    edit('day', '290');
    expect(document.activeElement).toBe(segment('month'));
    expect(segment('month').value).toBe('0');
    edit('month', '02');
    expect(host.value).toBe('2028-02-29T13:40');
    segment('month').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(document.activeElement).toBe(segment('year'));
  });

  it('lets the first forward Tab acknowledge an auto-advance and the next Tab move on', async () => {
    const { edit, press, segment } = await setup('2028-01-19T13:40');
    edit('day', '4');
    expect(document.activeElement).toBe(segment('month'));
    expect(press('month', 'Tab')).toBe(true);
    expect(press('month', 'Tab')).toBe(false);

    edit('day', '4');
    expect(press('month', 'Tab', true)).toBe(false);

    edit('day', '4');
    press('month', 'Delete');
    expect(press('month', 'Tab')).toBe(false);

    edit('day', '4');
    segment('month').click();
    expect(press('month', 'Tab')).toBe(false);
  });

  it.each(['30', '31'])('keeps %s together as a day in a fresh date', async (day) => {
    const { edit, segment, host } = await setup();
    edit('day', '3');
    edit('day', day);
    expect(segment('day').value).toBe(day);
    expect(segment('month').value).toBe('');
    expect(host.value).toBe('');
  });

  it.each(['2', '3', '4', '5', '6', '7', '8', '9'])(
    'keeps both digits when typing 3%s into a fresh date',
    async (digit) => {
      const { edit, segment, host } = await setup();
      edit('day', '3');
      edit('day', '3' + digit);
      expect(segment('day').value).toBe('03');
      expect(segment('month').value).toBe('0' + digit);
      expect(document.activeElement).toBe(segment('year'));
      expect(host.value).toBe('');

      edit('year', '2027');
      edit('hour', '18');
      edit('minute', '00');
      expect(host.value).toBe('2027-0' + digit + '-03T18:00');
    },
  );

  it('does not split an explicitly invalid date pasted into an empty control', async () => {
    const { host, paste, segment } = await setup();
    paste('day', '32/01/2027 18:00');
    expect(host.value).toBe('');
    expect(segment('day').value).toBe('');
    expect(segment('month').value).toBe('01');
    expect(host.picker().badInput).toBe(true);
  });

  it('keeps an existing time intact when an edited year overflows', async () => {
    const { host, segment, edit } = await setup('2026-12-28T18:30');
    edit('year', '2027');
    edit('year', '20279');
    expect(document.activeElement).toBe(segment('year'));
    expect(segment('hour').value).toBe('18');
    expect(host.picker().badInput).toBe(true);
    expect(host.value).toBe('');
    edit('year', '2027', 'deleteContentBackward');
    expect(host.value).toBe('2027-12-28T18:30');
  });

  it.each([
    ['day', '12', '124', 'month', '06'],
    ['month', '02', '023', 'year', '2026'],
    ['hour', '11', '114', 'minute', '10'],
  ] as const)(
    'does not carry an extra digit from %s over another answer',
    async (part, replacement, overflow, following, existing) => {
      const { host, segment, edit } = await setup('2026-06-10T10:10');
      edit(part, replacement);
      edit(part, overflow);
      expect(document.activeElement).toBe(segment(part));
      expect(segment(following).value).toBe(existing);
      expect(host.value).toBe('');
      expect(host.picker().badInput).toBe(true);
      edit(part, replacement, 'deleteContentBackward');
      expect(host.picker().badInput).toBe(false);
    },
  );

  it('accepts a complete replacement group after keeping the intermediate digits invalid', async () => {
    const { host, edit } = await setup('2026-06-10T10:10');
    for (const digits of ['1', '12', '120', '1204', '12042', '120420', '1204202', '12042027']) {
      edit('day', digits);
    }
    expect(host.value).toBe('2027-04-12T10:10');
    for (const digits of ['1', '18', '183', '1830']) edit('hour', digits);
    expect(host.value).toBe('2027-04-12T18:30');
  });

  it.each([
    ['40120271100', '2027-01-04T11:00'],
    ['732029705', '2029-03-07T07:05'],
    ['3220270805', '2027-02-03T08:05'],
    ['290220281630', '2028-02-29T16:30'],
  ])('replaces a populated date and time when typing %s continuously', async (digits, expected) => {
    const { host, segment, typeDigits } = await setup('2026-06-10T10:10');
    typeDigits(digits, 'day');
    expect(host.value).toBe(expected);
    expect(segment('month').value).toBe(expected.slice(5, 7));
    expect(segment('year').value).toBe(expected.slice(0, 4));
    expect(segment('minute').value).toBe(expected.slice(-2));
    expect(host.picker().field.validity.valid).toBe(true);
  });

  it('edits the month as soon as the day advances focus', async () => {
    const { host, segment, typeDigits, press } = await setup('2026-06-10T10:10');
    typeDigits('4', 'day');
    expect(segment('day').value).toBe('04');
    expect(document.activeElement).toBe(segment('month'));
    expect(host.value).toBe('2026-06-04T10:10');

    typeDigits('3');
    expect(segment('month').value).toBe('03');
    expect(document.activeElement).toBe(segment('year'));
    expect(host.value).toBe('2026-03-04T10:10');
    typeDigits('2027');
    expect(document.activeElement).toBe(segment('year'));
    expect(press('year', 'Tab')).toBe(false);
    expect(host.value).toBe('2027-03-04T10:10');
  });

  it('keeps the existing month through an isolated failed day edit', async () => {
    const { host, segment, typeDigits } = await setup('2026-06-10T10:10');
    typeDigits('32', 'day');
    expect(document.activeElement).toBe(segment('day'));
    expect(segment('month').value).toBe('06');
    segment('day').blur();
    expect(host.picker().field.validity.valid).toBe(false);
    expect(segment('day').getAttribute('aria-invalid')).toBe('true');
    typeDigits('12', 'day');
    expect(host.value).toBe('2026-06-12T10:10');
  });

  it('shows an ambiguous month prefix and accepts correction to that month after blur', async () => {
    const { host, segment, typeDigits } = await setup('2026-06-10T10:10');
    typeDigits('40', 'day');
    expect(document.activeElement).toBe(segment('month'));
    expect(segment('month').value).toBe('0');
    segment('month').blur();
    expect(host.picker().field.validity.valid).toBe(false);
    typeDigits('41', 'day');
    expect(document.activeElement).toBe(segment('month'));
    expect(segment('month').value).toBe('1');
    typeDigits('3');
    segment('month').blur();
    expect(segment('month').getAttribute('aria-invalid')).toBe('true');
    expect(host.picker().field.validity.valid).toBe(false);
    typeDigits('8', 'month');
    expect(host.value).toBe('2026-08-04T10:10');
  });

  it.each([
    ['date', '2026-06-10', 'day', '5072031', '2031-07-05'],
    ['month', '2026-06', 'month', '32031', '2031-03'],
    ['time', '13:47', 'hour', '745', '07:45'],
  ] as const)(
    'supports continuous replacement in a populated %s control',
    async (type, initial, part, digits, expected) => {
      const { host, typeDigits } = await setup(initial, 'target', type);
      typeDigits(digits, part);
      expect(host.value).toBe(expected);
      expect(host.picker().field.validity.valid).toBe(true);
    },
  );

  it('keeps a populated time intact after an extra year digit in a combined edit', async () => {
    const { host, segment, typeDigits } = await setup('2026-06-10T10:10');
    typeDigits('40120279', 'day');
    expect(document.activeElement).toBe(segment('year'));
    expect(segment('year').value).toBe('2027');
    expect(segment('hour').value).toBe('10');
    expect(segment('minute').value).toBe('10');
    expect(host.picker().field.validity.valid).toBe(false);
    segment('year').blur();
    typeDigits('2028', 'year');
    expect(host.value).toBe('2028-01-04T10:10');
  });

  it('does not drop the invalid digits from a continuously typed clock', async () => {
    const { host, segment, typeDigits } = await setup('13:47', 'target', 'time');
    typeDigits('2460', 'hour');
    expect(segment('minute').value).toBe('47');
    expect(host.picker().field.validity.valid).toBe(false);
    expect(host.value).toBe('');
    typeDigits('1842', 'hour');
    expect(host.value).toBe('18:42');
  });

  it('allows continuous date and time entry into an unanswered time', async () => {
    const { host, segment, edit } = await setup();
    edit('day', '28');
    edit('month', '12');
    edit('year', '2026');
    edit('year', '20261');
    expect(document.activeElement).toBe(segment('hour'));
    edit('hour', '18');
    edit('minute', '30');
    expect(host.value).toBe('2026-12-28T18:30');
  });

  it('respects an explicit separator after a failed day and keeps the remaining date editable', async () => {
    const { host, edit, press, segment } = await setup();
    edit('day', '3');
    edit('day', '35');
    press('year', '/');
    expect(document.activeElement).toBe(segment('month'));
    edit('month', '11');
    press('month', '/');
    edit('year', '2027');
    edit('hour', '14');
    edit('minute', '02');
    expect(host.picker().badInput).toBe(true);
    expect(host.value).toBe('');
    edit('day', '25');
    expect(host.value).toBe('2027-11-25T14:02');
  });

  it('accepts a complete insertion without clipping it to the first segment', async () => {
    const { edit, host, segment } = await setup();
    expect(segment('day').hasAttribute('maxlength')).toBe(false);
    edit('day', '31/12/2027 08:15', 'insertReplacementText');
    expect(host.value).toBe('2027-12-31T08:15');
  });

  it('replaces a populated date in one edit, preserving the independent time', async () => {
    const { edit, host } = await setup('2024-02-29T08:15');
    edit('day', '03/03/2024', 'insertText', '03/03/2024');
    expect(host.value).toBe('2024-03-03T08:15');
    edit('day', '09:00', 'insertText', '09:00');
    expect(host.value).toBe('');
    edit('hour', '09:00', 'insertText', '09:00');
    expect(host.value).toBe('');
    edit('day', '03');
    expect(host.value).toBe('2024-03-03T09:00');
  });

  it.each([
    ['day', '32', '12', '2026-06-12T11:00'],
    ['month', '13', '05', '2026-05-10T11:00'],
    ['year', '0000', '2027', '2027-06-10T11:00'],
    ['hour', '24', '18', '2026-06-10T18:00'],
    ['minute', '60', '30', '2026-06-10T11:30'],
  ] as const)(
    'blocks submission after an impossible single insertion into a populated %s',
    async (part, invalid, correction, expected) => {
      const { edit, segment, host } = await setup('2026-06-10T11:00');
      edit(part, invalid, 'insertText', invalid);
      segment(part).blur();
      expect(host.value).toBe('');
      expect(segment(part).getAttribute('aria-invalid')).toBe('true');
      expect(host.picker().field.validity.valid).toBe(false);
      edit(part, correction, 'insertText', correction);
      expect(host.value).toBe(expected);
      expect(segment(part).getAttribute('aria-invalid')).toBe('false');
      expect(host.picker().field.validity.valid).toBe(true);
    },
  );

  it.each([
    ['date', '2024-12-01', 'year', '20245'],
    ['month', '2024-12', 'year', '20245'],
    ['time', '13:47', 'minute', '478'],
    ['datetime-local', '2024-12-01T13:47', 'minute', '478'],
  ] as const)(
    'does not silently submit a shorter %s on terminal overflow',
    async (type, initial, part, digits) => {
      const { edit, host, segment } = await setup(initial, 'target', type);
      edit(part, digits);
      segment(part).blur();
      expect(segment(part).value).toBe(digits);
      expect(host.picker().badInput).toBe(true);
      expect(host.picker().field.validity.valid).toBe(false);
      expect(host.value).toBe('');
      edit(part, digits.slice(0, -1), 'deleteContentBackward');
      expect(host.value).toBe(initial);
      expect(host.picker().field.validity.valid).toBe(true);
    },
  );

  it('does not turn a longer ambiguous date into a valid earlier year', async () => {
    const { edit, host } = await setup('', 'target', 'date');
    edit('day', '3');
    edit('day', '32');
    for (const digits of ['1', '12', '120', '1202', '12027']) edit('year', digits);
    expect(host.value).toBe('');
    expect(host.picker().badInput).toBe(true);
    edit('year', '2027');
    expect(host.value).toBe('2027-02-03');
  });

  it('keeps an invalid hour out of the minutes when entering the time', async () => {
    const { edit, host, segment } = await setup();
    edit('hour', '2');
    edit('hour', '26');
    segment('minute').focus();
    expect(segment('hour').value).toBe('2');
    expect(segment('minute').value).toBe('');
    expect(host.picker().badInput).toBe(true);
  });

  it('keeps an unsuccessful completion incomplete until it is corrected', async () => {
    const { host, edit, segment, fixture } = await setup('2028-01-19T13:40');
    edit('day', '3');
    edit('day', '32');
    expect(segment('day').value).toBe('3');
    segment('month').focus();
    fixture.detectChanges();
    expect(segment('day').value).toBe('3');
    expect(host.picker().badInput).toBe(true);

    edit('day', '31');
    expect(host.value).toBe('2028-01-31T13:40');
  });

  it('accepts a fresh digit after rejecting text in an empty day', async () => {
    const { edit, segment } = await setup();
    edit('day', 'a');
    expect(segment('day').value).toBe('');
    edit('day', '4');
    expect(segment('day').value).toBe('04');
    expect(document.activeElement).toBe(segment('month'));
  });

  it('keeps the previous draft available but not submittable after mixed text', async () => {
    const { host, edit, segment } = await setup('2028-01-19T13:40');
    edit('day', '2a7', 'insertReplacementText');
    expect(segment('day').value).toBe('19');
    expect(host.value).toBe('');

    edit('day', '27');
    expect(host.value).toBe('2028-01-27T13:40');
  });

  it('keeps a mistyped part incomplete through more typing until it is corrected', async () => {
    const { host, edit, fixture, segment } = await setup('2028-01-19T13:40');
    edit('day', '2');
    edit('day', '2a');
    edit('day', '27');
    segment('month').focus();
    fixture.detectChanges();
    expect(segment('day').value).toBe('2');
    expect(host.picker().badInput).toBe(true);

    edit('day', '', 'deleteContentBackward');
    edit('day', '27');
    expect(host.value).toBe('2028-01-27T13:40');
  });

  it('waits for composition to finish before validating and accepting digits', async () => {
    const { host, fixture, segment } = await setup('2028-01-19T13:40');
    const day = segment('day');
    day.focus();
    day.value = '2a7';
    day.dispatchEvent(new InputEvent('input', { isComposing: true, data: '2a7' }));
    expect(day.value).toBe('2a7');
    expect(host.value).toBe('2028-01-19T13:40');
    day.dispatchEvent(new CompositionEvent('compositionend', { data: '2a7' }));
    expect(day.value).toBe('19');
    expect(host.value).toBe('');

    day.value = '27';
    day.dispatchEvent(new CompositionEvent('compositionend', { data: '27' }));
    fixture.detectChanges();
    expect(host.value).toBe('2028-01-27T13:40');
  });

  it('advances from an unambiguous hour and leaves focus in place on deletion', async () => {
    const { host, edit, segment } = await setup('2028-01-19T03:40');
    edit('hour', '7');
    expect(segment('hour').value).toBe('07');
    expect(document.activeElement).toBe(segment('minute'));
    edit('minute', '59');
    expect(host.value).toBe('2028-01-19T07:59');

    edit('hour', '7', 'deleteContentForward');
    expect(segment('hour').value).toBe('7');
    expect(document.activeElement).toBe(segment('hour'));
    edit('hour', '24', 'insertFromPaste');
    expect(segment('hour').value).toBe('7');
    expect(document.activeElement).toBe(segment('hour'));
  });

  it('lets a final single-digit minute be confirmed without masking an impossible minute', async () => {
    const { host, edit, segment, fixture } = await setup('2028-01-19T13:40');
    edit('minute', '6');
    expect(segment('minute').value).toBe('6');
    edit('minute', '60');
    segment('hour').focus();
    fixture.detectChanges();
    expect(segment('minute').value).toBe('6');
    expect(host.picker().badInput).toBe(true);

    edit('minute', '', 'deleteContentBackward');
    edit('minute', '6');
    segment('hour').focus();
    fixture.detectChanges();
    expect(host.value).toBe('2028-01-19T13:06');
  });

  it('retains an impossible date for correction instead of rolling it over or clearing the draft', async () => {
    const { host, edit, segment } = await setup('2028-02-29T18:37');
    edit('year', '2027');
    expect(host.value).toBe('');
    expect(host.picker().badInput).toBe(true);
    expect(segment('day').value).toBe('29');
    edit('day', '28');
    expect(host.value).toBe('2027-02-28T18:37');
    expect(host.picker().field.validity.valid).toBe(true);
  });

  it.each(['291220261800', '29/12/2026 18:00', '2026-12-29T18:00'])(
    'accepts a pasted value %s',
    async (text) => {
      const { host, paste } = await setup();
      paste('day', text);
      expect(host.value).toBe('2026-12-29T18:00');
    },
  );

  it.each([
    ['40/12/2026 18:00', 'day', '04', '2026-12-04T18:00'],
    ['2026-13-29T18:00', 'month', '03', '2026-03-29T18:00'],
    ['29/12/2026 24:00', 'hour', '14', '2026-12-29T14:00'],
    ['18:60', 'minute', '06', '2028-01-19T18:06'],
  ] as const)(
    'requires correction of the invalid part of %s before publishing a value',
    async (text, part, corrected, expected) => {
      const { host, paste, segment, edit } = await setup('2028-01-19T13:40');
      paste('day', text);
      expect(host.value).toBe('');
      expect(segment(part).value).toBe('');
      expect(host.picker().field.validity.valid).toBe(false);
      edit(part, corrected);
      expect(host.value).toBe(expected);
    },
  );

  it('keeps the selected segment available to replace after a rejected paste', async () => {
    const { host, paste, segment, edit } = await setup('2028-01-19T13:40');
    const day = segment('day');
    day.focus();
    day.setSelectionRange(0, 2);
    expect(paste('day', '40').defaultPrevented).toBe(true);
    expect(day.selectionStart).toBe(0);
    expect(day.selectionEnd).toBe(2);
    expect(host.value).toBe('');
    expect(host.picker().badInput).toBe(true);
    expect(paste('day', '29').defaultPrevented).toBe(false);
    edit('day', '29', 'insertFromPaste');
    expect(host.value).toBe('2028-01-29T13:40');
  });

  it('distinguishes a rejected paste from deliberately clearing an optional date', async () => {
    const { host, paste, press, segment, edit } = await setup('', 'target', 'date');
    paste('day', '00/00/0000');
    expect(host.picker().badInput).toBe(true);
    expect(host.picker().captureIncompleteDraft()).toBeDefined();
    press('day', 'Backspace');
    expect(host.picker().badInput).toBe(false);
    expect(host.picker().empty).toBe(true);
    paste('day', '01/12/2024');
    paste('day', '01/12/20245');
    expect(host.value).toBe('');
    expect(host.picker().badInput).toBe(true);
    edit('month', '02');
    expect(host.value).toBe('');
    expect(segment('day').value).toBe('01');
    paste('day', '03/04/2025');
    expect(host.value).toBe('2025-04-03');
  });

  it('points to a practice day and time without entering them and applies only the final draft', async () => {
    const { open, host, fixture } = await setup();
    const picker = await open();
    const suggested = () =>
      picker.querySelector<HTMLButtonElement>('.choice-grid .temporal-target')!;
    const apply = picker.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!;
    const date = picker.querySelector<HTMLButtonElement>('button.temporal-date-target')!;
    expect(date.textContent?.trim()).toBe('29');
    expect(picker.querySelector('.mat-calendar-body-selected')).toBeNull();
    date.click();
    await fixture.whenStable();
    expect(picker.querySelectorAll('.choice-grid button')).toHaveLength(24);
    expect(suggested().textContent?.trim()).toBe('11');
    suggested().click();
    await fixture.whenStable();
    expect(apply.disabled).toBe(true);
    expect(suggested().textContent?.trim()).toBe('00');
    suggested().click();
    await fixture.whenStable();
    expect(host.value).toBe('');
    apply.click();
    await fixture.whenStable();
    expect(host.value).toBe('2028-02-29T11:00');
  });

  it('leaves navigation to the operator and keeps the original minutes when the month changes', async () => {
    const { open, host, fixture } = await setup('2027-12-29T11:37', 'navigate');
    const picker = await open();
    expect(picker.querySelector('.temporal-date-target')).toBeNull();
    const next = picker.querySelector<HTMLButtonElement>('.calendar-arrow:last-child')!;
    expect(next.classList.contains('temporal-target')).toBe(true);
    next.click();
    await fixture.whenStable();
    const day = Array.from(
      picker.querySelectorAll<HTMLButtonElement>('mat-calendar td button'),
    ).find((b) => b.textContent?.trim() === '29')!;
    day.click();
    await fixture.whenStable();
    picker.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
    await fixture.whenStable();
    expect(host.value).toBe('2028-01-29T11:37');
  });

  it('can open the picker in the middle of typing and cancel without discarding the partial edit', async () => {
    const { open, host, fixture, edit, segment } = await setup('2028-02-29T17:37');
    edit('minute', '');
    const picker = await open();
    expect(picker.querySelector('.mat-calendar-body-selected')?.textContent?.trim()).toBe('29');
    picker.querySelector<HTMLButtonElement>('.temporal-summary button:last-child')!.click();
    await fixture.whenStable();
    picker.querySelector<HTMLButtonElement>('.choice-grid button')!.click();
    picker.querySelector<HTMLButtonElement>('mat-dialog-actions button:first-child')!.click();
    await fixture.whenStable();
    expect(segment('hour').value).toBe('17');
    expect(segment('minute').value).toBe('');
    expect(host.value).toBe('');
  });
});
