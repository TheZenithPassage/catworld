import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { NavigationEnd, provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom, NEVER, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Stay } from '../../../stays/models/stay.model';
import { StayApiService } from '../../../stays/services/stay-api.service';
import { UpcomingPreparationService } from '../../../operations/services/upcoming-preparation.service';
import { CalendarPage } from './calendar-page';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { EntityDetailUpdate } from '../../../../shared/entity-detail/entity-reference';
import { CalendarDailyAggregate } from './calendar-daily-aggregate';
import { FullCalendarComponent } from '@fullcalendar/angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { CatLookupAdapter } from '../../../../shared/entity-lookup/domain-lookup.adapters';

describe('CalendarPage', () => {
  const stay: Stay = {
    stayId: 'stay-1',
    startAt: '2099-01-02T10:00:00',
    endAt: '2099-01-09T10:00:00',
    numberOfNights: 7,
    cancelledAt: null,
    createdAt: '2026-07-03T10:00:00',
    updatedAt: '2026-07-03T10:00:00',
    notes: null,
    catIds: ['cat-1'],
    ownerId: 'owner-1',
    ownerName: 'Ada Lovelace',
    cats: [{ catId: 'cat-1', name: 'Milo' }],
    retainedNightlyRate: '50',
    suggestedAmount: '100',
    agreedAmount: '100',
    totalPaid: '0',
    remainingAmount: '100',
    paymentCondition: 'NO_PAYMENT',
    payments: [],
  };

  const stayApiService = {
    getStays: vi.fn(),
  };
  const stayResponse = (body: Stay[]) => new HttpResponse({ body });

  const preparation = { load: vi.fn() };
  const dialogUpdates = new Subject<EntityDetailUpdate>();
  const entityDetailDialog = { open: vi.fn(() => dialogUpdates.asObservable()) };
  const materialDialog = { open: vi.fn() };

  let component: CalendarPage;
  let fixture: ComponentFixture<CalendarPage>;

  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    stayApiService.getStays.mockReturnValue(of(stayResponse([stay])));
    materialDialog.open.mockReturnValue({ close: vi.fn(), afterClosed: () => NEVER });
    preparation.load.mockReturnValue(of(new HttpResponse({ body: [{}, {}] })));

    await TestBed.configureTestingModule({
      imports: [CalendarPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([
          { path: 'calendar', component: CalendarPage },
          { path: 'stays', component: CalendarPage },
          { path: 'stays/new', component: CalendarPage },
          { path: 'stays/quote', component: CalendarPage },
        ]),
        { provide: StayApiService, useValue: stayApiService },
        { provide: EntityDetailDialogService, useValue: entityDetailDialog },
        { provide: MatDialog, useValue: materialDialog },
        { provide: UpcomingPreparationService, useValue: preparation },
        {
          provide: CatLookupAdapter,
          useValue: {
            resolve: () => of({ id: 'cat-1', name: 'Milo' }),
            id: (item: { id: string }) => item.id,
            present: () => ({ primary: 'Milo', selected: 'Milo' }),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  function createComponent(): void {
    fixture = TestBed.createComponent(CalendarPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('renders calendar header actions as Material route controls', () => {
    createComponent();

    const compiled = fixture.nativeElement as HTMLElement;
    const headerActions = fixture.debugElement
      .queryAll(By.css('.header-actions a'))
      .map((link) => link.injector.get(RouterLink));

    expect(compiled.querySelector('.header-actions a[mat-stroked-button]')?.textContent).toContain(
      component.text().calendar.actions.quote,
    );
    expect(compiled.querySelector('.header-actions a[mat-flat-button]')?.textContent).toContain(
      component.text().calendar.actions.createStay,
    );
    expect(headerActions.map((link) => link.href?.split('?')[0])).toEqual([
      '/stays/quote',
      '/stays/new',
    ]);
    expect(compiled.querySelector('.preparation-link')?.textContent).toContain(
      '2 ingresos para preparar',
    );
  });

  it('uses Material status filters and preserves status visibility changes', () => {
    createComponent();

    const compiled = fixture.nativeElement as HTMLElement;
    const statusFilters = compiled.querySelectorAll('mat-checkbox.status-filter');
    const reservedInput = statusFilters[0].querySelector('input') as HTMLInputElement;

    expect(statusFilters).toHaveLength(4);
    expect(compiled.textContent).toContain(component.text().stays.status.reserved);

    reservedInput.click();
    fixture.detectChanges();

    expect(component.isStatusVisible('reserved')).toBe(false);
    component.applyFilters();
    fixture.detectChanges();
    expect(
      JSON.parse(localStorage.getItem('catworld.calendar.preferences') ?? '{}').statusVisibility,
    ).toEqual(expect.objectContaining({ reserved: false }));
  });

  it('highlights keyboard-focused status filters independently of hover', () => {
    createComponent();

    const focusRule = Array.from(document.styleSheets)
      .flatMap((styleSheet) => Array.from(styleSheet.cssRules))
      .find(
        (rule): rule is CSSStyleRule =>
          rule instanceof CSSStyleRule &&
          rule.selectorText.includes('.status-filter') &&
          rule.selectorText.includes(':focus-visible'),
      );

    expect(focusRule?.style.borderColor).toBe('var(--color-primary)');
    expect(focusRule?.style.background).toBe('var(--color-primary-soft)');
  });

  it('offers exactly the three unified modes and keeps mode independent from entity filters', () => {
    createComponent();

    const compiled = fixture.nativeElement as HTMLElement;
    const displayOptions = compiled.querySelectorAll('.calendar-display-option mat-radio-button');
    const entryExitInput = displayOptions[2].querySelector('input') as HTMLInputElement;

    expect(
      Array.from(displayOptions).map(
        (option) => (option.querySelector('input') as HTMLInputElement).value,
      ),
    ).toEqual(['daily-labels', 'daily-counts', 'entry-exit-markers']);
    expect(compiled.textContent).toContain(
      component.text().calendar.displayModes.options['daily-labels'].label,
    );

    (
      displayOptions[1].querySelector('.calendar-display-option-content small') as HTMLElement
    ).click();
    fixture.detectChanges();

    expect(component.displayMode()).toBe('daily-counts');
    expect(compiled.querySelector('.calendar-wrapper--daily-counts')).not.toBeNull();

    component.setSearchFilters({ catId: 'cat-1', ownerId: null });
    component.applyFilters();
    fixture.detectChanges();

    expect(component.displayMode()).toBe('daily-counts');
    expect(compiled.querySelectorAll('.calendar-display-option mat-radio-button')).toHaveLength(3);
    expect(compiled.querySelector('.calendar-display-option mat-checkbox')).toBeNull();

    entryExitInput.click();
    fixture.detectChanges();

    expect(component.displayMode()).toBe('entry-exit-markers');

    component.setSearchFilters({ catId: null, ownerId: null });
    component.applyFilters();
    fixture.detectChanges();

    expect(component.displayMode()).toBe('entry-exit-markers');
  });

  it('activates a display mode when a nested part of its card is clicked', () => {
    createComponent();

    const card = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      '.calendar-display-option',
    )[1];
    const nestedTarget = document.createElement('span');
    card.append(nestedTarget);

    nestedTarget.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(component.displayMode()).toBe('daily-counts');
  });

  it('updates daily counts and participants for Cat and Owner filters without changing mode', () => {
    const otherStay: Stay = {
      ...stay,
      stayId: 'stay-2',
      ownerId: 'owner-2',
      ownerName: 'Grace Hopper',
      catIds: ['cat-2'],
      cats: [{ catId: 'cat-2', name: 'Ámbar' }],
    };
    stayApiService.getStays.mockReturnValue(of(stayResponse([stay, otherStay])));
    createComponent();
    component.setDisplayMode('daily-counts');

    const aggregateForFirstDate = (): CalendarDailyAggregate | undefined =>
      component.dailyAggregates().find(({ date }) => date === '2099-01-02');

    expect(aggregateForFirstDate()?.count).toBe(2);
    expect(aggregateForFirstDate()?.participants.map(({ catId }) => catId)).toEqual([
      'cat-2',
      'cat-1',
    ]);

    component.setSearchFilters({ catId: 'cat-1', ownerId: null });
    component.applyFilters();

    expect(component.displayMode()).toBe('daily-counts');
    expect(aggregateForFirstDate()?.count).toBe(1);
    expect(aggregateForFirstDate()?.participants.map(({ catId }) => catId)).toEqual(['cat-1']);

    component.setSearchFilters({ catId: null, ownerId: 'owner-2' });
    component.applyFilters();

    expect(component.displayMode()).toBe('daily-counts');
    expect(aggregateForFirstDate()?.count).toBe(1);
    expect(aggregateForFirstDate()?.participants.map(({ catId }) => catId)).toEqual(['cat-2']);

    component.setSearchFilters({ catId: null, ownerId: null });
    component.applyFilters();

    expect(component.displayMode()).toBe('daily-counts');
    expect(aggregateForFirstDate()?.count).toBe(2);
    expect(aggregateForFirstDate()?.participants.map(({ catId }) => catId)).toEqual([
      'cat-2',
      'cat-1',
    ]);
  });

  it('defaults invalid and obsolete display preferences safely while retaining the visible month', () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({
        displayMode: 'compact-daily-labels',
        unfilteredDisplayMode: 'entry-exit-markers',
        dailyLabelsEnabled: false,
        compactModeEnabled: true,
        visibleMonth: '2099-04-01',
      }),
    );

    createComponent();

    expect(component.displayMode()).toBe('daily-labels');
    expect(component.visibleMonth()).toBe('2099-04-01');
    expect(component.calendarOptions().initialDate).toBe('2099-04-01');

    component.calendarOptions().datesSet!({
      view: {
        currentStart: new Date(Date.UTC(2099, 6, 1)),
        currentEnd: new Date(Date.UTC(2099, 7, 1)),
      },
    } as never);
    fixture.detectChanges();

    expect(component.visibleMonth()).toBe('2099-07-01');
  });

  it('toggles sticky month visibility without changing header geometry and cleans up observers', () => {
    let intersect!: (entries: { boundingClientRect: { bottom: number } }[]) => void;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof intersect) {
          intersect = callback;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    createComponent();
    const root = fixture.nativeElement as HTMLElement;
    const month = root.querySelector<HTMLElement>('.calendar-sticky-month')!;
    const header = month.parentElement!;
    const initialStyle = header.getAttribute('style');
    expect(observe).toHaveBeenCalledWith(root.querySelector('.fc-toolbar'));
    for (const bottom of [-1, 100, -20, 200]) {
      intersect([{ boundingClientRect: { bottom } }]);
      expect(month.classList.contains('calendar-sticky-month--visible')).toBe(bottom <= 0);
      expect(header.getAttribute('style')).toBe(initialStyle);
    }
    const removeListener = vi.spyOn(window, 'removeEventListener');
    component.calendarOptions().viewWillUnmount!({} as never);
    expect(disconnect).toHaveBeenCalled();
    expect(removeListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(root.querySelector('.calendar-sticky-month')).toBeNull();
    removeListener.mockRestore();
  });

  it('renders and updates the compact localized month context without changing layout state', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-labels', visibleMonth: '2099-04-01' }),
    );

    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const compactMonth = fixture.nativeElement.querySelector(
      '.calendar-sticky-month',
    ) as HTMLElement;
    const stickyHeader = compactMonth.closest(
      '.fc-scrollgrid-section-header.fc-scrollgrid-section-sticky > *',
    );

    expect(compactMonth.textContent?.trim()).toBe('ABR 2099');
    expect(stickyHeader).not.toBeNull();

    component.calendarOptions().datesSet!({
      view: {
        currentStart: new Date(Date.UTC(2099, 6, 1)),
        currentEnd: new Date(Date.UTC(2099, 7, 1)),
      },
    } as never);
    fixture.detectChanges();

    expect(compactMonth.textContent?.trim()).toBe('JUL 2099');

    component.ngOnDestroy();

    expect(fixture.nativeElement.querySelector('.calendar-sticky-month')).toBeNull();
  });

  it.each(['es', 'en'] as const)(
    'centers, clamps, compacts and scales the %s title without wrapping',
    (language) => {
      TestBed.inject(I18nService).language.set(language);
      let resize!: () => void;
      const disconnect = vi.fn();
      const observe = vi.fn();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            resize = callback;
          }
          observe = observe;
          unobserve = vi.fn();
          disconnect = disconnect;
        },
      );
      createComponent();
      const root = fixture.nativeElement as HTMLElement;
      const toolbar = root.querySelector<HTMLElement>('.fc-toolbar')!;
      const navigation = toolbar.querySelector<HTMLElement>('.fc-toolbar-chunk:first-child')!;
      const title = toolbar.querySelector<HTMLElement>('.fc-toolbar-title')!;
      toolbar.style.columnGap = '12px';
      let width = 1000;
      let navigationWidth = 200;
      let titleWidth = 200;
      const fullTitle = fixture.debugElement
        .query(By.directive(FullCalendarComponent))
        .componentInstance.getApi().view.title;
      const originalComputedStyle = getComputedStyle;
      vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
        if (element === title) return { fontSize: '20px' } as CSSStyleDeclaration;
        if (element === document.documentElement)
          return { fontSize: '16px' } as CSSStyleDeclaration;
        return originalComputedStyle(element);
      });
      vi.spyOn(toolbar, 'getBoundingClientRect').mockImplementation(() => ({ width }) as DOMRect);
      vi.spyOn(navigation, 'getBoundingClientRect').mockImplementation(
        () => ({ width: navigationWidth }) as DOMRect,
      );
      vi.spyOn(title, 'getBoundingClientRect').mockImplementation(
        () =>
          ({
            width:
              title.textContent === fullTitle
                ? titleWidth
                : (100 * (parseFloat(title.style.fontSize) || 20)) / 20,
          }) as DOMRect,
      );
      const offset = () => title.style.getPropertyValue('--calendar-title-offset');

      resize();
      expect(offset()).toBe('188px'); // Title starts at 400: centered across the 1000px toolbar.
      expect(title.textContent).toBe(fullTitle);
      width = 550;
      resize();
      expect(offset()).toBe('0px'); // Clamp immediately after navigation + gap, without wrapping.
      expect(title.textContent).toBe(fullTitle);
      width = 400;
      resize();
      expect(offset()).toBe('0px');
      expect(title.textContent).toBe(component.compactMonthLabel());
      expect(title.style.fontSize).toBe('');
      expect(title.getAttribute('aria-label')).toBe(fullTitle);
      width = 300;
      resize();
      expect(parseFloat(title.style.fontSize)).toBeCloseTo(17.6);
      width = 280;
      resize();
      expect(parseFloat(title.style.fontSize)).toBeCloseTo(13.6);
      component.loading.set(true);
      fixture.detectChanges();
      expect(parseFloat(title.style.fontSize)).toBeCloseTo(13.6);
      component.loading.set(false);
      fixture.detectChanges();
      expect(parseFloat(title.style.fontSize)).toBeCloseTo(13.6);
      width = 400;
      resize();
      expect(title.textContent).toBe(component.compactMonthLabel());
      expect(title.style.fontSize).toBe('');
      titleWidth = 100;
      resize();
      expect(offset()).toBe('0px'); // A shorter localized month fits on the first row again.
      expect(title.textContent).toBe(fullTitle);
      navigationWidth = 150;
      width = 600;
      resize();
      expect(offset()).toBe('88px'); // A different localized control width retains global centering.
      expect(observe).toHaveBeenCalledWith(toolbar);
      expect(observe).toHaveBeenCalledWith(navigation);
      expect(observe).toHaveBeenCalledWith(title);
      fixture.destroy();
      expect(disconnect).toHaveBeenCalled();
      vi.restoreAllMocks();
    },
  );

  it.each([
    ['es', 'success'],
    ['es', 'error'],
    ['en', 'success'],
    ['en', 'error'],
  ] as const)(
    'keeps Calendar mounted with a stable %s toolbar spinner slot until request %s',
    async (language, outcome) => {
      TestBed.inject(I18nService).language.set(language);
      const response = new Subject<HttpResponse<Stay[]>>();
      stayApiService.getStays.mockReturnValue(response);
      createComponent();
      await fixture.whenStable();
      fixture.detectChanges();

      const root = fixture.nativeElement as HTMLElement;
      const calendar = root.querySelector('full-calendar');
      const indicator = root.querySelector('.calendar-loading-indicator');
      expect(calendar).not.toBeNull();
      expect(root.querySelector('.fc-today-button')?.nextElementSibling).toBe(indicator);
      expect(root.querySelector('.fc-today-button')?.textContent?.toLowerCase()).toBe(
        language === 'es' ? 'hoy' : 'today',
      );
      expect(indicator?.querySelector('mat-progress-spinner')).not.toBeNull();
      expect(root.querySelector('.loading, app-ui-state[kind="loading"]')).toBeNull();
      expect(root.textContent).not.toContain(component.text().calendar.loading);

      if (outcome === 'success') {
        response.next(stayResponse([]));
        response.complete();
      } else {
        response.error(new Error('load failed'));
      }
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root.querySelector('mat-progress-spinner')).toBeNull();
      expect(root.querySelector('.fc-today-button')?.nextElementSibling).toBe(indicator);
      expect(root.querySelector('full-calendar')).toBe(calendar);
      expect(root.textContent).toContain(
        outcome === 'success'
          ? component.text().calendar.empty
          : component.text().calendar.errorLoading,
      );
    },
  );

  it('keeps FullCalendar present for loaded stays and keeps error state retry behavior', async () => {
    createComponent();

    expect(fixture.nativeElement.querySelector('full-calendar')).not.toBeNull();

    TestBed.resetTestingModule();
    stayApiService.getStays.mockReturnValue(throwError(() => new Error('load failed')));

    await TestBed.configureTestingModule({
      imports: [CalendarPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: StayApiService, useValue: stayApiService },
        { provide: EntityDetailDialogService, useValue: entityDetailDialog },
        { provide: MatDialog, useValue: materialDialog },
        { provide: UpcomingPreparationService, useValue: preparation },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CalendarPage);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(component.text().calendar.errorLoading);
    expect(fixture.nativeElement.textContent).toContain(component.text().calendar.actions.retry);
  });

  it('reloads the bounded view after a Stay moves out, preserving applied filters and navigation', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ visibleMonth: '2099-01-01', displayMode: 'daily-labels' }),
    );
    createComponent();
    component.setSearchFilters({
      catId: null,
      ownerId: 'owner-1',
      dateFrom: '2099-01-01',
      dateMatchMode: 'OVERLAPS',
    });
    component.applyFilters();
    const applied = component.searchFilters();
    const router = TestBed.inject(Router);
    const before = router.url;
    component.calendarOptions().eventClick!({
      event: { id: 'fallback', extendedProps: { stayId: 'stay-1' } },
    } as never);
    expect(entityDetailDialog.open).toHaveBeenCalledWith({
      entityType: 'stay',
      entityId: 'stay-1',
      returnUrl: expect.stringContaining('month=2099-01'),
    });
    expect(router.url).toBe(before);
    const updated = { ...stay, startAt: '2099-02-01T10:00:00', endAt: '2099-02-08T10:00:00' };
    stayApiService.getStays.mockReturnValueOnce(of(stayResponse([])));
    dialogUpdates.next(updated);
    fixture.detectChanges();
    expect(component.stays()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(component.text().calendar.empty);
    expect(component.searchFilters()).toEqual(applied);
    expect(stayApiService.getStays).toHaveBeenCalledTimes(2);
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2099-01-01',
      dateTo: '2099-01-31',
      dateMatchMode: 'OVERLAPS',
    });

    stayApiService.getStays.mockReturnValue(of(stayResponse([updated])));
    const calendar = fixture.debugElement.query(By.directive(FullCalendarComponent))
      .componentInstance as FullCalendarComponent;
    calendar.getApi().next();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.filteredStays()).toEqual([updated]);
    expect(component.searchFilters()).toEqual(applied);
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2099-02-01',
      dateTo: '2099-02-28',
      dateMatchMode: 'OVERLAPS',
    });

    dialogUpdates.next({ entityType: 'stay', entityId: 'stay-1' });
    expect(stayApiService.getStays).toHaveBeenCalledTimes(4);
  });

  it('delegates detailed event content to FullCalendar default rendering', () => {
    createComponent();

    const eventContent = component.calendarOptions().eventContent as (
      eventInfo: unknown,
    ) => unknown;

    expect(eventContent({ event: { title: 'Milo', extendedProps: { stayId: 'stay-1' } } })).toBe(
      true,
    );
  });

  it('keeps individual stay titles fluid, single-line and clipped without ellipsis', () => {
    createComponent();

    const calendar = (fixture.nativeElement as HTMLElement).querySelector('.fc')!;
    const daily = document.createElement('a');
    daily.className = 'fc-daygrid-event fc-daygrid-block-event stay-event--reserved';
    const title = document.createElement('span');
    title.className = 'fc-event-title';
    title.textContent = 'Chiquita';
    daily.append(title);
    calendar.append(daily);

    const titleStyle = getComputedStyle(title);
    expect(titleStyle.whiteSpace).toBe('nowrap');
    expect(titleStyle.overflow).toBe('hidden');
    expect(titleStyle.textOverflow).toBe('clip');
  });

  it('keeps compact horizontal event padding at wider viewports', () => {
    createComponent();

    const event = document.createElement('a');
    event.className = 'fc-daygrid-event stay-event--reserved';
    (fixture.nativeElement as HTMLElement).querySelector('.fc')?.append(event);

    expect(getComputedStyle(event).paddingLeft).toBe('0.04rem');
    expect(getComputedStyle(event).paddingRight).toBe('0.04rem');
  });

  it('renders a transfer car before the stay label with a localized accessible direction', () => {
    createComponent();

    const eventContent = component.calendarOptions().eventContent as (eventInfo: unknown) => {
      domNodes: HTMLElement[];
    };
    const eventDidMount = component.calendarOptions().eventDidMount!;
    const content = eventContent({
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          transferIndicator: 'Arrival transfer',
          transferIndicatorKind: 'arrival',
        },
      },
    });
    const element = document.createElement('a');
    eventDidMount({
      el: element,
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          transferIndicator: 'Arrival transfer',
          transferIndicatorKind: 'arrival',
        },
      },
    } as never);

    expect(content.domNodes[0].textContent).toBe('🚗');
    expect(content.domNodes[0].getAttribute('aria-hidden')).toBe('true');
    expect(content.domNodes[0].classList).toContain('stay-event__transfer-indicator');
    (fixture.nativeElement as HTMLElement).querySelector('.fc')?.append(content.domNodes[0]);
    const indicatorStyle = getComputedStyle(content.domNodes[0]);
    expect(indicatorStyle.display).toBe('inline-grid');
    expect(indicatorStyle.placeItems).toBe('center');
    expect(indicatorStyle.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(indicatorStyle.borderRadius).toBe('50%');
    expect(content.domNodes[0].style.inlineSize).toBe('1.15em');
    expect(content.domNodes[0].style.height).toBe('1.15em');
    expect(content.domNodes[0].style.transform).toBe('translateY(0.03em)');
    const glyph = content.domNodes[0].querySelector('.stay-event__transfer-glyph') as HTMLElement;
    expect(glyph.style.fontSize).toBe('0.72em');
    expect(glyph.style.lineHeight).toBe('1');
    expect(content.domNodes[1].textContent).toBe('Milo');
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.transferIndicators.arrival,
    );
    expect(element.getAttribute('aria-label')).toContain('Milo');
  });

  it('aligns a standard transfer badge like an entry and exit marker', () => {
    createComponent();

    const calendar = (fixture.nativeElement as HTMLElement).querySelector('.fc')!;
    const event = document.createElement('a');
    event.className = 'fc-daygrid-event fc-daygrid-block-event stay-event--reserved';
    const eventDidMount = component.calendarOptions().eventDidMount!;
    eventDidMount({
      el: event,
      event: {
        id: 'stay-1',
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          transferIndicator: 'Arrival transfer',
          transferIndicatorKind: 'arrival',
        },
      },
    } as never);
    const main = document.createElement('div');
    main.className = 'fc-event-main';
    const indicator = document.createElement('span');
    indicator.className = 'stay-event__transfer-indicator';
    const title = document.createElement('span');
    title.className = 'fc-event-title';
    main.append(indicator, title);
    event.append(main);
    calendar.append(event);

    const mainStyle = getComputedStyle(main);
    expect(event.classList).toContain('stay-event--has-transfer');
    expect(mainStyle.display).toBe('inline-flex');
    expect(mainStyle.alignItems).toBe('center');
    expect(getComputedStyle(event).paddingTop).toBe('0rem');

    event.classList.add('stay-event--compact');
    expect(getComputedStyle(event).paddingTop).toBe('0.18rem');
  });

  it('renders no visual direction indicator for a boundary without transfer assistance', () => {
    createComponent();

    const eventContent = component.calendarOptions().eventContent as (eventInfo: unknown) => {
      domNodes: HTMLElement[];
    };
    const content = eventContent({
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          boundaryKind: 'arrival',
        },
      },
    });

    expect(content.domNodes.map((node) => node.textContent)).toEqual(['Milo']);
    expect(content.domNodes[0].classList).toContain('fc-event-title');
    expect(content.domNodes[0].querySelector('.stay-event__direction-indicator')).toBeNull();
  });

  it('renders only the transfer badge before the title while preserving boundary accessibility', () => {
    createComponent();

    const eventContent = component.calendarOptions().eventContent as (eventInfo: unknown) => {
      domNodes: HTMLElement[];
    };
    const eventDidMount = component.calendarOptions().eventDidMount!;
    const content = eventContent({
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          boundaryKind: 'arrival',
          transferIndicator: 'Arrival transfer',
          transferIndicatorKind: 'arrival',
        },
      },
    });
    const element = document.createElement('a');

    eventDidMount({
      el: element,
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          boundaryKind: 'arrival',
          transferIndicator: 'Arrival transfer',
          transferIndicatorKind: 'arrival',
        },
      },
    } as never);

    expect(content.domNodes.map((node) => node.textContent)).toEqual(['🚗', 'Milo']);
    const transfer = content.domNodes[0];
    expect(transfer.classList).toContain('stay-event__transfer-indicator');
    expect(transfer.getAttribute('aria-hidden')).toBe('true');
    expect(content.domNodes[1].classList).toContain('fc-event-title');
    expect(document.querySelector('.stay-event__direction-indicator')).toBeNull();
    expect(document.querySelector('.stay-event__indicator-stack')).toBeNull();
    (fixture.nativeElement as HTMLElement).querySelector('.fc')?.append(transfer);
    expect(getComputedStyle(transfer).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.boundaryLabels.arrival,
    );
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.transferIndicators.arrival,
    );
    expect(element.getAttribute('aria-label')).toContain('Milo');
  });

  it('renders no direction DOM for a same-day daily boundary and keeps accessible meaning', () => {
    createComponent();

    const eventContent = component.calendarOptions().eventContent as (eventInfo: unknown) => {
      domNodes: HTMLElement[];
    };
    const eventDidMount = component.calendarOptions().eventDidMount!;
    const content = eventContent({
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          boundaryKind: 'arrival-and-departure',
        },
      },
    });
    const element = document.createElement('a');

    eventDidMount({
      el: element,
      event: {
        title: 'Milo',
        extendedProps: {
          stayId: 'stay-1',
          boundaryKind: 'arrival-and-departure',
        },
      },
    } as never);

    expect(content.domNodes.map((node) => node.textContent)).toEqual(['Milo']);
    expect(content.domNodes[0].classList).toContain('fc-event-title');
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.boundaryLabels.arrivalAndDeparture,
    );
  });

  it('relocalizes mounted direction accessibility when the language changes', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-labels', visibleMonth: '2099-01-01' }),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const spanishArrival = component.text().calendar.boundaryLabels.arrival;
    const event = fixture.nativeElement.querySelector('.fc-event') as HTMLElement;
    expect(event.getAttribute('aria-label')).toContain(spanishArrival);

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.text().calendar.boundaryLabels.arrival).toBe('Arrival');
    expect(event.getAttribute('aria-label')).not.toContain(spanishArrival);
    expect(event.getAttribute('aria-label')).toContain('Arrival');
  });

  it('keeps cat identity in daily and compact event labels without transfer assistance', () => {
    createComponent();

    const eventDidMount = component.calendarOptions().eventDidMount!;
    const daily = document.createElement('a');
    const compact = document.createElement('a');
    const event = { title: 'Milo', extendedProps: { stayId: 'stay-1' } };

    eventDidMount({ el: daily, event } as never);
    eventDidMount({
      el: compact,
      event: {
        ...event,
        extendedProps: {
          ...event.extendedProps,
          compactMarkerLabel: 'Check-in',
          compactMarkerKind: 'start',
        },
      },
    } as never);

    expect(daily.getAttribute('aria-label')).toContain('Milo');
    expect(compact.getAttribute('aria-label')).toContain('Milo');
    expect(compact.getAttribute('aria-label')).toContain(
      component.text().calendar.compactMarkerLabels.start,
    );
  });

  it('rerenders mounted transfer events when the active language changes', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-labels', visibleMonth: '2099-01-01' }),
    );
    stayApiService.getStays.mockReturnValue(
      of(stayResponse([{ ...stay, arrivalTransferRequired: true }])),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const spanishLabel = component.calendarEvents()[0].extendedProps?.['transferIndicator'];
    const event = fixture.nativeElement.querySelector('.fc-event') as HTMLElement;
    expect(event.getAttribute('aria-label')).toContain(spanishLabel);

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.calendarEvents()[0].extendedProps?.['transferIndicator']).not.toBe(
      spanishLabel,
    );
    expect(component.calendarEvents()[0].extendedProps?.['transferIndicator']).toBe(
      'Arrival transfer',
    );
    expect(event.getAttribute('aria-label')).toContain('Arrival transfer');
  });

  it('relocalizes both mounted compact transfer markers in each language direction', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'entry-exit-markers', visibleMonth: '2099-01-01' }),
    );
    stayApiService.getStays.mockReturnValue(
      of(
        stayResponse([{ ...stay, arrivalTransferRequired: true, departureTransferRequired: true }]),
      ),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const markers = Array.from(
      fixture.nativeElement.querySelectorAll('.fc-event'),
    ) as HTMLElement[];
    expect(markers).toHaveLength(2);
    expect(markers[0].getAttribute('aria-label')).toContain('Entrada');
    expect(markers[1].getAttribute('aria-label')).toContain('Salida');

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(markers[0].getAttribute('aria-label')).toContain('Check-in');
    expect(markers[1].getAttribute('aria-label')).toContain('Check-out');

    TestBed.inject(I18nService).language.set('es');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(markers[0].getAttribute('aria-label')).toContain('Entrada');
    expect(markers[1].getAttribute('aria-label')).toContain('Salida');
  });

  it('refreshes a retained event accessible label from same-ID transfer changes', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-labels', visibleMonth: '2099-01-01' }),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const event = fixture.nativeElement.querySelector('.fc-event') as HTMLElement;
    expect(event.getAttribute('aria-label')).toContain('Milo');
    expect(event.getAttribute('aria-label')).not.toContain(
      component.text().calendar.transferIndicators.arrival,
    );

    component.stays.set([{ ...stay, arrivalTransferRequired: true }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(event.getAttribute('aria-label')).toContain('Milo');
    expect(event.getAttribute('aria-label')).toContain(
      component.text().calendar.transferIndicators.arrival,
    );
  });

  it('rerenders localized accessible and visual count content and dispatches its aggregate without opening Stay details', () => {
    createComponent();
    component.setDisplayMode('daily-counts');
    fixture.detectChanges();

    const aggregate = component.dailyAggregates()[0];
    const countEvent = component.calendarEvents()[0];
    const activateDailyCount = vi.spyOn(component, 'activateDailyCount');
    const eventContent = component.calendarOptions().eventContent as (eventInfo: unknown) => {
      domNodes: HTMLElement[];
    };
    const content = eventContent({
      event: {
        id: countEvent.id,
        title: countEvent.title,
        extendedProps: countEvent.extendedProps,
      },
    });
    const relocalizedAccessibleName = `Resumen accesible ${aggregate.count}`;
    const relocalizedContent = eventContent({
      event: {
        id: countEvent.id,
        title: `${aggregate.count} gatos`,
        extendedProps: {
          ...countEvent.extendedProps,
          dailyCountAccessibleName: relocalizedAccessibleName,
        },
      },
    });

    expect(content.domNodes[0].textContent).toBe(
      countEvent.extendedProps?.['dailyCountAccessibleName'],
    );
    expect(content.domNodes[1].textContent).toBe(countEvent.title);
    expect(content.domNodes[1].getAttribute('aria-hidden')).toBe('true');
    expect(content.domNodes[2].textContent).toBe(String(aggregate.count));
    expect(content.domNodes[2].getAttribute('aria-hidden')).toBe('true');
    expect(relocalizedContent.domNodes[0].textContent).toBe(relocalizedAccessibleName);
    expect(relocalizedContent.domNodes[1].textContent).toBe(`${aggregate.count} gatos`);

    component.calendarOptions().eventClick!({
      event: { id: countEvent.id, extendedProps: countEvent.extendedProps },
    } as never);

    expect(activateDailyCount).toHaveBeenCalledWith(aggregate);
    expect(activateDailyCount.mock.calls[0][0] as CalendarDailyAggregate).toBe(aggregate);
    expect(entityDetailDialog.open).not.toHaveBeenCalled();
  });

  it('renders daily counts as keyboard buttons that open the exact aggregate with Enter and Space', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-counts', visibleMonth: '2099-01-01' }),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const aggregate = component.dailyAggregates()[0];
    const countEvent = fixture.nativeElement.querySelector('.daily-count-event') as HTMLElement;

    expect(countEvent).not.toBeNull();
    expect(countEvent.getAttribute('role')).toBe('button');
    expect(countEvent.tabIndex).toBe(0);

    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    countEvent.dispatchEvent(enterEvent);

    expect(enterEvent.defaultPrevented).toBe(true);
    expect(materialDialog.open).toHaveBeenCalledOnce();
    expect(materialDialog.open.mock.calls[0][1]?.data.date).toBe(aggregate.date);
    expect(materialDialog.open.mock.calls[0][1]?.data.count()).toBe(aggregate.count);

    materialDialog.open.mockClear();
    component.setSearchFilters({ catId: 'cat-1', ownerId: null });
    component.applyFilters();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const filteredAggregate = component.dailyAggregates()[0];
    const updatedCountEvent = fixture.nativeElement.querySelector(
      '.daily-count-event',
    ) as HTMLElement;
    const spaceEvent = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    updatedCountEvent.dispatchEvent(spaceEvent);

    expect(filteredAggregate).not.toBe(aggregate);
    expect(component.displayMode()).toBe('daily-counts');
    expect(spaceEvent.defaultPrevented).toBe(true);
    expect(materialDialog.open).toHaveBeenCalledOnce();
    expect(materialDialog.open.mock.calls[0][1]?.data.date).toBe(filteredAggregate.date);
  });

  it('opens the daily summary with the exact aggregate supplied by count activation', () => {
    createComponent();
    const aggregate = component.dailyAggregates()[0];

    component.activateDailyCount(aggregate);

    expect(materialDialog.open).toHaveBeenCalledOnce();
    expect(materialDialog.open.mock.calls[0][1]?.data.date).toBe(aggregate.date);
    expect(materialDialog.open.mock.calls[0][1]?.data.count()).toBe(aggregate.count);
    expect(materialDialog.open.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        width: 'min(40rem, calc(100vw - 2rem))',
        maxWidth: 'calc(100vw - 2rem)',
        maxHeight: 'calc(100dvh - 2rem)',
        autoFocus: 'dialog',
      }),
    );
  });

  it.each(['daily-labels', 'daily-counts', 'entry-exit-markers'] as const)(
    'opens the same day from the day number and cell background in %s',
    async (displayMode) => {
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ displayMode, visibleMonth: '2099-01-01' }),
      );
      createComponent();
      await fixture.whenStable();
      fixture.detectChanges();

      const cell = fixture.nativeElement.querySelector(
        '[data-date="2099-01-02"].fc-daygrid-day',
      ) as HTMLElement;
      const number = cell.querySelector<HTMLElement>('.fc-daygrid-day-number')!;
      number.click();
      cell.click();

      expect(materialDialog.open.mock.calls.map((call) => call[1].data.date)).toEqual([
        '2099-01-02',
        '2099-01-02',
      ]);
      expect(entityDetailDialog.open).not.toHaveBeenCalled();

      const event = cell.querySelector<HTMLElement>('.fc-event')!;
      event.click();
      if (displayMode === 'daily-counts') {
        expect(materialDialog.open.mock.calls[2][1].data.date).toBe('2099-01-02');
        expect(entityDetailDialog.open).not.toHaveBeenCalled();
      } else {
        expect(materialDialog.open).toHaveBeenCalledTimes(2);
        expect(entityDetailDialog.open).toHaveBeenCalledWith({
          entityType: 'stay',
          entityId: 'stay-1',
          returnUrl: expect.stringContaining('day=2099-01-02'),
        });
      }
    },
  );

  it('restores a filtered day from its return URL after the month data loads', async () => {
    const harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(
      '/calendar?month=2099-01&day=2099-01-09&view=daily-counts&statuses=0110&catId=cat-1',
      CalendarPage,
    );
    await harness.fixture.whenStable();

    expect(component.visibleMonth()).toBe('2099-01-01');
    expect(component.displayMode()).toBe('daily-counts');
    expect(component.isStatusVisible('reserved')).toBe(false);
    expect(component.searchFilters().catId).toBe('cat-1');
    expect(materialDialog.open).toHaveBeenCalledOnce();
    expect(materialDialog.open.mock.calls[0][1].data.date).toBe('2099-01-09');
  });

  it('restores the selected day on browser back and clears it when the dialog is closed', async () => {
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    router.setUpLocationChangeListener();
    const closed = new Subject<void>();
    materialDialog.open.mockReturnValue({ close: vi.fn(), afterClosed: () => closed });
    const harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/calendar?month=2099-01&catId=cat-1', CalendarPage);
    await harness.fixture.whenStable();
    component.openDay('2099-01-02');

    expect(location.path()).toContain('day=2099-01-02');
    expect(location.path()).toContain('catId=cat-1');
    await harness.navigateByUrl('/stays/quote');
    const navigation = firstValueFrom(
      router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    location.back();
    await navigation;
    await harness.fixture.whenStable();

    expect(location.path()).toContain('month=2099-01&day=2099-01-02');
    expect(materialDialog.open.mock.calls.at(-1)?.[1].data.date).toBe('2099-01-02');
    closed.next();
    expect(location.path()).not.toContain('day=');
    expect(location.path()).toContain('catId=cat-1');
  });
  it('waits for the logical interval, bounds navigation and cancels stale responses while retaining applied criteria', () => {
    const old = new Subject<HttpResponse<Stay[]>>();
    const next = new Subject<HttpResponse<Stay[]>>();
    stayApiService.getStays.mockReturnValueOnce(old).mockReturnValueOnce(next);
    fixture = TestBed.createComponent(CalendarPage);
    component = fixture.componentInstance;
    expect(stayApiService.getStays).not.toHaveBeenCalled();
    component.setViewInterval({
      view: {
        currentStart: new Date(Date.UTC(2030, 0, 1)),
        currentEnd: new Date(Date.UTC(2030, 1, 1)),
      },
    } as never);
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2030-01-01',
      dateTo: '2030-01-31',
      dateMatchMode: 'OVERLAPS',
    });
    component.setSearchFilters({
      catId: null,
      ownerId: 'owner-1',
      dateFrom: '2099-01-05',
      dateMatchMode: 'RANGE_WITHIN_STAY',
    });
    component.applyFilters();
    component.setViewInterval({
      view: {
        currentStart: new Date(Date.UTC(2030, 1, 1)),
        currentEnd: new Date(Date.UTC(2030, 1, 8)),
      },
    } as never);
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2030-02-01',
      dateTo: '2030-02-07',
      dateMatchMode: 'OVERLAPS',
    });
    next.next(stayResponse([stay]));
    old.next(stayResponse([{ ...stay, stayId: 'old' }]));
    expect(component.filteredStays()).toEqual([stay]);
    expect(component.searchFilters().dateMatchMode).toBe('RANGE_WITHIN_STAY');
    fixture.detectChanges();
  });

  it('reloads backend status at the scheduled transition', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ visibleMonth: '2099-01-01' }),
      );
      stayApiService.getStays
        .mockReturnValueOnce(
          of(
            new HttpResponse({
              body: [{ ...stay, status: 'CHECKED_IN' }],
              headers: new HttpHeaders({ 'X-Stays-Refresh-After-Ms': '2000' }),
            }),
          ),
        )
        .mockReturnValueOnce(of(stayResponse([{ ...stay, status: 'CHECKED_OUT' }])));
      createComponent();

      expect(component.stays()[0].status).toBe('CHECKED_IN');
      vi.advanceTimersByTime(1999);
      expect(stayApiService.getStays).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(1);
      expect(component.stays()[0].status).toBe('CHECKED_OUT');
      expect(stayApiService.getStays).toHaveBeenCalledTimes(2);
    } finally {
      fixture?.destroy();
      vi.useRealTimers();
    }
  });

  it('hides incomplete adjacent dates in every mode and loads their complete population on navigation', async () => {
    const crossing = { ...stay, startAt: '2030-01-31T10:00:00', endAt: '2030-02-02T10:00:00' };
    const adjacent = {
      ...crossing,
      stayId: 'stay-2',
      startAt: '2030-02-01T10:00:00',
      catIds: ['cat-2'],
      cats: [{ catId: 'cat-2', name: 'Pixel' }],
    };
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ visibleMonth: '2030-01-01', displayMode: 'daily-counts' }),
    );
    stayApiService.getStays.mockImplementation(({ dateFrom }) =>
      of(stayResponse(dateFrom === '2030-01-01' ? [crossing] : [crossing, adjacent])),
    );
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();
    for (const mode of component.displayModeOptions) {
      component.setDisplayMode(mode);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-date="2030-02-01"]')).toBeNull();
    }
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2030-01-01',
      dateTo: '2030-01-31',
      dateMatchMode: 'OVERLAPS',
    });
    component.setDisplayMode('daily-counts');
    const calendar = fixture.debugElement.query(By.directive(FullCalendarComponent))
      .componentInstance as FullCalendarComponent;
    calendar.getApi().next();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(stayApiService.getStays).toHaveBeenLastCalledWith({
      dateFrom: '2030-02-01',
      dateTo: '2030-02-28',
      dateMatchMode: 'OVERLAPS',
    });
    const count = fixture.nativeElement.querySelector(
      '[data-date="2030-02-01"] .fc-event',
    ) as HTMLElement;
    expect(count.textContent).toContain('2');
    count.click();
    expect(materialDialog.open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          date: '2030-02-01',
        }),
      }),
    );
    expect(materialDialog.open.mock.calls[0][1].data.count()).toBe(2);
    expect(materialDialog.open.mock.calls[0][1].data.stays().arrival[0].stay.cats[0].catId).toBe(
      'cat-2',
    );
  });

  it.each([
    ['en', 'No stays in the displayed period.'],
    ['es', 'No hay estadías en el período mostrado.'],
  ] as const)(
    'describes an empty bounded view in %s and keeps navigation available',
    async (language, message) => {
      TestBed.inject(I18nService).language.set(language);
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ visibleMonth: '2099-01-01', displayMode: 'daily-labels' }),
      );
      stayApiService.getStays.mockImplementation(({ dateFrom }) =>
        of(stayResponse(dateFrom === '2099-01-01' ? [stay] : [])),
      );
      createComponent();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain(message);
      const calendar = fixture.debugElement.query(By.directive(FullCalendarComponent))
        .componentInstance as FullCalendarComponent;
      calendar.getApi().next();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(message);
      expect(fixture.nativeElement.textContent).not.toContain(
        component.text().calendar.emptyFiltered,
      );
      expect(stayApiService.getStays.mock.calls).toEqual([
        [{ dateFrom: '2099-01-01', dateTo: '2099-01-31', dateMatchMode: 'OVERLAPS' }],
        [{ dateFrom: '2099-02-01', dateTo: '2099-02-28', dateMatchMode: 'OVERLAPS' }],
      ]);
      calendar.getApi().prev();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.filteredStays()).toEqual([stay]);
      expect(fixture.nativeElement.textContent).not.toContain(message);
    },
  );

  it('applies status locally with incomplete dates without applying entity/date drafts or loading again', async () => {
    createComponent();
    await fixture.whenStable();
    const applied = component.searchFilters();
    const date = fixture.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
    Object.defineProperty(date, 'validity', {
      configurable: true,
      value: { valid: false, badInput: true },
    });
    date.dispatchEvent(new Event('input'));
    component.setSearchFilters({
      ownerId: 'draft-owner',
      catId: null,
      dateFrom: '',
      dateMatchMode: 'RANGE_WITHIN_STAY',
    });
    stayApiService.getStays.mockClear();
    component.setStatusVisibility('reserved', false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.filteredStays()).toEqual([]);
    expect(component.searchFilters()).toEqual(applied);
    expect(component.draftSearchFilters().ownerId).toBe('draft-owner');
    expect(stayApiService.getStays).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    const button = fixture.nativeElement.querySelector('.apply-filters') as HTMLButtonElement;
    expect(button.closest('.stay-search-filters')).not.toBeNull();
    expect(button.disabled).toBe(false);
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.searchFilters()).toEqual(applied);
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
    expect(stayApiService.getStays).not.toHaveBeenCalled();
  });

  it('clears the search draft and date errors without changing applied filters or loading', async () => {
    createComponent();
    await fixture.whenStable();
    const applied = component.searchFilters();
    const statuses = component.statusVisibility();
    component.setSearchFilters({
      catId: null,
      ownerId: 'draft-owner',
      dateFrom: '2030-02-01',
      dateTo: '2030-01-01',
      dateMatchMode: 'RANGE_WITHIN_STAY',
    });
    fixture.detectChanges();
    component.applyFilters();
    fixture.detectChanges();
    await fixture.whenStable();
    stayApiService.getStays.mockClear();
    fixture.nativeElement.querySelector('.clear-filters').click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.draftSearchFilters()).toMatchObject({
      catId: null,
      ownerId: null,
      dateFrom: '',
      dateTo: '',
      dateMatchMode: 'OVERLAPS',
    });
    expect(component.searchFilters()).toEqual(applied);
    expect(component.statusVisibility()).toEqual(statuses);
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    expect(stayApiService.getStays).not.toHaveBeenCalled();
    expect(component.searchControls()!.validateDates()).toBe(true);
  });

  it('keeps Filter enabled and retains applied Calendar criteria for out-of-range native dates', async () => {
    createComponent();
    await fixture.whenStable();
    const applied = component.searchFilters();
    const events = component.calendarEvents();
    const input = fixture.nativeElement.querySelectorAll(
      'input[type="date"]',
    )[1] as HTMLInputElement;
    input.value = '26026-09-19';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('.apply-filters') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    stayApiService.getStays.mockClear();
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('mat-error').textContent).toContain('2200');
    expect(component.searchFilters()).toEqual(applied);
    expect(component.calendarEvents()).toEqual(events);
    expect(stayApiService.getStays).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
  });

  it('keeps draft changes out of visible events until Filter and blocks reversed dates', () => {
    createComponent();
    const before = component.calendarEvents();
    const calls = stayApiService.getStays.mock.calls.length;
    component.setSearchFilters({
      catId: null,
      ownerId: null,
      dateFrom: '2100-01-01',
      dateMatchMode: 'OVERLAPS',
    });
    fixture.detectChanges();
    expect(component.calendarEvents()).toEqual(before);
    expect(stayApiService.getStays).toHaveBeenCalledTimes(calls);
    (fixture.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.filteredStays()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(component.text().calendar.emptyFiltered);
    component.setSearchFilters({
      catId: null,
      ownerId: null,
      dateFrom: '2100-01-01',
      dateTo: '2099-01-01',
    });
    fixture.detectChanges();
    expect(
      (fixture.nativeElement.querySelector('.apply-filters') as HTMLButtonElement).disabled,
    ).toBe(false);
    component.setDisplayMode('entry-exit-markers');
    expect(component.displayMode()).toBe('entry-exit-markers');
    expect(component.searchFilters().dateTo).toBeUndefined();
  });
});
