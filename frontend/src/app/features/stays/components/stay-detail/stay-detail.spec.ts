import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { vi } from 'vitest';

import { STAFF_SESSION_URL } from '../../../../core/auth/auth-api.service';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { BACKGROUND_READ } from '../../../../core/auth/background-read';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import type { StayDetailResponse } from '../../../../shared/entity-detail/relationship.models';
import type { StayActualMovements } from '../../models/stay-movement.model';
import { StayDetail } from './stay-detail';

describe('StayDetail scheduled dates and recorded movements', () => {
  const stayId = 'stay-1';
  const url = '/api/stays/stay-1';
  const owner = { id: 'owner-1', fullName: 'Ana' };
  const cat = { id: 'cat-1', name: 'Milo', ownerId: owner.id, ownerName: owner.fullName };
  const startAt = '2026-11-12T14:30:00';
  const endAt = '2026-11-15T16:30:00';
  const movements = {
    startAt,
    endAt,
    serverNow: '2026-11-17T18:00:00Z',
    cancelled: false,
    status: 'CHECKED_IN' as const,
    revision: 3,
    arrival: null,
    departure: null,
    canRecordArrival: true,
    canRecordDeparture: true,
    canResetArrival: true,
    arrivalAllowsNow: true,
    departureAllowsNow: true,
  };
  let fixture: ComponentFixture<StayDetail>;
  let http: HttpTestingController;

  function respondWithStay(
    status: StayDetailResponse['status'],
    actualMovements: StayActualMovements = movements,
    refreshAfterMs?: string,
    loadPricing = true,
  ): HTMLElement {
    const detail: StayDetailResponse = {
      stayId,
      startAt,
      endAt,
      status,
      owner,
      cats: { items: [cat], totalElements: 1 },
      notes: null,
      numberOfNights: 3,
      canEdit: status === 'RESERVED' || status === 'CHECKED_IN',
      canCancel: status === 'RESERVED',
      actualMovements,
    };
    const headers: Record<string, string> = refreshAfterMs
      ? { 'X-Stays-Refresh-After-Ms': refreshAfterMs }
      : {};
    http.expectOne(url + '/detail').flush(detail, { headers });
    if (loadPricing) {
      http
        .expectOne(url)
        .flush({ stayId, agreedAmount: '30000', cats: [{ catId: cat.id, name: cat.name }] });
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function button(root: ParentNode, name: string): HTMLButtonElement | undefined {
    return [...root.querySelectorAll('button')].find((item) => item.textContent.trim() === name);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StayDetail],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.inject(I18nService).language.set('es');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StayDetail);
    fixture.componentRef.setInput('entityId', stayId);
    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it.each([
    { status: 'RESERVED', label: 'Reservada', editable: true, cancellable: true },
    { status: 'CHECKED_IN', label: 'En curso', editable: true, cancellable: false },
    { status: 'CHECKED_OUT', label: 'Finalizada', editable: false, cancellable: false },
    { status: 'CANCELLED', label: 'Cancelada', editable: false, cancellable: false },
  ] as const)(
    'shows $status and only the actions permitted by the backend',
    ({ status, label, editable, cancellable }) => {
      const detail = respondWithStay(status);
      expect(detail.textContent).toContain(label);
      expect(detail.textContent).toMatch(/Ingreso previsto.*14:30.*Salida prevista.*16:30/s);
      expect(detail.textContent).not.toMatch(/Ingreso real|Salida real/);
      expect(!!button(detail, 'Editar')).toBe(editable);
      expect(!!button(detail, 'Cancelar estadía')).toBe(cancellable);
      expect(button(detail, 'Precio y pagos')).toBeDefined();
      expect(button(detail, 'Registrar ingreso')).toBeUndefined();
      expect(button(detail, 'Registrar salida')).toBeUndefined();
    },
  );

  it.each([
    { agreedAmount: '30000', remainingAmount: '12000', pricePending: false, value: '12.000' },
    { agreedAmount: '30000', remainingAmount: '0', pricePending: false, value: '0' },
    { agreedAmount: null, remainingAmount: null, pricePending: true, value: 'Precio por definir' },
  ])('shows $value in the balance field using the returned pricing', ({ value, ...pricing }) => {
    const detail = respondWithStay('CHECKED_OUT', movements, undefined, false);
    http.expectOne(url).flush({ stayId, ...pricing });
    fixture.detectChanges();

    const balance = detail.querySelector('.stay-balance');
    expect(balance?.querySelector('dt')?.textContent?.trim()).toBe('Saldo pendiente');
    expect(balance?.querySelector('dd')?.textContent?.trim().endsWith(value)).toBe(true);
  });

  it.each([
    {
      status: 'CHECKED_OUT',
      role: 'ADMIN',
      enabled: true,
      demo: false,
      practice: false,
      visible: true,
    },
    {
      status: 'CHECKED_IN',
      role: 'ADMIN',
      enabled: true,
      demo: false,
      practice: false,
      visible: false,
    },
    {
      status: 'CHECKED_OUT',
      role: 'STAFF',
      enabled: true,
      demo: false,
      practice: false,
      visible: false,
    },
    {
      status: 'CHECKED_OUT',
      role: 'ADMIN',
      enabled: false,
      demo: false,
      practice: false,
      visible: false,
    },
    {
      status: 'CHECKED_OUT',
      role: 'ADMIN',
      enabled: true,
      demo: true,
      practice: false,
      visible: false,
    },
    {
      status: 'CHECKED_OUT',
      role: 'ADMIN',
      enabled: true,
      demo: false,
      practice: true,
      visible: false,
    },
  ] as const)(
    'gates memories for $status as $role (enabled=$enabled, demo=$demo, practice=$practice)',
    ({ status, role, enabled, demo, practice, visible }) => {
      const runtime = TestBed.inject(RuntimeConfigService);
      runtime.demoMode.set(demo);
      runtime.publicSiteEditing.set(enabled);
      TestBed.inject(AuthSessionService).login(
        { accountId: 'operator-1', username: 'operator', role },
        'test-token',
      );
      fixture.componentRef.setInput('openedInPractice', practice);
      const detail = respondWithStay(status);
      const memories = button(detail, 'Recuerdos');
      expect(!!memories).toBe(visible);
      http.expectNone('/api/admin/public-site/memories');
      if (memories) {
        memories.click();
        const request = http.expectOne(
          (request) =>
            request.url === '/api/admin/public-site/memories' &&
            request.params.get('stayId') === stayId,
        );
        expect(request.request.method).toBe('GET');
        request.flush({ configured: false, items: [] });
        TestBed.tick();
        const summary = document.querySelector('app-stay-memories-dialog .stay-summary');
        expect(summary?.textContent).toMatch(/Milo.*Ana.*12 de nov.*15 de nov/s);
      }
    },
  );

  it('reloads open details at every server boundary and stops scheduling after completion', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const detail = respondWithStay('RESERVED', movements, '1500');
    expect(button(detail, 'Cancelar estadía')).toBeDefined();
    vi.advanceTimersByTime(1499);
    http.expectNone(url + '/detail');

    vi.advanceTimersByTime(1);
    respondWithStay('CHECKED_IN', movements, '2500', false);
    expect(detail.textContent).toContain('En curso');
    expect(button(detail, 'Cancelar estadía')).toBeUndefined();
    expect(button(detail, 'Editar')).toBeDefined();

    vi.advanceTimersByTime(2500);
    respondWithStay('CHECKED_OUT', movements, undefined, false);
    expect(detail.textContent).toContain('Finalizada');
    expect(button(detail, 'Editar')).toBeUndefined();
    expect(button(detail, 'Precio y pagos')).toBeDefined();
    vi.advanceTimersByTime(10000);
    http.expectNone(url + '/detail');
  });

  it('passively rechecks an open stay after unlocking when its scheduled refresh was blocked', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const detail = respondWithStay('RESERVED', movements, '1500');
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator-1', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    TestBed.tick();
    vi.advanceTimersByTime(1500);
    http.expectOne(url + '/detail').flush(null, { status: 401, statusText: 'Locked' });
    expect(button(detail, 'Cancelar estadía')).toBeDefined();

    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    TestBed.tick();
    const refresh = http.expectOne(url + '/detail');
    expect(refresh.request.context.get(BACKGROUND_READ)).toBe(true);
    expect(detail.hasAttribute('inert')).toBe(true);
    refresh.flush({
      ...fixture.componentInstance.detail(),
      status: 'CHECKED_IN',
      canCancel: false,
    });
    const pricing = http.expectOne(url);
    expect(pricing.request.context.get(BACKGROUND_READ)).toBe(true);
    pricing.flush({ stayId, agreedAmount: '30000' });
    fixture.detectChanges();

    expect(detail.textContent).toContain('En curso');
    expect(button(detail, 'Cancelar estadía')).toBeUndefined();
    expect(detail.hasAttribute('inert')).toBe(false);
  });

  it('discards a pending cancellation when a reservation crosses check-in during a lock', async () => {
    const root = respondWithStay('RESERVED');
    button(root, 'Cancelar estadía')!.click();
    fixture.detectChanges();
    const dialog = TestBed.inject(MatDialog).openDialogs.at(-1)!;
    expect(dialog).toBeDefined();
    const closed = vi.spyOn(dialog, 'close');
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator-1', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    expect(closed).toHaveBeenCalledOnce();
    respondWithStay('CHECKED_IN');
    expect(button(root, 'Cancelar estadía')).toBeUndefined();
    http.expectNone((req) => req.method !== 'GET');
  });

  it('preserves the editor but waits for a successful check after unlocking before saving', async () => {
    const root = respondWithStay('RESERVED');
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    http.expectOne(url).flush({
      stayId,
      startAt,
      endAt,
      status: 'RESERVED',
      agreedAmount: '30000',
      ownerName: owner.fullName,
      cats: [{ catId: cat.id, name: cat.name }],
      editRevision: 'existing',
    });
    fixture.detectChanges();
    const editor = fixture.componentInstance.editor()!;
    editor.updateNotes('Mantener el borrador');
    expect(editor.lockedArrivalDay()).toBeNull();
    expect(editor.saveDisabled()).toBe(false);
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator-1', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    fixture.detectChanges();
    const check = http.expectOne(url + '/detail');
    expect(check.request.context.get(BACKGROUND_READ)).toBe(true);
    expect(editor.saveDisabled()).toBe(true);
    editor.submit();
    http.expectNone((req) => req.method === 'PUT');
    check.flush(null, { status: 503, statusText: 'Offline' });
    fixture.detectChanges();
    expect(fixture.componentInstance.editor()).toBe(editor);
    expect(editor.saveDisabled()).toBe(true);
    editor.submit();
    http.expectNone((req) => req.method === 'PUT');
    button(root, 'Reintentar')!.click();
    fixture.detectChanges();
    expect(editor.saveDisabled()).toBe(true);
    respondWithStay('CHECKED_IN');
    expect(fixture.componentInstance.editor()).toBe(editor);
    expect(editor.notes()).toBe('Mantener el borrador');
    expect(editor.saveDisabled()).toBe(false);
    expect(editor.lockedArrivalDay()).toBe(startAt.slice(0, 10));
    editor.startAt.set('2026-11-13T14:30:00');
    expect(editor.saveDisabled()).toBe(true);
    editor.submit();
    http.expectNone((req) => req.method === 'PUT');
  });

  it('rechecks after a held refresh, keeps the active draft and disables saving when the stay closes', () => {
    respondWithStay('CHECKED_IN');
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    http.expectOne(url).flush({
      stayId,
      startAt,
      endAt,
      status: 'CHECKED_IN',
      agreedAmount: '30000',
      ownerName: owner.fullName,
      cats: [{ catId: cat.id, name: cat.name }],
    });
    fixture.detectChanges();
    const editor = fixture.componentInstance.editor()!;
    editor.updateNotes('Borrador por guardar');
    fixture.detectChanges();
    expect(editor.saveDisabled()).toBe(false);

    window.dispatchEvent(new Event('focus'));
    const previousPricing = http.expectOne(url);
    expect(previousPricing.request.context.get(BACKGROUND_READ)).toBe(true);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush(null, { status: 503, statusText: 'Unavailable' });
    previousPricing.flush({ stayId, agreedAmount: '30000', remainingAmount: '20000' });
    respondWithStay('CHECKED_IN', movements, undefined, false);
    const detail = respondWithStay('CHECKED_OUT', movements, undefined, false);
    expect(fixture.componentInstance.editor()).toBe(editor);
    expect(editor.notes()).toBe('Borrador por guardar');
    expect(editor.saveDisabled()).toBe(true);
    expect(detail.textContent).toContain('Las estadías cerradas no se pueden modificar');
    editor.submit();
    http.expectNone((request) => request.method === 'PUT');
  });

  it('updates the displayed balance on return and ignores an earlier response', () => {
    const price = { stayId, agreedAmount: '80000', remainingAmount: '60000' };
    const root = respondWithStay('CHECKED_OUT', movements, undefined, false);
    http.expectOne(url).flush(price);
    fixture.detectChanges();
    const balance = () => root.querySelector('.stay-balance dd')?.textContent;
    expect(balance()).toContain('60.000');
    const pricingAction = button(root, 'Precio y pagos')!;
    pricingAction.focus();

    window.dispatchEvent(new Event('focus'));
    const earlier = http.expectOne(url);
    respondWithStay('CHECKED_OUT', movements, undefined, false);
    expect(balance()).toBeUndefined();
    expect(document.activeElement).toBe(pricingAction);

    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush({ ...price, remainingAmount: '30000' });
    respondWithStay('CHECKED_OUT', movements, undefined, false);
    expect(balance()).toContain('30.000');

    earlier.flush(price);
    fixture.detectChanges();
    expect(balance()).toContain('30.000');
    expect(document.activeElement).toBe(pricingAction);
  });

  it('keeps the refreshed balance when an earlier cancellation lookup finishes', () => {
    const root = respondWithStay('RESERVED', movements, undefined, false);
    http.expectOne(url).flush(null, { status: 503, statusText: 'Unavailable' });
    button(root, 'Cancelar estadía')!.click();
    const cancellationContext = http.expectOne(url);

    window.dispatchEvent(new Event('focus'));
    const currentPrice = { stayId, agreedAmount: '80000', remainingAmount: '30000', cats: [cat] };
    http.expectOne(url).flush(currentPrice);
    respondWithStay('RESERVED', movements, undefined, false);
    cancellationContext.flush({ ...currentPrice, remainingAmount: '60000' });
    fixture.detectChanges();

    expect(root.querySelector('.stay-balance dd')?.textContent).toContain('30.000');
    expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
  });

  it('recovers both stay details and deletion permission after an interrupted unlock', async () => {
    const root = respondWithStay('RESERVED', movements, undefined, false);
    http.expectOne(url).flush({ stayId, canDelete: true, cats: [cat] });
    fixture.detectChanges();
    expect(root.querySelector('.permanent-delete-action')).not.toBeNull();
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator-1', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    http.expectOne(url + '/detail').flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    window.dispatchEvent(new Event('focus'));
    respondWithStay('RESERVED', movements, undefined, false);
    expect(root.querySelector('.permanent-delete-action')).toBeNull();
    http.expectOne(url).flush({ stayId, canDelete: false, cats: [cat] });
    fixture.detectChanges();
    expect(root.querySelector('.permanent-delete-action')).toBeNull();
  });

  it('lets the operator retry the price check without closing the stay or exposing unverified actions', () => {
    const root = respondWithStay('RESERVED', movements, undefined, false);
    http.expectOne(url).flush({ stayId, agreedAmount: '80000', remainingAmount: '60000' });
    fixture.detectChanges();
    expect(root.querySelector('.stay-balance dd')?.textContent).toContain('60.000');

    window.dispatchEvent(new Event('focus'));
    http.expectOne(url).flush(null, { status: 503, statusText: 'Unavailable' });
    respondWithStay('RESERVED', movements, undefined, false);
    expect(button(root, 'Precio y pagos')).toBeUndefined();
    expect(root.querySelector('.permanent-delete-action')).toBeNull();
    expect(root.querySelector('.stay-balance')).toBeNull();
    expect(root.textContent).toContain(
      fixture.componentInstance.text().stays.pricingPage.loadFailed,
    );
    button(root, 'Reintentar')!.click();
    fixture.detectChanges();
    expect(button(root, 'Reintentar')).toBeUndefined();
    respondWithStay('RESERVED', movements, undefined, false);
    http.expectOne(url).flush({ stayId, agreedAmount: '80000', remainingAmount: '30000' });
    fixture.detectChanges();
    expect(button(root, 'Precio y pagos')).toBeDefined();
    expect(root.querySelector('.stay-balance dd')?.textContent).toContain('30.000');
    expect(root.querySelector('.permanent-delete-action')).toBeNull();
  });

  it('rechecks the same stay if the window returns during its initial read', () => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    const detail = respondWithStay('CHECKED_IN');
    expect(button(detail, 'Editar')).toBeDefined();

    respondWithStay('CHECKED_OUT', movements, undefined, false);
    expect(fixture.componentInstance.detail()?.stayId).toBe(stayId);
    expect(detail.textContent).toContain('Finalizada');
    expect(button(detail, 'Editar')).toBeUndefined();
    expect(button(detail, 'Precio y pagos')).toBeDefined();
  });

  it('keeps historically recorded times and attribution available as read-only details', () => {
    const arrival = {
      occurredAt: '2026-11-12T17:15:00Z',
      revision: 2,
      recordedBy: 'operadora',
      correctedBy: 'admin',
      canEdit: true,
    };
    const detail = respondWithStay('CHECKED_OUT', { ...movements, arrival });

    expect(detail.textContent).toMatch(/Ingreso previsto.*14:30.*Ingreso real.*14:15/s);
    expect(detail.textContent).not.toContain('Salida real');
    [...detail.querySelectorAll('button')]
      .find((candidate) => candidate.textContent?.includes('14:15'))!
      .click();
    fixture.detectChanges();
    const history = document.querySelector('[role="dialog"]')!;
    expect(history.textContent).toMatch(/Registrado por\s*operadora/);
    expect(history.textContent).toMatch(/Última corrección por\s*admin/);
    expect(button(history, 'Corregir fecha y hora')).toBeUndefined();
    expect(button(history, 'Deshacer ingreso')).toBeUndefined();
  });
});
