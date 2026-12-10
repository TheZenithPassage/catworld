import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { I18nService } from '../../../../core/i18n/i18n.service';
import type {
  StayQuoteBasis,
  StayQuotePreview,
  StayQuotePreviewRequest,
} from '../../models/stay-quote.model';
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

    fixture.componentRef.setInput('allowNoSuggestion', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()?.preview.version).toBe('no-rate');

    fixture.componentInstance.refresh();
    fixture.detectChanges();
    const tiedQuote = {
      ...noRate,
      rateOptions: [
        { effectiveFrom: '2026-01-01', nights: 1, nightlyRate: '53000' },
        { effectiveFrom: '2026-12-17', nights: 1, nightlyRate: null },
      ],
      rateTie: true,
    };
    previewRequest().flush(tiedQuote);
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()).toBeNull();

    const rates = (fixture.nativeElement as HTMLElement).querySelector('select')!;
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
    expect(host.textContent).toContain('$ 12.000');
    const includeEstimate = [...host.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Incluir importe estimado',
    )!;
    includeEstimate.click();
    fixture.detectChanges();
  }
});
