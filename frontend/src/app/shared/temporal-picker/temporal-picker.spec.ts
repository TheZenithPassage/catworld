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
    const root: HTMLElement = fixture.nativeElement;
    const segment = (part: Part) =>
      root.querySelector<HTMLInputElement>('[data-part="' + part + '"]')!;
    const edit = (part: Part, digits: string) => {
      const input = segment(part);
      input.focus();
      input.value = digits;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    const open = async () => {
      root.querySelector('button')!.click();
      await vi.waitFor(() => expect(document.querySelector('app-temporal-dialog')).not.toBeNull());
      await fixture.whenStable();
      return document.querySelector<HTMLElement>('app-temporal-dialog')!;
    };
    return { host, fixture, segment, edit, open };
  }

  it('lets the operator use Tab after a complete part or continue typing the next one', async () => {
    const { host, segment, edit } = await setup('2028-01-19T13:40');
    edit('day', '29');
    expect(document.activeElement).toBe(segment('day'));
    edit('day', '290');
    expect(document.activeElement).toBe(segment('month'));
    expect(segment('month').value).toBe('0');
    edit('month', '02');
    expect(host.value).toBe('2028-02-29T13:40');
    segment('month').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(document.activeElement).toBe(segment('year'));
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
      const { host, segment } = await setup();
      const event = new Event('paste', { cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
      segment('day').dispatchEvent(event);
      expect(host.value).toBe('2026-12-29T18:00');
    },
  );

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
