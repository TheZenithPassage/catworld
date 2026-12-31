import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { EMPTY, Observable, Subject } from 'rxjs';
import { vi } from 'vitest';

import { BACKGROUND_READ } from '../../../../core/auth/background-read';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import type { UpcomingStay } from '../../services/upcoming-preparation.service';
import { ArrivalsPage } from './arrivals-page';

describe('ArrivalsPage', () => {
  const cat = {
    id: 'cat-1',
    name: 'Milo',
    vaccineWarnings: [
      { vaccineType: 'RABIES', reason: 'MISSING', expiresOn: null },
      { vaccineType: 'TRIPLE_FELINE', reason: 'EXPIRES_DURING_STAY', expiresOn: '2026-11-15' },
    ],
  } satisfies UpcomingStay['cats'][number];
  const stay = {
    id: 'stay-1',
    startAt: '2026-11-13T14:00:00',
    endAt: '2026-11-15T17:00:00',
    owner: { id: 'owner-1', fullName: 'Ana Example' },
    cats: [cat],
    canInvite: false,
  } satisfies UpcomingStay;
  const details = { open: vi.fn((): Observable<unknown> => EMPTY) };
  const inviteDialog = { open: vi.fn() };
  const storageKey = 'catworld.arrivals.filters';
  const returnUrl = '/calendar?month=2026-11&day=2026-11-13&ownerId=owner-1';
  let fixture: ComponentFixture<ArrivalsPage>;
  let http: HttpTestingController;
  let resumed: Subject<void>;

  function expectPreparation(daysAhead = '7') {
    return http.expectOne(
      (req) =>
        req.method === 'GET' &&
        req.url === '/api/operations/preparation' &&
        req.params.get('daysAhead') === daysAhead,
    );
  }

  beforeEach(() => {
    localStorage.removeItem(storageKey);
    details.open.mockReset().mockReturnValue(EMPTY);
    inviteDialog.open.mockReset();
    resumed = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [ArrivalsPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: EntityDetailDialogService, useValue: details },
        { provide: MatDialog, useValue: inviteDialog },
        { provide: AuthSessionService, useValue: { sessionResumed: resumed } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ returnUrl }) } },
        },
      ],
    });
    TestBed.inject(I18nService).language.set('es');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ArrivalsPage);
  });

  afterEach(() => {
    try {
      fixture.destroy();
      http.verify();
    } finally {
      localStorage.removeItem(storageKey);
      vi.useRealTimers();
      TestBed.resetTestingModule();
    }
  });

  it('uses the seven-day default and remembers zero as a valid horizon', () => {
    expectPreparation().flush([]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const days = page.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
    expect(days.value).toBe('7');
    expect(page.textContent).toContain('No hay llegadas que necesiten preparación');

    days.value = '-1';
    days.dispatchEvent(new Event('input'));
    http.expectNone((req) => req.url === '/api/operations/preparation');

    days.value = '0';
    days.dispatchEvent(new Event('input'));
    expectPreparation('0').flush([]);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual({ daysAhead: '0' });

    fixture.destroy();
    fixture = TestBed.createComponent(ArrivalsPage);
    expectPreparation('0').flush([]);
  });

  it('updates the visible list at the business-day and scheduled-arrival boundaries', () => {
    vi.useFakeTimers();
    expectPreparation().flush([], { headers: { 'X-Arrivals-Refresh-After-Ms': '1500' } });

    vi.advanceTimersByTime(1499);
    http.expectNone((req) => req.url === '/api/operations/preparation');
    vi.advanceTimersByTime(1);
    expectPreparation().flush([stay], { headers: { 'X-Arrivals-Refresh-After-Ms': '2000' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('article')?.textContent).toContain('Ana Example');

    vi.advanceTimersByTime(2000);
    expectPreparation().flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('article')).toBeNull();
  });

  it('can fetch a newly submitted proposal while the page remains visible', () => {
    expectPreparation().flush([]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const refresh = Array.from(page.querySelectorAll<HTMLButtonElement>('header button')).find(
      (button) => button.textContent.trim() === 'Actualizar',
    );
    expect(refresh).toBeDefined();
    refresh!.focus();
    refresh!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(refresh);
    expect(refresh!.getAttribute('aria-disabled')).toBe('true');
    refresh!.click();

    expectPreparation().flush([
      {
        ...stay,
        cats: [
          {
            ...cat,
            vaccineWarnings: [],
            pendingReviews: [{ id: 'proposal-new', submittedAt: '2026-11-12T15:00:00Z' }],
          },
        ],
      },
    ]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(refresh);
    expect(refresh!.getAttribute('aria-disabled')).not.toBe('true');
    expect(page.querySelector('article a')?.getAttribute('href')).toContain(
      'reviewId=proposal-new',
    );
  });

  it('keeps the refresh action focused and offers a retry after the request fails', () => {
    expectPreparation().flush([]);
    fixture.detectChanges();
    const refresh: HTMLButtonElement = fixture.nativeElement.querySelector(
      'header .page-actions button',
    );
    refresh.focus();
    refresh.click();
    expectPreparation().flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(document.activeElement).toBe(refresh);
    expect(refresh.textContent).toContain('Reintentar');
    expect(fixture.nativeElement.querySelector('app-ui-state [role="alert"]')).not.toBeNull();
    refresh.click();
    expectPreparation().flush([stay]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(refresh);
    expect(refresh.textContent).toContain('Actualizar');
  });

  it('reloads when the page is visible again after a suspended timer', () => {
    expectPreparation().flush([]);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      http.expectNone((req) => req.url === '/api/operations/preparation');
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      const refresh = expectPreparation();
      expect(refresh.request.context.get(BACKGROUND_READ)).toBe(true);
      refresh.flush([]);
    } finally {
      visibility.mockRestore();
    }
  });

  it('refreshes on window focus and unlock without disturbing the horizon input', () => {
    expectPreparation().flush([stay]);
    fixture.detectChanges();
    const days: HTMLInputElement = fixture.nativeElement.querySelector(
      'input[inputmode="numeric"]',
    );
    days.focus();
    days.value = '-1';
    days.dispatchEvent(new Event('input'));
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    const focused = expectPreparation();
    expect(focused.request.context.get(BACKGROUND_READ)).toBe(true);
    focused.flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('article')).toBeNull();
    expect(days.value).toBe('-1');
    expect(document.activeElement).toBe(days);

    resumed.next();
    const unlocked = expectPreparation();
    expect(unlocked.request.context.get(BACKGROUND_READ)).toBe(true);
    unlocked.flush([stay]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('article')).not.toBeNull();
    expect(days.value).toBe('-1');
    expect(document.activeElement).toBe(days);
  });

  it('shows only each cat’s actionable reasons within its stay and refreshes after editing', () => {
    const changed = new Subject<void>();
    details.open.mockReturnValue(changed);
    const complete = {
      id: 'cat-2',
      name: 'Luna',
      vaccineWarnings: [],
      missingProfileFields: ['breed'],
    };
    expectPreparation().flush([{ ...stay, cats: [cat, complete] }]);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const rows = page.querySelectorAll('article');
    expect(rows).toHaveLength(1);
    const row = rows[0];

    expect(row.textContent).toContain('Ana Example');
    expect(row.textContent).toContain('14:00');
    expect(row.textContent).toContain('17:00');
    expect(row.textContent).not.toContain('Compartir ficha');
    const [milo, luna] = row.querySelectorAll('.cat');
    expect(milo.textContent).toMatch(/Milo.*Rabia · Falta la fecha de vacunación/s);
    expect(milo.textContent).toContain(
      'Triple felina · La vacuna vence durante la estadía (15/11/2026)',
    );
    expect(luna.textContent?.trim()).toBe('Luna');
    luna.querySelector('button')!.click();
    expect(details.open).toHaveBeenCalledWith({ entityType: 'cat', entityId: 'cat-2', returnUrl });

    changed.next();
    expectPreparation().flush([]);
    fixture.detectChanges();
    expect(page.querySelector('article')).toBeNull();
  });

  it('sends an authorized proposal directly to review with the originating calendar context', () => {
    const pendingReviews = [{ id: 'proposal-1', submittedAt: '2026-11-12T15:00:00Z' }];
    expectPreparation().flush([
      { ...stay, cats: [{ ...cat, vaccineWarnings: [], pendingReviews }] },
    ]);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('header a')?.getAttribute('href')).toBe(returnUrl);
    const link = page.querySelector<HTMLAnchorElement>('article a')!;
    expect(link.pathname).toBe('/cat-intake');
    expect(new URLSearchParams(link.search).get('reviewId')).toBe('proposal-1');
    expect(new URLSearchParams(link.search).get('preparationStayId')).toBe(stay.id);
    expect(new URLSearchParams(link.search).get('returnUrl')).toBe(returnUrl);
    expect(link.textContent).toContain('Revisar ficha recibida');
    expect(link.getAttribute('aria-label')).toContain('Revisar ficha recibida · Milo');
  });

  it('opens the authorized household invitation with the stay whose vaccines need attention', () => {
    expectPreparation().flush([{ ...stay, canInvite: true }]);
    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'article button',
    );
    const inviteButton = [...buttons].find(
      (button) => button.textContent.trim() === 'Compartir ficha',
    );
    expect(inviteButton).toBeDefined();
    inviteButton!.click();

    expect(inviteDialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: { ownerId: stay.owner.id, ownerName: stay.owner.fullName, stayId: stay.id },
      }),
    );
  });
});
