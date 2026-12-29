import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import {
  ActivatedRoute,
  convertToParamMap,
  NavigationEnd,
  provideRouter,
  Router,
  RouterLink,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom, NEVER, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Stay } from '../../../stays/models/stay.model';
import { StayApiService } from '../../../stays/services/stay-api.service';
import { UpcomingPreparationService } from '../../../operations/services/upcoming-preparation.service';
import { CALENDAR_PRACTICE, CalendarPage, CalendarPracticeTargets } from './calendar-page';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { EntityDetailUpdate } from '../../../../shared/entity-detail/entity-reference';
import { CalendarDailyAggregate } from './calendar-daily-aggregate';
import { CalendarDailySummaryData } from './calendar-daily-summary-dialog';
import { FullCalendarComponent } from '@fullcalendar/angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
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

  const preparation = { load: vi.fn(), readDaysAhead: vi.fn() };
  const catLookupAdapter = {
    resolve: vi.fn(),
    id: (item: { id: string }) => item.id,
    present: (item: { name: string }) => ({ primary: item.name, selected: item.name }),
  };
  const dialogUpdates = new Subject<EntityDetailUpdate>();
  const entityDetailDialog = {
    open: vi.fn(() => dialogUpdates.asObservable()),
    closePracticeDialogs: vi.fn(),
  };
  const materialDialog = { open: vi.fn() };

  let component: CalendarPage;
  let fixture: ComponentFixture<CalendarPage>;

  beforeEach(async () => {
    vi.resetAllMocks();
    localStorage.clear();
    stayApiService.getStays.mockReturnValue(of(stayResponse([stay])));
    materialDialog.open.mockReturnValue({ close: vi.fn(), afterClosed: () => NEVER });
    preparation.load.mockReturnValue(of(new HttpResponse({ body: [{}, {}] })));
    preparation.readDaysAhead.mockReturnValue('7');
    catLookupAdapter.resolve.mockReturnValue(of({ id: 'cat-1', name: 'Milo' }));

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
          useValue: catLookupAdapter,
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

  it('reveals only the practice month and exposes its live targets without persisting calendar state', async () => {
    TestBed.overrideProvider(CALENDAR_PRACTICE, {
      useValue: {
        month: '2099-01',
        reveal: 'first',
        firstVisitId: stay.stayId,
        returnVisitId: null,
      },
    });
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          queryParamMap: convertToParamMap({ month: '2099-02', day: '2099-02-14', catId: 'live' }),
        },
      },
    });
    const savedPreferences = '{"displayMode":"daily-counts","visibleMonth":"2099-03-01"}';
    localStorage.setItem('catworld.calendar.preferences', savedPreferences);
    const location = TestBed.inject(Location);
    location.go('/calendar?month=2099-02');

    fixture = TestBed.createComponent(CalendarPage);
    component = fixture.componentInstance;
    const ready = new Promise<CalendarPracticeTargets>((resolve) =>
      component.practiceReady.subscribe(resolve),
    );
    const create = vi.fn();
    component.practiceCreate.subscribe(create);
    fixture.detectChanges();

    const targets = await ready;
    expect(targets.grid.querySelector('.fc-dayGridMonth-view')).not.toBeNull();
    expect(targets.visit?.closest('[data-date]')?.getAttribute('data-date')).toBe('2099-01-02');
    expect(targets.visit?.classList.contains('practice-visit')).toBe(true);
    const cell = targets.grid.querySelector<HTMLElement>(
      '.fc-daygrid-day[data-date="2099-01-02"]',
    )!;
    const dayNumber = cell.querySelector<HTMLElement>('.fc-daygrid-day-number')!;
    expect(cell.hasAttribute('data-practice-day')).toBe(false);
    expect(dayNumber.hasAttribute('tabindex')).toBe(false);
    dayNumber.click();
    cell.click();
    expect(materialDialog.open).not.toHaveBeenCalled();
    expect(targets.create.tagName).toBe('BUTTON');
    targets.create.click();
    expect(create).toHaveBeenCalledOnce();
    expect(stayApiService.getStays).toHaveBeenCalledExactlyOnceWith(
      {
        dateFrom: '2099-01-01',
        dateTo: '2099-01-31',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );
    expect(preparation.readDaysAhead).not.toHaveBeenCalled();
    expect(preparation.load).not.toHaveBeenCalled();
    expect(catLookupAdapter.resolve).not.toHaveBeenCalled();
    expect(localStorage.getItem('catworld.calendar.preferences')).toBe(savedPreferences);
    expect(location.path()).toBe('/calendar?month=2099-02');
    expect(component.displayMode()).toBe('daily-labels');
  });

  it.each([
    ['0', 'Lo que queda de hoy'],
    ['7', 'Hasta el 06/01/2027 inclusive'],
  ])('keeps the preparation horizon %s visible with help closed', (daysAhead, scope) => {
    vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime').mockReturnValue(
      '2026-12-30T23:30:00',
    );
    preparation.readDaysAhead.mockReturnValue(daysAhead);
    createComponent();
    fixture.detectChanges();

    expect(preparation.load).toHaveBeenLastCalledWith(daysAhead, false);
    expect(fixture.nativeElement.querySelector('.preparation-scope').textContent).toBe(scope);
  });

  it('keeps the help entry in the month heading across view changes', () => {
    createComponent();
    const entry = () =>
      fixture.nativeElement.querySelector('.calendar-heading .help-entry') as HTMLButtonElement;
    expect(entry().textContent).toContain('Ayuda');
    component.setDisplayMode('daily-counts');
    TestBed.inject(I18nService).toggleLanguage();
    fixture.detectChanges();
    expect(entry().textContent).toContain('Help');
    expect(entry().getAttribute('aria-expanded')).toBe('false');
  });

  it('formats the highlighted day in the active language without remounting its cell', () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ visibleMonth: '2026-12-01' }),
    );
    createComponent();
    const root = fixture.nativeElement as HTMLElement;
    const cell = root.querySelector<HTMLElement>('.fc-daygrid-day[data-date="2026-12-12"]')!;
    vi.spyOn(cell, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 50, 80),
    ] as unknown as DOMRectList);
    const target = component.guide.available().find((p) => p.element === cell);
    expect(target?.example).toContain('diciembre');
    TestBed.inject(I18nService).toggleLanguage();
    expect(target?.example).toContain('December');
  });

  it('names hidden statuses in the collapsed filters and preserves visibility changes', () => {
    createComponent();

    const compiled = fixture.nativeElement as HTMLElement;
    const statusFilters = compiled.querySelectorAll('mat-checkbox.status-filter');
    const completedInput = compiled.querySelector<HTMLInputElement>(
      '[data-stay-status="checked-out"] input',
    )!;
    const summary = compiled.querySelector('#calendar-applied-filters')!;

    expect(statusFilters).toHaveLength(4);
    expect(compiled.querySelector<HTMLElement>('#calendar-filters')?.hidden).toBe(true);
    expect(summary.textContent).toBe('');

    completedInput.click();
    fixture.detectChanges();

    expect(component.isStatusVisible('checked-out')).toBe(false);
    expect(summary.textContent).toBe('Estados ocultos: Finalizada y Cancelada');
    component.clearFilters();
    fixture.detectChanges();
    expect(
      JSON.parse(localStorage.getItem('catworld.calendar.preferences') ?? '{}').statusVisibility,
    ).toEqual(expect.objectContaining({ 'checked-out': false }));

    component.setStatusVisibility('checked-out', true);
    component.setStatusVisibility('cancelled', true);
    fixture.detectChanges();
    expect(summary.textContent).toBe('Incluye canceladas');

    for (const { status } of component.statusFilterOptions) {
      component.setStatusVisibility(status, false);
    }
    fixture.detectChanges();
    expect(summary.textContent).toBe('Ningún estado visible');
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

  it('offers the three calendar modes with accessible descriptions independently of search filters', () => {
    createComponent();

    const compiled = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(
      compiled.querySelectorAll<HTMLButtonElement>('.view-selector [role="radio"]'),
    );
    expect(buttons).toHaveLength(3);
    buttons.forEach((button, index) => {
      const mode = component.displayModeOptions[index];
      const [labelId, descriptionId] = button.getAttribute('aria-labelledby')!.split(' ');
      const translations = component.text().calendar.displayModes.options[mode];
      expect(compiled.querySelector('#' + labelId)?.textContent).toBe(translations.label);
      expect(compiled.querySelector('#' + descriptionId)?.textContent).toBe(
        translations.description,
      );
    });

    buttons[1].click();
    fixture.detectChanges();
    expect(component.displayMode()).toBe('daily-counts');
    expect(compiled.querySelector('.calendar-wrapper--daily-counts')).not.toBeNull();

    component.setSearchFilters({ catId: 'cat-1', ownerId: null });
    component.applyFilters();
    fixture.detectChanges();
    expect(component.displayMode()).toBe('daily-counts');

    buttons[2].click();
    fixture.detectChanges();
    expect(component.displayMode()).toBe('entry-exit-markers');
  });

  it('keeps the search draft when the filter disclosure closes and summarizes only applied criteria', () => {
    createComponent();

    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLButtonElement>(
      'button[aria-controls="calendar-filters"]',
    )!;
    const panel = root.querySelector<HTMLElement>('#calendar-filters')!;
    const summary = root.querySelector('#calendar-applied-filters')!;
    expect(panel.hidden).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const date = panel.querySelector<HTMLInputElement>('input[type="date"]')!;
    date.value = '2099-01-03';
    date.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBe(true);
    expect(component.draftSearchFilters().dateFrom).toBe('2099-01-03');
    expect(summary.textContent).not.toContain('03/01/2099');

    toggle.click();
    fixture.detectChanges();
    expect(date.value).toBe('2099-01-03');
    panel.querySelector<HTMLButtonElement>('.apply-filters')!.click();
    fixture.detectChanges();
    expect(summary.textContent).toContain('Al menos un día del período (Desde 03/01/2099)');

    date.value = '2099-01-18';
    date.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(summary.textContent).toContain('03/01/2099');
    expect(summary.textContent).not.toContain('18/01/2099');

    component.searchControls()?.dates()?.setMode('STAY_WITHIN_RANGE');
    panel.querySelector<HTMLButtonElement>('.apply-filters')!.click();
    fixture.detectChanges();
    expect(summary.textContent).toContain(
      'Empieza y termina dentro del período (Desde 18/01/2099)',
    );
    expect(summary.textContent).not.toContain('03/01/2099');

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    expect(summary.textContent).toContain('Starts and ends within the period (From 18/01/2099)');
  });

  it('uses existing lookup names and retains the applied entity when its draft is replaced', async () => {
    const lookupResult = new Subject<{ id: string; name: string }>();
    catLookupAdapter.resolve.mockReturnValue(lookupResult);
    const harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/calendar?catId=cat-remote', CalendarPage);
    const summary = harness.routeNativeElement!.querySelector('#calendar-applied-filters')!;
    expect(summary.textContent).toContain('Gato #cat-remote');

    lookupResult.next({ id: 'cat-remote', name: 'Ámbar' });
    lookupResult.complete();
    harness.detectChanges();
    expect(summary.textContent).toContain('Gato Ámbar');

    stayApiService.getStays.mockClear();
    component.searchControls()!.ownerSelector()!.select({
      id: 'owner-remote',
      fullName: 'Grace Hopper',
      currentCats: [],
    });
    harness.detectChanges();
    expect(summary.textContent).toContain('Gato Ámbar');
    expect(summary.textContent).not.toContain('Grace Hopper');

    component.applyFilters();
    harness.detectChanges();
    expect(summary.textContent).toContain('Dueño Grace Hopper');
    expect(summary.textContent).not.toContain('Ámbar');
    expect(catLookupAdapter.resolve).toHaveBeenCalledExactlyOnceWith('cat-remote');
    expect(stayApiService.getStays).not.toHaveBeenCalled();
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
    expect(observe).toHaveBeenCalledWith(root.querySelector('.calendar-wrapper .month-boundary'));
    for (const bottom of [-1, 100, -20, 200]) {
      intersect([{ boundingClientRect: { bottom } }]);
      expect(month.classList.contains('calendar-sticky-month--visible')).toBe(bottom <= 0);
      expect(header.getAttribute('style')).toBe(initialStyle);
    }
    component.calendarOptions().viewWillUnmount!({} as never);
    expect(disconnect).toHaveBeenCalled();
    expect(root.querySelector('.calendar-sticky-month')).toBeNull();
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
    'renders a localized %s month heading and its navigation',
    (language) => {
      TestBed.inject(I18nService).language.set(language);
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ visibleMonth: '2099-04-01' }),
      );
      createComponent();

      const root = fixture.nativeElement as HTMLElement;
      const heading = root.querySelector('.month-title')!;
      const navigation = component.text().calendar.navigation;
      expect(heading.textContent?.trim()).toBe(language === 'es' ? 'abril de 2099' : 'April 2099');
      root
        .querySelector<HTMLButtonElement>('button[aria-label="' + navigation.next + '"]')!
        .click();
      fixture.detectChanges();
      expect(heading.textContent?.trim()).toBe(language === 'es' ? 'mayo de 2099' : 'May 2099');
      root
        .querySelector<HTMLButtonElement>('button[aria-label="' + navigation.previous + '"]')!
        .click();
      fixture.detectChanges();
      expect(component.visibleMonth()).toBe('2099-04-01');
      root.querySelector<HTMLButtonElement>('.calendar-today')!.click();
      fixture.detectChanges();
      expect(component.visibleMonth()).not.toBe('2099-04-01');
    },
  );

  it.each([false, true])(
    'reveals the business date only after loading it, unless interrupted (%s)',
    async (interrupted) => {
      vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime').mockReturnValue(
        '2099-01-27T23:30:00',
      );
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ displayMode: 'daily-counts', visibleMonth: '2099-02-01' }),
      );
      createComponent();
      const root = fixture.nativeElement as HTMLElement;
      const today = root.querySelector<HTMLButtonElement>('.calendar-today')!;
      const response = new Subject<HttpResponse<Stay[]>>();
      stayApiService.getStays.mockReturnValueOnce(response);
      today.focus();
      today.click();
      fixture.detectChanges();

      const cell = root.querySelector<HTMLElement>('[data-date="2099-01-27"]')!;
      const date = cell.querySelector<HTMLElement>('.fc-daygrid-day-number')!;
      const scrollIntoView = vi.fn();
      cell.scrollIntoView = scrollIntoView;
      expect(component.visibleMonth()).toBe('2099-01-01');
      expect(component.displayMode()).toBe('daily-counts');
      expect(component.loading()).toBe(true);
      expect(document.activeElement).toBe(today);
      expect(scrollIntoView).not.toHaveBeenCalled();

      if (interrupted) window.dispatchEvent(new WheelEvent('wheel'));
      response.next(stayResponse([stay]));
      response.complete();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(interrupted ? today : date);
      expect(scrollIntoView).toHaveBeenCalledTimes(interrupted ? 0 : 1);
      expect(materialDialog.open).not.toHaveBeenCalled();

      component.loadStays();
      fixture.detectChanges();
      expect(scrollIntoView).toHaveBeenCalledTimes(interrupted ? 0 : 1);
    },
  );

  it('keeps focus at the calendar controls while recovering a failed Today request', () => {
    vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime').mockReturnValue(
      '2099-01-27T23:30:00',
    );
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ visibleMonth: '2099-02-01' }),
    );
    createComponent();
    const root = fixture.nativeElement as HTMLElement;
    const today = root.querySelector<HTMLButtonElement>('.calendar-today')!;
    const rejected = new Subject<HttpResponse<Stay[]>>();
    stayApiService.getStays.mockReturnValueOnce(rejected);
    today.focus();
    today.click();
    fixture.detectChanges();

    const cell = root.querySelector<HTMLElement>('[data-date="2099-01-27"]')!;
    const scrollIntoView = vi.fn();
    cell.scrollIntoView = scrollIntoView;
    rejected.error(new Error('load failed'));
    fixture.detectChanges();

    const retry = root.querySelector<HTMLButtonElement>('app-ui-state button')!;
    expect(retry.textContent?.trim()).toBe(component.text().calendar.actions.retry);
    expect(document.activeElement).toBe(today);
    today.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(today);
    expect(scrollIntoView).not.toHaveBeenCalled();

    const recovery = new Subject<HttpResponse<Stay[]>>();
    stayApiService.getStays.mockReturnValueOnce(recovery);
    retry.click();
    fixture.detectChanges();
    const next = root.querySelector<HTMLButtonElement>('[data-calendar-navigation="next"]')!;
    next.focus();
    recovery.next(stayResponse([stay]));
    recovery.complete();
    fixture.detectChanges();

    expect(root.querySelector('app-ui-state button')).toBeNull();
    expect(document.activeElement).toBe(next);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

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
      expect(root.querySelector('.calendar-today')?.nextElementSibling).toBe(indicator);
      expect(root.querySelector('.calendar-today')?.textContent?.trim().toLowerCase()).toBe(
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
      expect(root.querySelector('.calendar-today')?.nextElementSibling).toBe(indicator);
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
      event: { id: 'fallback', startStr: '2099-01-02', extendedProps: { stayId: 'stay-1' } },
    } as never);
    expect(entityDetailDialog.open).toHaveBeenCalledWith({
      entityType: 'stay',
      entityId: 'stay-1',
      returnUrl: expect.stringContaining('month=2099-01'),
      calendarStayMarker: { eventId: 'fallback', date: '2099-01-02' },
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
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2099-01-01',
        dateTo: '2099-01-31',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );

    stayApiService.getStays.mockReturnValue(of(stayResponse([updated])));
    const calendar = fixture.debugElement.query(By.directive(FullCalendarComponent))
      .componentInstance as FullCalendarComponent;
    calendar.getApi().next();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.filteredStays()).toEqual([updated]);
    expect(component.searchFilters()).toEqual(applied);
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2099-02-01',
        dateTo: '2099-02-28',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );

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

  it.each(['daily-labels', 'entry-exit-markers'] as const)(
    'fits multi-cat labels after resizing %s and keeps one stay target',
    async (displayMode) => {
      const observed = new Map<Element, () => void>();
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly callback: ResizeObserverCallback) {}

          observe(target: Element): void {
            observed.set(target, () => this.callback([{ target } as ResizeObserverEntry], this));
          }

          unobserve(target: Element): void {
            observed.delete(target);
          }

          disconnect(): void {}
        },
      );
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ displayMode, visibleMonth: '2099-01-01' }),
      );
      stayApiService.getStays.mockReturnValue(
        of(
          stayResponse([
            {
              ...stay,
              arrivalTransferRequired: true,
              cats: [
                { catId: 'cat-1', name: 'Félix' },
                { catId: 'cat-2', name: 'Nube' },
                { catId: 'cat-3', name: 'Zoe' },
              ],
            },
          ]),
        ),
      );
      createComponent();
      await fixture.whenStable();
      fixture.detectChanges();

      const event = fixture.nativeElement.querySelector(
        '[data-date="2099-01-02"] .fc-event',
      ) as HTMLElement;
      const label = event.querySelector<HTMLElement>('.stay-event__name-list')!;
      const full = label.querySelector<HTMLElement>('.stay-event__full-names')!;
      const abbreviated = label.querySelector<HTMLElement>('.stay-event__abbreviated-names')!;
      let availableWidth = 120;
      Object.defineProperties(full, {
        clientWidth: { get: () => availableWidth },
        scrollWidth: { get: () => 110 },
      });

      const resize = () => {
        observed.get(event)!();
        return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      };
      await resize();
      expect(label.classList).not.toContain('stay-event__name-list--abbreviated');
      expect(full.textContent).toBe('Félix, Nube, Zoe');

      availableWidth = 60;
      await resize();
      expect(label.classList).toContain('stay-event__name-list--abbreviated');
      expect(abbreviated.textContent).toBe('Félix +2');
      expect(event.title).toBe(event.getAttribute('aria-label'));
      expect(event.title).toContain('Traslado de llegada. Félix, Nube, Zoe · Ada Lovelace.');
      expect(event.querySelector('.cw-transfer-icon')).not.toBeNull();
      abbreviated.click();
      expect(entityDetailDialog.open).toHaveBeenCalledOnce();
      expect(materialDialog.open).not.toHaveBeenCalled();

      availableWidth = 120;
      await resize();
      expect(label.classList).not.toContain('stay-event__name-list--abbreviated');
    },
  );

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

    expect(content.domNodes[0].classList).toContain('cw-transfer-icon');
    expect(content.domNodes[0].getAttribute('aria-hidden')).toBe('true');
    expect(content.domNodes[0].classList).toContain('stay-event__transfer-indicator');
    expect(content.domNodes[1].textContent).toBe('Milo');
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.transferIndicators.arrival,
    );
    expect(element.getAttribute('aria-label')).toContain('Milo');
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

    expect(content.domNodes[1].textContent).toBe('Milo');
    const transfer = content.domNodes[0];
    expect(transfer.classList).toContain('stay-event__transfer-indicator');
    expect(transfer.getAttribute('aria-hidden')).toBe('true');
    expect(content.domNodes[1].classList).toContain('fc-event-title');
    expect(document.querySelector('.stay-event__direction-indicator')).toBeNull();
    expect(document.querySelector('.stay-event__indicator-stack')).toBeNull();
    expect(transfer.classList).toContain('cw-transfer-icon');
    expect(element.getAttribute('aria-label')).toContain(
      component.text().calendar.transferIndicators.arrival,
    );
    expect(element.getAttribute('aria-label')).not.toContain(
      `${component.text().calendar.boundaryLabels.arrival}.`,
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

  it('distinguishes same-name stays by owner across views and refreshes retained labels', async () => {
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ displayMode: 'daily-labels', visibleMonth: '2099-01-01' }),
    );
    const first = { ...stay, arrivalTransferRequired: true };
    const second = { ...stay, stayId: 'stay-2', ownerName: 'Grace Hopper' };
    stayApiService.getStays.mockReturnValue(of(stayResponse([first, second])));
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();

    const labels = () =>
      Array.from(
        fixture.nativeElement.querySelectorAll('[data-date="2099-01-02"] .fc-event'),
      ) as HTMLElement[];
    const check = () => {
      const events = labels();
      expect(events).toHaveLength(2);
      expect(events[0].getAttribute('aria-label')).toContain('Milo · Ada Lovelace');
      expect(events[1].getAttribute('aria-label')).toContain('Milo · Grace Hopper');
      for (const event of events) {
        expect(event.title).toBe(event.getAttribute('aria-label'));
        expect(event.textContent).not.toContain('Lovelace');
        expect(event.textContent).not.toContain('Hopper');
      }
      expect(events[0].getAttribute('aria-label')).toContain(
        component.text().calendar.transferIndicators.arrival,
      );
    };
    check();
    component.setDisplayMode('entry-exit-markers');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    check();

    component.stays.set([{ ...first, ownerName: 'Ada Byron' }, second]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(labels()[0].getAttribute('aria-label')).toContain('Milo · Ada Byron');
    expect(labels()[0].title).toBe(labels()[0].getAttribute('aria-label'));
    expect(labels()[0].title).not.toContain('Ada Lovelace');

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(labels()[0].title).toContain('Arrival transfer');
    expect(labels()[0].title).toContain('Milo · Ada Byron');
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
    expect(markers[0].getAttribute('aria-label')).toContain('Traslado de llegada');
    expect(markers[1].getAttribute('aria-label')).toContain('Traslado de salida');

    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(markers[0].getAttribute('aria-label')).toContain('Arrival transfer');
    expect(markers[1].getAttribute('aria-label')).toContain('Departure transfer');

    TestBed.inject(I18nService).language.set('es');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(markers[0].getAttribute('aria-label')).toContain('Traslado de llegada');
    expect(markers[1].getAttribute('aria-label')).toContain('Traslado de salida');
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
        panelClass: ['calendar-day-panel', 'cw-full-dialog'],
        position: { top: '0', right: '0' },
        height: '100dvh',
        autoFocus: '.daily-summary-close',
      }),
    );
  });

  it('detects hidden daily stays by booking after applied filters and refreshed results', () => {
    const date = '2099-01-09';
    const departure: Stay = { ...stay, status: 'CHECKED_OUT' };
    const nextStay: Stay = {
      ...stay,
      stayId: 'consecutive-stay',
      status: 'RESERVED',
      startAt: '2099-01-09T15:00:00',
      endAt: '2099-01-10T10:00:00',
    };
    const cancelled: Stay = { ...nextStay, stayId: 'cancelled-stay', status: 'CANCELLED' };
    const released: Stay = {
      ...stay,
      stayId: 'released-stay',
      status: 'CHECKED_OUT',
      endAt: '2099-01-11T10:00:00',
      effectiveEndAt: '2099-01-08T10:00:00',
    };
    const refreshed = new Subject<HttpResponse<Stay[]>>();
    localStorage.setItem(
      'catworld.calendar.preferences',
      JSON.stringify({ visibleMonth: '2099-01-01' }),
    );
    stayApiService.getStays
      .mockReturnValueOnce(of(stayResponse([departure, nextStay, cancelled, released])))
      .mockReturnValueOnce(refreshed);
    createComponent();
    component.setStatusVisibility('checked-out', true);
    component.openDay(date);
    const day: CalendarDailySummaryData = materialDialog.open.mock.calls[0][1].data;

    expect(day.staysHiddenByFilters()).toBe(false);
    expect(day.count()).toBe(1);
    expect(day.stays().departure.map(({ stay }) => stay.stayId)).toEqual([departure.stayId]);

    component.setStatusVisibility('checked-out', false);
    expect(day.staysHiddenByFilters()).toBe(true);
    expect(day.count()).toBe(1);
    expect(day.stays().departure).toEqual([]);

    component.setStatusVisibility('checked-out', true);
    component.setSearchFilters({ catId: null, ownerId: 'different-owner' });
    expect(day.staysHiddenByFilters()).toBe(false);
    component.applyFilters();
    expect(day.staysHiddenByFilters()).toBe(true);
    expect(day.count()).toBe(0);
    expect(stayApiService.getStays).toHaveBeenCalledOnce();

    component.refreshCalendar();
    refreshed.next(stayResponse([cancelled, released]));
    expect(day.staysHiddenByFilters()).toBe(false);
    expect(day.count()).toBe(0);
    expect(stayApiService.getStays).toHaveBeenCalledTimes(2);
  });

  it('passes the filtered month or the actual daily summary as the pricing return origin', async () => {
    const harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/calendar?month=2099-01&catId=cat-1', CalendarPage);
    await harness.fixture.whenStable();

    component.calendarOptions().eventClick!({
      event: { id: 'stay-1', startStr: '2099-01-02', extendedProps: {} },
    } as never);
    expect(materialDialog.open).not.toHaveBeenCalled();
    const monthOrigin = component.returnUrl();
    expect(monthOrigin).toContain('month=2099-01');
    expect(monthOrigin).toContain('catId=cat-1');
    expect(monthOrigin).not.toContain('day=');
    expect(entityDetailDialog.open).toHaveBeenNthCalledWith(1, {
      entityType: 'stay',
      entityId: 'stay-1',
      returnUrl: monthOrigin,
      calendarStayMarker: { eventId: 'stay-1', date: '2099-01-02' },
    });

    component.openDay('2099-01-02');
    materialDialog.open.mock.calls[0][1].data.openStay('stay-1');
    const dailyOrigin = component.returnUrl();
    expect(dailyOrigin).toContain('month=2099-01');
    expect(dailyOrigin).toContain('day=2099-01-02');
    expect(dailyOrigin).toContain('catId=cat-1');
    expect(entityDetailDialog.open).toHaveBeenNthCalledWith(2, {
      entityType: 'stay',
      entityId: 'stay-1',
      returnUrl: dailyOrigin,
    });
  });

  it.each(['visible', 'filtered', 'interrupted'] as const)(
    'restores the direct pricing origin after the calendar loads (%s)',
    async (outcome) => {
      const harness = await RouterTestingHarness.create();
      const response = new Subject<HttpResponse<Stay[]>>();
      stayApiService.getStays.mockReturnValueOnce(response);
      const date = '2099-01-02';
      await TestBed.inject(Router).navigateByUrl('/calendar?month=2099-01', {
        info: { calendarStayMarker: { eventId: `${stay.stayId}-${date}`, date } },
      });
      harness.detectChanges();

      const root = harness.routeNativeElement!;
      const next = root.querySelector<HTMLButtonElement>('[data-calendar-navigation="next"]')!;
      const cell = root.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
      const dateButton = cell.querySelector<HTMLElement>('.fc-daygrid-day-number')!;
      if (outcome === 'interrupted') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
        next.focus();
      }

      response.next(
        stayResponse(outcome === 'filtered' ? [{ ...stay, status: 'CANCELLED' }] : [stay]),
      );
      response.complete();
      harness.detectChanges();
      await harness.fixture.whenStable();
      const marker = cell.querySelector<HTMLElement>('.fc-event');
      expect(document.activeElement).toBe(
        outcome === 'visible' ? marker : outcome === 'filtered' ? dateButton : next,
      );
      expect(materialDialog.open).not.toHaveBeenCalled();

      next.focus();
      (harness.routeDebugElement!.componentInstance as CalendarPage).loadStays();
      harness.detectChanges();
      expect(document.activeElement).toBe(next);
    },
  );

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
          returnUrl: expect.not.stringContaining('day='),
          calendarStayMarker: {
            date: '2099-01-02',
            eventId:
              displayMode === 'daily-labels' ? 'stay-1-2099-01-02' : 'stay-1-start-2099-01-02',
          },
        });
      }
    },
  );

  it.each([false, true])(
    'updates which day cells can open the summary in either direction (practice exploration: %s)',
    async (exploration) => {
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ visibleMonth: '2030-01-01' }),
      );
      if (exploration) {
        TestBed.overrideProvider(CALENDAR_PRACTICE, {
          useValue: {
            month: '2030-01',
            exploration: {
              referenceDate: '2030-02-04',
              mode: 'daily-labels',
              cancelled: false,
              catId: null,
            },
            reveal: null,
            firstVisitId: stay.stayId,
            returnVisitId: null,
          },
        });
      }
      createComponent();
      const registerHelp = vi.spyOn(component.guide, 'register');
      const removeHelp = vi.spyOn(component.guide, 'remove');
      const root = fixture.nativeElement as HTMLElement;
      const cellFor = (day: string) =>
        root.querySelector<HTMLElement>(`.fc-daygrid-day[data-date="${day}"]`)!;
      const numberFor = (cell: HTMLElement) =>
        cell.querySelector<HTMLElement>('.fc-daygrid-day-number')!;
      const navigate = async (direction: 'next' | 'prev') => {
        root.querySelector<HTMLButtonElement>(`[data-calendar-navigation="${direction}"]`)!.click();
        await fixture.whenStable();
      };
      const verifyActive = (cell: HTMLElement, date: string) => {
        const number = numberFor(cell);
        expect(number.getAttribute('role')).toBe('button');
        expect(number.tabIndex).toBe(0);
        expect(cell.getAttribute('data-practice-day')).toBe(exploration ? date : null);
        if (!exploration)
          expect(registerHelp).toHaveBeenCalledWith(cell, 'day', expect.any(Function));
        materialDialog.open.mockClear();
        number.click();
        cell.querySelector<HTMLElement>('.fc-daygrid-day-top')!.click();
        for (const key of ['Enter', ' ']) {
          const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
          number.dispatchEvent(event);
          expect(event.defaultPrevented).toBe(true);
        }
        expect(materialDialog.open.mock.calls.map((call) => call[1].data.date)).toEqual([
          date,
          date,
          date,
          date,
        ]);
      };
      const verifyInactive = (cell: HTMLElement) => {
        expect(cell.hasAttribute('data-date')).toBe(false);
        expect(cell.hasAttribute('data-practice-day')).toBe(false);
        expect(numberFor(cell).hasAttribute('role')).toBe(false);
        expect(numberFor(cell).hasAttribute('tabindex')).toBe(false);
        if (!exploration) expect(removeHelp).toHaveBeenCalledWith(cell);
        materialDialog.open.mockClear();
        cell.querySelector<HTMLElement>('.fc-daygrid-day-frame')!.click();
        expect(materialDialog.open).not.toHaveBeenCalled();
      };

      const january31 = cellFor('2030-01-31');
      const januaryInactive = new Set(root.querySelectorAll('.fc-daygrid-day.fc-day-disabled'));
      await navigate('next');
      const february4 = cellFor('2030-02-04');
      expect(januaryInactive.has(february4)).toBe(true);
      verifyActive(february4, '2030-02-04');
      verifyInactive(january31);

      await navigate('prev');
      expect(cellFor('2030-01-31')).toBe(january31);
      verifyActive(january31, '2030-01-31');
      verifyInactive(february4);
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
    expect(materialDialog.open.mock.calls[0][1].data.staysHiddenByFilters()).toBe(true);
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
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2030-01-01',
        dateTo: '2030-01-31',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );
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
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2030-02-01',
        dateTo: '2030-02-07',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );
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
      expect(stayApiService.getStays.mock.calls[0][1]).toBe(false);
      expect(stayApiService.getStays.mock.calls[1][1]).toBe(true);
    } finally {
      fixture?.destroy();
      vi.useRealTimers();
    }
  });

  it('uses the current month response after one foreground return without resetting its filter', () => {
    const visibilityState = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const old = new Subject<HttpResponse<Stay[]>>();
    try {
      localStorage.setItem(
        'catworld.calendar.preferences',
        JSON.stringify({ visibleMonth: '2099-01-01' }),
      );
      const completed = { ...stay, status: 'CHECKED_OUT' as const };
      stayApiService.getStays
        .mockReturnValueOnce(old)
        .mockReturnValueOnce(of(stayResponse([completed])));
      createComponent();
      const filter = {
        reserved: false,
        'checked-in': true,
        'checked-out': false,
        cancelled: false,
      };
      component.statusVisibility.set(filter);
      expect(old.observed).toBe(true);

      const previousChecks = preparation.load.mock.calls.length;
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      expect(preparation.load).toHaveBeenCalledTimes(previousChecks + 1);
      expect(stayApiService.getStays).toHaveBeenCalledTimes(2);
      const [filters, background] = stayApiService.getStays.mock.calls[0];
      expect(background).toBe(false);
      expect(stayApiService.getStays).toHaveBeenLastCalledWith(filters, true);
      expect(preparation.load.mock.calls.at(-1)?.[1]).toBe(true);
      expect(old.observed).toBe(false);
      expect(component.stays()).toEqual([completed]);
      expect(component.filteredStays()).toEqual([]);
      expect(component.statusVisibility()).toEqual(filter);
      expect(component.visibleMonth()).toBe('2099-01-01');
    } finally {
      visibilityState.mockRestore();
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
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2030-01-01',
        dateTo: '2030-01-31',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );
    component.setDisplayMode('daily-counts');
    const calendar = fixture.debugElement.query(By.directive(FullCalendarComponent))
      .componentInstance as FullCalendarComponent;
    calendar.getApi().next();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(stayApiService.getStays).toHaveBeenLastCalledWith(
      {
        dateFrom: '2030-02-01',
        dateTo: '2030-02-28',
        dateMatchMode: 'OVERLAPS',
      },
      false,
    );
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
    ['en', 'No stays on these dates.'],
    ['es', 'No hay estadías en estas fechas.'],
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
        [{ dateFrom: '2099-01-01', dateTo: '2099-01-31', dateMatchMode: 'OVERLAPS' }, false],
        [{ dateFrom: '2099-02-01', dateTo: '2099-02-28', dateMatchMode: 'OVERLAPS' }, false],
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

  it('clears the applied Calendar search and draft without changing statuses or loading', async () => {
    createComponent();
    await fixture.whenStable();
    const statuses = component.statusVisibility();
    component.setSearchFilters({
      catId: null,
      ownerId: null,
      dateFrom: '2100-01-01',
    });
    component.applyFilters();
    expect(component.filteredStays()).toEqual([]);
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
      dateFrom: null,
      dateTo: null,
      dateMatchMode: 'OVERLAPS',
    });
    expect(component.searchFilters()).toEqual(component.draftSearchFilters());
    expect(component.filteredStays()).toEqual([stay]);
    expect(component.statusVisibility()).toEqual(statuses);
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    expect(stayApiService.getStays).not.toHaveBeenCalled();
    expect(component.searchControls()!.validateDates()).toBe(true);
  });

  it('keeps an unresolved cat draft folded and blocks applying it until selection or clear', () => {
    createComponent();
    const root = fixture.nativeElement as HTMLElement;
    const disclosure = root.querySelector<HTMLButtonElement>('[aria-controls="calendar-filters"]')!;
    disclosure.click();
    fixture.detectChanges();

    const applied = component.searchFilters();
    const cat = root.querySelector<HTMLInputElement>('app-remote-entity-selector input')!;
    cat.value = '   ';
    cat.dispatchEvent(new Event('input'));
    disclosure.click();
    fixture.detectChanges();
    disclosure.click();
    fixture.detectChanges();
    expect(cat.value).toBe('   ');

    root.querySelector<HTMLButtonElement>('.apply-filters')!.click();
    fixture.detectChanges();
    expect(component.searchFilters()).toBe(applied);
    expect(root.querySelector('mat-error')?.textContent).toContain(
      component.text().entityLookup.chooseCat,
    );
    root.querySelector<HTMLButtonElement>('.clear-filters')!.click();
    fixture.detectChanges();
    expect(cat.value).toBe('');
    expect(root.querySelector('mat-error')).toBeNull();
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
