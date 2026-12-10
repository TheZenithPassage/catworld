import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { I18nService } from '../../../../core/i18n/i18n.service';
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
    expect(element<HTMLButtonElement>('quote-book').disabled).toBe(true);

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

    clickAction('$ 170.000');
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
