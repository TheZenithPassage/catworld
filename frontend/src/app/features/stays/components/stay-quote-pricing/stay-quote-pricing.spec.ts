import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { I18nService } from '../../../../core/i18n/i18n.service';
import type {
  StayQuoteBasis,
  StayQuotePreview,
  StayQuotePreviewRequest,
} from '../../models/stay-quote.model';
import { FirstPriceEditor } from '../first-price-fields/first-price-fields';
import { StayQuotePricing } from './stay-quote-pricing';

describe('StayQuotePricing', () => {
  let fixture: ComponentFixture<StayQuotePricing>;
  let http: HttpTestingController;

  const basis: StayQuoteBasis = {
    startAt: '2026-12-15T10:00',
    endAt: '2026-12-18T10:00',
    catCount: 1,
  };
  const acceptedRequest: StayQuotePreviewRequest = {
    ...basis,
    litterMode: 'ESTIMATE_ACCEPTED',
    litterQuantityKg: '1.5',
    adjustmentAmount: '-1000',
    adjustmentReason: 'Descuento',
  };
  const accepted: StayQuotePreview = {
    version: 'accepted',
    numberOfNights: 3,
    rateOptions: [{ effectiveFrom: '2026-01-01', nights: 3, nightlyRate: '53000' }],
    rateTie: false,
    selectedRateEffectiveFrom: '2026-01-01',
    nightlyAmount: '53000',
    accommodationAmount: '159000',
    transferRate: null,
    transferAmount: '0',
    transferRateUnavailable: false,
    litterMode: 'ESTIMATE_ACCEPTED',
    litterAmount: '10500',
    litterEstimate: { quantityKg: '1.5', ratePerKg: '7000', amount: '10500' },
    adjustmentAmount: '-1000',
    adjustmentReason: 'Descuento',
    subtotal: '169500',
    total: '168500',
    rounding: null,
  };
  const repriced: StayQuotePreview = {
    ...accepted,
    version: 'repriced',
    litterAmount: '12000',
    litterEstimate: { quantityKg: '1.5', ratePerKg: '8000', amount: '12000' },
    subtotal: '171000',
    total: '170000',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StayQuotePricing],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    TestBed.inject(I18nService).language.set('es');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StayQuotePricing);
    fixture.componentRef.setInput('basis', basis);
    fixture.componentRef.setInput('initialRequest', acceptedRequest);
    fixture.componentRef.setInput('initialPreview', accepted);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it.each([false, true])(
    'keeps a discount when a count response is delayed across date and special rate edits: %s',
    (delayed) => {
      const price = new FirstPriceEditor();
      const pricing = fixture.componentInstance;
      pricing.draftChange.subscribe((draft) => price.update(draft));
      fixture.componentRef.setInput('firstPrice', true);
      previewRequest().flush(accepted);
      fixture.detectChanges();
      price.choose({ agreedAmount: '160000', reasonCode: 'DISCOUNT' });
      pricing.refresh();
      fixture.detectChanges();
      previewRequest().flush({ ...accepted, accommodationAmount: '174500', subtotal: '185000' });
      fixture.detectChanges();
      expect(price.decision().agreedAmount).toBe('160000');
      fixture.componentRef.setInput('basis', { ...basis, catCount: 2 });
      fixture.detectChanges();
      const count = previewRequest();
      if (!delayed) {
        count.flush({ ...accepted, accommodationAmount: '200000', subtotal: '210500' });
        fixture.detectChanges();
        expect(price.decision().agreedAmount).toBe('201000');
      }
      pricing.useSpecialRate.set(true);
      pricing.specialNightlyAmount.set('50000');
      fixture.componentRef.setInput('basis', {
        ...basis,
        catCount: 2,
        endAt: '2026-12-19T10:00',
      });
      fixture.detectChanges();
      if (delayed) expect(count.cancelled).toBe(true);
      const combined = previewRequest();
      expect(combined.request.body).toMatchObject({
        catCount: 2,
        endAt: '2026-12-19T10:00',
        specialNightlyAmount: '50000',
      });
      combined.flush({ ...accepted, accommodationAmount: '150000', subtotal: '160500' });
      fixture.detectChanges();
      expect(price.suggestion()).toBe('160500');
      expect(price.decision()).toEqual({ agreedAmount: '151000', reasonCode: 'DISCOUNT' });
    },
  );

  it('uses the deliberate discount after a tariff refresh and an explicit date change', () => {
    const price = new FirstPriceEditor();
    const pricing = fixture.componentInstance;
    pricing.draftChange.subscribe((draft) => price.update(draft));
    fixture.componentRef.setInput('firstPrice', true);
    previewRequest().flush(accepted);
    fixture.detectChanges();
    price.choose({ agreedAmount: '160000', reasonCode: 'DISCOUNT' });
    pricing.refresh();
    fixture.detectChanges();
    previewRequest().flush({ ...accepted, accommodationAmount: '174500', subtotal: '185000' });
    fixture.detectChanges();
    expect(price.decision().agreedAmount).toBe('160000');
    fixture.componentRef.setInput('basis', { ...basis, endAt: '2026-12-19T10:00' });
    fixture.detectChanges();
    previewRequest().flush({ ...accepted, accommodationAmount: '150000', subtotal: '160500' });
    fixture.detectChanges();
    expect(price.decision()).toEqual({ agreedAmount: '151000', reasonCode: 'DISCOUNT' });
  });

  it('does not present a removed quantity while waiting for a fresh estimate', () => {
    const pricing = fixture.componentInstance;
    previewRequest().flush(accepted);
    fixture.detectChanges();
    expect(pricing.displayedLitterQuantity()).toBe('1.5');
    const host = fixture.nativeElement as HTMLElement;
    const editing = host.querySelector<HTMLInputElement>('#quote-litter-quantity')!;
    editing.value = '2,5';
    editing.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(pricing.captureInputs()).toMatchObject({
      litterMode: 'ESTIMATE_PENDING',
      litterQuantity: '2,5',
      acceptedLitterAmount: null,
    });
    expect(pricing.draft()).toBeNull();
    http.expectNone('/api/stays/quote-preview');

    pricing.selectLitter('OMITTED');
    fixture.detectChanges();
    const omitted = previewRequest();
    pricing.selectLitter('ESTIMATE_PENDING');
    fixture.detectChanges();
    const calculating = previewRequest();
    expect(omitted.cancelled).toBe(true);
    expect(calculating.request.body.litterQuantityKg).toBeUndefined();
    const input = fixture.nativeElement.querySelector('#quote-litter-quantity') as HTMLInputElement;
    expect(input.value).toBe('');
    calculating.flush({
      ...accepted,
      litterMode: 'ESTIMATE_PENDING',
      litterEstimate: { quantityKg: '3', ratePerKg: '7000', amount: '21000' },
    });
    fixture.detectChanges();
    expect(input.value).toBe('3');
  });

  it('keeps an uncommitted quantity when the previous estimate arrives and refreshes on commit', () => {
    previewRequest().flush(accepted);
    fixture.detectChanges();
    const pricing = fixture.componentInstance;
    pricing.selectLitter('OMITTED');
    pricing.selectLitter('ESTIMATE_PENDING');
    fixture.detectChanges();
    const previous = previewRequest();
    expect(previous.request.body.litterQuantityKg).toBeUndefined();

    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector<HTMLInputElement>('#quote-litter-quantity')!;
    const estimate = () => host.querySelector('[data-practice="quote-litter-estimate"]');
    const include = () => host.querySelector('[data-practice="quote-include-estimate"]');
    const accept = host.querySelector<HTMLButtonElement>('[data-quote-field="estimate"]')!;
    const rounding = () => host.querySelector('#quote-rounding-options');
    const edit = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const pending = {
      ...accepted,
      litterMode: 'ESTIMATE_PENDING' as const,
      litterAmount: '0',
      subtotal: '159000',
      total: '158000',
    };
    const defaultEstimate = { ...pending, litterEstimate: accepted.litterEstimate };

    edit('2,1');
    // Let the earlier response arrive before change detection can cancel it.
    previous.flush(defaultEstimate);
    fixture.detectChanges();
    expect(input.value).toBe('2,1');
    expect(estimate()).toBeNull();
    expect(include()).toBeNull();
    expect(accept.getAttribute('aria-disabled')).toBe('true');
    accept.focus();
    expect(document.activeElement).toBe(accept);
    accept.click();
    expect(pricing.litterMode()).toBe('ESTIMATE_PENDING');
    expect(pricing.draft()).toBeNull();
    http.expectNone('/api/stays/quote-preview');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    const edited = previewRequest();
    expect(edited.request.body.litterQuantityKg).toBe('2.1');
    input.dispatchEvent(new Event('change'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    http.expectNone('/api/stays/quote-preview');
    edited.flush({
      ...pending,
      litterEstimate: { quantityKg: '2.1', ratePerKg: '7000', amount: '14700' },
    });
    fixture.detectChanges();
    expect(input.value).toBe('2,1');
    expect(estimate()?.textContent).toContain('2,1 kg');
    expect(include()).toBe(accept);
    expect(document.activeElement).toBe(accept);
    expect(accept.getAttribute('aria-disabled')).not.toBe('true');
    host.querySelector<HTMLButtonElement>('[data-practice="quote-open-rounding"]')!.click();
    fixture.detectChanges();
    expect(rounding()).not.toBeNull();

    edit('');
    fixture.detectChanges();
    expect(input.value).toBe('');
    expect(estimate()).toBeNull();
    expect(include()).toBeNull();
    expect(rounding()).toBeNull();
    http.expectNone('/api/stays/quote-preview');

    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const reset = previewRequest();
    expect(reset.request.body.litterQuantityKg).toBeUndefined();
    reset.flush(defaultEstimate);
    fixture.detectChanges();
    expect(input.value).toBe('1.5');
    expect(estimate()?.textContent).toContain('1,5 kg');

    edit('3,');
    fixture.detectChanges();
    edit('1.5');
    fixture.detectChanges();
    http.expectNone('/api/stays/quote-preview');
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    const restored = previewRequest();
    expect(restored.request.body.litterQuantityKg).toBeUndefined();
    restored.flush(defaultEstimate);
  });

  it('keeps the exact kilograms when editing and accepting a litter estimate', () => {
    previewRequest().flush(accepted);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector<HTMLInputElement>('#quote-litter-quantity')!;
    const estimateText = () =>
      host.querySelector('[data-practice="quote-litter-estimate"]')?.textContent;
    expect(estimateText()).toContain('1,5 kg');

    const amount = '9007199254740992000';
    const edit = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };

    edit('9007199254740992000,125');
    const initial = previewRequest();
    expect(initial.request.body.litterQuantityKg).toBe('9007199254740992000.125');
    initial.flush({
      ...accepted,
      litterMode: 'ESTIMATE_PENDING',
      litterAmount: '0',
      litterEstimate: { quantityKg: '9007199254740992000.125', ratePerKg: '1', amount },
      subtotal: '159000',
      total: '158000',
    });
    fixture.detectChanges();
    expect(estimateText()).toContain('9.007.199.254.740.992.000,125 kg');

    edit('9007199254740992000,3751');
    expect(host.querySelector('mat-hint[role="alert"]')?.textContent).toContain(
      fixture.componentInstance.copy().litterQuantityInvalid,
    );
    http.expectNone('/api/stays/quote-preview');

    const correctedQuantity = '9007199254740992000.375';
    edit('9007199254740992000,375');
    const corrected = previewRequest();
    expect(corrected.request.body.litterQuantityKg).toBe(correctedQuantity);
    const litterEstimate = { quantityKg: correctedQuantity, ratePerKg: '1', amount };
    corrected.flush({
      ...accepted,
      litterMode: 'ESTIMATE_PENDING',
      litterAmount: '0',
      litterEstimate,
      subtotal: '159000',
      total: '158000',
    });
    fixture.detectChanges();
    expect(host.querySelector('mat-hint[role="alert"]')).toBeNull();
    expect(estimateText()).toContain('9.007.199.254.740.992.000,375 kg');

    host.querySelector<HTMLButtonElement>('[data-practice="quote-include-estimate"]')!.click();
    fixture.detectChanges();
    const confirmed = previewRequest();
    expect(confirmed.request.body).toMatchObject({
      litterQuantityKg: correctedQuantity,
      litterMode: 'ESTIMATE_ACCEPTED',
    });
    confirmed.flush({
      ...accepted,
      litterAmount: amount,
      litterEstimate,
      subtotal: '9007199254741151000',
      total: '9007199254741150000',
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()?.request.litterQuantityKg).toBe(correctedQuantity);
  });

  it.each([false, true])(
    'counts litter once after rounding a pending estimate (rate available: %s)',
    (available) => {
      const price = new FirstPriceEditor();
      const pricing = fixture.componentInstance;
      pricing.rounded.subscribe((selection) => price.round(selection));
      pricing.draftChange.subscribe((draft) => price.update(draft));
      fixture.componentRef.setInput('firstPrice', true);
      previewRequest().flush(accepted);
      fixture.detectChanges();

      pricing.selectLitter('ESTIMATE_PENDING');
      fixture.detectChanges();
      const upper = available
        ? { total: '170000', adjustmentAmount: '500' }
        : { total: '160000', adjustmentAmount: '1000' };
      previewRequest().flush({
        ...accepted,
        litterMode: 'ESTIMATE_PENDING',
        litterAmount: '0',
        litterEstimate: available
          ? accepted.litterEstimate
          : { quantityKg: '1.5', ratePerKg: null, amount: null },
        subtotal: '159000',
        total: '159000',
        rounding: {
          baseAmount: available ? '169500' : '159000',
          includesLitterEstimate: available,
          upper,
          lower: null,
        },
      });
      fixture.detectChanges();
      expect(price.request()).toBeNull();
      pricing.applyRounding(upper);
      fixture.detectChanges();
      if (!available) {
        expect(price.request()).toBeNull();
        pricing.selectLitter('AMOUNT');
        pricing.litterAmount.set('10500');
        fixture.detectChanges();
      }
      previewRequest().flush({
        ...accepted,
        litterMode: available ? 'ESTIMATE_ACCEPTED' : 'AMOUNT',
        total: '169500',
      });
      fixture.detectChanges();
      expect(price.request()).toEqual({
        agreedAmount: available ? '170000' : '170500',
        reasonCode: 'ROUNDING',
      });
      fixture.componentRef.setInput('basis', { ...basis, catCount: 2 });
      fixture.detectChanges();
      previewRequest().flush({ ...accepted, subtotal: '169500' });
      fixture.detectChanges();
      expect(price.request()).toEqual({
        agreedAmount: available ? '170000' : '170500',
        reasonCode: 'ROUNDING',
      });
    },
  );

  it('requires explicit acceptance if a reopened estimate costs more', () => {
    previewRequest().flush(repriced);
    fixture.detectChanges();

    verifyPendingEstimate();
    const resubmit = previewRequest();
    expect(resubmit.request.body.litterMode).toBe('ESTIMATE_ACCEPTED');
    resubmit.flush(repriced);
    fixture.detectChanges();

    expect(fixture.componentInstance.draft()?.preview.total).toBe('170000');
  });

  it('keeps acceptance after a transfer edit and asks again when the next refresh reprices litter', () => {
    previewRequest().flush(accepted);
    fixture.detectChanges();

    fixture.componentRef.setInput('basis', { ...basis, arrivalTransferRequired: true });
    fixture.detectChanges();
    const transfer = previewRequest();
    expect(transfer.request.body).toMatchObject({
      arrivalTransferRequired: true,
      litterMode: 'ESTIMATE_ACCEPTED',
    });
    transfer.flush({
      ...accepted,
      transferRate: '5000',
      transferAmount: '5000',
      subtotal: '174500',
      total: '173500',
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()?.preview.total).toBe('173500');

    fixture.componentInstance.refresh();
    fixture.detectChanges();
    previewRequest().flush({
      ...repriced,
      transferRate: '5000',
      transferAmount: '5000',
      subtotal: '176000',
      total: '175000',
    });
    fixture.detectChanges();

    verifyPendingEstimate();
    previewRequest().flush({
      ...repriced,
      transferRate: '5000',
      transferAmount: '5000',
      subtotal: '176000',
      total: '175000',
    });
  });

  it('only exposes a calculation without a nightly suggestion to callers that allow manual pricing', () => {
    const noRate = {
      ...accepted,
      version: 'no-rate',
      rateOptions: [],
      selectedRateEffectiveFrom: null,
      nightlyAmount: null,
      accommodationAmount: null,
      subtotal: null,
      total: null,
    };
    previewRequest().flush(noRate);
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()).toBeNull();

    fixture.componentRef.setInput('firstPrice', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()?.preview.version).toBe('no-rate');

    fixture.componentInstance.refresh();
    fixture.detectChanges();
    const tiedQuote = {
      ...noRate,
      rateOptions: [
        { effectiveFrom: '1000-01-01', nights: 1, nightlyRate: '53000' },
        { effectiveFrom: '2026-12-17', nights: 1, nightlyRate: null },
      ],
      rateTie: true,
    };
    previewRequest().flush(tiedQuote);
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()).toBeNull();

    const rates = (fixture.nativeElement as HTMLElement).querySelector('select')!;
    expect(rates.options[1].textContent).toContain('Tarifa inicial');
    expect(rates.options[1].textContent).not.toContain('1000');
    rates.value = '2026-12-17';
    rates.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const selected = previewRequest();
    expect(selected.request.body.selectedRateEffectiveFrom).toBe('2026-12-17');
    selected.flush({
      ...tiedQuote,
      version: 'period-selected',
      selectedRateEffectiveFrom: '2026-12-17',
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()?.preview.version).toBe('period-selected');
  });

  function previewRequest() {
    return http.expectOne({ method: 'POST', url: '/api/stays/quote-preview' });
  }

  function verifyPendingEstimate(): void {
    const pending = previewRequest();
    expect(pending.request.body).toMatchObject({
      litterMode: 'ESTIMATE_PENDING',
      litterQuantityKg: '1.5',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    });
    const withTransfer = pending.request.body.arrivalTransferRequired;
    pending.flush({
      ...repriced,
      version: 'pending',
      litterMode: 'ESTIMATE_PENDING',
      litterAmount: '0',
      transferRate: withTransfer ? '5000' : null,
      transferAmount: withTransfer ? '5000' : '0',
      subtotal: withTransfer ? '164000' : '159000',
      total: withTransfer ? '163000' : '158000',
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.draft()).toBeNull();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('$\u00a012.000');
    const includeEstimate = [...host.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Incluir importe estimado',
    )!;
    includeEstimate.click();
    fixture.detectChanges();
  }
});
