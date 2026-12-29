import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';
import { routes } from '../../../../app.routes';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import type { PaymentActionDialog } from '../../components/payment-action-dialog/payment-action-dialog';
import { StayPricingPage } from './stay-pricing-page';

@Component({ template: '' })
class CalendarDestination {}

describe('Stay pricing navigation', () => {
  const stay = {
    stayId: 'stay-1',
    ownerId: 'owner-1',
    ownerName: 'Ana Ruiz',
    catIds: ['cat-1'],
    cats: [{ catId: 'cat-1', name: 'Luna' }],
    status: 'CHECKED_OUT',
    startAt: '2026-01-01T10:00:00',
    endAt: '2026-01-03T10:00:00',
    agreedAmount: '80000',
    totalPaid: '20000',
    remainingAmount: '60000',
    payments: [],
  };
  const api = `/api/stays/${stay.stayId}`;
  const pricing = `/stays/${stay.stayId}/pricing`;
  const calendar = '/calendar?month=2026-01';
  let router: Router;
  let location: Location;
  let http: HttpTestingController;
  let dialogs: MatDialog;

  beforeEach(() => {
    const pricingRoute = routes.find(({ path }) => path === 'stays/:id/pricing')!;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideLocationMocks(),
        provideRouter(
          [{ path: 'calendar', component: CalendarDestination }, pricingRoute],
          withRouterConfig({ canceledNavigationResolution: 'computed' }),
        ),
      ],
    });
    TestBed.inject(I18nService).language.set('es');
    TestBed.inject(AuthSessionService).login(
      { accountId: 'admin', username: 'admin', role: 'ADMIN' },
      'test-csrf',
    );
    http = TestBed.inject(HttpTestingController);
    dialogs = TestBed.inject(MatDialog);
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  function click(selector: string): void {
    document.querySelector<HTMLButtonElement>(selector)!.click();
    TestBed.tick();
  }

  async function enterPayment() {
    const harness = await RouterTestingHarness.create(calendar);
    await harness.navigateByUrl(pricing, StayPricingPage);
    http.expectOne(api).flush(stay);
    harness.detectChanges();
    click('[data-payment-action="register"]');
    const ref = dialogs.openDialogs[0];
    const payment = ref.componentInstance as PaymentActionDialog;
    payment.setAmount('20000');
    payment.paymentDate.set('2026-01-05');
    payment.note.set('Transferencia');
    TestBed.tick();
    return { harness, ref, payment };
  }

  async function waitForExitDecision(): Promise<void> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(document.querySelector('.discard-changes')).not.toBeNull();
      expect(router.url).toBe(pricing);
    });
  }

  it('keeps a payment draft on browser Back and allows an explicit discard on internal navigation', async () => {
    const { payment } = await enterPayment();

    location.back();
    await waitForExitDecision();
    click('.keep-editing');
    await vi.waitFor(() => {
      expect(location.path()).toBe(pricing);
      expect(dialogs.openDialogs).toHaveLength(1);
    });
    expect(payment.amount()).toBe('20000');
    expect(payment.note()).toBe('Transferencia');

    const leaving = router.navigateByUrl(calendar);
    await waitForExitDecision();
    click('.discard-changes');
    expect(await leaving).toBe(true);
    expect(router.url).toBe(calendar);
    http.expectNone((request) => request.method === 'POST');
  });

  it('warns before leaving unverified payment history and retries without another POST', async () => {
    const { harness, ref, payment } = await enterPayment();
    payment.submit();
    http.expectOne({ method: 'POST', url: `${api}/payments` }).flush(null, {
      status: 503,
      statusText: 'Unconfirmed response',
    });
    TestBed.tick();
    const closed = firstValueFrom(ref.afterClosed());
    click('app-payment-action-dialog mat-dialog-actions button');
    await closed;
    http.expectOne(api).flush(null, { status: 503, statusText: 'Unavailable history' });
    harness.detectChanges();
    const warning = () =>
      harness.routeNativeElement?.querySelector('[data-unconfirmed-registration]')?.textContent;
    expect(warning()).toContain('20.000');

    location.back();
    await waitForExitDecision();
    expect(document.querySelector('app-discard-changes-dialog')?.textContent).toContain(
      '¿Salir sin comprobar el pago?',
    );
    expect(document.querySelector('app-discard-changes-dialog')?.textContent).toContain('20.000');
    click('.keep-editing');
    await vi.waitFor(() => expect(location.path()).toBe(pricing));
    http.expectOne({ method: 'GET', url: api }).flush({
      ...stay,
      totalPaid: '40000',
      remainingAmount: '40000',
      payments: [
        {
          paymentId: 'p-1',
          amount: '20000',
          paymentDate: '2026-01-05',
          note: 'Transferencia',
          state: 'ACTIVE',
          registeredByUsername: 'admin',
          registeredAt: '2026-01-05T13:00:00Z',
          annulledByUsername: null,
          annulledAt: null,
        },
      ],
    });
    harness.detectChanges();
    expect(warning()).toContain('antes de volver a registrarlo');
    expect(
      harness.routeNativeElement!.querySelector<HTMLButtonElement>(
        '[data-payment-action="register"]',
      )!.disabled,
    ).toBe(false);
    expect(await router.navigateByUrl(calendar)).toBe(true);
    expect(router.url).toBe(calendar);
    http.expectNone((request) => request.method === 'POST');
  });
});
