import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  convertToParamMap,
  DefaultUrlSerializer,
  Router,
  UrlSegment,
} from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { StayPricingPage } from './stay-pricing-page';
import { StayPayments } from '../../components/stay-payments/stay-payments';
import type {
  PaymentActionDialogData,
  PaymentActionDialogResult,
} from '../../components/payment-action-dialog/payment-action-dialog';
import { CapturedQuoteBreakdown } from '../../components/captured-quote-breakdown/captured-quote-breakdown';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { PracticeReturn } from '../../../../core/practice/practice-return';

describe('StayPricingPage', () => {
  const stay: Stay = {
    stayId: 'stay-1',
    startAt: '2099-01-02T10:00:00',
    endAt: '2099-01-09T10:00:00',
    numberOfNights: 7,
    cancelledAt: null,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    notes: 'hidden',
    catIds: ['cat-1'],
    ownerId: 'owner-1',
    ownerName: 'Ada',
    cats: [{ catId: 'cat-1', name: 'Milo' }],
    retainedNightlyRate: null,
    suggestedAmount: null,
    agreedAmount: null,
    totalPaid: '0',
    remainingAmount: null,
    paymentCondition: 'NO_PAYMENT',
    payments: [],
  };
  const api = { getStayById: vi.fn(() => of(stay)) };
  let role: 'ADMIN' | 'STAFF';
  let resumed: Subject<void>;
  let dialogResult: Subject<PaymentActionDialogResult | undefined>;
  const dialog = { open: vi.fn<(component: unknown, config: MatDialogConfig) => unknown>() };
  const serializer = new DefaultUrlSerializer();
  const route = {
    snapshot: {
      component: StayPricingPage,
      paramMap: convertToParamMap({ id: 'stay-1' }),
      url: ['stays', 'stay-1', 'pricing'].map((path) => new UrlSegment(path, {})),
    } as ActivatedRouteSnapshot,
  };
  const router = {
    getCurrentNavigation: vi.fn(),
    navigateByUrl: vi.fn(),
    navigate: vi.fn(),
    parseUrl: (url: string) => serializer.parse(url),
    serializeUrl: (tree: ReturnType<DefaultUrlSerializer['parse']>) => serializer.serialize(tree),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'STAFF';
    resumed = new Subject<void>();
    dialogResult = new Subject();
    dialog.open.mockReturnValue({ afterClosed: () => dialogResult.asObservable() });
    api.getStayById.mockReturnValue(of(stay));
    router.getCurrentNavigation.mockReturnValue(null);
    await TestBed.configureTestingModule({
      imports: [StayPricingPage],
      providers: [
        provideNoopAnimations(),
        { provide: StayApiService, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: route,
        },
        { provide: Router, useValue: router },
        {
          provide: AuthSessionService,
          useValue: {
            authenticated: () => ({}),
            hasRole: (value: string) => value === role,
            sessionResumed: resumed,
          },
        },
        { provide: MatDialog, useValue: dialog },
      ],
    }).compileComponents();
  });

  it('shows correction only to ADMIN, replaces authoritative results, and restores focus', async () => {
    role = 'ADMIN';
    api.getStayById.mockReturnValue(of({ ...stay, agreedAmount: '20' }));
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector(
      '[data-pricing-action="correct-agreement"]',
    ) as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    button!.click();
    expect(fixture.componentInstance.correctionOpen()).toBe(true);
    const updated = { ...stay, agreedAmount: '21' };
    dialogResult.next(updated);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(fixture.componentInstance.stay()).toBe(updated);
    expect(fixture.componentInstance.correctionOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('serializes correction against payment/removal flows and dismissal changes nothing', () => {
    role = 'ADMIN';
    api.getStayById.mockReturnValue(of({ ...stay, agreedAmount: '20' }));
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const payments = fixture.debugElement.query(By.directive(StayPayments)).componentInstance;
    payments.mutationLockChange.emit(true);
    fixture.detectChanges();
    fixture.componentInstance.correctAgreement();
    expect(dialog.open).not.toHaveBeenCalled();
    payments.mutationLockChange.emit(false);
    fixture.componentInstance.correctAgreement();
    fixture.detectChanges();
    expect(payments.externalMutationLocked()).toBe(true);
    dialogResult.next(undefined);
    expect(fixture.componentInstance.stay()?.agreedAmount).toBe('20');
  });

  it('updates the administrator’s price, history and balance on return', () => {
    role = 'ADMIN';
    const deposit = {
      paymentId: 'deposit',
      amount: '30000',
      paymentDate: '2026-12-26',
      state: 'ACTIVE' as const,
      note: null,
      registeredByUsername: 'admin',
      registeredAt: '2026-12-26T14:00:00Z',
      annulledByUsername: null,
      annulledAt: null,
    };
    const pending = {
      ...stay,
      status: 'RESERVED' as const,
      pricePending: true,
      firstPricePending: true,
      totalPaid: '30000',
      payments: [deposit],
    };
    const agreed = {
      ...pending,
      pricePending: false,
      firstPricePending: false,
      agreedAmount: '159000',
      remainingAmount: '129000',
    };
    const afterPayment = {
      ...agreed,
      totalPaid: '50000',
      remainingAmount: '109000',
      payments: [{ ...deposit, paymentId: 'second-payment', amount: '20000' }, deposit],
    };
    api.getStayById
      .mockReturnValueOnce(of(pending))
      .mockReturnValueOnce(of(agreed))
      .mockReturnValueOnce(of(afterPayment));
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const action = () => host.querySelector('[data-pricing-action="correct-agreement"]');
    const pricing = fixture.componentInstance.text().stays.pricing;
    expect(action()?.textContent?.trim()).toBe(pricing.confirmPendingPrice);

    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(api.getStayById).toHaveBeenLastCalledWith('stay-1', true);
    expect(action()?.textContent?.trim()).toBe(pricing.correctAgreement);
    const summary = host.querySelector('[data-practice="stay-payment-summary"]');
    expect(summary?.getAttribute('data-practice-balance')).toBe('129000');

    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(summary?.getAttribute('data-practice-balance')).toBe('109000');
    expect(host.querySelectorAll('[data-payment-row-id]')).toHaveLength(2);
  });

  it('keeps the return check pending until a local payment result has settled', () => {
    role = 'ADMIN';
    const current = { ...stay, agreedAmount: '20', totalPaid: '5', remainingAmount: '15' };
    const afterWrite = { ...current, totalPaid: '7', remainingAmount: '13' };
    const currentServer = { ...current, totalPaid: '10', remainingAmount: '10' };
    const read = new Subject<Stay>();
    api.getStayById.mockReturnValueOnce(of(current)).mockReturnValueOnce(read);
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const payments = fixture.debugElement.query(By.directive(StayPayments))
      .componentInstance as StayPayments;
    payments.startRegister();
    const data = dialog.open.mock.lastCall?.[1].data as PaymentActionDialogData;
    data.writeStateChange?.(true);

    window.dispatchEvent(new Event('focus'));
    expect(data.availability?.()).toBe('loading');
    expect(api.getStayById).toHaveBeenCalledTimes(1);
    dialogResult.next(afterWrite);
    expect(api.getStayById).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.stay()).toBe(afterWrite);
    expect(data.availability?.()).toBe('loading');

    read.next(currentServer);
    read.complete();
    expect(fixture.componentInstance.stay()).toBe(currentServer);
    expect(data.availability?.()).toBeNull();
  });

  it('takes a payment check through a failed read and back to the updated history', () => {
    role = 'ADMIN';
    const current = { ...stay, agreedAmount: '20', remainingAmount: '20' };
    const refreshed = { ...current, totalPaid: '7', remainingAmount: '13' };
    const read = new Subject<Stay>();
    api.getStayById
      .mockReturnValueOnce(of(current))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockReturnValueOnce(read);
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const payments = fixture.debugElement.query(By.directive(StayPayments))
      .componentInstance as StayPayments;
    payments.startRegister();
    dialogResult.next({
      verifyRegistration: { amount: '7', paymentDate: '2026-01-02', note: 'Transferencia' },
    });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(document.activeElement).toBe(page.querySelector('[data-refresh-error] [role="alert"]'));
    expect(payments.mutationLocked()).toBe(true);
    expect(page.querySelector('[data-unconfirmed-registration]')?.textContent).toContain(
      'Transferencia',
    );
    page.querySelector<HTMLButtonElement>('[data-refresh-error] button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('[data-unconfirmed-registration]')?.textContent).toContain(
      'Transferencia',
    );
    read.next(refreshed);
    read.complete();
    fixture.detectChanges();
    const notice = page.querySelector('[data-unconfirmed-registration] [role="alert"]');
    expect(document.activeElement).toBe(notice);
    expect(notice?.textContent).toContain('Transferencia');
    expect(payments.stay()).toBe(refreshed);
    expect(payments.mutationLocked()).toBe(false);
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('rechecks the full balance after unlocking before allowing a payment draft to continue', () => {
    role = 'ADMIN';
    const current = { ...stay, agreedAmount: '20', remainingAmount: '20' };
    const changed = { ...current, totalPaid: '7', remainingAmount: '13' };
    const check = new Subject<Stay>();
    api.getStayById.mockReturnValueOnce(of(current)).mockReturnValueOnce(check);
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const payments = fixture.debugElement.query(By.directive(StayPayments))
      .componentInstance as StayPayments;
    payments.startRegister();
    const dialogData = dialog.open.mock.lastCall?.[1].data as PaymentActionDialogData;

    resumed.next();
    expect(dialogData.availability?.()).toBe('loading');
    expect(api.getStayById).toHaveBeenLastCalledWith('stay-1', true);
    check.next(changed);
    check.complete();
    fixture.detectChanges();

    expect(dialogData.currentStay?.()).toBe(changed);
    expect(dialogData.availability?.()).toBeNull();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(payments.actionDialogOpen()).toBe(true);
  });

  it('updates staff payment actions after a held refresh without dismissing the payment in progress', () => {
    vi.useFakeTimers();
    try {
      const current = { ...stay, agreedAmount: '20', status: 'CHECKED_IN' as const };
      const open = { ...current, statusRefreshDelay: 40 };
      const closed = { ...current, status: 'CHECKED_OUT' as const };
      const oldRead = new Subject<Stay>();
      api.getStayById
        .mockReturnValueOnce(of(open))
        .mockReturnValueOnce(oldRead)
        .mockReturnValueOnce(of(closed));
      const fixture = TestBed.createComponent(StayPricingPage);
      fixture.detectChanges();
      const register = () =>
        fixture.nativeElement.querySelector(
          '[data-payment-action="register"]',
        ) as HTMLButtonElement | null;
      const payments = fixture.debugElement.query(By.directive(StayPayments))
        .componentInstance as StayPayments;
      register()!.click();
      expect(payments.actionDialogOpen()).toBe(true);

      vi.advanceTimersByTime(40);
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('focus'));
      expect(api.getStayById).toHaveBeenCalledTimes(2);
      oldRead.next(current);
      oldRead.complete();
      fixture.detectChanges();
      expect(api.getStayById).toHaveBeenCalledTimes(3);
      expect(register()).toBeNull();
      expect(payments.actionDialogOpen()).toBe(true);

      dialogResult.next({ ...current, totalPaid: '1' });
      fixture.detectChanges();
      expect(fixture.componentInstance.stay()?.totalPaid).toBe('1');
      expect(register()).toBeNull();
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('blocks staff payments after a failed queued check and retries without losing the open dialog', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const current = { ...stay, agreedAmount: '20', status: 'CHECKED_IN' as const };
      const oldRead = new Subject<Stay>();
      api.getStayById
        .mockReturnValueOnce(of(current))
        .mockReturnValueOnce(oldRead)
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
        .mockReturnValueOnce(of({ ...current, agreedAmount: '13', status: 'CHECKED_OUT' }));
      const fixture = TestBed.createComponent(StayPricingPage);
      fixture.detectChanges();
      const payments = fixture.debugElement.query(By.directive(StayPayments))
        .componentInstance as StayPayments;
      payments.startRegister();
      const dialogData = dialog.open.mock.lastCall?.[1].data as PaymentActionDialogData;

      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(oldRead.observed).toBe(true);
      expect(dialogData.availability?.()).toBe('loading');
      expect(payments.mutationLocked()).toBe(true);
      oldRead.next({ ...current, statusRefreshDelay: 40 } as Stay);
      oldRead.complete();
      fixture.detectChanges();
      expect(dialogData.availability?.()).toBe('failed');
      expect(payments.mutationLocked()).toBe(true);
      vi.advanceTimersByTime(60_000);
      expect(api.getStayById).toHaveBeenCalledTimes(3);

      dialogData.retryAvailability?.();
      fixture.detectChanges();
      expect(api.getStayById).toHaveBeenCalledTimes(4);
      expect(dialogData.availability?.()).toBe('forbidden');
      expect(payments.actionDialogOpen()).toBe(true);
      expect(fixture.componentInstance.stay()).toMatchObject({
        stayId: 'stay-1',
        agreedAmount: '13',
        status: 'CHECKED_OUT',
      });
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('coalesces window return events during the initial read when the price and status are unchanged', () => {
    const current = { ...stay, agreedAmount: '20', status: 'CHECKED_IN' as const };
    const oldRead = new Subject<Stay>();
    api.getStayById.mockReturnValueOnce(oldRead).mockReturnValueOnce(of(current));
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    expect(api.getStayById).toHaveBeenCalledTimes(1);

    oldRead.next(current);
    oldRead.complete();
    fixture.detectChanges();
    expect(api.getStayById).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.stay()).toEqual(current);
    expect(fixture.nativeElement.querySelector('[data-payment-action=register]')).not.toBeNull();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('suspends staff refresh while parked and checks the stay when the editor returns', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const detachedSnapshot = route.snapshot;
    try {
      const current = { ...stay, agreedAmount: '20', status: 'CHECKED_IN' as const };
      const inFlight = new Subject<Stay>();
      api.getStayById
        .mockReturnValueOnce(of({ ...current, statusRefreshDelay: 40 }))
        .mockReturnValueOnce(inFlight)
        .mockReturnValueOnce(of({ ...current, status: 'CHECKED_OUT' }));
      const fixture = TestBed.createComponent(StayPricingPage);
      fixture.detectChanges();
      window.dispatchEvent(new Event('focus'));
      expect(inFlight.observed).toBe(true);
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('visibilitychange'));

      const practiceReturn = TestBed.inject(PracticeReturn);
      practiceReturn.park();
      expect(practiceReturn.shouldDetach(route.snapshot)).toBe(true);
      practiceReturn.store(route.snapshot, {});
      expect(inFlight.observed).toBe(false);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(40);
      expect(api.getStayById).toHaveBeenCalledTimes(2);

      practiceReturn.restore();
      const returningSnapshot = { ...detachedSnapshot } as ActivatedRouteSnapshot;
      expect(practiceReturn.shouldAttach(returningSnapshot)).toBe(true);
      // Angular advances the retained route to the new snapshot before clearing its handle.
      route.snapshot = returningSnapshot;
      practiceReturn.store(returningSnapshot, null);
      expect(api.getStayById).toHaveBeenCalledTimes(3);
      expect(api.getStayById).toHaveBeenLastCalledWith('stay-1', false);
      expect(fixture.componentInstance.stay()?.status).toBe('CHECKED_OUT');
      fixture.destroy();
    } finally {
      route.snapshot = detachedSnapshot;
      visibility.mockRestore();
      vi.useRealTimers();
    }
  });

  it.each(['STAFF', 'ADMIN'] as const)(
    'keeps the existing pricing read-only after a failed practice return and rechecks %s permissions on retry',
    (returningRole) => {
      role = returningRole;
      const previous = { ...stay, agreedAmount: '20', status: 'CHECKED_IN' as const };
      const rechecking = new Subject<Stay>();
      const retrying = new Subject<Stay>();
      api.getStayById
        .mockReturnValueOnce(of(previous))
        .mockReturnValueOnce(rechecking)
        .mockReturnValueOnce(retrying);
      const fixture = TestBed.createComponent(StayPricingPage);
      fixture.detectChanges();
      const register = () =>
        fixture.nativeElement.querySelector(
          '[data-payment-action="register"]',
        ) as HTMLButtonElement | null;
      const correction = () =>
        fixture.nativeElement.querySelector(
          '[data-pricing-action="correct-agreement"]',
        ) as HTMLButtonElement | null;
      const payments = () =>
        fixture.debugElement.query(By.directive(StayPayments)).componentInstance as StayPayments;
      const paymentEditor = payments();
      paymentEditor.removalReason.set('An ordinary payment draft');

      const practiceReturn = TestBed.inject(PracticeReturn);
      practiceReturn.park();
      practiceReturn.store(route.snapshot, {});
      practiceReturn.restore();
      practiceReturn.store(route.snapshot, null);
      fixture.detectChanges();
      expect(register()?.disabled).toBe(true);
      expect(fixture.componentInstance.stay()).toBe(previous);

      rechecking.error(new Error('Service unavailable'));
      fixture.detectChanges();
      const notice = fixture.nativeElement.querySelector('app-ui-state [role="alert"]');
      expect(notice?.textContent).toContain(
        fixture.componentInstance.text().stays.pricingPage.refreshFailed,
      );
      expect(register()?.disabled).toBe(true);
      if (returningRole === 'ADMIN') expect(correction()?.disabled).toBe(true);
      paymentEditor.startRegister();
      fixture.componentInstance.correctAgreement();
      expect(dialog.open).not.toHaveBeenCalled();

      notice!.querySelector('button').click();
      fixture.detectChanges();
      expect(api.getStayById).toHaveBeenCalledTimes(3);
      expect(register()?.disabled).toBe(true);
      expect(fixture.componentInstance.stay()?.agreedAmount).toBe('20');
      retrying.next({ ...previous, agreedAmount: '25', status: 'CHECKED_OUT' });
      retrying.complete();
      fixture.detectChanges();

      expect(fixture.componentInstance.stay()?.agreedAmount).toBe('25');
      expect(fixture.componentInstance.stay()?.status).toBe('CHECKED_OUT');
      expect(payments()).toBe(paymentEditor);
      expect(paymentEditor.removalReason()).toBe('An ordinary payment draft');
      if (returningRole === 'ADMIN') {
        expect(register()?.disabled).toBe(false);
        expect(correction()?.disabled).toBe(false);
      } else {
        expect(register()).toBeNull();
      }
    },
  );

  it('shows context without notes and an explicit empty economic state for a null agreement', () => {
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ada');
    expect(fixture.nativeElement.textContent).toContain('Milo');
    expect(fixture.nativeElement.textContent).not.toContain('hidden');
    expect(fixture.nativeElement.querySelector('app-stay-payments')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-ui-state')).not.toBeNull();
  });

  it('displays the original manual agreement even when no historical subtotal exists', () => {
    api.getStayById.mockReturnValue(
      of<Stay>({
        ...stay,
        agreedAmount: '30',
        originalAgreedAmount: '20',
        quotePricing: {
          numberOfNights: 7,
          rateEffectiveFrom: null,
          nightlyAmount: null,
          accommodationAmount: null,
          arrivalTransferRequired: false,
          departureTransferRequired: false,
          transferWaived: false,
          transferRate: null,
          transferAmount: '0',
          litterMode: 'OMITTED',
          litterAmount: '0',
          litterQuantityKg: null,
          litterRatePerKg: null,
          subtotal: null,
          adjustmentAmount: null,
          adjustmentReason: null,
          adjustmentReasonCode: null,
        },
      }),
    );
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const breakdown = fixture.debugElement.query(By.directive(CapturedQuoteBreakdown));
    const component = breakdown.componentInstance as CapturedQuoteBreakdown;
    expect(breakdown.nativeElement.textContent).toContain(component.formatMoney('20'));
    expect(fixture.nativeElement.querySelector('.economics-summary').textContent).toContain('30');
  });

  it.each([
    {
      agreedAmount: null,
      pricePending: true,
      arrivalTransferRequired: false,
      transferWaived: false,
    },
    {
      agreedAmount: '95000',
      pricePending: false,
      arrivalTransferRequired: false,
      transferWaived: false,
    },
    {
      agreedAmount: '69000',
      pricePending: false,
      arrivalTransferRequired: true,
      transferWaived: true,
    },
  ])('separates the original agreement from the current booking (%j)', (priceState) => {
    const originalEnd = '2099-01-05T10:00:00';
    api.getStayById.mockReturnValue(
      of<Stay>({
        ...stay,
        ...priceState,
        departureTransferRequired: false,
        originalAgreedAmount: '69000',
        quotePricing: {
          startAt: stay.startAt,
          endAt: originalEnd,
          numberOfNights: 3,
          rateEffectiveFrom: null,
          nightlyAmount: '19000',
          accommodationAmount: '57000',
          arrivalTransferRequired: true,
          departureTransferRequired: false,
          transferWaived: false,
          transferRate: '12000',
          transferAmount: '12000',
          litterMode: 'OMITTED',
          litterAmount: '0',
          litterQuantityKg: null,
          litterRatePerKg: null,
          subtotal: '69000',
          adjustmentAmount: '0',
          adjustmentReason: null,
          adjustmentReasonCode: null,
        },
      }),
    );
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const context = fixture.nativeElement.querySelector('.stay-identity');
    const original = fixture.debugElement.query(By.directive(CapturedQuoteBreakdown)).nativeElement;

    expect(context.textContent).toContain(page.formatDate(stay.endAt));
    expect(context.textContent).toContain('Traslado programado');
    expect(context.textContent).toContain(
      priceState.transferWaived ? 'Traslados sin cargo' : 'Sin traslado',
    );
    expect(original.textContent).not.toContain('Traslados sin cargo');
    expect(original.querySelector('h3').textContent).toBe('Desglose del acuerdo original');
    expect(original.textContent).toContain(page.formatDate(originalEnd));
    expect(original.textContent).not.toContain(page.formatDate(stay.endAt));
    expect(original.textContent).toContain('Traslado de llegada');
    expect(original.textContent).toContain(page.formatAmount('12000'));
  });

  it.each([
    ['es', '2.5', '4000', '10000', '2,5 kg'],
    [
      'es',
      '9007199254740992000.375',
      '1',
      '9007199254740992000',
      '9.007.199.254.740.992.000,375 kg',
    ],
    [
      'en',
      '9007199254740992000.375',
      '1',
      '9007199254740992000',
      '9,007,199,254,740,992,000.375 kg',
    ],
  ] as const)(
    'shows the recorded litter quantity in %s for %s kg',
    (language, quantity, rate, amount, label) => {
      TestBed.inject(I18nService).language.set(language);
      api.getStayById.mockReturnValue(
        of<Stay>({
          ...stay,
          agreedAmount: amount,
          originalAgreedAmount: amount,
          quotePricing: {
            numberOfNights: 7,
            rateEffectiveFrom: null,
            nightlyAmount: '0',
            accommodationAmount: '0',
            arrivalTransferRequired: false,
            departureTransferRequired: false,
            transferWaived: false,
            transferRate: null,
            transferAmount: '0',
            litterMode: 'ESTIMATE_ACCEPTED',
            litterAmount: amount,
            litterQuantityKg: quantity,
            litterRatePerKg: rate,
            subtotal: amount,
            adjustmentAmount: null,
            adjustmentReason: null,
            adjustmentReasonCode: null,
          },
        }),
      );
      const fixture = TestBed.createComponent(StayPricingPage);
      fixture.detectChanges();
      const breakdown = fixture.debugElement.query(By.directive(CapturedQuoteBreakdown));
      expect(breakdown.nativeElement.textContent).toContain(label);
    },
  );

  it('replaces the authoritative displayed stay and uses a reliable captured origin for Back', () => {
    api.getStayById.mockReturnValue(of({ ...stay, agreedAmount: '9999999999999999999' }));
    router.getCurrentNavigation.mockReturnValue({
      extras: { state: { stayPricingOrigin: '/stays?selectedStayId=stay-1' } },
    });
    const fixture = TestBed.createComponent(StayPricingPage);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    const updated = {
      ...stay,
      agreedAmount: '9999999999999999999',
      totalPaid: '1',
      remainingAmount: '9999999999999999998',
      ownerName: 'Grace',
    };
    fixture.debugElement
      .query(By.directive(StayPayments))
      .componentInstance.stayChange.emit(updated);
    component.back();
    expect(component.stay()).toBe(updated);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/stays?selectedStayId=stay-1');
    expect(fixture.nativeElement.querySelector('app-stay-payments')).not.toBeNull();
  });

  it('lets the calendar frame the original marker on an explicit return from pricing', () => {
    const origin = '/calendar?month=2099-01&view=entry-exit-markers';
    const calendarStayMarker = { eventId: 'stay-1-start-2099-01-02', date: '2099-01-02' };
    router.getCurrentNavigation.mockReturnValue({
      extras: { state: { stayPricingOrigin: origin }, info: { calendarStayMarker } },
    });
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.detectChanges();

    fixture.componentInstance.back();

    expect(router.navigateByUrl).toHaveBeenCalledWith(origin, {
      info: { calendarStayMarker },
      scroll: 'manual',
    });
  });

  it.each([
    ['absent', null],
    ['network path', '//example.test/stays'],
    ['external URL', 'https://example.test/stays'],
    ['malformed URL', '/%'],
    ['normalized URL', '/stays?'],
  ])('falls back to /stays for %s navigation state', (_label, origin) => {
    router.getCurrentNavigation.mockReturnValue(
      origin === null ? null : { extras: { state: { stayPricingOrigin: origin } } },
    );
    const fixture = TestBed.createComponent(StayPricingPage);
    fixture.componentInstance.back();
    expect(router.navigate).toHaveBeenCalledWith(['/stays']);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
