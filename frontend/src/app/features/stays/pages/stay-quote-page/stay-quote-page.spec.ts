import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { OwnerCreatePage } from '../../../owners/pages/owner-create-page/owner-create-page';
import { StayQuotePricing } from '../../components/stay-quote-pricing/stay-quote-pricing';
import { StayCreatePage } from '../stay-create-page/stay-create-page';
import { StayQuotePage } from './stay-quote-page';

describe('StayQuotePage', () => {
  let fixture: ComponentFixture<StayQuotePage>;
  let http: HttpTestingController;

  const response = {
    version: 'v1',
    numberOfNights: 3,
    rateOptions: [{ effectiveFrom: '2026-01-01', nights: 3, nightlyRate: '53000' }],
    rateTie: false,
    selectedRateEffectiveFrom: '2026-01-01',
    nightlyAmount: '53000',
    accommodationAmount: '159000',
    transferRate: '5000',
    transferAmount: '0',
    transferRateUnavailable: false,
    litterMode: 'OMITTED',
    litterAmount: '0',
    litterEstimate: null,
    adjustmentAmount: '0',
    adjustmentReason: null,
    subtotal: '159000',
    total: '159000',
    rounding: null,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StayQuotePage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({ startAt: '2026-12-15', endAt: '2026-12-18' }),
            },
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    TestBed.inject(I18nService).language.set('es');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StayQuotePage);
    fixture.detectChanges();
    const first = request();
    expect(first.request.body).toMatchObject({
      startAt: '2026-12-15T10:00',
      endAt: '2026-12-18T10:00',
      catCount: 1,
    });
    first.flush(response);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('lets the operator select the exact adjusted quote when automatic copying fails', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockRejectedValueOnce(new Error('Clipboard denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      click('quote-custom-total');
      change('quote-manual-total', '158000');
      request().flush({ ...discounted(), adjustmentReason: null });
      fixture.detectChanges();
      change('quote-adjustment-reason', 'discount');
      request().flush(discounted());
      fixture.detectChanges();

      const copyButton = element<HTMLButtonElement>('quote-copy');
      copyButton.focus();
      click('quote-copy');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(copyButton);
      expect(element('quote-copy-text')).toBeNull();
      expect(element('quote-copy-recovery')).not.toBeNull();
      click('quote-copy-recovery');
      await fixture.whenStable();

      const text = element<HTMLTextAreaElement>('quote-copy-text');
      expect(text).not.toBeNull();
      expect(text.readOnly).toBe(true);
      expect(text.labels?.[0].textContent).toBe('Texto de la cotización');
      expect(text.value).toBe(
        [
          'Fecha de ingreso: 15/12/2026',
          'Fecha de salida: 18/12/2026',
          'Cantidad de gatos: 1',
          'Precio final: $\u00a0158.000',
        ].join('\n'),
      );
      expect(writeText).toHaveBeenCalledExactlyOnceWith(text.value);
      expect(document.activeElement).toBe(text);
      expect([text.selectionStart, text.selectionEnd]).toEqual([0, text.value.length]);
      expect(writeText).toHaveBeenCalledOnce();

      const manual = element<HTMLInputElement>('quote-manual-total');
      manual.focus();
      manual.value = '157000';
      manual.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(element('quote-copy-text')).toBeNull();

      click('quote-copy');
      const recalculating = request();
      expect(element('quote-copy-text')).toBeNull();
      recalculating.flush({ ...discounted(), adjustmentAmount: '-2000', total: '157000' });
      fixture.detectChanges();
      expect(element('quote-copy-text')).toBeNull();

      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      TestBed.inject(I18nService).language.set('en');
      fixture.detectChanges();
      request().flush({
        ...discounted(),
        adjustmentReason: 'Discount',
        adjustmentAmount: '-2000',
        total: '157000',
      });
      fixture.detectChanges();
      click('quote-copy');
      expect(element('quote-copy-recovery').textContent?.trim()).toBe('Copy failed. View text');
      click('quote-copy-recovery');
      await fixture.whenStable();
      const englishText = element<HTMLTextAreaElement>('quote-copy-text');
      expect(englishText.labels?.[0].textContent).toBe('Quote text');
      expect(englishText.value).toBe(
        [
          'Arrival date: 15/12/2026',
          'Departure date: 18/12/2026',
          'Number of cats: 1',
          'Final price: $157,000',
        ].join('\n'),
      );

      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      writeText.mockResolvedValueOnce(undefined);
      click('quote-copy');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(element('quote-copy-text')).toBeNull();
      expect(element('quote-copy-recovery')).toBeNull();
      expect(writeText).toHaveBeenLastCalledWith(englishText.value);
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('copies only the current dates, cat count and adjusted total after recalculation', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const copyButton = element<HTMLButtonElement>('quote-copy');
      const host = fixture.nativeElement as HTMLElement;
      inputCatCount('');
      copyButton.click();
      fixture.detectChanges();
      expect(element('quote-cat-count').getAttribute('aria-invalid')).toBe('true');
      expect(writeText).not.toHaveBeenCalled();

      inputCatCount('2');
      expect(copyButton.textContent.trim()).toBe('Actualizar cotización');
      http.expectNone('/api/stays/quote-preview');
      copyButton.click();
      fixture.detectChanges();
      const recalculating = request();
      expect(recalculating.request.body.catCount).toBe(2);
      expect(host.querySelector('.quote-copy-status')?.textContent).toContain(
        'Calculando la cotización',
      );
      copyButton.click();
      expect(writeText).not.toHaveBeenCalled();
      recalculating.flush(response);
      fixture.detectChanges();

      click('quote-custom-total');
      change('quote-manual-total', '158000');
      request().flush({ ...discounted(), adjustmentReason: null });
      fixture.detectChanges();
      change('quote-adjustment-reason', 'discount');
      request().flush(discounted());
      fixture.detectChanges();

      const manual = element<HTMLInputElement>('quote-manual-total');
      manual.value = '157000';
      manual.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(copyButton.textContent.trim()).toBe('Actualizar cotización');
      const reservedTotal = host.querySelector('.quote-total');
      expect(reservedTotal).not.toBeNull();
      expect(reservedTotal?.hasAttribute('data-practice-amount')).toBe(false);
      expect(
        reservedTotal?.querySelector('.quote-total-placeholder .quote-note')?.textContent,
      ).toBe('Pendiente');
      expect(reservedTotal?.querySelector('.quote-total-value')).toBeNull();
      http.expectNone('/api/stays/quote-preview');
      copyButton.click();
      fixture.detectChanges();
      const priceChange = request();
      expect(priceChange.request.body.adjustmentAmount).toBe('-2000');
      expect(host.querySelector('.quote-copy-status')?.textContent).toContain(
        'Calculando la cotización',
      );
      copyButton.click();
      priceChange.flush({ ...discounted(), adjustmentAmount: '-2000', total: '157000' });
      fixture.detectChanges();
      expect(writeText).not.toHaveBeenCalled();
      expect(host.querySelector('.quote-copy-status')?.textContent).toContain(
        'Precio actualizado. Volvé a pulsar Copiar.',
      );

      expect(copyButton.disabled).toBe(false);
      copyButton.click();
      await fixture.whenStable();
      const visiblePrice = host.querySelector('.quote-total-value strong')?.textContent.trim();
      expect(visiblePrice).toContain('157.000');
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        [
          'Fecha de ingreso: 15/12/2026',
          'Fecha de salida: 18/12/2026',
          'Cantidad de gatos: 2',
          `Precio final: ${visiblePrice}`,
        ].join('\n'),
      );
      expect(host.querySelector('.quote-copy-status')?.textContent).toContain('Cotización copiada');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('restarts a pending quote on return and keeps an earlier clipboard write tied to its quote', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let completeWrite!: () => void;
    const writeText = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (completeWrite = resolve)))
      .mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    try {
      const flow = vi.spyOn(TestBed.inject(CreationFlowService), 'startStayFromQuote');
      const navigation = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const copyButton = element<HTMLButtonElement>('quote-copy');
      const host = fixture.nativeElement as HTMLElement;
      const status = host.querySelector('.quote-copy-status')!;
      click('quote-custom-total');
      change('quote-manual-total', '158000');
      request().flush({ ...discounted(), adjustmentReason: null });
      fixture.detectChanges();
      change('quote-adjustment-reason', 'discount');
      request().flush(discounted());
      fixture.detectChanges();

      copyButton.focus();
      click('quote-copy');
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('Cantidad de gatos: 1\nPrecio final: $\u00a0158.000'),
      );
      expect(status.textContent).toContain('Copiando cotización…');
      expect(document.activeElement).toBe(copyButton);

      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      http.expectNone('/api/stays/quote-preview');

      inputCatCount('2');
      change('quote-cat-count', '2');
      const earlier = request();
      expect(earlier.request.body).toMatchObject({ catCount: 2, adjustmentAmount: '-1000' });
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(earlier.cancelled).toBe(true);
      const current = request();
      expect(current.request.body).toEqual(earlier.request.body);
      click('quote-book');
      expect(flow).not.toHaveBeenCalled();

      const refreshed = {
        ...discounted(),
        version: 'v2',
        accommodationAmount: '240000',
        subtotal: '240000',
        total: '239000',
      };
      current.flush(refreshed);
      fixture.detectChanges();
      expect(copyButton.getAttribute('aria-disabled')).toBe('true');
      click('quote-copy');
      expect(writeText).toHaveBeenCalledTimes(1);

      completeWrite();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(status.textContent).toBe('');
      expect(copyButton.disabled).toBe(false);
      expect(copyButton.getAttribute('aria-disabled')).toBeNull();
      click('quote-copy');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(writeText).toHaveBeenLastCalledWith(
        [
          'Fecha de ingreso: 15/12/2026',
          'Fecha de salida: 18/12/2026',
          'Cantidad de gatos: 2',
          'Precio final: $\u00a0239.000',
        ].join('\n'),
      );
      expect(status.textContent).toContain('Cotización copiada');

      click('quote-book');
      expect(flow).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ request: current.request.body, preview: refreshed }),
        false,
      );
      expect(navigation).toHaveBeenCalledOnce();
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it.each([
    {
      field: 'nightly',
      price: '60000',
      total: '180000',
      stored: { specialNightlyAmount: '60000' },
    },
    { field: 'litterAmount', price: '20000', total: '179000', stored: { litterAmount: '20000' } },
  ])(
    'updates $field before sharing or carrying its new amount',
    async ({ field, price, total, stored }) => {
      const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      try {
        const startBooking = vi.spyOn(TestBed.inject(CreationFlowService), 'startStayFromQuote');
        vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        const host = fixture.nativeElement as HTMLElement;
        const copyButton = element<HTMLButtonElement>('quote-copy');
        const bookButton = element<HTMLButtonElement>('quote-book');
        if (field === 'nightly') {
          host.querySelector<HTMLButtonElement>('[data-quote-field="special"]')!.click();
          fixture.detectChanges();
        } else {
          change('quote-litter-mode', 'AMOUNT');
          request().flush(response);
          fixture.detectChanges();
        }

        const input = host.querySelector<HTMLInputElement>(`[data-quote-field="${field}"]`)!;
        input.value = field === 'nightly' ? '50000' : '10000';
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        const initialTotal = field === 'nightly' ? '150000' : '169000';
        request().flush({ ...response, subtotal: initialTotal, total: initialTotal });
        fixture.detectChanges();
        expect(host.querySelector('.quote-total-value')).not.toBeNull();

        input.value = price;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(host.querySelector('.quote-total-value')).toBeNull();
        expect(copyButton.textContent.trim()).toBe('Actualizar cotización');
        http.expectNone('/api/stays/quote-preview');

        // Simulate native blur and a fast response in the middle of one pointer gesture.
        const action = field === 'nightly' ? copyButton : bookButton;
        action.dispatchEvent(new Event('pointerdown'));
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
        const pending = request();
        expect(pending.request.body).toMatchObject(stored);
        pending.flush({ ...response, subtotal: total, total });
        fixture.detectChanges();
        const status = host.querySelector(
          field === 'nightly' ? '.quote-copy-status' : '#quote-book-note [role="status"]',
        );
        const actionName = field === 'nightly' ? 'Copiar' : 'Continuar';
        expect(status?.textContent).toContain(`Precio actualizado. Volvé a pulsar ${actionName}.`);
        action.dispatchEvent(new MouseEvent('click', { detail: 1 }));
        expect(writeText).not.toHaveBeenCalled();
        expect(startBooking).not.toHaveBeenCalled();

        copyButton.click();
        await fixture.whenStable();
        const visiblePrice = host.querySelector('.quote-total-value strong')?.textContent.trim();
        expect(writeText).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining(`Precio final: ${visiblePrice}`),
        );
        bookButton.click();
        expect(startBooking).toHaveBeenCalledWith(
          expect.objectContaining({
            request: expect.objectContaining(stored),
            preview: expect.objectContaining({ total }),
          }),
          false,
        );
      } finally {
        if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
        else Reflect.deleteProperty(navigator, 'clipboard');
      }
    },
  );

  it.each(['quote-copy', 'quote-book'])(
    'reveals recovery when the calculation fails before %s feedback renders',
    (actionId) => {
      change('quote-litter-mode', 'AMOUNT');
      request().flush(response);
      fixture.detectChanges();
      const input = element<HTMLInputElement>('quote-litter-amount');
      const action = element<HTMLButtonElement>(actionId);
      input.value = '10000';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      action.dispatchEvent(new Event('pointerdown'));
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      const pending = request();
      action.focus();
      action.dispatchEvent(new MouseEvent('click', { detail: 1 }));
      pending.flush(null, { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const recovery = host.querySelector('[data-quote-field="preview"]')!;
      expect(recovery.textContent).toContain('No pudimos calcular la cotización');
      expect(recovery.querySelector('button')?.textContent).toContain('Volver a calcular');
      expect(document.activeElement).toBe(recovery);
    },
  );

  it('recalculates the quote when the displayed dates and times are edited', () => {
    change('quote-end-date', '2026-12-19');
    const changedDate = request();
    expect(changedDate.request.body).toMatchObject({
      startAt: '2026-12-15T10:00',
      endAt: '2026-12-19T10:00',
      catCount: 1,
    });
    changedDate.flush({
      ...response,
      numberOfNights: 4,
      accommodationAmount: '212000',
      subtotal: '212000',
      total: '212000',
    });
    fixture.detectChanges();

    change('quote-end-time', '16:30');
    const changedTime = request();
    expect(changedTime.request.body.endAt).toBe('2026-12-19T16:30');
    changedTime.flush({ ...response, numberOfNights: 4 });

    change('quote-start-date', '2026-12-16');
    const changedArrival = request();
    expect(changedArrival.request.body.startAt).toBe('2026-12-16T10:00');
    changedArrival.flush(response);

    change('quote-start-time', '09:30');
    const changedArrivalTime = request();
    expect(changedArrivalTime.request.body.startAt).toBe('2026-12-16T09:30');
    changedArrivalTime.flush(response);
  });

  it('reveals the first incomplete schedule field when trying to continue', () => {
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate');
    change('quote-end-time', '');
    inputCatCount('', 'deleteContentBackward');

    expect(element<HTMLButtonElement>('quote-book').disabled).toBe(false);
    click('quote-book');

    expect(navigation).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      element('quote-end-time').closest('app-temporal-picker')?.querySelector('[data-part=hour]'),
    );
    const content = fixture.nativeElement as HTMLElement;
    expect(content.querySelector('mat-hint[role="alert"]')?.textContent).toContain(
      'Completá la fecha y hora de salida.',
    );
    expect(content.querySelectorAll('mat-hint[role="alert"]')).toHaveLength(1);
  });

  it('validates input without beforeinput and uses the corrected count after confirmation', () => {
    const cats = element<HTMLInputElement>('quote-cat-count');
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    inputCatCount('2');
    change('quote-cat-count', '2');
    const pending = request();
    expect(pending.request.body.catCount).toBe(2);

    for (const [value, inputType] of [
      ['1e2', 'insertFromPaste'],
      ['1,5', 'insertFromPaste'],
      ['1e', 'insertText'],
      ['0', 'insertText'],
      ['2147483648', 'insertText'],
      ['', 'deleteContentBackward'],
    ]) {
      inputCatCount(value, inputType);
      http.expectNone('/api/stays/quote-preview');
      expect(cats.value).toBe(value);
      click('quote-book');
      expect(navigation).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(cats);
      expect(cats.getAttribute('aria-invalid')).toBe('true');
      expect(
        cats.closest('mat-form-field')?.querySelector('[role="alert"]')?.textContent,
      ).toContain('Ingresá una cantidad entera de gatos');
    }
    expect(pending.cancelled).toBe(true);

    inputCatCount('2147483647');
    change('quote-cat-count', '2147483647');
    const largest = request();
    expect(largest.request.body.catCount).toBe(2_147_483_647);

    inputCatCount('12');
    http.expectNone('/api/stays/quote-preview');
    change('quote-cat-count', '12');
    const corrected = request();
    expect(corrected.request.body.catCount).toBe(12);
    click('quote-book');
    expect(navigation).not.toHaveBeenCalled();
    corrected.flush(response);
    fixture.detectChanges();
    expect(cats.closest('mat-form-field')?.querySelector('[role="alert"]')).toBeNull();
    click('quote-book');
    expect(navigation).toHaveBeenCalledOnce();
  });

  it('waits for confirmation even when a new count starts with the previous count', () => {
    const cats = element<HTMLInputElement>('quote-cat-count');
    cats.focus();
    inputCatCount('', 'deleteContentBackward');
    inputCatCount('1');
    http.expectNone('/api/stays/quote-preview');

    // Re-entering the original value can leave the field without a change event.
    cats.blur();
    fixture.detectChanges();
    const confirmed = request();
    expect(confirmed.request.body.catCount).toBe(1);
    confirmed.flush(response);
  });

  it('rejects impossible insertions and waits for confirmation after correcting the count', () => {
    const cats = element<HTMLInputElement>('quote-cat-count');
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    cats.select();
    expect(typeCatCount('-')).toBe(false);
    expect(typeCatCount('2')).toBe(false);
    expect(cats.value).toBe('1');
    change('quote-cat-count', cats.value);
    http.expectNone('/api/stays/quote-preview');
    click('quote-book');
    expect(navigation).not.toHaveBeenCalled();

    cats.setSelectionRange(1, 1);
    expect(typeCatCount('e')).toBe(false);
    expect(typeCatCount('2')).toBe(false);
    expect(cats.value).toBe('1');
    click('quote-book');
    expect(navigation).not.toHaveBeenCalled();
    expect(cats.closest('mat-form-field')?.textContent).toContain('Borrá la cantidad');

    cats.select();
    for (const text of ['1e2', '1,5', '1\n5', '2147483648']) {
      expect(pasteCatCount(text)).toBe(false);
      expect(cats.value).toBe('1');
    }
    http.expectNone('/api/stays/quote-preview');

    expect(typeCatCount('0')).toBe(true);
    expect(typeCatCount('2')).toBe(true);
    expect(cats.getAttribute('aria-invalid')).toBeNull();
    expect(typeCatCount('5')).toBe(true);
    expect(cats.value).toBe('025');
    http.expectNone('/api/stays/quote-preview');
    change('quote-cat-count', '025');
    const corrected = request();
    expect(corrected.request.body.catCount).toBe(25);
    corrected.flush(response);
    fixture.detectChanges();

    inputCatCount('', 'deleteContentBackward');
    cats.focus();
    expect(pasteCatCount('1,5')).toBe(false);
    expect(typeCatCount('5')).toBe(false);
    expect(cats.value).toBe('');
    cats.click();
    expect(typeCatCount('e')).toBe(false);
    cats.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    expect(typeCatCount('1')).toBe(true);
    inputCatCount('', 'deleteContentBackward');
    expect(pasteCatCount('1,5')).toBe(false);
    cats.blur();
    cats.focus();
    expect(typeCatCount('2')).toBe(true);
    http.expectNone('/api/stays/quote-preview');
    change('quote-cat-count', '2');
    const retried = request();
    expect(retried.request.body.catCount).toBe(2);
    retried.flush(response);

    function pasteCatCount(text: string): boolean {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
      return cats.dispatchEvent(event);
    }

    function typeCatCount(data: string): boolean {
      const event = new InputEvent('beforeinput', {
        data,
        inputType: 'insertText',
        bubbles: true,
        cancelable: true,
      });
      const inserted = cats.dispatchEvent(event);
      if (inserted) {
        cats.setRangeText(data, cats.selectionStart!, cats.selectionEnd!, 'end');
        inputCatCount(cats.value);
      }
      fixture.detectChanges();
      return inserted;
    }
  });

  it('keeps continuation available while the new preview loads and reveals a tie when it arrives', () => {
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate');
    change('quote-end-date', '2026-12-19');
    const changed = request();

    const book = element<HTMLButtonElement>('quote-book');
    book.focus();
    click('quote-book');
    const content = fixture.nativeElement as HTMLElement;
    expect(document.activeElement).toBe(book);
    expect(content.querySelector('#quote-book-note [role="status"]')?.textContent).toContain(
      'Calculando la cotización',
    );
    changed.flush({
      ...response,
      rateTie: true,
      selectedRateEffectiveFrom: null,
      nightlyAmount: null,
      subtotal: null,
      total: null,
    });
    fixture.detectChanges();

    click('quote-book');
    expect(navigation).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(content.querySelector('[data-quote-field="rate"]'));
    expect(content.querySelector('mat-hint[role="alert"]')?.textContent).toContain('Elegí una');
  });

  it('focuses the missing adjustment reason and its explanation as they become required', () => {
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate');
    click('quote-custom-total');
    change('quote-manual-total', '158000');
    request().flush({ ...response, adjustmentAmount: '-1000', total: '158000' });
    fixture.detectChanges();

    click('quote-book');
    expect(document.activeElement).toBe(element('quote-adjustment-reason'));
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Elegí un motivo para el ajuste.',
    );

    change('quote-adjustment-reason', 'other');
    click('quote-book');
    expect(document.activeElement).toBe(
      (fixture.nativeElement as HTMLElement).querySelector('[data-quote-field="otherReason"]'),
    );
    expect(navigation).not.toHaveBeenCalled();
  });

  it('keeps a waiver while one transfer remains and requires a fresh choice after the last is removed', () => {
    const root = fixture.nativeElement as HTMLElement;
    const toggle = (index: number) => {
      root.querySelectorAll<HTMLInputElement>('.quote-transfers input')[index].click();
      fixture.detectChanges();
      const preview = request();
      preview.flush(response);
      fixture.detectChanges();
      return preview.request.body;
    };
    const arrival = 0,
      departure = 1,
      waiver = 2;
    toggle(arrival);
    toggle(waiver);
    toggle(departure);
    expect(toggle(arrival)).toMatchObject({
      arrivalTransferRequired: false,
      departureTransferRequired: true,
      transferWaived: true,
    });
    expect(toggle(departure).transferWaived).toBe(false);
    expect(root.querySelectorAll('.quote-transfers input')).toHaveLength(2);
    expect(toggle(arrival)).toMatchObject({
      arrivalTransferRequired: true,
      departureTransferRequired: false,
      transferWaived: false,
    });
    expect(toggle(waiver).transferWaived).toBe(true);
  });

  it('keeps the signed discount and reason across litter amount, waiver, estimate and omission', () => {
    click('quote-custom-total');
    change('quote-manual-total', '158000');
    request().flush({ ...response, adjustmentAmount: '-1000', total: '158000' });
    fixture.detectChanges();

    change('quote-adjustment-reason', 'discount');
    request().flush(discounted());

    change('quote-litter-mode', 'AMOUNT');
    request().flush(discounted());
    change('quote-litter-amount', '10500');
    const manual = request();
    expect(manual.request.body).toMatchObject({
      litterMode: 'AMOUNT',
      litterAmount: '10500',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    });
    manual.flush({
      ...discounted(),
      litterMode: 'AMOUNT',
      litterAmount: '10500',
      subtotal: '169500',
      total: '168500',
    });
    fixture.detectChanges();

    change('quote-litter-mode', 'WAIVED');
    const waived = request();
    expect(waived.request.body).toMatchObject({
      litterMode: 'WAIVED',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    });
    waived.flush({ ...discounted(), litterMode: 'WAIVED' });
    fixture.detectChanges();

    change('quote-litter-mode', 'ESTIMATE_PENDING');
    const estimation = request();
    expect(estimation.request.body).toMatchObject({
      litterMode: 'ESTIMATE_PENDING',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    });
    estimation.flush({
      ...discounted(),
      litterMode: 'ESTIMATE_PENDING',
      litterEstimate: { quantityKg: '1.5', ratePerKg: '7000', amount: '10500' },
    });
    fixture.detectChanges();
    const navigation = vi.spyOn(TestBed.inject(Router), 'navigate');
    expect(element<HTMLButtonElement>('quote-book').disabled).toBe(false);
    click('quote-book');
    expect(navigation).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toContain('Incluir importe estimado');

    change('quote-litter-mode', 'OMITTED');
    const omitted = request();
    expect(omitted.request.body).toMatchObject({
      litterMode: 'OMITTED',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    });
    omitted.flush(discounted());
    fixture.detectChanges();
    expect(element<HTMLButtonElement>('quote-book').disabled).toBe(false);

    change('quote-litter-mode', 'AMOUNT');
    const reselected = request();
    expect(reselected.request.body.litterAmount).toBeUndefined();
    expect(reselected.request.body.adjustmentAmount).toBe('-1000');
    reselected.flush(discounted());
    fixture.detectChanges();
    expect(element<HTMLInputElement>('quote-litter-amount').value).toBe('');
  });

  it('accepts the edited litter estimate and a single rounding adjustment together', () => {
    change('quote-litter-mode', 'AMOUNT');
    request().flush(response);
    fixture.detectChanges();

    clickAction('Redondear');
    const initialEstimate = request();
    expect(initialEstimate.request.body.litterMode).toBe('ESTIMATE_PENDING');
    initialEstimate.flush({
      ...response,
      litterMode: 'ESTIMATE_PENDING',
      litterEstimate: { quantityKg: '1.5', ratePerKg: '5000', amount: '7500' },
    });
    fixture.detectChanges();

    change('quote-litter-quantity', '2,1');
    const editedEstimate = request();
    expect(editedEstimate.request.body.litterQuantityKg).toBe('2.1');
    const litterEstimate = { quantityKg: '2.1', ratePerKg: '5000', amount: '10500' };
    editedEstimate.flush({
      ...response,
      litterMode: 'ESTIMATE_PENDING',
      litterEstimate,
      rounding: {
        baseAmount: '169500',
        includesLitterEstimate: true,
        lower: { total: '165000', adjustmentAmount: '-4500' },
        upper: { total: '170000', adjustmentAmount: '500' },
      },
    });
    fixture.detectChanges();

    clickAction('$\u00a0170.000');
    const rounded = request();
    expect(rounded.request.body).toMatchObject({
      litterMode: 'ESTIMATE_ACCEPTED',
      litterQuantityKg: '2.1',
      adjustmentAmount: '500',
      adjustmentReason: 'Redondeo',
    });
    rounded.flush({
      ...response,
      litterMode: 'ESTIMATE_ACCEPTED',
      litterAmount: '10500',
      litterEstimate,
      adjustmentAmount: '500',
      adjustmentReason: 'Redondeo',
      subtotal: '169500',
      total: '170000',
    });
    fixture.detectChanges();
    expect(element<HTMLButtonElement>('quote-book').disabled).toBe(false);
  });

  it.each([false, true])(
    'carries the written total into a booking after the new subtotal (commit before response: %s)',
    (commitBeforeResponse) => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const capture = vi.spyOn(TestBed.inject(CreationFlowService), 'captureStay');
      click('quote-custom-total');
      const previous = commitBeforeResponse
        ? { ...response, adjustmentAmount: '1000', adjustmentReason: 'Redondeo', total: '160000' }
        : response;
      if (commitBeforeResponse) {
        change('quote-manual-total', '160000');
        request().flush({ ...previous, adjustmentReason: null });
        fixture.detectChanges();
        change('quote-adjustment-reason', 'rounding');
        request().flush(previous);
        fixture.detectChanges();
      }
      change('quote-litter-mode', 'AMOUNT');
      request().flush(previous);
      change('quote-litter-amount', '10500');
      const pending = request();
      const field = element<HTMLInputElement>('quote-manual-total');
      field.value = '150000';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      http.expectNone('/api/stays/quote-preview');
      if (commitBeforeResponse) {
        field.dispatchEvent(new Event('blur'));
        fixture.detectChanges();
        http.expectNone('/api/stays/quote-preview');
      }

      let receiving = pending;
      if (commitBeforeResponse) {
        change('quote-adjustment-reason', 'special');
        expect(pending.cancelled).toBe(true);
        receiving = request();
        change('quote-end-time', '');
        expect(receiving.cancelled).toBe(true);
        expect(field.value).toBe('150000');
        expect(fixture.nativeElement.textContent).not.toContain('Confirmar importe');
        change('quote-end-time', '10:00');
        receiving = request();
        expect(receiving.request.body.adjustmentReason).toBe('Precio especial');
      }

      const withLitter = {
        ...previous,
        litterMode: 'AMOUNT',
        litterAmount: '10500',
        adjustmentReason: commitBeforeResponse ? 'Precio especial' : null,
        subtotal: '169500',
        total: commitBeforeResponse ? '170500' : '169500',
      };
      receiving.flush(withLitter);
      fixture.detectChanges();
      expect(field.value).toBe('150000');
      if (!commitBeforeResponse) change('quote-manual-total', '150000');
      const adjusting = request();
      expect(adjusting.request.body.adjustmentAmount).toBe('-19500');
      expect(adjusting.request.body.adjustmentReason).toBe(
        commitBeforeResponse ? 'Precio especial' : undefined,
      );
      click('quote-book');
      expect(navigate).not.toHaveBeenCalled();
      adjusting.flush({ ...withLitter, adjustmentAmount: '-19500', total: '150000' });
      fixture.detectChanges();
      if (!commitBeforeResponse) {
        click('quote-book');
        expect(navigate).not.toHaveBeenCalled();
        change('quote-adjustment-reason', 'discount');
        request().flush({
          ...withLitter,
          adjustmentAmount: '-19500',
          adjustmentReason: 'Descuento',
          total: '150000',
        });
        fixture.detectChanges();
      }

      click('quote-book');
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          agreedAmount: '150000',
          pricingReasonCode: commitBeforeResponse ? 'SPECIAL_PRICE' : 'DISCOUNT',
        }),
      );
    },
  );

  it.each([false, true])(
    'reconfirms the pending total against a new subtotal unless cleared (clear: %s)',
    (clear) => {
      click('quote-custom-total');
      change('quote-manual-total', '158000');
      request().flush({ ...response, adjustmentAmount: '-1000', total: '158000' });
      fixture.detectChanges();
      change('quote-adjustment-reason', 'discount');
      request().flush(discounted());
      fixture.detectChanges();

      change('quote-litter-mode', 'AMOUNT');
      request().flush(discounted());
      change('quote-litter-amount', '10500');
      const pending = request();
      const total = element<HTMLInputElement>('quote-manual-total');
      total.value = '150000';
      total.dispatchEvent(new Event('input'));
      change('quote-manual-total', '150000');

      if (clear) clickAction('Quitar ajuste');
      else change('quote-litter-mode', 'ESTIMATE_PENDING');
      expect(pending.cancelled).toBe(true);
      const replacement = request();
      expect(replacement.request.body.adjustmentAmount).toBe(clear ? undefined : '-1000');
      replacement.flush(
        clear
          ? {
              ...response,
              litterMode: 'AMOUNT',
              litterAmount: '10500',
              subtotal: '169500',
              total: '169500',
            }
          : {
              ...discounted(),
              litterMode: 'ESTIMATE_PENDING',
              litterEstimate: { quantityKg: '1.5', ratePerKg: '7000', amount: '10500' },
            },
      );
      fixture.detectChanges();
      if (clear) {
        click('quote-custom-total');
        expect(element<HTMLInputElement>('quote-manual-total').value).toBe('169500');
      } else {
        const content = fixture.nativeElement as HTMLElement;
        expect(total.value).toBe('150000');
        expect(content.textContent).not.toContain('Confirmar importe');
        http.expectNone('/api/stays/quote-preview');
        clickAction('Incluir importe estimado');
        const included = {
          ...discounted(),
          litterMode: 'ESTIMATE_ACCEPTED',
          litterQuantityKg: '1.5',
          litterAmount: '10500',
          subtotal: '169500',
          total: '168500',
        };
        request().flush(included);
        fixture.detectChanges();
        expect(total.value).toBe('150000');
        expect(content.textContent).toContain('Cambió la base de la cotización.');
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        click('quote-book');
        expect(navigate).not.toHaveBeenCalled();
        http.expectNone('/api/stays/quote-preview');
        clickAction('Confirmar importe');
        const confirmed = request();
        expect(confirmed.request.body.adjustmentAmount).toBe('-19500');
        confirmed.flush({ ...included, adjustmentAmount: '-19500', total: '150000' });
        fixture.detectChanges();
        expect(content.textContent).not.toContain('Cambió la base de la cotización.');
      }
      http.expectNone('/api/stays/quote-preview');
    },
  );

  it('preserves the custom total while an expired rate falls back and lets the operator use the suggestion', () => {
    click('quote-custom-total');
    const host = fixture.nativeElement as HTMLElement;
    const rate = host.querySelector<HTMLSelectElement>('[data-quote-field="rate"]')!;
    rate.value = '2026-01-01';
    rate.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const selected = request();
    expect(selected.request.body.selectedRateEffectiveFrom).toBe('2026-01-01');

    const total = element<HTMLInputElement>('quote-manual-total');
    total.value = '150000';
    total.dispatchEvent(new Event('input'));
    total.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    selected.flush(null, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    const fallback = request();
    expect(fallback.request.body.selectedRateEffectiveFrom).toBeUndefined();
    expect(total.value).toBe('150000');
    expect(host.textContent).not.toContain('Confirmar importe');

    fallback.flush(response);
    fixture.detectChanges();
    expect(total.value).toBe('150000');
    expect(host.textContent).toContain('Cambió la base de la cotización.');
    clickAction('Usar precio sugerido');
    expect(element('quote-manual-total')).toBeNull();
    http.expectNone('/api/stays/quote-preview');
  });

  it('reconfirms the written total if the rate changes before the server confirms the adjustment', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const host = fixture.nativeElement as HTMLElement;
    click('quote-custom-total');
    change('quote-manual-total', '150000');
    const attempted = request();
    expect(attempted.request.body.adjustmentAmount).toBe('-9000');
    change('quote-adjustment-reason', 'other');
    const other = host.querySelector<HTMLInputElement>('[data-quote-field="otherReason"]')!;
    other.value = 'Monto conversado con la familia';
    other.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    http.expectNone('/api/stays/quote-preview');
    const repriced = { ...response, nightlyAmount: '58000', subtotal: '174000', total: '174000' };
    attempted.flush({ ...repriced, adjustmentAmount: '-9000', total: '165000' });
    fixture.detectChanges();
    const recovered = request();
    expect(recovered.request.body.adjustmentAmount).toBeUndefined();
    recovered.flush(repriced);
    fixture.detectChanges();
    expect(element<HTMLInputElement>('quote-manual-total').value).toBe('150000');
    expect(host.querySelector('[data-quote-field="otherReason"]')).toBe(other);
    expect(other.value).toBe('Monto conversado con la familia');
    expect(host.querySelector('[data-practice="quote-final-total"]')).toBeNull();
    click('quote-book');
    expect(navigate).not.toHaveBeenCalled();
    http.expectNone('/api/stays/quote-preview');

    other.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    clickAction('Confirmar importe');
    const confirmed = request();
    expect(confirmed.request.body).toMatchObject({
      adjustmentAmount: '-24000',
      adjustmentReason: 'Monto conversado con la familia',
    });
    confirmed.flush({ ...repriced, adjustmentAmount: '-24000', total: '150000' });
    fixture.detectChanges();
    expect(host.querySelector('[data-practice="quote-final-total"]')?.textContent).toContain(
      '150.000',
    );
  });

  it('obtains a subtotal for the replacement total if the previous adjustment makes the new quote invalid', () => {
    click('quote-custom-total');
    change('quote-manual-total', '59000');
    request().flush({ ...response, adjustmentAmount: '-100000', total: '59000' });
    fixture.detectChanges();
    change('quote-adjustment-reason', 'discount');
    request().flush({
      ...response,
      adjustmentAmount: '-100000',
      adjustmentReason: 'Descuento',
      total: '59000',
    });
    fixture.detectChanges();

    change('quote-end-date', '2026-12-16');
    const withOldAdjustment = request();
    expect(withOldAdjustment.request.body.adjustmentAmount).toBe('-100000');
    const total = element<HTMLInputElement>('quote-manual-total');
    total.value = '45000';
    total.dispatchEvent(new Event('input'));
    total.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    withOldAdjustment.flush(null, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    const reference = request();
    expect(reference.request.body.adjustmentAmount).toBeUndefined();
    expect(total.value).toBe('45000');
    const shorter = {
      ...response,
      numberOfNights: 1,
      accommodationAmount: '53000',
      subtotal: '53000',
      total: '53000',
    };
    reference.flush(shorter);
    fixture.detectChanges();
    const confirmed = request();
    expect(confirmed.request.body).toMatchObject({
      adjustmentAmount: '-8000',
      adjustmentReason: 'Descuento',
    });
    confirmed.flush({
      ...shorter,
      adjustmentAmount: '-8000',
      adjustmentReason: 'Descuento',
      total: '45000',
    });
    fixture.detectChanges();
    expect(total.value).toBe('45000');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-practice="quote-final-total"]')
        ?.textContent,
    ).toContain('45.000');
  });

  it.each([false, true])(
    'waits for the missing amount before applying a custom total (special rate: %s)',
    (specialRate) => {
      click('quote-custom-total');
      const host = fixture.nativeElement as HTMLElement;
      if (specialRate) {
        clickAction('Precio especial por noche');
      } else {
        change('quote-litter-mode', 'AMOUNT');
        request().flush(response);
        fixture.detectChanges();
      }

      const total = element<HTMLInputElement>('quote-manual-total');
      total.value = '150000';
      total.dispatchEvent(new Event('input'));
      total.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      http.expectNone('/api/stays/quote-preview');
      expect(total.value).toBe('150000');
      expect(host.textContent).not.toContain('Confirmar importe');
      expect(host.querySelector('[data-practice="quote-final-total"]')).toBeNull();

      if (specialRate) {
        const nightly = host.querySelector<HTMLInputElement>('[data-quote-field="nightly"]')!;
        nightly.value = '56500';
        nightly.dispatchEvent(new Event('change'));
        fixture.detectChanges();
      } else {
        change('quote-litter-amount', '10500');
      }
      const reference = request();
      expect(reference.request.body).toMatchObject(
        specialRate ? { specialNightlyAmount: '56500' } : { litterAmount: '10500' },
      );
      expect(reference.request.body.adjustmentAmount).toBeUndefined();
      const completed = {
        ...response,
        nightlyAmount: specialRate ? '56500' : '53000',
        accommodationAmount: specialRate ? '169500' : '159000',
        litterMode: specialRate ? 'OMITTED' : 'AMOUNT',
        litterAmount: specialRate ? '0' : '10500',
        subtotal: '169500',
        total: '169500',
      };
      reference.flush(completed);
      fixture.detectChanges();
      const applied = request();
      expect(applied.request.body.adjustmentAmount).toBe('-19500');
      applied.flush({ ...completed, adjustmentAmount: '-19500', total: '150000' });
      fixture.detectChanges();
      expect(total.value).toBe('150000');
      expect(host.textContent).not.toContain('Confirmar importe');
      expect(host.querySelector('[data-practice="quote-final-total"]')?.textContent).toContain(
        '150.000',
      );
    },
  );

  it('waits for the operator to resolve a rate tie before applying the written total', () => {
    click('quote-custom-total');
    change('quote-end-date', '2026-12-19');
    const pending = request();
    const total = element<HTMLInputElement>('quote-manual-total');
    total.value = '150000';
    total.dispatchEvent(new Event('input'));
    total.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    pending.flush({
      ...response,
      rateOptions: [
        { effectiveFrom: '2026-01-01', nights: 2, nightlyRate: '53000' },
        { effectiveFrom: '2026-12-17', nights: 2, nightlyRate: '55000' },
      ],
      numberOfNights: 4,
      rateTie: true,
      selectedRateEffectiveFrom: null,
      nightlyAmount: null,
      accommodationAmount: null,
      subtotal: null,
      total: null,
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    click('quote-book');
    expect(host.textContent).toContain('Hay dos tarifas');
    expect(host.textContent).not.toContain('Ingresá el precio final en pesos enteros');
    expect(total.value).toBe('150000');
    http.expectNone('/api/stays/quote-preview');

    const rate = host.querySelector<HTMLSelectElement>('[data-quote-field="rate"]')!;
    rate.value = '2026-01-01';
    rate.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const chosen = request();
    expect(chosen.request.body.selectedRateEffectiveFrom).toBe('2026-01-01');
    const resolved = {
      ...response,
      numberOfNights: 4,
      accommodationAmount: '212000',
      subtotal: '212000',
      total: '212000',
    };
    chosen.flush(resolved);
    fixture.detectChanges();
    const bounded = request();
    expect(bounded.request.body.adjustmentAmount).toBe('-62000');
    bounded.flush({ ...resolved, adjustmentAmount: '-62000', total: '150000' });
  });

  function discounted() {
    return {
      ...response,
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
      total: '158000',
    };
  }

  function request() {
    return http.expectOne({ method: 'POST', url: '/api/stays/quote-preview' });
  }

  function element<T extends HTMLElement>(id: string): T {
    return (fixture.nativeElement as HTMLElement).querySelector<T>('#' + id)!;
  }

  function change(id: string, value: string): void {
    const field = element<HTMLInputElement | HTMLSelectElement>(id);
    field.value = value;
    field.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function inputCatCount(value: string, inputType = 'insertText'): void {
    const cats = element<HTMLInputElement>('quote-cat-count');
    cats.value = value;
    cats.dispatchEvent(new InputEvent('input', { inputType, bubbles: true }));
    fixture.detectChanges();
  }

  function click(id: string): void {
    element<HTMLButtonElement>(id).click();
    fixture.detectChanges();
  }

  function clickAction(label: string): void {
    const actions = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    [...actions].find((button) => button.textContent.trim().startsWith(label))!.click();
    fixture.detectChanges();
  }
});

describe('returning to the original stay quote', () => {
  it.each([
    'browser Back through owner registration',
    'cancel',
    'browser Back after account change',
  ] as const)(
    'restores the original quote only within its session when returning via %s',
    async (action) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'stays/quote', component: StayQuotePage },
            { path: 'stays/new', component: StayCreatePage },
            { path: 'owners/new', component: OwnerCreatePage },
          ]),
          provideLocationMocks(),
          provideHttpClient(),
          provideHttpClientTesting(),
        ],
      });

      const router = TestBed.inject(Router);
      router.setUpLocationChangeListener();
      const http = TestBed.inject(HttpTestingController);
      const auth = TestBed.inject(AuthSessionService);
      TestBed.inject(I18nService).language.set('es');
      auth.loginDemo({ accountId: 'operator-a', username: 'operator-a', role: 'ADMIN' }, 'first');
      const origin = '/stays/quote?startAt=2026-12-15&endAt=2026-12-18';
      const harness = await RouterTestingHarness.create();
      const quote = await harness.navigateByUrl(origin, StayQuotePage);
      http.expectOne('/api/stays/quote-preview').flush({
        version: 'v1',
        total: '159000',
        litterMode: 'OMITTED',
        rateOptions: [],
      });
      quote.startTime.set('08:15');
      quote.endDate.set('2026-12-20');
      quote.catCount.set('2');
      quote.confirmCatCount();
      quote.arrivalTransfer.set(true);
      const pricing = harness.routeDebugElement!.query(By.directive(StayQuotePricing))
        .componentInstance as StayQuotePricing;
      pricing.updateLitterQuantity('2.1');
      harness.detectChanges();

      const request = {
        startAt: '2026-12-15T08:15',
        endAt: '2026-12-20T10:00',
        catCount: 2,
        arrivalTransferRequired: true,
        departureTransferRequired: false,
        transferWaived: false,
        litterMode: 'ESTIMATE_ACCEPTED' as const,
        litterQuantityKg: '2.1',
        adjustmentAmount: '-1000',
        adjustmentReason: 'Descuento',
      };
      const preview = {
        version: 'v2',
        numberOfNights: 5,
        rateOptions: [],
        rateTie: false,
        selectedRateEffectiveFrom: null,
        nightlyAmount: '53000',
        accommodationAmount: '265000',
        transferRate: '5000',
        transferAmount: '5000',
        transferRateUnavailable: false,
        litterMode: request.litterMode,
        litterAmount: '10500',
        litterEstimate: { quantityKg: '2.1', ratePerKg: '5000', amount: '10500' },
        adjustmentAmount: request.adjustmentAmount,
        adjustmentReason: request.adjustmentReason,
        subtotal: '280500',
        total: '279500',
        rounding: null,
      };
      http
        .expectOne('/api/stays/quote-preview')
        .flush({ ...preview, litterMode: 'ESTIMATE_PENDING' });
      harness.detectChanges();
      pricing.acceptEstimate();
      harness.detectChanges();
      http.expectOne('/api/stays/quote-preview').flush({
        ...preview,
        adjustmentAmount: '0',
        adjustmentReason: null,
        total: '280500',
      });
      harness.detectChanges();
      pricing.showCustomTotal.set(true);
      pricing.updateTotal('279500');
      pricing.selectReason('discount');
      harness.detectChanges();
      const finalQuote = http.expectOne('/api/stays/quote-preview');
      expect(finalQuote.request.body).toMatchObject(request);
      finalQuote.flush(preview);
      harness.detectChanges();
      harness.routeNativeElement
        ?.querySelector<HTMLButtonElement>('[aria-controls="quote-breakdown"]')
        ?.click();
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('#quote-breakdown')).not.toBeNull();

      const bookingNavigation = nextNavigation();
      quote.toBooking();
      const booking = await bookingNavigation;
      expect(booking.urlAfterRedirects).toMatch(/^\/stays\/new\?creationFlowId=/);
      harness.detectChanges();
      flushBookingQuote();

      if (action === 'browser Back through owner registration') {
        const stay = harness.routeDebugElement!.componentInstance as StayCreatePage;
        stay.notes.set('Booking draft before registering the owner');
        const ownerNavigation = nextNavigation();
        stay.createRelated('owner', new Event('click', { cancelable: true }));
        expect((await ownerNavigation).urlAfterRedirects).toMatch(/^\/owners\/new\?/);

        const backToBooking = nextNavigation();
        TestBed.inject(Location).back();
        expect((await backToBooking).urlAfterRedirects).toBe(booking.urlAfterRedirects);
        harness.detectChanges();
        const restoredStay = harness.routeDebugElement!.componentInstance as StayCreatePage;
        expect(restoredStay.notes()).toBe('Booking draft before registering the owner');
        flushBookingQuote();
      }

      const returning = nextNavigation();
      if (action === 'cancel') {
        harness
          .routeNativeElement!.querySelector<HTMLButtonElement>(
            '.create-page-actions--header button[type="button"]',
          )!
          .click();
      } else {
        if (action === 'browser Back after account change') {
          auth.loginDemo(
            { accountId: 'operator-b', username: 'operator-b', role: 'STAFF' },
            'second',
          );
        }
        TestBed.inject(Location).back();
      }
      await returning;
      harness.detectChanges();

      expect(router.url).toBe(origin);
      const restored = http.expectOne('/api/stays/quote-preview');
      if (action === 'browser Back after account change') {
        expect(restored.request.body).toMatchObject({
          startAt: '2026-12-15T10:00',
          endAt: '2026-12-18T10:00',
          catCount: 1,
          arrivalTransferRequired: false,
          litterMode: 'OMITTED',
        });
        expect(restored.request.body.adjustmentAmount).toBeUndefined();
      } else {
        expect(restored.request.body).toMatchObject(request);
      }
      restored.flush(preview);
      harness.detectChanges();
      if (action !== 'browser Back after account change') {
        expect(
          harness.routeNativeElement?.querySelector<HTMLSelectElement>('#quote-adjustment-reason')
            ?.value,
        ).toBe('discount');
      }
      expect(Boolean(harness.routeNativeElement?.querySelector('#quote-breakdown'))).toBe(
        action !== 'browser Back after account change',
      );
      http.verify();

      function flushBookingQuote(): void {
        http.expectOne('/api/stays/quote-preview').flush({
          ...preview,
          adjustmentAmount: '0',
          adjustmentReason: null,
          total: '280500',
        });
      }

      function nextNavigation() {
        return firstValueFrom(
          router.events.pipe(
            filter((event): event is NavigationEnd => event instanceof NavigationEnd),
          ),
        );
      }
    },
  );
});
