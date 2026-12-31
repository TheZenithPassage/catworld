import { I18nService } from '../../../../core/i18n/i18n.service';
import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
  Scroll,
} from '@angular/router';
import { BehaviorSubject, EMPTY, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { PracticeAccess } from '../../../../core/practice/practice-access';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { StayApiService } from '../../services/stay-api.service';
import { StayStatusVisibilityPreferencesService } from '../../services/stay-status-visibility-preferences.service';
import { By } from '@angular/platform-browser';
import {
  CatLookupAdapter,
  OwnerLookupAdapter,
} from '../../../../shared/entity-lookup/domain-lookup.adapters';
import { StaySearchFiltersComponent } from '../../components/stay-search-filters/stay-search-filters';
import { StaysOverviewPage } from './stays-overview-page';
describe('StaysOverviewPage server paging', () => {
  const api = { getStayOverview: vi.fn(), getStayDetail: vi.fn(), getStayById: vi.fn() };
  const practice = {
    current: 'ordinary',
    active: () => false,
    enabled: () => false,
    tasks: () => [],
    section: () => null,
    canPractice: () => false,
    hasProgress: () => false,
  };
  const visibility = {
    read: () => ({ reserved: true, 'checked-in': true, 'checked-out': false, cancelled: false }),
    store: vi.fn(),
  };
  const queryParams = new BehaviorSubject(convertToParamMap({ selectedStayId: 's', page: '2' }));
  beforeEach(async () => {
    vi.clearAllMocks();
    practice.current = 'ordinary';
    queryParams.next(convertToParamMap({ selectedStayId: 's', page: '2' }));
    api.getStayOverview.mockReturnValue(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    api.getStayDetail.mockReturnValue(
      of({
        stayId: 's',
        status: 'RESERVED',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        numberOfNights: 1,
        notes: null,
        owner: { id: 'o', fullName: 'Ada' },
        cats: {
          items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada' }],
          totalElements: 1,
        },
      }),
    );
    api.getStayById.mockReturnValue(
      of({
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        ownerId: 'o',
        cats: Array.from({ length: 5 }, (_, index) => ({
          catId: `c-${index}`,
          name: `Stay Cat ${index + 1}`,
        })),
      }),
    );
    await TestBed.configureTestingModule({
      imports: [StaysOverviewPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: StayApiService, useValue: api },
        { provide: PracticeAccess, useValue: practice },
        { provide: StayStatusVisibilityPreferencesService, useValue: visibility },
        { provide: EntityDetailDialogService, useValue: { open: () => EMPTY } },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParams,
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    }).compileComponents();
  });

  it('keeps a failed read translated until retry succeeds', () => {
    const failed = new Subject<any>();
    const retry = new Subject<any>();
    api.getStayOverview.mockReturnValueOnce(failed).mockReturnValueOnce(retry);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    failed.error(new Error('unavailable'));
    const i18n = TestBed.inject(I18nService);
    const calls = api.getStayOverview.mock.calls.length;
    for (const language of ['es', 'en', 'es'] as const) {
      i18n.language.set(language);
      f.detectChanges();
      const state = f.nativeElement.querySelector('app-ui-state');
      expect(state.textContent).toContain(f.componentInstance.text().stays.overview.errorLoading);
      expect(state.textContent).toContain(f.componentInstance.text().stays.overview.retry);
      expect(api.getStayOverview).toHaveBeenCalledTimes(calls);
    }
    f.nativeElement.querySelector('app-ui-state button').click();
    expect(api.getStayOverview).toHaveBeenCalledTimes(calls + 1);
    retry.next({ items: [], page: 0, pageSize: 10, totalElements: 0 });
    f.detectChanges();
    expect(f.componentInstance.error()).toBeNull();
  });
  it('uses the states requested by a link without replacing the operator preference', () => {
    queryParams.next(convertToParamMap({ statusFilter: 'CHECKED_OUT' }));
    const fixture = TestBed.createComponent(StaysOverviewPage);
    fixture.detectChanges();

    expect(api.getStayOverview).toHaveBeenNthCalledWith(
      1,
      0,
      expect.objectContaining({ statuses: ['CHECKED_OUT'] }),
      false,
    );
    expect(visibility.store).not.toHaveBeenCalled();
    fixture.componentInstance.setStatusVisibility('reserved', true);
    fixture.detectChanges();
    expect(visibility.store).toHaveBeenCalledExactlyOnceWith({
      reserved: true,
      'checked-in': false,
      'checked-out': true,
      cancelled: false,
    });
  });

  it('discards a held list read on foreground return and keeps the requested page and selection', () => {
    const visibilityState = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const item = {
      id: 's',
      status: 'CHECKED_IN',
      startAt: '2099-01-01T10:00:00',
      endAt: '2099-01-02T10:00:00',
      ownerId: 'o',
      ownerName: 'Ada',
      cats: [{ id: 'c', name: 'Milo' }],
    };
    const old = new Subject();
    try {
      queryParams.next(
        convertToParamMap({
          selectedStayId: 's',
          statusFilter: 'CHECKED_IN',
          ownerId: 'o',
        }),
      );
      api.getStayOverview
        .mockReturnValueOnce(of({ items: [item], page: 0, totalElements: 31 }))
        .mockReturnValueOnce(old)
        .mockReturnValueOnce(of({ items: [item], page: 2, totalElements: 31 }));
      const fixture = TestBed.createComponent(StaysOverviewPage);
      const component = fixture.componentInstance;
      fixture.detectChanges();
      component.changePage({ pageIndex: 2, pageSize: 10, length: 31 });
      expect(old.observed).toBe(true);

      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      expect(api.getStayOverview).toHaveBeenCalledTimes(3);
      expect(api.getStayOverview).toHaveBeenLastCalledWith(
        2,
        expect.objectContaining({ statuses: ['CHECKED_IN'], ownerId: 'o' }),
        true,
      );
      expect(old.observed).toBe(false);
      expect(component.page()).toBe(2);
      expect(component.stays()).toEqual([item]);
      expect(component.selectedStayId()).toBe('s');

      practice.current = 'waiting';
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      expect(api.getStayOverview).toHaveBeenCalledTimes(3);
    } finally {
      visibilityState.mockRestore();
    }
  });

  it.each([false, true])(
    'restores a pending return after a foreground replacement, respecting other focus: %s',
    async (focusFilter) => {
      queryParams.next(convertToParamMap({ statusFilter: 'RESERVED', ownerId: 'o' }));
      (TestBed.inject(ActivatedRoute).snapshot as { fragment: string }).fragment = 'stay-s';
      const item = {
        id: 's',
        status: 'RESERVED',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        ownerId: 'o',
        ownerName: 'Ada',
        cats: [{ id: 'c', name: 'Milo' }],
      };
      const held = new Subject<any>();
      const replacement = new Subject<any>();
      const result = { items: [item], page: 0, totalElements: 1 };
      api.getStayOverview
        .mockReturnValueOnce(held)
        .mockReturnValueOnce(replacement)
        .mockReturnValue(of(result));
      const fixture = TestBed.createComponent(StaysOverviewPage);
      fixture.detectChanges();
      expect(held.observed).toBe(true);
      window.dispatchEvent(new Event('focus'));
      expect(held.observed).toBe(false);
      if (focusFilter)
        (fixture.nativeElement.querySelector('.apply-filters') as HTMLElement).focus();
      replacement.next(result);
      fixture.detectChanges();
      const row = fixture.nativeElement.querySelector('#stay-s') as HTMLElement;
      const scroll = vi.fn();
      row.scrollIntoView = scroll;
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(scroll).toHaveBeenCalledTimes(focusFilter ? 0 : 1);
      expect(document.activeElement).toBe(
        focusFilter ? fixture.nativeElement.querySelector('.apply-filters') : row,
      );
      expect(fixture.componentInstance.searchFilters().ownerId).toBe('o');
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(scroll).toHaveBeenCalledTimes(focusFilter ? 0 : 1);
      fixture.destroy();
    },
  );

  it('updates a previously empty status filter on foreground return', () => {
    queryParams.next(convertToParamMap({ statusFilter: 'CHECKED_OUT' }));
    const empty = { items: [], page: 0, totalElements: 0 };
    const completed = { id: 's', status: 'CHECKED_OUT' };
    api.getStayOverview
      .mockReturnValueOnce(of(empty))
      .mockReturnValueOnce(of({ ...empty, totalElements: 1 }))
      .mockReturnValueOnce(of({ ...empty, items: [completed], totalElements: 1 }));
    const fixture = TestBed.createComponent(StaysOverviewPage);
    expect(fixture.componentInstance.stays()).toEqual([]);
    window.dispatchEvent(new Event('focus'));
    expect(api.getStayOverview).toHaveBeenCalledTimes(3);
    expect(api.getStayOverview).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ statuses: ['CHECKED_OUT'] }),
      true,
    );
    expect(fixture.componentInstance.stays()).toEqual([completed]);
  });
  it('encodes defaults, preserves the selected identifier and clamps the page', () => {
    api.getStayOverview
      .mockReturnValueOnce(of({ items: [], page: 2, pageSize: 10, totalElements: 11 }))
      .mockReturnValueOnce(
        of({
          items: [
            {
              id: 's',
              startAt: '2099-01-01T10:00:00',
              endAt: '2099-01-02T10:00:00',
              status: 'RESERVED',
              ownerId: 'o',
              ownerName: 'Ada',
              cats: [{ id: 'c', name: 'Milo' }],
            },
          ],
          page: 1,
          pageSize: 10,
          totalElements: 11,
        }),
      )
      .mockReturnValue(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(api.getStayOverview.mock.calls[0][0]).toBe(2);
    expect(api.getStayOverview.mock.calls[0][1].statuses).toEqual(['RESERVED', 'CHECKED_IN']);
    expect(f.componentInstance.page()).toBe(1);
    expect(f.componentInstance.isSelectedStay(f.componentInstance.stays()[0])).toBe(true);
  });
  it('does not replace a pending navigation when the last list response arrives', async () => {
    queryParams.next(convertToParamMap({}));
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'practice', component: StaysOverviewPage }]);
    const sync = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const response = new Subject();
    api.getStayOverview.mockReturnValueOnce(response);
    const fixture = TestBed.createComponent(StaysOverviewPage);
    fixture.detectChanges();

    const leaving = router.navigateByUrl('/practice');
    response.next({ items: [], page: 0, pageSize: 10, totalElements: 0 });
    expect(sync).not.toHaveBeenCalled();
    expect(await leaving).toBe(true);
  });
  it('clamps an empty matching population to page zero and clears the synchronized page', () => {
    api.getStayOverview
      .mockReturnValueOnce(of({ items: [], page: 2, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(api.getStayOverview.mock.calls[0][0]).toBe(2);
    expect(api.getStayOverview).toHaveBeenLastCalledWith(0, expect.any(Object), false);
    expect(f.componentInstance.page()).toBe(0);
    expect(f.componentInstance.totalElements()).toBe(0);
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ page: null }) }),
    );
  });
  it('renders the ordinary empty state when the complete Stay population is empty', () => {
    queryParams.next(convertToParamMap({}));
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(api.getStayOverview).toHaveBeenCalledWith(
      0,
      {
        statuses: ['RESERVED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'],
        ownerId: null,
        catId: null,
      },
      false,
    );
    expect(f.nativeElement.textContent).toContain(f.componentInstance.text().stays.overview.empty);
    expect(f.nativeElement.textContent).not.toContain(
      f.componentInstance.text().stays.overview.emptyFiltered,
    );
  });
  it('renders the filtered empty state when Stays exist outside the active filters', () => {
    queryParams.next(convertToParamMap({}));
    api.getStayOverview.mockImplementation((_page: number, filters: any) =>
      of({
        items: [],
        page: 0,
        pageSize: 10,
        totalElements: filters.statuses.length === 4 ? 1 : 0,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain(
      f.componentInstance.text().stays.overview.emptyFiltered,
    );
    expect(f.nativeElement.textContent).not.toContain(
      f.componentInstance.text().stays.overview.empty,
    );
  });
  it('refreshes an empty filtered list at its server-provided transition and stops on destroy', () => {
    vi.useFakeTimers();
    try {
      queryParams.next(convertToParamMap({ statusFilter: 'CHECKED_IN', catId: 'c' }));
      const empty = { items: [], page: 0, pageSize: 10, totalElements: 0 };
      const item = {
        id: 's',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        status: 'CHECKED_IN',
        ownerId: 'o',
        ownerName: 'Ada',
        cats: [{ id: 'c', name: 'Milo' }],
      };
      api.getStayOverview
        .mockReturnValueOnce(of({ ...empty, statusRefreshDelay: 1000 }))
        .mockReturnValueOnce(of({ ...empty, totalElements: 1 }))
        .mockReturnValueOnce(
          of({ ...empty, items: [item], totalElements: 1, statusRefreshDelay: 1000 }),
        );
      const fixture = TestBed.createComponent(StaysOverviewPage);
      fixture.detectChanges();

      vi.advanceTimersByTime(999);
      expect(api.getStayOverview).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1);
      expect(api.getStayOverview).toHaveBeenCalledTimes(3);
      expect(api.getStayOverview).toHaveBeenLastCalledWith(
        0,
        expect.objectContaining({ statuses: ['CHECKED_IN'], catId: 'c' }),
        true,
      );
      expect(fixture.componentInstance.stays()).toEqual([item]);

      fixture.destroy();
      vi.advanceTimersByTime(1000);
      expect(api.getStayOverview).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the active row through held scheduled and detail updates', () => {
    vi.useFakeTimers();
    try {
      queryParams.next(convertToParamMap({ statusFilter: 'RESERVED,CHECKED_IN,CANCELLED' }));
      const item = {
        id: 's',
        status: 'RESERVED',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        ownerId: 'o',
        ownerName: 'Ada',
        cats: [{ id: 'c', name: 'Milo' }],
      };
      const other = { ...item, id: 'to-cancel' };
      const inProgress = { ...item, status: 'CHECKED_IN' };
      const page = { items: [item, other], page: 0, totalElements: 2 };
      const scheduled = new Subject<typeof page>();
      const refreshed = new Subject<typeof page>();
      const update = new Subject<{ entityType: 'stay'; entityId: string }>();
      vi.spyOn(TestBed.inject(EntityDetailDialogService), 'open').mockReturnValue(update);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      api.getStayOverview
        .mockReturnValueOnce(of({ ...page, statusRefreshDelay: 1000 }))
        .mockReturnValueOnce(scheduled)
        .mockReturnValueOnce(refreshed);
      const fixture = TestBed.createComponent(StaysOverviewPage);
      fixture.detectChanges();
      navigate.mockClear();
      const row = fixture.nativeElement.querySelector('#stay-s') as HTMLElement;
      row.focus();

      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      expect(scheduled.observed).toBe(true);
      expect(fixture.nativeElement.querySelector('#stay-s')).toBe(row);
      expect(document.activeElement).toBe(row);
      scheduled.next({ ...page, items: [inProgress, other] });
      fixture.detectChanges();
      expect(row.textContent).toContain(
        fixture.componentInstance.text().stays.status['checked-in'],
      );

      const cancelRow = fixture.nativeElement.querySelector('#stay-to-cancel') as HTMLElement;
      cancelRow.focus();
      cancelRow.click();
      update.next({ entityType: 'stay', entityId: other.id });
      fixture.detectChanges();
      expect(refreshed.observed).toBe(true);
      expect(fixture.nativeElement.querySelector('#stay-to-cancel')).toBe(cancelRow);
      refreshed.next({ ...page, items: [inProgress, { ...other, status: 'CANCELLED' }] });
      fixture.detectChanges();
      expect(cancelRow.textContent).toContain(
        fixture.componentInstance.text().stays.status.cancelled,
      );
      expect(document.activeElement).toBe(cancelRow);
      expect(navigate).not.toHaveBeenCalled();
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders approved compact summary with direct paginator and opens via keyboard', () => {
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 's',
            startAt: '2099-01-01T10:00:00',
            endAt: '2099-01-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'o',
            ownerName: 'Ada',
            cats: [{ id: 'c', name: 'Milo' }],
          },
        ],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    const card = f.nativeElement.querySelector('.overview-card');
    expect(card.textContent).toContain('Milo');
    expect(card.textContent).toContain('Ada');
    expect(f.nativeElement.querySelector('mat-paginator')).not.toBeNull();
    const open = vi.spyOn(TestBed.inject(EntityDetailDialogService), 'open');
    f.componentInstance.activateRow(
      { key: 'Enter', preventDefault: vi.fn() } as unknown as KeyboardEvent,
      f.componentInstance.stays()[0],
    );
    expect(open).toHaveBeenCalledWith({
      entityType: 'stay',
      entityId: 's',
      returnUrl: '/stays#stay-s',
    });
  });
  it.each([
    ['arrival', { arrivalTransferRequired: true }],
    ['departure', { departureTransferRequired: true }],
    ['both', { arrivalTransferRequired: true, departureTransferRequired: true }],
  ])('shows one transfer indicator and accessible meaning for a %s transfer', (_kind, transfer) => {
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 's',
            startAt: '2099-01-01T10:00:00',
            endAt: '2099-01-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'o',
            ownerName: 'Ada',
            cats: [{ id: 'c', name: 'Milo' }],
            ...transfer,
          },
        ],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();

    const card = f.nativeElement.querySelector('.overview-card') as HTMLElement;
    const indicator = card.querySelector('.cw-transfer-icon') as HTMLElement;
    expect(indicator).not.toBeNull();
    expect(indicator.getAttribute('aria-hidden')).toBe('true');
    expect(card.textContent).toContain(
      f.componentInstance.text().stays.operationalIndicators.transferAssistance,
    );
  });
  it('keeps an off-page selected Stay present and actionable without changing the active page', () => {
    queryParams.next(
      convertToParamMap({
        selectedStayId: 's',
        page: '2',
        paymentFilter: 'none',
        outstandingOnly: 'true',
      }),
    );
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 'other',
            startAt: '2099-02-01T10:00:00',
            endAt: '2099-02-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'x',
            ownerName: 'Other',
            cats: [{ id: 'x', name: 'Other Cat' }],
          },
        ],
        page: 2,
        pageSize: 10,
        totalElements: 30,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    const contextual = f.nativeElement.querySelector('.contextual-selection');
    expect(api.getStayOverview.mock.calls[0][1]).not.toHaveProperty('paymentConditions');
    expect(api.getStayOverview.mock.calls[0][1]).not.toHaveProperty('outstandingOnly');
    expect(api.getStayDetail).toHaveBeenCalledWith('s', false);
    expect(api.getStayById).toHaveBeenCalledWith('s', false);
    expect(f.componentInstance.page()).toBe(2);
    for (let index = 1; index <= 5; index++)
      expect(contextual.textContent).toContain(`Stay Cat ${index}`);
    expect(contextual.textContent).toContain(f.componentInstance.text().stays.status.reserved);
    const open = vi.spyOn(TestBed.inject(EntityDetailDialogService), 'open');
    contextual.click();
    expect(open).toHaveBeenCalledWith({
      entityType: 'stay',
      entityId: 's',
      returnUrl: '/stays#stay-s',
    });
  });
  it('shows the transfer indicator for a contextual selected Stay', () => {
    api.getStayById.mockReturnValue(
      of({
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        ownerId: 'o',
        cats: [{ catId: 'c', name: 'Milo' }],
        arrivalTransferRequired: true,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();

    const contextual = f.nativeElement.querySelector('.contextual-selection') as HTMLElement;
    expect(contextual.querySelectorAll('.cw-transfer-icon')).toHaveLength(1);
    expect(contextual.textContent).toContain(
      f.componentInstance.text().stays.operationalIndicators.transferAssistance,
    );
  });
  it('does not reintroduce an off-page selected Stay hidden by the active status filters', () => {
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 'other',
            startAt: '2099-02-01T10:00:00',
            endAt: '2099-02-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'x',
            ownerName: 'Other',
            cats: [{ id: 'x', name: 'Other Cat' }],
          },
        ],
        page: 2,
        pageSize: 10,
        totalElements: 30,
      }),
    );
    api.getStayDetail.mockReturnValue(
      of({
        stayId: 's',
        status: 'CHECKED_OUT',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        numberOfNights: 1,
        notes: null,
        owner: { id: 'o', fullName: 'Ada' },
        cats: { items: [], totalElements: 0 },
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(api.getStayDetail).toHaveBeenCalledWith('s', false);
    expect(f.componentInstance.selectedStay()).toBeNull();
    expect(f.nativeElement.querySelector('.contextual-selection')).toBeNull();
  });
  it('cancels pending overview work and blocks query synchronization after destruction', () => {
    const pending = new Subject<any>();
    api.getStayOverview.mockReturnValue(pending);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(pending.observed).toBe(true);
    f.destroy();
    expect(pending.observed).toBe(false);
    pending.next({ items: [], page: 2, pageSize: 10, totalElements: 0 });
    f.componentInstance.loadStays(0);
    expect(api.getStayOverview).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });
  it('cancels contextual Stay resolution and detail-close reloads after destruction', () => {
    const detail = new Subject<any>();
    const stay = new Subject<any>();
    const detailClosed = new Subject<any>();
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 'other',
            startAt: '2099-02-01T10:00:00',
            endAt: '2099-02-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'x',
            ownerName: 'Other',
            cats: [{ id: 'x', name: 'Other Cat' }],
          },
        ],
        page: 2,
        pageSize: 10,
        totalElements: 30,
      }),
    );
    api.getStayDetail.mockReturnValue(detail);
    api.getStayById.mockReturnValue(stay);
    const details = TestBed.inject(EntityDetailDialogService);
    vi.spyOn(details, 'open').mockReturnValue(detailClosed);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(detail.observed).toBe(true);
    expect(stay.observed).toBe(true);
    f.componentInstance.openDetail(f.componentInstance.stays()[0]);
    api.getStayOverview.mockClear();
    f.destroy();
    expect(detail.observed).toBe(false);
    expect(stay.observed).toBe(false);
    expect(detailClosed.observed).toBe(false);
    detail.next({});
    stay.next({});
    detailClosed.next({});
    expect(f.componentInstance.selectedStay()).toBeNull();
    expect(api.getStayOverview).not.toHaveBeenCalled();
  });
  it('cancels deferred selected-Stay scrolling when destroyed', () => {
    vi.useFakeTimers();
    const scrollIntoView = vi.fn();
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 's',
            startAt: '2099-01-01T10:00:00',
            endAt: '2099-01-02T10:00:00',
            status: 'RESERVED',
            ownerId: 'o',
            ownerName: 'Ada',
            cats: [{ id: 'c', name: 'Milo' }],
          },
        ],
        page: 2,
        pageSize: 10,
        totalElements: 30,
      }),
    );
    const f = TestBed.createComponent(StaysOverviewPage);
    vi.spyOn(document, 'getElementById').mockReturnValue({
      scrollIntoView,
    } as unknown as HTMLElement);
    f.detectChanges();
    f.destroy();
    vi.runAllTimers();
    expect(scrollIntoView).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  it('immediately clears the draft and applied search from page zero with the same statuses', async () => {
    queryParams.next(convertToParamMap({ page: '2', dateFrom: '2099-01-01' }));
    api.getStayOverview.mockReturnValueOnce(
      of({ items: [], page: 2, pageSize: 10, totalElements: 30 }),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    await f.whenStable();
    const page = f.componentInstance;
    const statuses = page.statusVisibility();
    page.setSearchFilters({
      catId: 'draft-cat',
      ownerId: null,
      dateFrom: '2030-01-01',
      dateMatchMode: 'STAY_WITHIN_RANGE',
    });
    f.detectChanges();
    expect(page.page()).toBe(2);
    expect(page.searchFilters().dateFrom).toBe('2099-01-01');
    api.getStayOverview.mockClear();
    navigate.mockClear();
    f.nativeElement.querySelector('.clear-filters').click();
    f.detectChanges();
    await f.whenStable();
    expect(page.draftSearchFilters()).toMatchObject({
      catId: null,
      ownerId: null,
      dateFrom: null,
      dateTo: null,
      dateMatchMode: 'OVERLAPS',
    });
    expect(page.searchFilters()).toEqual(page.draftSearchFilters());
    expect(page.statusVisibility()).toEqual(statuses);
    expect(page.page()).toBe(0);
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          catId: null,
          dateFrom: null,
          page: null,
          statusFilter: 'RESERVED,CHECKED_IN',
        }),
      }),
    );
    expect(api.getStayOverview).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        catId: null,
        dateFrom: null,
        statuses: ['RESERVED', 'CHECKED_IN'],
      }),
      false,
    );
  });

  it('identifies the applied cat and period while a replacement is being typed', async () => {
    const cat = { id: 'luna-ruiz', name: 'Luna', ownerId: 'ruiz', ownerName: 'Ana Ruiz' };
    api.getStayOverview.mockReturnValue(
      of({
        items: [
          {
            id: 'stay-ruiz',
            startAt: '2030-01-03T10:00:00',
            endAt: '2030-01-06T10:00:00',
            status: 'RESERVED',
            ownerId: cat.ownerId,
            ownerName: cat.ownerName,
            cats: [{ id: cat.id, name: cat.name }],
          },
        ],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    TestBed.overrideProvider(CatLookupAdapter, {
      useValue: {
        id: () => cat.id,
        present: () => ({ primary: cat.name, selected: 'Luna — Ana Ruiz' }),
        resolve: () => of(cat),
        search: () => of({ items: [], page: 0, pageSize: 5, totalElements: 0 }),
      },
    });
    queryParams.next(convertToParamMap({ catId: cat.id, dateFrom: '2030-01-01' }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    await f.whenStable();
    const summary = f.nativeElement.querySelector('.applied-search-summary') as HTMLElement;
    expect(summary.textContent).toContain('Luna — Ana Ruiz');
    expect(summary.textContent).toContain('01/01/2030');

    const input = f.nativeElement.querySelector(
      '[data-stay-search="cat"] input',
    ) as HTMLInputElement;
    input.value = 'Rojas';
    input.dispatchEvent(new Event('input'));
    const from = f.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
    from.value = '2031-02-02';
    from.dispatchEvent(new Event('input'));
    f.componentInstance.setStatusVisibility('checked-in', false);
    f.detectChanges();

    expect(summary.textContent).toContain('Luna — Ana Ruiz');
    expect(summary.textContent).toContain('01/01/2030');
    expect(summary.textContent).not.toContain('Rojas');
    expect(summary.textContent).not.toContain('02/02/2031');
    expect(api.getStayOverview).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ catId: cat.id, dateFrom: '2030-01-01', statuses: ['RESERVED'] }),
      false,
    );

    f.componentInstance.clearFilters();
    f.detectChanges();
    expect(summary.textContent?.trim()).toBe('');
  });

  it.each(['cat', 'owner'] as const)(
    'uses the current %s name after editing cancels lookup, even when a historical row arrives first',
    async (kind) => {
      const appliedId = kind === 'cat' ? 'cat-ruiz' : 'ruiz';
      const labelLookup = new Subject();
      const currentLookup = new Subject();
      const results = new Subject();
      const resolve = vi.fn().mockReturnValueOnce(labelLookup).mockReturnValueOnce(currentLookup);
      const currentLabel = kind === 'cat' ? 'Luna — Ana Sosa' : 'Ana Sosa';
      TestBed.overrideProvider(kind === 'cat' ? CatLookupAdapter : OwnerLookupAdapter, {
        useValue: {
          resolve,
          id: (entity: { id: string }) => entity.id,
          present: () => ({ primary: 'Ana Sosa', selected: currentLabel }),
          search: () => of({ items: [], page: 0, pageSize: 5, totalElements: 0 }),
        },
      });
      api.getStayOverview.mockReturnValueOnce(results);
      queryParams.next(convertToParamMap({ [kind + 'Id']: appliedId }));
      const fixture = TestBed.createComponent(StaysOverviewPage);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(labelLookup.observed).toBe(true);

      const controls = fixture.componentInstance.searchControls()!;
      const selector = kind === 'cat' ? controls.catSelector()! : controls.ownerSelector()!;
      const input = fixture.nativeElement.querySelector(
        kind === 'cat' ? '[data-stay-search="cat"] input' : '.search-filter:nth-child(2) input',
      ) as HTMLInputElement;
      input.value = 'Rojas';
      input.dispatchEvent(new Event('input'));
      expect(labelLookup.observed).toBe(false);
      expect(selector.query()).toBe('Rojas');

      const row = {
        id: 'historical-stay',
        startAt: '2030-01-03T10:00:00',
        endAt: '2030-01-06T10:00:00',
        status: 'RESERVED',
        ownerId: 'ruiz',
        ownerName: 'Ana Ruiz',
        cats: [{ id: 'cat-ruiz', name: 'Luna' }],
      };
      results.next({
        items: [row],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      });
      fixture.detectChanges();
      const summary = fixture.nativeElement.querySelector('.applied-search-summary');
      expect(fixture.nativeElement.querySelector('#stay-historical-stay').textContent).toContain(
        'Ana Ruiz',
      );
      expect(summary.textContent).not.toContain('Ana Ruiz');

      expect(currentLookup.observed).toBe(true);
      const current =
        kind === 'cat'
          ? { id: appliedId, name: 'Luna', ownerId: 'sosa', ownerName: 'Ana Sosa' }
          : { id: appliedId, fullName: 'Ana Sosa', currentCats: [] };
      currentLookup.next(current);
      fixture.detectChanges();
      expect(summary.textContent).toContain(currentLabel);
      expect(input.value).toBe('Rojas');
      expect(resolve.mock.calls).toEqual([[appliedId], [appliedId]]);
    },
  );

  it('resolves the applied name separately if the typed draft cancels restoration and no stays match', async () => {
    const cat = { id: 'cat-ruiz', name: 'Luna', ownerId: 'ruiz', ownerName: 'Ana Ruiz' };
    const initial = new Subject<typeof cat>();
    const recovery = new Subject<typeof cat>();
    const resolve = vi.fn().mockReturnValueOnce(initial).mockReturnValueOnce(recovery);
    TestBed.overrideProvider(CatLookupAdapter, {
      useValue: {
        resolve,
        id: (record: typeof cat) => record.id,
        present: () => ({ primary: cat.name, selected: 'Luna — Ana Ruiz' }),
        search: () => of({ items: [], page: 0, pageSize: 5, totalElements: 0 }),
      },
    });
    queryParams.next(convertToParamMap({ catId: cat.id }));
    const fixture = TestBed.createComponent(StaysOverviewPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector(
      '[data-stay-search="cat"] input',
    ) as HTMLInputElement;
    input.value = 'Rojas';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(initial.observed).toBe(false);
    expect(recovery.observed).toBe(true);

    recovery.next({ ...cat, id: 'other' });
    fixture.detectChanges();
    const summary = fixture.nativeElement.querySelector('.applied-search-summary');
    expect(summary.textContent).not.toContain('Luna — Ana Ruiz');

    recovery.next(cat);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(summary.textContent).toContain('Luna — Ana Ruiz');
    expect(fixture.componentInstance.stays()).toEqual([]);
    expect(input.value).toBe('Rojas');
    expect(resolve.mock.calls).toEqual([[cat.id], [cat.id]]);
  });

  it.each(['1999-12-31', '2201-01-01'])(
    'does not apply any draft or route change for the out-of-range date %s',
    async (date) => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const f = TestBed.createComponent(StaysOverviewPage);
      f.detectChanges();
      await f.whenStable();
      const page = f.componentInstance;
      const applied = page.searchFilters();
      const input = f.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
      input.value = date;
      input.dispatchEvent(new Event('input'));
      f.detectChanges();
      await f.whenStable();
      const button = f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(f.nativeElement.querySelector('mat-error')).toBeNull();
      api.getStayOverview.mockClear();
      navigate.mockClear();
      button.click();
      f.detectChanges();
      await f.whenStable();
      expect(f.nativeElement.querySelector('mat-error').textContent).toContain('2200');
      expect(page.searchFilters()).toEqual(applied);
      expect(navigate).not.toHaveBeenCalled();
      expect(api.getStayOverview).not.toHaveBeenCalled();
      expect(button.disabled).toBe(false);
    },
  );

  it('applies status immediately from page zero without leaking invalid date or entity drafts', async () => {
    api.getStayOverview.mockReturnValue(
      of({ items: [], page: 2, pageSize: 10, totalElements: 30 }),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    await f.whenStable();
    const c = f.componentInstance;
    const applied = c.searchFilters();
    const date = f.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
    Object.defineProperty(date, 'validity', {
      configurable: true,
      value: { valid: false, badInput: true },
    });
    date.dispatchEvent(new Event('input'));
    c.setSearchFilters({
      ownerId: 'draft-owner',
      catId: null,
      dateFrom: '',
      dateMatchMode: 'RANGE_WITHIN_STAY',
    });
    api.getStayOverview.mockReturnValue(EMPTY).mockClear();
    navigate.mockClear();
    visibility.store.mockClear();
    c.setStatusVisibility('checked-in', false);
    f.detectChanges();
    await f.whenStable();
    expect(c.page()).toBe(0);
    expect(c.isStatusVisible('checked-in')).toBe(false);
    expect(api.getStayOverview).toHaveBeenCalledExactlyOnceWith(
      0,
      expect.objectContaining({
        ...applied,
        statuses: ['RESERVED'],
      }),
      false,
    );
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          page: null,
          statusFilter: 'RESERVED',
          ownerId: null,
          dateFrom: null,
        }),
      }),
    );
    expect(visibility.store).toHaveBeenLastCalledWith(
      expect.objectContaining({ 'checked-in': false }),
    );
    expect(c.draftSearchFilters().ownerId).toBe('draft-owner');
    expect(f.nativeElement.querySelector('mat-error')).toBeNull();
    const button = f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement;
    expect(button.closest('.stay-search-filters')).not.toBeNull();
    expect(button.disabled).toBe(false);
    api.getStayOverview.mockClear();
    navigate.mockClear();
    button.click();
    f.detectChanges();
    await f.whenStable();
    expect(c.searchFilters()).toEqual(applied);
    expect(api.getStayOverview).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(f.nativeElement.querySelector('mat-error')).not.toBeNull();
  });

  it('atomically applies draft criteria from page zero and serializes only applied dates', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    await f.whenStable();
    api.getStayOverview.mockClear();
    navigate.mockClear();
    visibility.store.mockClear();
    const c = f.componentInstance;
    c.setSearchFilters({
      catId: null,
      ownerId: null,
      dateFrom: '2099-01-01',
      dateTo: '2099-01-02',
      dateMatchMode: 'STAY_WITHIN_RANGE',
    });
    f.detectChanges();
    expect(api.getStayOverview).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(visibility.store).not.toHaveBeenCalled();
    (f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).click();
    f.detectChanges();
    expect(api.getStayOverview.mock.calls[0]).toEqual([
      0,
      expect.objectContaining({
        statuses: ['RESERVED', 'CHECKED_IN'],
        dateFrom: '2099-01-01',
        dateTo: '2099-01-02',
        dateMatchMode: 'STAY_WITHIN_RANGE',
      }),
      false,
    ]);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          dateFrom: '2099-01-01',
          dateMatchMode: 'STAY_WITHIN_RANGE',
        }),
      }),
    );
    c.setSearchFilters({
      catId: null,
      ownerId: null,
      dateFrom: '2099-02-01',
      dateTo: '2099-01-01',
    });
    f.detectChanges();
    expect((f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(c.searchFilters().dateFrom).toBe('2099-01-01');
  });

  it('defaults legacy route mode and hides contextual selection outside applied dates', () => {
    queryParams.next(convertToParamMap({ selectedStayId: 's', dateFrom: '2100-01-01' }));
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    expect(f.componentInstance.searchFilters().dateMatchMode).toBe('OVERLAPS');
    expect(f.componentInstance.selectedStay()).toBeNull();
    expect(f.nativeElement.querySelector('.contextual-selection')).toBeNull();
    expect(f.nativeElement.textContent).toContain(f.componentInstance.text().stays.overview.empty);
  });
  it('serializes applied page-zero criteria even when Filter fails, without leaking drafts or reloading from query sync', async () => {
    api.getStayOverview.mockReturnValue(
      of({ items: [], page: 2, pageSize: 10, totalElements: 30 }),
    );
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockImplementation((_, extras) => {
      const tree = router.createUrlTree([], { queryParams: extras!.queryParams });
      queryParams.next(router.parseUrl(router.serializeUrl(tree)).queryParamMap);
      return Promise.resolve(true);
    });
    const f = TestBed.createComponent(StaysOverviewPage);
    f.detectChanges();
    await f.whenStable();
    navigate.mockClear();
    api.getStayOverview.mockClear();
    const before = queryParams.value;
    const draft = {
      ownerId: 'o',
      catId: null,
      dateFrom: '2030-01-01',
      dateTo: '2030-01-31',
      dateMatchMode: 'STAY_WITHIN_RANGE' as const,
    };
    f.componentInstance.setSearchFilters(draft);
    f.detectChanges();
    expect(queryParams.value).toBe(before);
    expect(navigate).not.toHaveBeenCalled();
    expect(api.getStayOverview).not.toHaveBeenCalled();

    const failed = new Subject<never>();
    api.getStayOverview.mockReturnValueOnce(failed);
    (f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).click();
    failed.error(new Error('overview unavailable'));
    f.detectChanges();
    await f.whenStable();
    expect(f.componentInstance.searchFilters()).toEqual(draft);
    expect(f.componentInstance.page()).toBe(0);
    expect(queryParams.value.get('page')).toBeNull();
    expect(queryParams.value.get('dateFrom')).toBe(draft.dateFrom);
    expect(queryParams.value.get('dateTo')).toBe(draft.dateTo);
    expect(queryParams.value.get('dateMatchMode')).toBe(draft.dateMatchMode);
    expect(queryParams.value.get('ownerId')).toBe('o');
    expect(queryParams.value.get('statusFilter')).toBe('RESERVED,CHECKED_IN');
    expect(queryParams.value.get('paymentFilter')).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(api.getStayOverview).toHaveBeenCalledTimes(1);
    expect(api.getStayOverview).toHaveBeenCalledWith(0, expect.objectContaining(draft), false);
    expect(f.nativeElement.textContent).toContain(
      f.componentInstance.text().stays.overview.errorLoading,
    );
  });

  it.each(['cat', 'owner'] as const)(
    'applies dates without dropping the deep-linked %s when lookup is pending or failed',
    async (kind) => {
      const pending = new Subject<any>();
      TestBed.overrideProvider(kind === 'cat' ? CatLookupAdapter : OwnerLookupAdapter, {
        useValue: { resolve: () => pending, search: () => EMPTY },
      });
      queryParams.next(convertToParamMap({ [kind + 'Id']: 'known-id' }));
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const f = TestBed.createComponent(StaysOverviewPage);
      f.detectChanges();
      await f.whenStable();
      const from = f.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
      from.value = '2030-01-01';
      from.dispatchEvent(new Event('input'));
      f.detectChanges();
      api.getStayOverview.mockClear();
      (f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).click();
      f.detectChanges();
      expect(api.getStayOverview.mock.calls[0][1]).toMatchObject({
        [kind + 'Id']: 'known-id',
        dateFrom: '2030-01-01',
      });
      expect(navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({
          queryParams: expect.objectContaining({
            [kind + 'Id']: 'known-id',
            dateFrom: '2030-01-01',
          }),
        }),
      );
      pending.error(new Error('lookup failed'));
      f.detectChanges();
      const mode = await TestbedHarnessEnvironment.loader(f).getHarness(MatSelectHarness);
      await mode.open();
      await (await mode.getOptions())[2].click();
      f.detectChanges();
      api.getStayOverview.mockClear();
      (f.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).click();
      f.detectChanges();
      expect(api.getStayOverview.mock.calls[0][1]).toMatchObject({
        [kind + 'Id']: 'known-id',
        dateMatchMode: 'RANGE_WITHIN_STAY',
      });
      const child = f.debugElement.query(By.directive(StaySearchFiltersComponent))
        .componentInstance as StaySearchFiltersComponent;
      (kind === 'cat' ? child.catSelector() : child.ownerSelector())!.clear();
      f.componentInstance.applyFilters();
      expect(f.componentInstance.searchFilters()[kind === 'cat' ? 'catId' : 'ownerId']).toBeNull();
    },
  );
  it('reveals verification failures and retries without moving a person who has interacted', async () => {
    (TestBed.inject(ActivatedRoute).snapshot as { fragment: string }).fragment = 'verify-stay';
    queryParams.next(convertToParamMap({ catId: 'c', dateFrom: '2099-01-01' }));
    const events = new Subject<any>();
    const router = TestBed.inject(Router);
    const navigation = vi.spyOn(router, 'currentNavigation').mockReturnValue({ extras: {} } as any);
    const eventStream = vi.spyOn(router, 'events', 'get').mockReturnValue(events);
    const first = new Subject<any>();
    const retry = new Subject<any>();
    const interrupted = new Subject<any>();
    api.getStayOverview
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(retry)
      .mockReturnValueOnce(interrupted);
    const fixture = TestBed.createComponent(StaysOverviewPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const scroll = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scroll,
      configurable: true,
    });
    first.error(new Error('offline'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(scroll).not.toHaveBeenCalled();
    events.next(new Scroll(new NavigationEnd(1, '/stays', '/stays'), null, null));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledOnce();
    expect(fixture.debugElement.query(By.directive(SectionHelp)).componentInstance.ready()).toBe(
      false,
    );
    (root.querySelector('app-ui-state button') as HTMLButtonElement).click();
    retry.error(new Error('still offline'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(2);
    (root.querySelector('app-ui-state button') as HTMLButtonElement).click();
    fixture.componentInstance.cancelReveal();
    interrupted.next({
      items: [
        {
          id: 's',
          status: 'RESERVED',
          startAt: '2099-01-01T10:00:00',
          endAt: '2099-01-02T10:00:00',
          ownerId: 'o',
          ownerName: 'Ada',
          cats: [{ id: 'c', name: 'Milo' }],
        },
      ],
      page: 0,
      totalElements: 1,
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.searchFilters().catId).toBe('c');
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    navigation.mockRestore();
    eventStream.mockRestore();
  });

  it.each([
    { retry: false, interacted: false },
    { retry: true, interacted: false },
    { retry: false, interacted: true },
    { retry: true, interacted: true },
  ])(
    'preserves only a pending verification on foreground replacement: $retry / $interacted',
    async ({ retry, interacted }) => {
      (TestBed.inject(ActivatedRoute).snapshot as { fragment: string }).fragment = 'verify-stay';
      queryParams.next(convertToParamMap({ catId: 'c', dateFrom: '2099-01-01' }));
      const held = new Subject<any>();
      const replacement = new Subject<any>();
      const item = {
        id: 's',
        status: 'RESERVED',
        startAt: '2099-01-01T10:00:00',
        endAt: '2099-01-02T10:00:00',
        ownerId: 'o',
        ownerName: 'Ada',
        cats: [{ id: 'c', name: 'Milo' }],
      };
      const response = { items: [item], page: 0, totalElements: 1 };
      if (retry) api.getStayOverview.mockReturnValueOnce(throwError(() => new Error('offline')));
      api.getStayOverview
        .mockReturnValueOnce(held)
        .mockReturnValueOnce(replacement)
        .mockReturnValue(of(response));
      const visibilityState = vi
        .spyOn(document, 'visibilityState', 'get')
        .mockReturnValue('visible');
      const scroll = vi.fn();
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        value: scroll,
        configurable: true,
      });
      try {
        const fixture = TestBed.createComponent(StaysOverviewPage);
        document.body.appendChild(fixture.nativeElement);
        fixture.detectChanges();
        await fixture.whenStable();
        if (retry) {
          expect(scroll).toHaveBeenCalledOnce();
          (fixture.nativeElement.querySelector('app-ui-state button') as HTMLButtonElement).click();
          fixture.detectChanges();
        }
        expect(held.observed).toBe(true);
        if (interacted)
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        window.dispatchEvent(new Event('focus'));
        expect(held.observed).toBe(false);
        replacement.next(response);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(scroll).toHaveBeenCalledTimes((retry ? 1 : 0) + (interacted ? 0 : 1));
        expect(document.activeElement).toBe(
          interacted ? document.body : fixture.nativeElement.querySelector('.overview-list'),
        );
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
        fixture.detectChanges();
        await fixture.whenStable();
        expect(scroll).toHaveBeenCalledTimes((retry ? 1 : 0) + (interacted ? 0 : 1));
        expect(fixture.componentInstance.searchFilters().catId).toBe('c');
        fixture.destroy();
      } finally {
        visibilityState.mockRestore();
        delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      }
    },
  );
});
