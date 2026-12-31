import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { I18nService } from '../../../../core/i18n/i18n.service';
import type { StayQuotePreview } from '../../models/stay-quote.model';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { AgreedAmountCorrectionDialog } from './agreed-amount-correction-dialog';

describe('AgreedAmountCorrectionDialog', () => {
  const stay = { stayId: 's1', agreedAmount: '20', catIds: ['cat-1'], totalPaid: '0' } as Stay;
  const api = {
    correctAgreedAmount: vi.fn(),
    previewPendingPrice: vi.fn(),
    previewQuote: vi.fn(),
    previewFirstPrice: vi.fn(),
    agreeFirstPrice: vi.fn(),
  };
  const pendingStay = { ...stay, agreedAmount: null, pricePending: true };
  const preview = {
    version: 'preview-1',
    previouslyAgreed: false,
    numberOfNights: 2,
    retainedNightlyRate: '50',
    accommodationSuggestedAmount: '100',
    arrivalTransferRequired: true,
    departureTransferRequired: false,
    transferWaived: false,
    retainedTransferRate: '20',
    transferSuggestedAmount: '20',
    suggestedAmount: '120',
  };
  const ref = { close: vi.fn(), disableClose: false };
  beforeEach(async () => {
    vi.resetAllMocks();
    api.previewQuote.mockReturnValue(of({ total: null }));
    ref.disableClose = false;
    await TestBed.configureTestingModule({
      imports: [AgreedAmountCorrectionDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: stay },
        { provide: MatDialogRef, useValue: ref },
        { provide: StayApiService, useValue: api },
      ],
    }).compileComponents();
  });
  it('allows numeric no-op without reason and preserves the exact entered string', () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('020');
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '020',
      reason: null,
    });
  });
  it('does not require a whitespace-only reason when the agreement is unchanged', async () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    const reason = fixture.nativeElement.querySelector(
      '[name="correctionReason"]',
    ) as HTMLTextAreaElement;
    reason.value = ' \n ';
    reason.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button[type="submit"]').click();
    fixture.detectChanges();
    expect(reason.closest('mat-form-field')?.querySelector('mat-error')).toBeNull();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '20',
      reason: null,
    });
  });

  it('keeps the price draft available across reordering but blocks a same-name replacement', () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const opening = {
      ...stay,
      catIds: ['cat-1', 'cat-2'],
      cats: [
        { catId: 'cat-1', name: 'Luna' },
        { catId: 'cat-2', name: 'Tilo' },
      ],
    };
    const currentStay = signal<Stay>(opening);
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...opening, currentStay } });
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('30');
    component.reason.set('Signed adjustment');

    const reordered = { ...opening, catIds: ['cat-2', 'cat-1'], cats: [...opening.cats].reverse() };
    currentStay.set(reordered);
    expect(component.confirmationBlocked()).toBe(false);

    currentStay.set({
      ...opening,
      catIds: ['cat-3', 'cat-2'],
      cats: [{ catId: 'cat-3', name: 'Luna' }, opening.cats[1]],
    });
    expect(component.confirmationBlocked()).toBe(true);
    component.submit();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    expect(component.amount()).toBe('30');

    currentStay.set(reordered);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledExactlyOnceWith('s1', {
      agreedAmount: '30',
      reason: 'Signed adjustment',
    });
  });

  it('retains the correction draft through a failed refresh and an updated payment floor', () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const currentStay = signal<Stay>(stay);
    const confirmation = signal<'loading' | 'failed' | null>('loading');
    const retryConfirmation = vi.fn();
    TestBed.overrideProvider(MAT_DIALOG_DATA, {
      useValue: { ...stay, currentStay, confirmation, retryConfirmation },
    });
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('30');
    component.reason.set('Signed adjustment');
    component.submit();
    confirmation.set('failed');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    expect(retryConfirmation).toHaveBeenCalledOnce();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();

    currentStay.set({ ...stay, totalPaid: '15', remainingAmount: '5' });
    confirmation.set(null);
    component.submit();
    expect(component.needsReview()).toBe(true);
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledExactlyOnceWith('s1', {
      agreedAmount: '30',
      reason: 'Signed adjustment',
    });
  });

  it('keeps an old confirmation draft open when the pending price was agreed elsewhere', () => {
    api.previewPendingPrice.mockReturnValue(of(preview));
    const currentStay = signal<Stay>(pendingStay);
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...pendingStay, currentStay } });
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('120');
    currentStay.set({ ...stay, pricePending: false, agreedAmount: '159' });
    component.reviewCurrentAmounts(component.currentAmounts());
    component.submit();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      component.text().stays.pricingPage.agreementContextChanged,
    );
    expect(component.amount()).toBe('120');
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    expect(api.agreeFirstPrice).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('updates the untouched agreed amount without submitting the older prefill', () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    api.previewQuote.mockReturnValue(of({ total: '30000' }));
    const opening = { ...stay, agreedAmount: '30000', remainingAmount: '30000' };
    const currentStay = signal<Stay>(opening);
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...opening, currentStay } });
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.reason.set('Keep the reason for my correction');
    expect(component.correctionSuggestion()).toBeNull();
    currentStay.set({ ...opening, agreedAmount: '50000', remainingAmount: '50000' });
    component.reviewCurrentAmounts(component.currentAmounts());
    component.submit();

    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    expect(component.amount()).toBe('50000');
    expect(component.reason()).toBe('Keep the reason for my correction');
    expect(ref.close).not.toHaveBeenCalled();
    expect(component.correctionSuggestion()).toBe('30000');

    // Choosing the reference is an explicit proposal, even if a later server value matches it.
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.use-suggestion').click();
    currentStay.set({ ...opening });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.price-breakdown')?.textContent).toContain(
      component.text().stays.pricing.agreement,
    );
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    currentStay.set({ ...opening, agreedAmount: '60000', remainingAmount: '60000' });
    expect(component.amount()).toBe('30000');
    component.submit();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledExactlyOnceWith('s1', {
      agreedAmount: '30000',
      reason: 'Keep the reason for my correction',
    });
  });
  it('requires reason for real changes and locks duplicate submissions', () => {
    const pending = new Subject<Stay>();
    api.correctAgreedAmount.mockReturnValue(pending);
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('21');
    component.submit();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    component.reason.set('Signed');
    component.submit();
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    expect(ref.disableClose).toBe(true);
    pending.next({ ...stay, agreedAmount: '21' });
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ agreedAmount: '21' }));
  });
  it('explains an empty or whitespace-only correction reason and accepts editable text', async () => {
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('21');
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const reason = root.querySelector<HTMLTextAreaElement>('[name="correctionReason"]')!;
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    for (const value of ['', '   ', ' \n ']) {
      reason.value = value;
      reason.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      submit.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(reason.value).toBe(value);
      expect(reason.closest('mat-form-field')?.querySelector('mat-error')?.textContent).toContain(
        component.text().stays.pricing.errors.correctionReasonRequired,
      );
      expect(document.activeElement).toBe(reason);
      expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    }
    reason.value = ' Signed ';
    reason.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(reason.closest('mat-form-field')?.querySelector('mat-error')).toBeNull();
    submit.click();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '21',
      reason: 'Signed',
    });
  });
  it('reveals missing input and a rejected amount while preserving the correction until explicit retry', async () => {
    api.correctAgreedAmount
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Agreed amount cannot be lower than active payments' },
            }),
        ),
      )
      .mockReturnValueOnce(of({ ...stay, agreedAmount: '30' }));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('10');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('button[type="submit"]').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[name="correctionReason"]'),
    );
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();
    component.reason.set('Agreed with family');
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-practice="agreement-form-error"] [role="alert"]'),
    );
    const rejection = component.error();
    component.pricePending.set(true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-practice="agreement-form-error"]'),
    ).toBeNull();
    expect(component.amount()).toBe('10');
    component.pricePending.set(false);
    fixture.detectChanges();
    expect(component.error()).toBe(rejection);
    expect(
      fixture.nativeElement.querySelector('[data-practice="agreement-form-error"]'),
    ).not.toBeNull();
    component.reason.set('Agreed with family today');
    expect(component.error()).toBe(rejection);
    component.setAmount('30');
    expect(component.error()).toBeNull();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenLastCalledWith('s1', {
      agreedAmount: '30',
      reason: 'Agreed with family today',
    });
  });
  it('keeps an operation failure when the amount changes or a local validation stops a retry', () => {
    api.correctAgreedAmount.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('21');
    component.reason.set('Reason');
    component.submit();
    const failure = component.error();
    component.pricePending.set(true);
    expect(component.visibleError()).toBe(failure);
    component.pricePending.set(false);
    component.setAmount('22');
    component.reason.set('');
    component.submit();
    expect(component.error()).toBe(failure);
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
  });
  it('can explicitly mark the price pending after an amount rejection', () => {
    api.correctAgreedAmount
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Agreed amount cannot be lower than active payments' },
            }),
        ),
      )
      .mockReturnValueOnce(of(stay));
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('10');
    component.reason.set('Agreed with family');
    component.submit();
    component.pricePending.set(true);
    expect(component.visibleError()).toBeNull();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenLastCalledWith('s1', {
      pricePending: true,
      reason: 'Agreed with family',
    });
  });
  it('refreshes current amounts after a floor rejection and preserves the draft for review', () => {
    const currentStay = signal<Stay>({
      ...stay,
      agreedAmount: '80',
      totalPaid: '50',
      remainingAmount: '30',
    });
    const confirmation = signal<'loading' | 'failed' | null>(null);
    const retryConfirmation = vi.fn(() => confirmation.set('loading'));
    TestBed.overrideProvider(MAT_DIALOG_DATA, {
      useValue: { ...currentStay(), currentStay, confirmation, retryConfirmation },
    });
    api.correctAgreedAmount
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: 'Agreed amount cannot be lower than active payments',
            }),
        ),
      )
      .mockReturnValueOnce(of(stay));
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('60');
    component.reason.set('Agreed with family');
    component.submit();
    expect(retryConfirmation).toHaveBeenCalledTimes(1);
    expect(component.confirmationBlocked()).toBe(true);
    expect(component.error()).toBe(component.text().stays.payments.errors.activeFloor);
    currentStay.set({ ...currentStay(), totalPaid: '70', remainingAmount: '10' });
    confirmation.set(null);
    expect(component.needsReview()).toBe(true);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    expect(component.amount()).toBe('60');
    expect(component.reason()).toBe('Agreed with family');
    component.reviewCurrentAmounts(component.currentAmounts());
    expect(component.needsReview()).toBe(false);
    expect(component.error()).toBe(component.text().stays.payments.errors.activeFloor);
    component.setAmount('75');
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenLastCalledWith('s1', {
      agreedAmount: '75',
      reason: 'Agreed with family',
    });
  });
  it('does not request another review when a floor rejection refresh finds unchanged amounts', () => {
    const retryConfirmation = vi.fn();
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...stay, retryConfirmation } });
    api.correctAgreedAmount.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Agreed amount cannot be lower than active payments',
          }),
      ),
    );
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('10');
    component.reason.set('Reason');
    component.submit();
    expect(retryConfirmation).toHaveBeenCalledTimes(1);
    expect(component.needsReview()).toBe(false);
    expect(component.confirmationBlocked()).toBe(false);
  });
  it.each([
    [false, false],
    [true, false],
    [false, true],
  ])(
    'reveals updated amounts without interrupting an edit (moved focus: %s; pending: %s)',
    async (moved, pending) => {
      const opening = { ...stay, agreedAmount: '80', totalPaid: '50', remainingAmount: '30' };
      const currentStay = signal<Stay>(opening);
      const confirmation = signal<'loading' | 'failed' | null>(null);
      TestBed.overrideProvider(MAT_DIALOG_DATA, {
        useValue: {
          ...opening,
          currentStay,
          confirmation,
          retryConfirmation: () => confirmation.set('loading'),
        },
      });
      api.correctAgreedAmount.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: 'Agreed amount cannot be lower than active payments',
            }),
        ),
      );
      const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
      const component = fixture.componentInstance;
      component.setAmount('60');
      component.reason.set('Reason');
      fixture.detectChanges();
      await fixture.whenStable();
      component.submit();
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      const error = root.querySelector<HTMLElement>(
        '[data-practice="agreement-form-error"] [role="alert"]',
      )!;
      expect(document.activeElement).toBe(error);
      const reason = root.querySelector<HTMLTextAreaElement>('[name="correctionReason"]')!;
      if (moved) reason.focus();
      currentStay.set({ ...opening, totalPaid: '70', remainingAmount: '10' });
      confirmation.set(null);
      fixture.detectChanges();
      await fixture.whenStable();
      const review = root.querySelector<HTMLElement>('[data-agreement-review] [role="alert"]')!;
      expect(review).not.toBeNull();
      expect(document.activeElement).toBe(moved ? reason : review);
      expect(error.isConnected).toBe(true);
      if (pending) {
        component.pricePending.set(true);
        fixture.detectChanges();
      }
      const reviewButton = review.querySelector<HTMLButtonElement>('button')!;
      reviewButton.focus();
      reviewButton.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        root.querySelector(pending ? '[name="correctionReason"]' : '[name="agreedAmount"]'),
      );
      expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    },
  );
  it('keeps the rejection and draft while a refresh fails and can be retried', async () => {
    const currentStay = signal<Stay>({
      ...stay,
      agreedAmount: '80',
      totalPaid: '50',
      remainingAmount: '30',
    });
    const confirmation = signal<'loading' | 'failed' | null>(null);
    const retryConfirmation = vi.fn(() => confirmation.set('loading'));
    TestBed.overrideProvider(MAT_DIALOG_DATA, {
      useValue: { ...currentStay(), currentStay, confirmation, retryConfirmation },
    });
    api.correctAgreedAmount.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Agreed amount cannot be lower than active payments',
          }),
      ),
    );
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('60');
    component.reason.set('Reason');
    component.submit();
    confirmation.set('failed');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.error()).toBe(component.text().stays.payments.errors.activeFloor);
    expect(component.confirmationBlocked()).toBe(true);
    component.setAmount('75');
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(1);
    const retry = fixture.nativeElement.querySelector('app-ui-state button') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    retry.click();
    expect(retryConfirmation).toHaveBeenCalledTimes(2);
    expect(component.amount()).toBe('75');
    expect(component.reason()).toBe('Reason');
  });
  it('protects correction fields while saving and restores the draft on failure', async () => {
    const pending = new Subject<Stay>();
    api.correctAgreedAmount.mockReturnValue(pending);
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    const component = fixture.componentInstance;
    component.setAmount('21');
    component.reason.set('Signed');
    fixture.detectChanges();
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    const amount = fixture.nativeElement.querySelector('[name="agreedAmount"]') as HTMLInputElement;
    const reason = fixture.nativeElement.querySelector(
      '[name="correctionReason"]',
    ) as HTMLTextAreaElement;
    const pendingToggle = fixture.nativeElement.querySelector(
      'mat-checkbox input',
    ) as HTMLInputElement;
    expect([amount.disabled, reason.disabled, pendingToggle.disabled]).toEqual([true, true, true]);
    pending.error(new Error('offline'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect([amount.disabled, reason.disabled, pendingToggle.disabled]).toEqual([
      false,
      false,
      false,
    ]);
    expect(component.amount()).toBe('21');
    expect(component.reason()).toBe('Signed');
  });
  it('lets the operator adopt a different current suggestion with a written correction', async () => {
    api.previewQuote.mockReturnValue(of({ total: '25' }));
    api.correctAgreedAmount.mockReturnValue(of({ ...stay, agreedAmount: '25' }));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const useSuggestion = fixture.nativeElement.querySelector(
      '.use-suggestion',
    ) as HTMLButtonElement;

    expect(component.amount()).toBe('20');
    useSuggestion.click();
    expect(component.amount()).toBe('25');
    component.submit();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();

    component.reason.set('Changed dates');
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '25',
      reason: 'Changed dates',
    });
  });
  it('uses a quick reason on the first price after a deposit', async () => {
    const newPendingStay = {
      ...pendingStay,
      firstPricePending: true,
      startAt: '2027-01-03T10:00:00',
      endAt: '2027-01-05T10:00:00',
      totalPaid: '80',
    };
    const quote: StayQuotePreview = {
      version: 'first-price-version',
      numberOfNights: 2,
      rateOptions: [],
      rateTie: false,
      selectedRateEffectiveFrom: null,
      nightlyAmount: '50',
      accommodationAmount: '100',
      transferRate: null,
      transferAmount: '0',
      transferRateUnavailable: false,
      litterMode: 'OMITTED',
      litterAmount: '0',
      litterEstimate: null,
      adjustmentAmount: '0',
      adjustmentReason: null,
      subtotal: '100',
      total: '100',
      rounding: null,
    };
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: newPendingStay });
    TestBed.inject(I18nService).language.set('es');
    api.previewFirstPrice.mockReturnValue(of(quote));
    api.agreeFirstPrice.mockReturnValue(of({ ...newPendingStay, agreedAmount: '90' }));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const component = fixture.componentInstance;

    const quoteRate = fixture.nativeElement.querySelector(
      '[data-quote-field="rate"]',
    ) as HTMLSelectElement;
    component.submitting.set(true);
    fixture.detectChanges();
    expect(quoteRate.matches(':disabled')).toBe(true);
    component.submitting.set(false);
    fixture.detectChanges();
    expect(quoteRate.matches(':disabled')).toBe(false);

    expect(fixture.nativeElement.querySelector('#quote-custom-total')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-first-price-fields input').value).toBe('100');
    component.price.choose({ agreedAmount: '70', reasonCode: 'DISCOUNT' });
    fixture.detectChanges();
    const buttons = () =>
      Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));
    buttons()
      .find((button) => button.textContent.trim() === 'Redondear')!
      .click();
    fixture.detectChanges();
    buttons()
      .find((button) => button.textContent.trim() === 'Mantener importe exacto')!
      .click();
    expect(component.price.request()).toEqual({ agreedAmount: '100' });
    component.price.choose({ agreedAmount: '70', reasonCode: 'DISCOUNT' });
    fixture.detectChanges();
    const confirm = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    confirm.click();
    fixture.detectChanges();
    expect(api.agreeFirstPrice).not.toHaveBeenCalled();
    const content = fixture.nativeElement as HTMLElement;
    expect(content.querySelector('app-first-price-fields mat-hint')?.textContent).toContain(
      component.text().stays.payments.errors.activeFloor,
    );
    expect(document.activeElement).toBe(content.querySelector('app-first-price-fields input'));

    component.price.choose({ agreedAmount: '90' });
    fixture.detectChanges();
    expect(confirm.disabled).toBe(false);
    confirm.click();
    fixture.detectChanges();
    expect(api.agreeFirstPrice).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(content.querySelector('app-first-price-fields mat-select'));
    expect(content.querySelector('app-first-price-fields mat-hint')?.textContent).toContain(
      component.text().stays.pricing.errors.reasonRequired,
    );

    component.price.choose({ agreedAmount: '90', reasonCode: 'OTHER', reason: ' \n ' });
    fixture.detectChanges();
    await fixture.whenStable();
    confirm.click();
    fixture.detectChanges();
    const otherReason = content.querySelector<HTMLTextAreaElement>(
      '[data-price-field="otherReason"]',
    )!;
    expect(otherReason.value).toBe(' \n ');
    expect(document.activeElement).toBe(otherReason);
    expect(otherReason.closest('mat-form-field')?.querySelector('[role="alert"]')).not.toBeNull();
    expect(api.agreeFirstPrice).not.toHaveBeenCalled();

    component.price.choose({ agreedAmount: '90', reasonCode: 'OTHER', reason: ' Agreed ' });
    expect(component.price.request()).toEqual({
      agreedAmount: '90',
      reasonCode: 'OTHER',
      reason: 'Agreed',
    });
    component.price.choose({ agreedAmount: '90', reasonCode: 'DISCOUNT' });
    component.submit();
    expect(api.previewPendingPrice).not.toHaveBeenCalled();
    expect(api.agreeFirstPrice).toHaveBeenCalledWith('s1', {
      quote: expect.objectContaining({ startAt: newPendingStay.startAt, catCount: 1 }),
      quoteVersion: 'first-price-version',
      pricingDecision: { agreedAmount: '90', reasonCode: 'DISCOUNT' },
    });
  });

  it('refreshes a first price rejected after another payment and requires review before retry', async () => {
    const opening = {
      ...pendingStay,
      firstPricePending: true,
      totalPaid: '20',
      startAt: '2027-01-03T10:00:00',
      endAt: '2027-01-05T10:00:00',
    };
    const currentStay = signal<Stay>(opening);
    const confirmation = signal<'loading' | 'failed' | null>(null);
    const retryConfirmation = vi.fn(() => confirmation.set('loading'));
    TestBed.overrideProvider(MAT_DIALOG_DATA, {
      useValue: { ...opening, currentStay, confirmation, retryConfirmation },
    });
    api.previewFirstPrice.mockReturnValue(
      of({
        version: 'v1',
        numberOfNights: 2,
        rateOptions: [],
        rateTie: false,
        selectedRateEffectiveFrom: null,
        nightlyAmount: '50',
        accommodationAmount: '100',
        transferRate: null,
        transferAmount: '0',
        transferRateUnavailable: false,
        litterMode: 'OMITTED',
        litterAmount: '0',
        litterEstimate: null,
        adjustmentAmount: '0',
        adjustmentReason: null,
        subtotal: '100',
        total: '100',
        rounding: null,
      }),
    );
    api.agreeFirstPrice
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: 'Agreed amount cannot be lower than active payments',
            }),
        ),
      )
      .mockReturnValueOnce(of({ ...opening, agreedAmount: '75' }));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    component.price.choose({ agreedAmount: '60', reasonCode: 'SPECIAL_PRICE' });
    fixture.detectChanges();
    component.submit();
    expect(retryConfirmation).toHaveBeenCalledTimes(1);
    expect(component.error()).toBe(component.text().stays.payments.errors.activeFloor);
    currentStay.set({ ...opening, totalPaid: '70' });
    confirmation.set(null);
    expect(component.needsReview()).toBe(true);
    component.submit();
    expect(api.agreeFirstPrice).toHaveBeenCalledTimes(1);
    expect(component.price.decision()).toEqual({ agreedAmount: '60', reasonCode: 'SPECIAL_PRICE' });
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const review = root.querySelector<HTMLButtonElement>('[data-agreement-review] button')!;
    review.focus();
    review.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(root.querySelector('[data-price-field="amount"]'));
    component.price.choose({ agreedAmount: '60', reasonCode: 'OTHER', reason: 'Reason' });
    fixture.detectChanges();
    expect(component.error()).toBe(component.text().stays.payments.errors.activeFloor);
    component.price.choose({ agreedAmount: '75', reasonCode: 'SPECIAL_PRICE' });
    fixture.detectChanges();
    expect(component.error()).toBeNull();
    component.submit();
    expect(api.agreeFirstPrice).toHaveBeenCalledTimes(2);
    expect(api.agreeFirstPrice).toHaveBeenLastCalledWith(
      's1',
      expect.objectContaining({
        pricingDecision: { agreedAmount: '75', reasonCode: 'SPECIAL_PRICE' },
      }),
    );
  });

  it('allows a first-price attempt while the preview loads and after a retryable failure', async () => {
    const quote = new Subject<StayQuotePreview>();
    api.previewFirstPrice.mockReturnValue(quote);
    TestBed.overrideProvider(MAT_DIALOG_DATA, {
      useValue: {
        ...pendingStay,
        firstPricePending: true,
        startAt: '2027-01-03T10:00:00',
        endAt: '2027-01-05T10:00:00',
      },
    });
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const content = fixture.nativeElement as HTMLElement;
    const confirm = content.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const status = () => content.querySelector('[data-quote-field="preview"]')!;

    expect(confirm.disabled).toBe(false);
    confirm.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(status());
    expect(status().querySelector('[role="status"]')).not.toBeNull();

    quote.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(confirm.disabled).toBe(false);
    confirm.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(status());
    const retry = status().querySelector('button')!;
    expect(retry).not.toBeNull();
    expect(api.agreeFirstPrice).not.toHaveBeenCalled();

    api.previewFirstPrice.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'STALE_PRICING_CONFIRMATION' },
          }),
      ),
    );
    retry.click();
    fixture.detectChanges();
    expect(confirm.disabled).toBe(true);
    expect(status().querySelector('button')).toBeNull();
  });
  it('explains the saved rates and allows accepting the initial suggestion without a reason', async () => {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: pendingStay });
    api.previewPendingPrice.mockReturnValue(of(preview));
    api.correctAgreedAmount.mockReturnValue(of({ ...stay, agreedAmount: '120' }));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const content: HTMLElement = fixture.nativeElement;
    const button = Array.from(content.querySelectorAll('button')).find(
      (element) =>
        element.textContent.trim() ===
        fixture.componentInstance
          .text()
          .stays.pricing.useSuggestedAmount(fixture.componentInstance.formatAmount('120')),
    );
    expect(content.textContent).toContain(
      fixture.componentInstance.text().stays.pricing.arrivalTransfer,
    );
    expect(content.querySelector('textarea[name="correctionReason"]')).toBeNull();
    button!.click();
    fixture.componentInstance.submit();

    expect(api.previewPendingPrice).toHaveBeenCalledWith('s1');
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '120',
      reason: null,
      expectedPendingPriceVersion: preview.version,
    });
  });
  it('keeps the original transfer amount separate from later schedule changes', async () => {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: pendingStay });
    api.previewPendingPrice.mockReturnValue(
      of({
        ...preview,
        previouslyAgreed: true,
        departureTransferRequired: true,
        transferWaived: true,
      }),
    );
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();

    const content: HTMLElement = fixture.nativeElement;
    const copy = fixture.componentInstance.text().stays.pricing;
    const labels = [
      copy.arrivalTransfer,
      copy.departureTransfer,
      copy.transferWaived,
      copy.transfer,
    ];
    const transfers = Array.from(content.querySelectorAll('dt'))
      .filter((term) => labels.includes(term.textContent.trim()))
      .map((term) => [term.textContent.trim(), term.nextElementSibling?.textContent?.trim()]);
    expect(transfers).toEqual([[copy.transfer, fixture.componentInstance.formatAmount('20')]]);
  });
  it('reloads a stale price breakdown while keeping the manual amount and reason', () => {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: pendingStay });
    api.previewPendingPrice
      .mockReturnValueOnce(of(preview))
      .mockReturnValueOnce(of({ ...preview, version: 'preview-2', suggestedAmount: '170' }));
    api.correctAgreedAmount
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { code: 'STALE_PRICING_CONFIRMATION' },
            }),
        ),
      )
      .mockReturnValueOnce(of({ ...stay, agreedAmount: '150' }));
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('150');
    component.submit();
    expect(api.correctAgreedAmount).not.toHaveBeenCalled();

    component.reason.set('Rounded amount');
    component.submit();
    expect(api.previewPendingPrice).toHaveBeenCalledTimes(2);
    expect(component.error()).toBe(component.text().stays.pricing.staleUpdate);
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenLastCalledWith('s1', {
      agreedAmount: '150',
      reason: 'Rounded amount',
      expectedPendingPriceVersion: 'preview-2',
    });
  });
  it('shows the known choice collapsed and confirms an override with the server rate', async () => {
    const cats = [{ catId: 'cat-1', name: 'Milo' }];
    const initial = {
      ...preview,
      suggestedAmount: '144',
      litter: {
        ratePerKg: '24',
        rateUnavailable: false,
        subtotal: '24',
        cats: [
          { catId: 'cat-1', choice: 'HALF', kgPerDay: '0.5', totalKg: '1', suggestedAmount: '24' },
        ],
      },
    };
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...pendingStay, cats } });
    const editedCat = { ...initial.litter.cats[0], choice: 'ONE', kgPerDay: '1', totalKg: '2' };
    api.previewPendingPrice.mockReturnValueOnce(of(initial)).mockReturnValueOnce(
      of({
        ...initial,
        version: 'preview-2',
        suggestedAmount: '168',
        litter: {
          ...initial.litter,
          subtotal: '48',
          cats: [{ ...editedCat, suggestedAmount: '48' }],
        },
      }),
    );
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const copy = fixture.componentInstance.text().stays.pricing.litter;
    expect(root.textContent).toContain(copy.choices.HALF);
    expect(root.querySelector('[data-litter-cat="cat-1"]')).toBeNull();
    const change = [...root.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === copy.change,
    );
    change!.click();
    await fixture.whenStable();
    const choice = root.querySelector<HTMLSelectElement>('[data-litter-cat="cat-1"]')!;
    expect(choice?.value).toBe('HALF');
    choice.value = 'ONE';
    choice.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(api.previewPendingPrice).toHaveBeenLastCalledWith('s1', {
      litterChoices: { 'cat-1': 'ONE' },
    });
    expect(api.previewPendingPrice).toHaveBeenCalledTimes(2);
    fixture.componentInstance.setAmount('168');
    fixture.componentInstance.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '168',
      reason: null,
      expectedPendingPriceVersion: 'preview-2',
      litterChoices: { 'cat-1': 'ONE' },
    });
  });
  it('shows an unresolved litter choice while allowing a manual amount', async () => {
    const cats = [{ catId: 'cat-1', name: 'Milo' }];
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { ...pendingStay, cats } });
    api.previewPendingPrice.mockReturnValue(
      of({
        ...preview,
        suggestedAmount: null,
        litter: {
          ratePerKg: null,
          rateUnavailable: false,
          subtotal: null,
          cats: [
            { catId: 'cat-1', choice: null, kgPerDay: null, totalKg: null, suggestedAmount: null },
          ],
        },
      }),
    );
    api.correctAgreedAmount.mockReturnValue(of(stay));
    const fixture = TestBed.createComponent(AgreedAmountCorrectionDialog);
    await fixture.whenStable();
    const content = fixture.nativeElement as HTMLElement;
    const copy = fixture.componentInstance.text().stays.pricing;
    const select = content.querySelector<HTMLSelectElement>('[data-litter-cat="cat-1"]')!;
    expect(select.selectedOptions[0].textContent).toBe(copy.litter.unconfirmed);
    expect(content.querySelector('.use-suggestion')).toBeNull();
    expect(content.textContent).not.toContain(copy.litter.unavailable);
    fixture.componentInstance.setAmount('130');
    fixture.componentInstance.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledWith('s1', {
      agreedAmount: '130',
      reason: null,
      expectedPendingPriceVersion: preview.version,
    });
  });
  it.each([
    [403, null, 'permission'],
    [404, undefined, 'missing'],
    [409, null, 'conflict'],
    [409, { detail: 'below active payment total' }, 'activeFloor'],
    [500, null, 'correctionFailed'],
  ])('maps body-safe HTTP %s failures and unlocks retry', (status, body, key) => {
    api.correctAgreedAmount.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status, error: body })),
    );
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('21');
    component.reason.set('Reason');
    component.submit();
    const errors = {
      ...component.text().stays.payments.errors,
      ...component.text().stays.pricing.errors,
    } as Record<string, string>;
    expect(component.error()).toBe(errors[key]);
    expect(ref.disableClose).toBe(false);
    expect(component.amount()).toBe('21');
  });
  it('preserves failed values and retries to an authoritative success', () => {
    const first = new Subject<Stay>();
    api.correctAgreedAmount
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(of({ ...stay, agreedAmount: '21' }));
    const component = TestBed.createComponent(AgreedAmountCorrectionDialog).componentInstance;
    component.setAmount('21');
    component.reason.set('Signed');
    component.submit();
    first.error(new Error('offline'));
    expect(component.amount()).toBe('21');
    expect(component.reason()).toBe('Signed');
    component.submit();
    expect(api.correctAgreedAmount).toHaveBeenCalledTimes(2);
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ agreedAmount: '21' }));
  });
});
