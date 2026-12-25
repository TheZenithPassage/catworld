import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TemporalPicker } from './temporal-picker';
import { Part } from './temporal-segments';

@Component({
  imports: [TemporalPicker, MatFormField, MatLabel, FormsModule],
  template:
    '<mat-form-field><mat-label>Ingreso</mat-label><app-temporal-picker type="datetime-local" name="startAt" [(ngModel)]="value" [target]="target" [guidance]="guidance" /></mat-form-field>',
})
class BookingDate {
  readonly picker = viewChild.required(TemporalPicker);
  value = '';
  target = '2028-02-29T11:00';
  guidance: 'target' | 'navigate' = 'target';
}

describe('TemporalPicker', () => {
  async function setup(initial = '', guidance: 'target' | 'navigate' = 'target') {
    TestBed.configureTestingModule({
      imports: [BookingDate],
      providers: [provideNoopAnimations()],
    });
    const fixture = TestBed.createComponent(BookingDate);
    const host = fixture.componentInstance;
    host.value = initial;
    host.guidance = guidance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const segment = (part: Part) =>
      root.querySelector<HTMLInputElement>('[data-part="' + part + '"]')!;
    const edit = (part: Part, digits: string, inputType = 'insertText') => {
      const input = segment(part);
      input.focus();
      input.value = digits;
      input.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType, data: digits.at(-1) }),
      );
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
    const open = async () => {
      root.querySelector('button')!.click();
      await vi.waitFor(() => expect(document.querySelector('app-temporal-dialog')).not.toBeNull());
      await fixture.whenStable();
      return document.querySelector<HTMLElement>('app-temporal-dialog')!;
    };
    return { host, fixture, segment, edit, paste, press, open };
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

  it('rejects mixed text without changing the prior value', async () => {
    const { host, edit, segment } = await setup('2028-01-19T13:40');
    edit('day', '2a7', 'insertReplacementText');
    expect(segment('day').value).toBe('19');
    expect(host.value).toBe('2028-01-19T13:40');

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
    expect(host.value).toBe('2028-01-19T13:40');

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

  it.each(['40/12/2026 18:00', '2026-13-29T18:00', '29/12/2026 24:00', '18:60'])(
    'rejects impossible segments in a pasted value %s',
    async (text) => {
      const { host, paste, segment } = await setup('2028-01-19T13:40');
      paste('day', text);
      expect(host.value).toBe('2028-01-19T13:40');
      expect(segment('day').value).toBe('19');
      expect(segment('month').value).toBe('01');
      expect(segment('hour').value).toBe('13');
      expect(segment('minute').value).toBe('40');
    },
  );

  it('keeps the selected segment available to replace after a rejected paste', async () => {
    const { host, paste, segment } = await setup('2028-01-19T13:40');
    const day = segment('day');
    day.focus();
    day.setSelectionRange(0, 2);
    expect(paste('day', '40').defaultPrevented).toBe(true);
    expect(day.selectionStart).toBe(0);
    expect(day.selectionEnd).toBe(2);
    expect(host.value).toBe('2028-01-19T13:40');
    expect(paste('day', '29').defaultPrevented).toBe(false);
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
