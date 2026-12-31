import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import {
  PaymentActionDialog,
  PaymentActionDialogData,
  type PaymentAvailability,
} from './payment-action-dialog';

describe('PaymentActionDialog', () => {
  const stay = {
    stayId: 's1',
    ownerName: 'Ada',
    cats: [
      { catId: 'c1', name: 'Luna' },
      { catId: 'c2', name: 'Mora' },
    ],
    agreedAmount: '400000',
    totalPaid: '50000',
    remainingAmount: '350000',
  } as Stay;
  const payment = { paymentId: 'p1', amount: '10', state: 'ACTIVE' } as NonNullable<
    PaymentActionDialogData['payment']
  >;
  const api = { registerPayment: vi.fn(), editPayment: vi.fn(), annulPayment: vi.fn() };
  const backdrop = new Subject<MouseEvent>();
  const keys = new Subject<KeyboardEvent>();
  const beforeClosed = new Subject<void>();
  const dialog = { open: vi.fn() };
  const ref = {
    close: vi.fn(),
    disableClose: false,
    backdropClick: () => backdrop,
    keydownEvents: () => keys,
    beforeClosed: () => beforeClosed,
    getState: () => MatDialogState.OPEN,
  };
  async function createFixture(data: PaymentActionDialogData) {
    await TestBed.configureTestingModule({
      imports: [PaymentActionDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: ref },
        { provide: MatDialog, useValue: dialog },
        { provide: StayApiService, useValue: api },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).language.set('es');
    return TestBed.createComponent(PaymentActionDialog);
  }
  async function create(data: PaymentActionDialogData) {
    return (await createFixture(data)).componentInstance;
  }
  beforeEach(() => {
    vi.resetAllMocks();
    ref.disableClose = false;
  });
  afterEach(() => TestBed.resetTestingModule());
  it('protects the payment draft on backdrop and Escape, but closes a clean dialog directly', async () => {
    const component = await create({ stay, mode: 'register' });
    const first = new Subject<boolean>();
    dialog.open.mockReturnValueOnce({ afterClosed: () => first });
    component.setAmount('30000');
    component.note.set('Transferencia');
    backdrop.next(new MouseEvent('click'));
    expect(dialog.open).toHaveBeenCalledOnce();
    first.next(false);
    first.complete();
    expect(ref.close).not.toHaveBeenCalled();
    expect(component.amount()).toBe('30000');
    expect(component.note()).toBe('Transferencia');
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(true) });
    keys.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(dialog.open).toHaveBeenCalledTimes(2);
    expect(ref.close).toHaveBeenCalledOnce();
    expect(api.registerPayment).not.toHaveBeenCalled();
  });
  it('closes without confirmation after restoring the original amount', async () => {
    const component = await create({ stay, mode: 'edit', payment });
    component.setAmount('500');
    component.setAmount(payment.amount);
    component.dismiss();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(ref.close).toHaveBeenCalledOnce();
  });
  it.each([
    { mode: 'register', invalidField: '[name="paymentAmount"]' },
    { mode: 'edit', invalidField: '[name="paymentReason"]' },
    { mode: 'annul', invalidField: '[name="paymentReason"]' },
  ] as const)(
    'focuses the invalid field in $mode without sending a payment request',
    async ({ mode, invalidField }) => {
      const fixture = await createFixture({ stay, mode, payment });
      if (mode === 'edit') fixture.componentInstance.setAmount('20');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.nativeElement.classList.contains('payment-error-layout')).toBe(false);
      fixture.nativeElement.querySelector('button[type="submit"]').click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.nativeElement.classList.contains('payment-error-layout')).toBe(true);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector(invalidField));
      expect(api.registerPayment).not.toHaveBeenCalled();
      expect(api.editPayment).not.toHaveBeenCalled();
      expect(api.annulPayment).not.toHaveBeenCalled();
    },
  );
  it('shapes exact register strings and closes only with the authoritative Stay', async () => {
    api.registerPayment.mockReturnValue(of(stay));
    const component = await create({ stay, mode: 'register' });
    component.setAmount('9999999999999999999');
    component.paymentDate.set('2026-08-23');
    component.note.set('  cash  ');
    component.submit();
    expect(api.registerPayment).toHaveBeenCalledWith('s1', {
      amount: '9999999999999999999',
      paymentDate: '2026-08-23',
      note: 'cash',
    });
    expect(ref.close).toHaveBeenCalledWith(stay);
  });

  it.each([0, 502])(
    'allows only history inspection after an unknown result (HTTP %s)',
    async (status) => {
      api.registerPayment
        .mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 409, error: 'Payment exceeds the balance' }),
          ),
        )
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));
      const fixture = await createFixture({ stay, mode: 'register' });
      const component = fixture.componentInstance;
      component.setAmount('600000');
      component.paymentDate.set('2026-08-23');
      component.note.set('Transferencia');
      component.submit();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.classList.contains('payment-error-layout')).toBe(true);
      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('[data-practice="payment-form-error"] [role="alert"]'),
      );
      expect(component.submitDisabled()).toBe(false);
      expect(component.submitting()).toBe(false);
      expect(component.note()).toBe('Transferencia');
      const rejected = component.error();
      component.note.set('Efectivo');
      component.paymentDate.set('2026-08-24');
      expect(component.error()).toBe(rejected);
      component.note.set('Transferencia');
      component.paymentDate.set('2026-08-23');
      component.setAmount('25000');
      expect(component.error()).toBeNull();
      component.submit();
      fixture.detectChanges();
      expect(component.error()).toBeNull();
      expect(component.submitDisabled()).toBe(true);
      expect(ref.disableClose).toBe(true);
      component.dismiss();
      expect(ref.close).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('button[type="submit"]')).toBeNull();
      component.submit();
      expect(api.registerPayment).toHaveBeenCalledTimes(2);
      fixture.nativeElement.querySelector('mat-dialog-actions button').click();
      expect(ref.close).toHaveBeenCalledWith({
        verifyRegistration: { amount: '25000', paymentDate: '2026-08-23', note: 'Transferencia' },
      });
      expect(api.registerPayment).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps the existing submit target for the isolated practice exercise', async () => {
    api.registerPayment.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const fixture = await createFixture({ stay, mode: 'register', practice: true });
    const component = fixture.componentInstance;
    component.setAmount('25000');
    component.paymentDate.set('2026-08-23');
    component.submit();
    fixture.detectChanges();

    expect(component.unconfirmedRegistration()).toBeNull();
    expect(component.error()).toBe(component.text().stays.payments.errors.generic);
    component.setAmount('26000');
    expect(component.error()).toBe(component.text().stays.payments.errors.generic);
    expect(fixture.nativeElement.querySelector('[data-practice="submit-payment"]')).not.toBeNull();
    component.dismiss();
    expect(ref.close).toHaveBeenCalledOnce();
  });
  it('keeps an open payment draft while permission is rechecked and lets the operator retry in place', async () => {
    const availability = signal<PaymentAvailability>('loading');
    const retryAvailability = vi.fn();
    const fixture = await createFixture({
      stay,
      mode: 'register',
      availability,
      retryAvailability,
    });
    const component = fixture.componentInstance;
    component.setAmount('15000');
    component.paymentDate.set('2026-08-23');
    component.note.set('Initial deposit');
    fixture.detectChanges();
    const submit = fixture.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    availability.set('failed');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    expect(retryAvailability).toHaveBeenCalledOnce();
    component.submit();
    expect(api.registerPayment).not.toHaveBeenCalled();

    availability.set('forbidden');
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      component.text().stays.payments.errors.permission,
    );
    expect(component.amount()).toBe('15000');
    expect(component.paymentDate()).toBe('2026-08-23');
    expect(component.note()).toBe('Initial deposit');
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('refreshes a contradictory balance rejection, preserves the draft and requires review', async () => {
    const currentStay = signal({ ...stay, payments: [] });
    const availability = signal<PaymentAvailability>(null);
    const retryAvailability = vi.fn(() => availability.set('loading'));
    api.registerPayment
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: 'Payment amount exceeds the current remaining amount',
            }),
        ),
      )
      .mockReturnValueOnce(
        of({ ...stay, agreedAmount: '60000', totalPaid: '60000', remainingAmount: '0' }),
      );
    const fixture = await createFixture({
      stay,
      mode: 'register',
      currentStay,
      availability,
      retryAvailability,
    });
    const component = fixture.componentInstance;
    component.setAmount('25000');
    component.paymentDate.set('2026-12-15');
    component.note.set('Transferencia');
    component.submit();
    fixture.detectChanges();
    expect(retryAvailability).toHaveBeenCalledOnce();
    expect(component.unconfirmedRegistration()).toBeNull();
    expect(component.submitDisabled()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-practice="payment-balances"]')).toBeNull();

    availability.set('failed');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-practice="payment-balances"]')).toBeNull();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    expect(retryAvailability).toHaveBeenCalledTimes(2);
    currentStay.set({ ...stay, payments: [], agreedAmount: '60000', remainingAmount: '10000' });
    availability.set(null);
    fixture.detectChanges();
    expect(component.needsReview()).toBe(true);
    expect(component.submitDisabled()).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-practice="payment-balances"]').textContent,
    ).toContain('10.000');
    expect([component.amount(), component.paymentDate(), component.note()]).toEqual([
      '25000',
      '2026-12-15',
      'Transferencia',
    ]);
    component.reviewCurrentAmounts(component.currentContext());
    component.setAmount('10000');
    component.submit();
    expect(api.registerPayment).toHaveBeenCalledTimes(2);
    expect(api.registerPayment).toHaveBeenLastCalledWith('s1', {
      amount: '10000',
      paymentDate: '2026-12-15',
      note: 'Transferencia',
    });
  });

  it('keeps an ordinary overpayment simple after confirming unchanged amounts', async () => {
    const availability = signal<PaymentAvailability>(null);
    const retryAvailability = vi.fn(() => availability.set('loading'));
    api.registerPayment.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Payment amount exceeds the current remaining amount',
          }),
      ),
    );
    const fixture = await createFixture({
      stay,
      mode: 'register',
      availability,
      retryAvailability,
    });
    const component = fixture.componentInstance;
    component.setAmount('400000');
    component.paymentDate.set('2026-12-15');
    component.submit();
    expect(retryAvailability).toHaveBeenCalledOnce();
    availability.set(null);
    fixture.detectChanges();
    expect(component.error()).toBe(component.text().stays.payments.errors.registerOverpayment);
    expect(component.submitDisabled()).toBe(false);
    expect(component.needsReview()).toBe(false);
    availability.set('loading');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-practice="payment-balances"]'),
    ).not.toBeNull();
  });

  it.each(['register', 'edit'] as const)(
    'focuses one explanation beside current amounts and returns to the %s draft after review',
    async (mode) => {
      const currentStay = signal({ ...stay, payments: [payment] });
      const availability = signal<PaymentAvailability>(null);
      const retryAvailability = vi.fn(() => availability.set('loading'));
      const rejection = throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Payment amount exceeds the current remaining amount',
          }),
      );
      api.registerPayment.mockReturnValue(rejection);
      api.editPayment.mockReturnValue(rejection);
      const fixture = await createFixture({
        stay: currentStay(),
        currentStay,
        mode,
        payment,
        availability,
        retryAvailability,
      });
      const component = fixture.componentInstance;
      component.setAmount('60000');
      component.paymentDate.set('2026-12-15');
      component.note.set('Nota de prueba');
      component.reason.set('Motivo de prueba');
      fixture.detectChanges();
      const submit = fixture.nativeElement.querySelector(
        'button[type=submit]',
      ) as HTMLButtonElement;
      submit.focus();
      submit.click();
      fixture.detectChanges();
      currentStay.set({ ...currentStay(), agreedAmount: '60000', remainingAmount: '10000' });
      availability.set(null);
      fixture.detectChanges();
      fixture.detectChanges();
      await fixture.whenStable();
      const review = fixture.nativeElement.querySelector('[data-payment-review]');
      expect(document.activeElement).toBe(review.querySelector('[role=alert]'));
      expect(review.textContent).toContain(component.text().stays.pricingPage.amountsChanged);
      expect(review.textContent).toContain(
        mode === 'register'
          ? component.text().stays.payments.errors.registerOverpayment
          : component.text().stays.payments.errors.editOverpayment,
      );
      expect(fixture.nativeElement.querySelectorAll('[role=alert]')).toHaveLength(1);
      const button = review.querySelector('button') as HTMLButtonElement;
      button.focus();
      button.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('[name=paymentAmount]'),
      );
      expect(component.amount()).toBe('60000');
      expect(component.note()).toBe('Nota de prueba');
      expect(component.reason()).toBe('Motivo de prueba');
      expect(api.registerPayment.mock.calls.length + api.editPayment.mock.calls.length).toBe(1);
    },
  );

  it('does not steal focus from the draft when the balance read finishes', async () => {
    const currentStay = signal({ ...stay, payments: [] });
    const availability = signal<PaymentAvailability>(null);
    const retryAvailability = vi.fn(() => availability.set('loading'));
    api.registerPayment.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Payment amount exceeds the current remaining amount',
          }),
      ),
    );
    const fixture = await createFixture({
      stay: currentStay(),
      currentStay,
      mode: 'register',
      availability,
      retryAvailability,
    });
    fixture.componentInstance.setAmount('60000');
    fixture.componentInstance.paymentDate.set('2026-12-15');
    fixture.detectChanges();
    const submit = fixture.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement;
    submit.focus();
    submit.click();
    fixture.detectChanges();
    const note = fixture.nativeElement.querySelector('[name=paymentNote]') as HTMLTextAreaElement;
    note.focus();
    currentStay.set({ ...currentStay(), remainingAmount: '10000' });
    availability.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(note);
  });

  it('focuses a failed balance read and its retry, then the updated review without resending', async () => {
    const currentStay = signal({ ...stay, payments: [] });
    const availability = signal<PaymentAvailability>(null);
    const retryAvailability = vi.fn(() => availability.set('loading'));
    api.registerPayment.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Payment amount exceeds the current remaining amount',
          }),
      ),
    );
    const fixture = await createFixture({
      stay: currentStay(),
      currentStay,
      mode: 'register',
      availability,
      retryAvailability,
    });
    fixture.componentInstance.setAmount('60000');
    fixture.componentInstance.paymentDate.set('2026-12-15');
    fixture.detectChanges();
    const submit = fixture.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement;
    submit.focus();
    submit.click();
    fixture.detectChanges();
    availability.set('failed');
    fixture.detectChanges();
    fixture.detectChanges();
    await fixture.whenStable();
    const failed = fixture.nativeElement.querySelector('[data-payment-refresh-failed]');
    expect(document.activeElement).toBe(failed.querySelector('[role=alert]'));
    expect(fixture.nativeElement.querySelector('[data-practice="payment-balances"]')).toBeNull();
    const retry = failed.querySelector('button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    currentStay.set({ ...currentStay(), remainingAmount: '10000' });
    availability.set(null);
    fixture.detectChanges();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-payment-review] [role=alert]'),
    );
    expect(api.registerPayment).toHaveBeenCalledOnce();
  });

  it('refreshes an overpayment rejection when editing without changing the draft', async () => {
    const currentStay = signal({ ...stay, payments: [payment] });
    const availability = signal<PaymentAvailability>(null);
    const retryAvailability = vi.fn(() => availability.set('loading'));
    api.editPayment.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Edited payment amount would exceed the agreed amount',
          }),
      ),
    );
    const component = await create({
      stay: currentStay(),
      currentStay,
      mode: 'edit',
      payment,
      availability,
      retryAvailability,
    });
    component.setAmount('20');
    component.reason.set('Corrección');
    component.submit();
    expect(retryAvailability).toHaveBeenCalledOnce();
    expect(component.submitDisabled()).toBe(true);
    currentStay.set({ ...currentStay(), remainingAmount: '10000' });
    availability.set(null);
    expect(component.needsReview()).toBe(true);
    expect(component.amount()).toBe('20');
    expect(component.reason()).toBe('Corrección');
    expect(api.editPayment).toHaveBeenCalledOnce();
  });

  it.each([
    [403, 'Forbidden'],
    [404, 'Not found'],
    [400, 'Invalid amount'],
    [409, 'Payment total exceeds the supported monetary amount'],
    [0, ''],
  ])('does not refresh an unrelated or uncertain rejection (HTTP %s)', async (status, error) => {
    const retryAvailability = vi.fn();
    api.registerPayment.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error })));
    const component = await create({ stay, mode: 'register', retryAvailability });
    component.setAmount('25000');
    component.paymentDate.set('2026-12-15');
    component.submit();
    expect(retryAvailability).not.toHaveBeenCalled();
  });

  it('shows who the payment is for and the current stay amounts while registering', async () => {
    const fixture = await createFixture({ stay, mode: 'register' });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(
      Array.from(host.querySelectorAll('.payment-context dd'), (entry) =>
        entry.textContent?.trim(),
      ),
    ).toEqual(['Ada', 'Luna, Mora', '$\u00a0400.000', '$\u00a050.000', '$\u00a0350.000']);
  });

  it('accepts reordered cat IDs and blocks a different cat with the same name', async () => {
    api.registerPayment.mockReturnValue(of(stay));
    const opening = { ...stay, catIds: ['c1', 'c2'], payments: [] };
    const currentStay = signal<Stay>(opening);
    const component = await create({ stay: opening, mode: 'register', currentStay });
    component.setAmount('15000');
    component.paymentDate.set('2026-08-23');

    const reordered = { ...opening, catIds: ['c2', 'c1'], cats: [...opening.cats].reverse() };
    currentStay.set(reordered);
    expect(component.submitDisabled()).toBe(false);

    currentStay.set({
      ...opening,
      catIds: ['c3', 'c2'],
      cats: [{ catId: 'c3', name: 'Luna' }, opening.cats[1]],
    });
    expect(component.submitDisabled()).toBe(true);
    component.submit();
    expect(api.registerPayment).not.toHaveBeenCalled();
    expect(component.amount()).toBe('15000');

    currentStay.set(reordered);
    component.submit();
    expect(api.registerPayment).toHaveBeenCalledExactlyOnceWith('s1', {
      amount: '15000',
      paymentDate: '2026-08-23',
      note: null,
    });
  });

  it('keeps the payment draft and requires review of each new balance before submitting', async () => {
    api.registerPayment.mockReturnValue(of(stay));
    const opening = { ...stay, payments: [] };
    const currentStay = signal<Stay>(opening);
    const fixture = await createFixture({ stay: opening, mode: 'register', currentStay });
    const component = fixture.componentInstance;
    component.setAmount('15000');
    component.paymentDate.set('2026-08-23');
    component.note.set('Initial deposit');

    currentStay.set({ ...opening, totalPaid: '65000', remainingAmount: '335000' });
    fixture.detectChanges();
    component.submit();
    expect(api.registerPayment).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('$\u00a0335.000');
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    expect(api.registerPayment).not.toHaveBeenCalled();
    expect(component.submitDisabled()).toBe(false);

    const previousContext = component.currentContext();
    currentStay.set({ ...opening, totalPaid: '75000', remainingAmount: '325000' });
    component.reviewCurrentAmounts(previousContext);
    component.submit();
    expect(api.registerPayment).not.toHaveBeenCalled();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    component.submit();
    component.submit();
    expect(api.registerPayment).toHaveBeenCalledExactlyOnceWith('s1', {
      amount: '15000',
      paymentDate: '2026-08-23',
      note: 'Initial deposit',
    });
  });

  it('keeps an edit open without submitting once its payment is voided', async () => {
    const opening = { ...stay, payments: [payment] };
    const currentStay = signal<Stay>(opening);
    const component = await create({ stay: opening, mode: 'edit', payment, currentStay });
    component.setAmount('11');
    component.reason.set('Keep my edit');
    currentStay.set({ ...opening, payments: [{ ...payment, state: 'ANNULLED' }] });
    component.reviewCurrentAmounts(component.currentContext());
    component.submit();
    expect(component.paymentUnavailable()).toBe(true);
    expect(component.reason()).toBe('Keep my edit');
    expect(component.amount()).toBe('11');
    expect(api.editPayment).not.toHaveBeenCalled();
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('updates the untouched payment amount without submitting the older prefill', async () => {
    api.editPayment.mockReturnValue(of(stay));
    const deposit = { ...payment, amount: '30000' };
    const opening = { ...stay, payments: [deposit], totalPaid: '30000', remainingAmount: '370000' };
    const currentStay = signal<Stay>(opening);
    const fixture = await createFixture({
      stay: opening,
      mode: 'edit',
      payment: deposit,
      currentStay,
    });
    const component = fixture.componentInstance;
    component.reason.set('Keep the reason for my correction');
    currentStay.set({ ...stay, payments: [{ ...deposit, amount: '50000' }] });
    component.reviewCurrentAmounts(component.currentContext());
    component.submit();

    expect(api.editPayment).not.toHaveBeenCalled();
    expect(component.amount()).toBe('50000');
    expect(component.reason()).toBe('Keep the reason for my correction');
    expect(ref.close).not.toHaveBeenCalled();

    component.setAmount('55000');
    currentStay.set({
      ...currentStay(),
      payments: [{ ...deposit, amount: '55000' }],
      totalPaid: '55000',
      remainingAmount: '345000',
    });
    component.reviewCurrentAmounts(component.currentContext());
    currentStay.set(opening);
    expect(component.amount()).toBe('55000');
    component.submit();
    expect(api.editPayment).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.payment-context')?.textContent).toContain(
      component.text().stays.payments.currentAmount,
    );
    fixture.nativeElement.querySelector('app-ui-state [role=alert] button').click();
    component.submit();
    expect(api.editPayment).toHaveBeenCalledExactlyOnceWith('s1', 'p1', {
      amount: '55000',
      reason: 'Keep the reason for my correction',
    });
  });
  it('shows a deposit received when the agreement and balance have yet to be set', async () => {
    const fixture = await createFixture({
      stay: { ...stay, pricePending: true, agreedAmount: null, remainingAmount: null },
      mode: 'register',
    });
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(
      Array.from(host.querySelectorAll('.payment-balances dd'), (entry) =>
        entry.textContent?.trim(),
      ),
    ).toEqual(['Precio por definir', '$\u00a050.000']);
  });
  it('locks duplicate submits and preserves edit values after failure for retry', async () => {
    const pending = new Subject<Stay>();
    api.editPayment
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(throwError(() => new Error('offline')));
    const component = await create({ stay, mode: 'edit', payment });
    component.setAmount('11');
    component.reason.set(' correction ');
    component.submit();
    component.submit();
    expect(api.editPayment).toHaveBeenCalledTimes(1);
    expect(ref.disableClose).toBe(true);
    component.dismiss();
    expect(ref.close).not.toHaveBeenCalled();
    expect(dialog.open).not.toHaveBeenCalled();
    pending.error(new Error('offline'));
    expect(component.amount()).toBe('11');
    expect(component.reason()).toBe(' correction ');
    expect(component.submitting()).toBe(false);
    component.submit();
    expect(api.editPayment).toHaveBeenCalledTimes(2);
  });
  it.each(['register', 'edit', 'annul'] as const)(
    'protects %s fields while saving and restores them on confirmed rejection',
    async (mode) => {
      const pending = new Subject<Stay>();
      api.registerPayment.mockReturnValue(pending);
      api.editPayment.mockReturnValue(pending);
      api.annulPayment.mockReturnValue(pending);
      const fixture = await createFixture({ stay, mode, payment });
      const component = fixture.componentInstance;
      component.setAmount('11');
      component.paymentDate.set('2026-08-23');
      component.note.set('cash');
      component.reason.set('correction');
      fixture.detectChanges();
      component.submit();
      fixture.detectChanges();
      await fixture.whenStable();
      const controls = Array.from<HTMLInputElement | HTMLTextAreaElement>(
        fixture.nativeElement.querySelectorAll('input, textarea'),
      );
      expect(controls.length).toBeGreaterThan(0);
      expect(controls.every((control) => control.disabled)).toBe(true);
      pending.error(new HttpErrorResponse({ status: 400 }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(controls.every((control) => !control.disabled)).toBe(true);
      expect(component.amount()).toBe('11');
      expect(component.reason()).toBe('correction');
      expect(component.note()).toBe('cash');
    },
  );
  it('shapes exact edit and annul requests', async () => {
    api.editPayment.mockReturnValue(of(stay));
    let component = await create({ stay, mode: 'edit', payment });
    component.setAmount('00011');
    component.reason.set('  signed edit  ');
    component.submit();
    expect(api.editPayment).toHaveBeenCalledWith('s1', 'p1', {
      amount: '00011',
      reason: 'signed edit',
    });
    TestBed.resetTestingModule();
    vi.resetAllMocks();
    api.annulPayment.mockReturnValue(of(stay));
    component = await create({ stay, mode: 'annul', payment });
    component.reason.set('  duplicate  ');
    component.submit();
    expect(api.annulPayment).toHaveBeenCalledWith('s1', 'p1', { reason: 'duplicate' });
  });
  it.each(['10', '010'])(
    'shows semantic edit no-op for %s and submits a genuine exact change',
    async (amount) => {
      api.editPayment.mockReturnValue(of(stay));
      const component = await create({ stay, mode: 'edit', payment });
      component.setAmount(amount);
      component.reason.set('Reason');
      component.submit();
      expect(component.amountUnchanged()).toBe(true);
      expect(api.editPayment).not.toHaveBeenCalled();
      component.setAmount('011');
      component.submit();
      expect(api.editPayment).toHaveBeenCalledWith('s1', 'p1', { amount: '011', reason: 'Reason' });
    },
  );
  it.each(['10', '010'])(
    'renders the semantic edit no-op error for canonical amount %s',
    async (amount) => {
      const fixture = await createFixture({ stay, mode: 'edit', payment });
      const component = fixture.componentInstance;
      component.setAmount(amount);
      component.reason.set('Reason');
      component.submit();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('mat-error')?.textContent).toContain(
        component.text().stays.payments.errors.amountUnchanged,
      );
      expect(component.amountMatcher.isErrorState(null, null)).toBe(true);
    },
  );
  it.each([
    [403, null, 'permission'],
    [404, undefined, 'missing'],
    [400, {}, 'validation'],
    [409, 'Payment amount exceeds the current remaining amount', 'registerOverpayment'],
    [409, { message: 'Payment total exceeds the supported monetary amount' }, 'totalLimit'],
    [409, { message: 'below active payment total' }, 'activeFloor'],
    [409, null, 'conflict'],
  ])('maps HTTP %s errors safely', async (status, body, key) => {
    api.registerPayment.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status, error: body })),
    );
    const component = await create({ stay, mode: 'register' });
    component.setAmount('1');
    component.paymentDate.set('2026-08-23');
    component.submit();
    expect(component.error()).toBe(
      (component.text().stays.payments.errors as Record<string, string>)[key],
    );
    expect(component.submitting()).toBe(false);
  });

  it('explains that editing a payment would make the accumulated amount exceed the price', async () => {
    api.editPayment.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Edited payment amount would exceed the agreed amount' },
          }),
      ),
    );
    const component = await create({ stay, mode: 'edit', payment });
    component.setAmount('500000');
    component.reason.set('Corrección');
    component.submit();

    expect(component.error()).toBe(component.text().stays.payments.errors.editOverpayment);
  });
});
