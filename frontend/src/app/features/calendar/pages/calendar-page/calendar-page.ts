import { Location } from '@angular/common';
import {
  afterEveryRender,
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Subscription, timer } from 'rxjs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, DatesSetArg, EventContentArg } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import esLocale from '@fullcalendar/core/locales/es';
import enGbLocale from '@fullcalendar/core/locales/en-gb';

import { Stay } from '../../../stays/models/stay.model';
import { StayApiService } from '../../../stays/services/stay-api.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import {
  preparationRefreshDelay,
  UpcomingPreparationService,
} from '../../../operations/services/upcoming-preparation.service';
import { getStayColorAssignments } from './stay-calendar-color-assignments';
import {
  compareStayCalendarEvents,
  StayCalendarBoundaryKind,
  StayCalendarTransferIndicatorKind,
  toStayCalendarEvents,
} from './stay-calendar-events';
import { StaySearchFiltersComponent } from '../../../stays/components/stay-search-filters/stay-search-filters';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import {
  DATE_MATCH_MODES,
  getDefaultStaySearchFilters,
  isStayDateRangeValid,
  isStayVisibleBySearchFilters,
  StaySearchFilters,
} from '../../../stays/utils/stay-search-filter.util';
import {
  getDefaultStayStatusVisibility,
  isStayVisibleByStatus,
  STAY_STATUS_FILTER_OPTIONS,
  StayStatus,
  StayStatusVisibility,
} from '../../../stays/utils/stay-status.util';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import {
  CALENDAR_DISPLAY_MODES,
  CalendarDisplayMode,
  DEFAULT_CALENDAR_DISPLAY_MODE,
  isCalendarDisplayMode,
} from './calendar-display-mode';
import {
  CalendarDailyAggregate,
  getCalendarDailyAggregates,
  getCalendarDailyStays,
} from './calendar-daily-aggregate';
import { CalendarDailySummaryDialog } from './calendar-daily-summary-dialog';

const MAX_BROWSER_TIMEOUT_MS = 2 ** 31 - 1;

interface CalendarLocalPreferences {
  displayMode: CalendarDisplayMode;
  visibleMonth: string | null;
  statusVisibility: StayStatusVisibility;
}

@Component({
  selector: 'app-calendar-page',
  imports: [
    FullCalendarModule,
    MatButton,
    MatCheckbox,
    MatRadioModule,
    MatProgressSpinner,
    RouterLink,
    StaySearchFiltersComponent,
    UiStateComponent,
  ],
  templateUrl: './calendar-page.html',
  styleUrl: './calendar-page.scss',
})
export class CalendarPage implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly loadingIndicator = viewChild<ElementRef<HTMLElement>>('loadingIndicator');
  private readonly calendar = viewChild(FullCalendarComponent);
  private toolbarResizeObserver?: ResizeObserver;
  private toolbarElements: HTMLElement[] = [];

  private readonly stayApiService = inject(StayApiService);
  private readonly entityDetailDialog = inject(EntityDetailDialogService);
  private readonly dialog = inject(MatDialog);
  private readonly i18nService = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly preparation = inject(UpcomingPreparationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  private readonly calendarPreferencesStorageKey = 'catworld.calendar.preferences';
  private readonly storedCalendarPreferences = this.readStoredCalendarPreferences();
  private readonly query = this.route.snapshot.queryParamMap;
  private readonly initialDay = this.readQueryDate('day');
  private readonly initialMonth = this.readInitialMonth();
  private pendingDay = this.initialDay;
  private readonly selectedDay = signal(this.initialDay);
  private stickyHeaderPositionListener: (() => void) | undefined;
  private stickyMonthElement: HTMLElement | undefined;
  private readonly mountedStayEventAccessibility = new Map<HTMLElement, { eventId: string }>();

  readonly text = this.i18nService.text;
  readonly language = this.i18nService.language;

  readonly stays = signal<Stay[]>([]);
  readonly loading = signal(false);
  readonly preparationCount = signal<number | null>(null);
  readonly preparationLabel = computed(() => {
    const count = this.preparationCount();
    const copy = this.text().calendar.preparation;
    return count === null
      ? copy.open
      : (count === 1 ? copy.singular : copy.plural).replace('{{count}}', String(count));
  });
  readonly error = createLanguageResetError(this.i18nService.language);

  readonly statusFilterOptions = STAY_STATUS_FILTER_OPTIONS;
  readonly statusVisibility = signal<StayStatusVisibility>(
    this.readStatusVisibility(
      this.query.get('statuses'),
      this.storedCalendarPreferences.statusVisibility,
    ),
  );

  readonly displayModeOptions = CALENDAR_DISPLAY_MODES;

  readonly displayMode = signal<CalendarDisplayMode>(this.readInitialDisplayMode());

  readonly visibleMonth = signal<string | null>(this.initialMonth);
  readonly calendarStickyTop = signal(0);
  readonly compactMonthLabel = computed(() => {
    const visibleMonth = this.visibleMonth();

    if (!visibleMonth) {
      return '';
    }

    const [year, month] = visibleMonth.split('-').map(Number);
    const locale = this.i18nService.dateLocale();

    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      year: 'numeric',
    })
      .format(new Date(year, month - 1, 1))
      .replaceAll('.', '')
      .toLocaleUpperCase(locale);
  });
  readonly searchFilters = signal<StaySearchFilters>(this.readSearchFilters());
  readonly draftSearchFilters = signal(this.searchFilters());
  readonly searchControls = viewChild(StaySearchFiltersComponent);
  private viewInterval: { dateFrom: string; dateTo: string } | null = null;
  private request?: Subscription;
  private stayRefresh?: Subscription;
  private preparationRequest?: Subscription;
  private preparationRefresh?: Subscription;
  private dayDialog?: MatDialogRef<CalendarDailySummaryDialog>;
  private requestId = 0;
  readonly filteredStays = computed(() => {
    const now = this.businessTime.currentLocalDateTime();
    return this.stays().filter(
      (stay) =>
        isStayVisibleByStatus(stay, this.statusVisibility(), now) &&
        isStayVisibleBySearchFilters(stay, this.searchFilters()),
    );
  });
  readonly dailyAggregates = computed(() =>
    getCalendarDailyAggregates(this.filteredStays(), this.i18nService.dateLocale()),
  );
  readonly returnUrl = computed(() => this.calendarReturnUrl(this.selectedDay()));

  readonly calendarOptions = computed<CalendarOptions>(() => ({
    plugins: [dayGridPlugin],
    initialView: 'dayGridMonth',
    showNonCurrentDates: false,
    timeZone: 'UTC', // The date grid uses the business calendar fields as wall time.
    now: () => this.businessTime.currentLocalDateTime(),
    initialDate: this.initialMonth ?? undefined,
    locale: this.language() === 'es' ? esLocale : enGbLocale,
    firstDay: 1,
    height: 'auto',
    displayEventTime: false,
    displayEventEnd: false,
    dayMaxEvents: true,
    eventOrder: compareStayCalendarEvents,
    eventOrderStrict: true,
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: '',
    },
    datesSet: (dateInfo: DatesSetArg) => {
      this.visibleMonth.set(this.toDateValue(dateInfo.view.currentStart));
      this.updateStickyMonthLabel();
      this.setViewInterval(dateInfo);
    },
    viewDidMount: ({ el }) => {
      const stickyHeader = el
        .closest('.fc')
        ?.querySelector<HTMLElement>(
          '.fc-scrollgrid-section-header.fc-scrollgrid-section-sticky > *',
        );

      if (stickyHeader) {
        this.mountStickyMonth(stickyHeader);
      }
    },
    viewWillUnmount: () => this.disconnectStickyMonth(),
    dayCellDidMount: ({ date, el, isOther }) => {
      if (isOther) return;
      const day = this.toDateValue(date);
      const number = el.querySelector<HTMLElement>('.fc-daygrid-day-number');
      number?.setAttribute('role', 'button');
      if (number) number.tabIndex = 0;
      el.addEventListener('keydown', (event) => {
        if (event.target === number && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          number?.click();
        }
      });
      el.addEventListener('click', (event) => {
        if (
          !(event.target instanceof Element) ||
          event.target.closest('.fc-event, .fc-daygrid-more-link')
        ) {
          return;
        }
        event.preventDefault();
        this.openDay(day);
      });
    },
    eventClick: ({ event, jsEvent }) => {
      if (event.extendedProps['eventKind'] === 'daily-count') {
        const aggregate = event.extendedProps['dailyAggregate'];

        if (this.isCalendarDailyAggregate(aggregate)) {
          this.activateDailyCount(aggregate);
        }

        return;
      }

      const stayId = event.extendedProps['stayId'] ?? event.id;
      const cell =
        jsEvent?.target instanceof Element
          ? jsEvent.target.closest<HTMLElement>('.fc-daygrid-day')
          : null;
      this.openStay(stayId, cell?.dataset['date'] ?? (event.startStr || undefined));
    },
    eventDidMount: ({ el, event }) => {
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.style.cursor = 'pointer';
      if (event.extendedProps['eventKind'] === 'daily-count') {
        return;
      }

      const transferIndicator = event.extendedProps['transferIndicator'];
      if (typeof transferIndicator === 'string' && transferIndicator) {
        el.classList.add('stay-event--has-transfer');
      }

      this.mountedStayEventAccessibility.set(el, { eventId: event.id });
      this.applyStayEventAccessibleLabel(el, this.getStayEventAccessibilityDetails(event));
    },
    eventWillUnmount: ({ el }) => this.mountedStayEventAccessibility.delete(el),
    eventContent: (eventInfo: EventContentArg) => {
      if (eventInfo.event.extendedProps['eventKind'] !== 'daily-count') {
        const boundaryKind = this.getBoundaryKind(eventInfo.event.extendedProps);
        const transferIndicator = eventInfo.event.extendedProps['transferIndicator'];
        const hasTransferIndicator = typeof transferIndicator === 'string' && !!transferIndicator;

        if (!boundaryKind && !hasTransferIndicator) {
          return true;
        }

        const domNodes: HTMLElement[] = [];

        if (hasTransferIndicator) {
          const indicator = document.createElement('span');
          indicator.className = 'stay-event__transfer-indicator';
          indicator.setAttribute('aria-hidden', 'true');
          indicator.style.inlineSize = '1.15em';
          indicator.style.height = '1.15em';
          indicator.style.transform = 'translateY(0.03em)';

          const glyph = document.createElement('span');
          glyph.className = 'stay-event__transfer-glyph';
          glyph.style.fontSize = '0.72em';
          glyph.style.lineHeight = '1';
          glyph.textContent = '🚗';
          indicator.append(glyph);
          domNodes.push(indicator);
        }

        const label = document.createElement('span');
        label.className = 'fc-event-title';
        label.textContent = eventInfo.event.title;
        domNodes.push(label);

        return { domNodes };
      }

      const accessibleName = document.createElement('span');
      accessibleName.className = 'daily-count-event__accessible';
      accessibleName.textContent = String(
        eventInfo.event.extendedProps['dailyCountAccessibleName'] ?? '',
      );

      const fullLabel = document.createElement('span');
      fullLabel.className = 'daily-count-event__full';
      fullLabel.setAttribute('aria-hidden', 'true');
      fullLabel.textContent = eventInfo.event.title;

      const numeral = document.createElement('span');
      numeral.className = 'daily-count-event__number';
      numeral.setAttribute('aria-hidden', 'true');
      numeral.textContent = String(eventInfo.event.extendedProps['dailyCountNumeral'] ?? '');

      const aggregate = eventInfo.event.extendedProps['dailyAggregate'];
      const domNodes = [accessibleName, fullLabel, numeral];
      if (this.isCalendarDailyAggregate(aggregate)) {
        const indicators = document.createElement('span');
        indicators.className = 'daily-count-event__movements';
        const labels = this.text().calendar.dailySummary.movements;
        const arrivals = aggregate.participants.filter(
          (participant) => participant.hasEntry,
        ).length;
        const departures = aggregate.participants.filter(
          (participant) => participant.hasExit,
        ).length;
        for (const [kind, label, count, arrow] of [
          ['arrival', labels.arrival, arrivals, '↓'],
          ['departure', labels.departure, departures, '↑'],
        ] as const) {
          if (!count) continue;
          const marker = document.createElement('span');
          marker.className = `daily-count-event__movement daily-count-event__movement--${kind}`;
          marker.textContent = `${arrow}${count}`;
          marker.setAttribute('aria-label', `${label}: ${count}`);
          indicators.append(marker);
        }
        if (indicators.childElementCount) domNodes.push(indicators);
      }

      return { domNodes };
    },
  }));

  readonly calendarEvents = computed(() => {
    const colorAssignments = getStayColorAssignments(this.stays());
    return toStayCalendarEvents({
      visibleStays: this.filteredStays(),
      businessNow: this.businessTime.currentLocalDateTime(),
      dailyAggregates: this.dailyAggregates(),
      colorAssignments,
      displayMode: this.displayMode(),
      compactMarkerLabels: this.text().calendar.compactMarkerLabels,
      transferIndicatorLabels: this.text().calendar.transferIndicators,
      dailyCountLabels: this.text().calendar.dailyCounts,
    });
  });

  activateDailyCount(aggregate: CalendarDailyAggregate): void {
    this.openDay(aggregate.date);
  }

  openDay(date: string): void {
    this.dayDialog?.close();
    this.selectedDay.set(date);
    const returnUrl = this.returnUrl();
    this.replaceHistoryEntry(returnUrl);
    const ref = this.dialog.open(CalendarDailySummaryDialog, {
      data: {
        date,
        returnUrl,
        count: computed(
          () => this.dailyAggregates().find((aggregate) => aggregate.date === date)?.count ?? 0,
        ),
        stays: computed(() => getCalendarDailyStays(this.filteredStays(), date)),
        openStay: (stayId: string) => this.openStay(stayId, date),
        onPreparationUpdated: () => this.loadPreparationCount(),
      },
      width: 'min(40rem, calc(100vw - 2rem))',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
      autoFocus: 'dialog',
    });
    this.dayDialog = ref;
    ref
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.destroyRef.destroyed || this.dayDialog !== ref) return;
        this.dayDialog = undefined;
        this.selectedDay.set(null);
        this.replaceHistoryEntry(this.returnUrl());
      });
  }

  constructor() {
    afterNextRender(() => this.loadPreparationCount());
    afterEveryRender(() => {
      const indicator = this.loadingIndicator()?.nativeElement;
      const today = this.host.nativeElement.querySelector('.fc-today-button');
      // FullCalendar owns the toolbar and may recreate it when the locale changes.
      if (indicator && today && today.nextElementSibling !== indicator) {
        today.after(indicator);
      }
      this.refreshMountedStayEventAccessibility();
      this.updateToolbarLayout();
    });
    effect(() => {
      this.storeCalendarPreferences({
        displayMode: this.displayMode(),
        visibleMonth: this.visibleMonth(),
        statusVisibility: this.statusVisibility(),
      });
    });
    effect(() => this.replaceHistoryEntry(this.returnUrl()));
  }

  ngOnDestroy(): void {
    this.toolbarResizeObserver?.disconnect();
    this.requestId++;
    this.request?.unsubscribe();
    this.stayRefresh?.unsubscribe();
    this.preparationRequest?.unsubscribe();
    this.preparationRefresh?.unsubscribe();
    this.dayDialog?.close();
    this.disconnectStickyMonth();
    this.mountedStayEventAccessibility.clear();
  }

  private getTransferIndicatorKind(
    extendedProps: Record<string, unknown>,
  ): StayCalendarTransferIndicatorKind | null {
    const kind = extendedProps['transferIndicatorKind'];

    return kind === 'arrival' || kind === 'departure' || kind === 'arrival-and-departure'
      ? kind
      : null;
  }

  private getBoundaryKind(extendedProps: Record<string, unknown>): StayCalendarBoundaryKind | null {
    const kind = extendedProps['boundaryKind'];

    return kind === 'arrival' || kind === 'departure' || kind === 'arrival-and-departure'
      ? kind
      : null;
  }

  private getCompactMarkerKind(extendedProps: Record<string, unknown>): 'start' | 'end' | null {
    const kind = extendedProps['compactMarkerKind'];

    return kind === 'start' || kind === 'end' ? kind : null;
  }

  private getStayEventAccessibilityDetails(event: {
    title: string;
    extendedProps: Record<string, unknown>;
  }): {
    title: string;
    compactMarkerKind: 'start' | 'end' | null;
    boundaryKind: StayCalendarBoundaryKind | null;
    transferIndicatorKind: StayCalendarTransferIndicatorKind | null;
  } {
    return {
      title: event.title,
      compactMarkerKind: this.getCompactMarkerKind(event.extendedProps),
      boundaryKind: this.getBoundaryKind(event.extendedProps),
      transferIndicatorKind: this.getTransferIndicatorKind(event.extendedProps),
    };
  }

  private refreshMountedStayEventAccessibility(): void {
    const api = this.calendar()?.getApi();

    if (!api) return;

    this.mountedStayEventAccessibility.forEach(({ eventId }, element) => {
      const event = api.getEventById(eventId);

      if (!event) {
        this.mountedStayEventAccessibility.delete(element);
        return;
      }

      this.applyStayEventAccessibleLabel(element, this.getStayEventAccessibilityDetails(event));
    });
  }

  private applyStayEventAccessibleLabel(
    element: HTMLElement,
    details: {
      title: string;
      compactMarkerKind: 'start' | 'end' | null;
      boundaryKind: StayCalendarBoundaryKind | null;
      transferIndicatorKind: StayCalendarTransferIndicatorKind | null;
    },
  ): void {
    const boundaryLabel =
      details.boundaryKind === 'arrival'
        ? this.text().calendar.boundaryLabels.arrival
        : details.boundaryKind === 'departure'
          ? this.text().calendar.boundaryLabels.departure
          : details.boundaryKind === 'arrival-and-departure'
            ? this.text().calendar.boundaryLabels.arrivalAndDeparture
            : '';
    const transferIndicator =
      details.transferIndicatorKind === 'arrival'
        ? this.text().calendar.transferIndicators.arrival
        : details.transferIndicatorKind === 'departure'
          ? this.text().calendar.transferIndicators.departure
          : details.transferIndicatorKind === 'arrival-and-departure'
            ? this.text().calendar.transferIndicators.arrivalAndDeparture
            : '';
    const compactMarkerLabel = details.compactMarkerKind
      ? this.text().calendar.compactMarkerLabels[details.compactMarkerKind]
      : '';
    const eventLabel = compactMarkerLabel
      ? `${compactMarkerLabel}. ${this.text().calendar.openStayInList}.`
      : this.text().calendar.openStayInList;
    const accessibleLabel = [boundaryLabel, transferIndicator, details.title, eventLabel]
      .filter(Boolean)
      .join('. ');

    element.title = accessibleLabel;
    element.setAttribute('aria-label', accessibleLabel);
  }

  private updateToolbarLayout(): void {
    const toolbar = this.host.nativeElement.querySelector<HTMLElement>('.fc-toolbar');
    const navigation = toolbar?.querySelector<HTMLElement>('.fc-toolbar-chunk:first-child');
    const title = toolbar?.querySelector<HTMLElement>('.fc-toolbar-title');
    if (!toolbar || !navigation || !title) return;

    const elements = [toolbar, navigation, title];
    if (elements.some((element, index) => element !== this.toolbarElements[index])) {
      this.toolbarResizeObserver?.disconnect();
      this.toolbarElements = elements;
      if (typeof ResizeObserver !== 'undefined') {
        this.toolbarResizeObserver = new ResizeObserver(() => this.updateToolbarLayout());
        elements.forEach((element) => this.toolbarResizeObserver!.observe(element));
      }
    }

    const width = toolbar.getBoundingClientRect().width;
    const navigationWidth = navigation.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(toolbar).columnGap) || 0;
    const available = Math.max(0, width - navigationWidth - gap);
    const fullTitle = this.calendar()?.getApi().view.title;
    if (!fullTitle || width === 0) return;

    // Re-measure normal typography so growth, locale and display-mode changes restore the full title.
    title.textContent = fullTitle;
    title.setAttribute('aria-label', fullTitle);
    title.style.removeProperty('font-size');
    if (title.getBoundingClientRect().width > available) {
      title.textContent = this.compactMonthLabel();
      const compactWidth = title.getBoundingClientRect().width;
      if (compactWidth > available) {
        const normalSize = parseFloat(getComputedStyle(title).fontSize);
        const minimumSize = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.75;
        title.style.fontSize = `${Math.max(minimumSize, (normalSize * available) / compactWidth)}px`;
      }
    }
    const titleWidth = title.getBoundingClientRect().width;
    const offset = Math.max(0, (width - titleWidth) / 2 - navigationWidth - gap);
    title.style.setProperty('--calendar-title-offset', `${offset}px`);
  }

  setViewInterval(info: DatesSetArg): void {
    const lastDay = new Date(info.view.currentEnd);
    lastDay.setUTCDate(lastDay.getUTCDate() - 1);
    const interval = {
      dateFrom: this.toDateValue(info.view.currentStart),
      dateTo: this.toDateValue(lastDay),
    };
    if (
      this.viewInterval?.dateFrom === interval.dateFrom &&
      this.viewInterval?.dateTo === interval.dateTo
    )
      return;
    this.viewInterval = interval;
    this.stays.set([]);
    this.loadStays();
  }

  loadStays(): void {
    const interval = this.viewInterval;
    if (!interval) return;
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.stayRefresh?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);

    this.request = this.stayApiService
      .getStays({ ...interval, dateMatchMode: 'OVERLAPS' })
      .subscribe({
        next: (response) => {
          if (id !== this.requestId) return;
          this.stays.set(response.body ?? []);
          this.loading.set(false);
          const delay = Number(response.headers.get('X-Stays-Refresh-After-Ms'));
          if (Number.isFinite(delay) && delay > 0) {
            this.stayRefresh = timer(Math.min(delay, MAX_BROWSER_TIMEOUT_MS)).subscribe(() =>
              this.loadStays(),
            );
          }
          const day = this.pendingDay;
          this.pendingDay = null;
          if (day?.startsWith(interval.dateFrom.slice(0, 7))) {
            queueMicrotask(() => {
              if (!this.destroyRef.destroyed && id === this.requestId) this.openDay(day);
            });
          }
        },
        error: () => {
          if (id !== this.requestId) return;
          this.error.set(this.text().calendar.errorLoading);
          this.loading.set(false);
        },
      });
  }

  private loadPreparationCount(): void {
    this.preparationRequest?.unsubscribe();
    this.preparationRefresh?.unsubscribe();
    this.preparationRequest = this.preparation.load().subscribe({
      next: (response) => {
        this.preparationCount.set(response.body?.length ?? 0);
        const delay = preparationRefreshDelay(response);
        if (delay !== undefined) {
          this.preparationRefresh = timer(delay).subscribe(() => this.loadPreparationCount());
        }
      },
      error: () => this.preparationCount.set(null),
    });
  }

  private openStay(stayId: string, day?: string): void {
    this.entityDetailDialog
      .open({ entityType: 'stay', entityId: stayId, returnUrl: this.calendarReturnUrl(day) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadStays();
        this.loadPreparationCount();
        this.dayDialog?.componentInstance?.loadPreparation();
      });
  }

  isStatusVisible(status: StayStatus): boolean {
    return this.statusVisibility()[status];
  }

  setStatusVisibility(status: StayStatus, checked: boolean): void {
    this.statusVisibility.update((currentVisibility) => ({
      ...currentVisibility,
      [status]: checked,
    }));
  }

  toggleStatusFromPill(event: MouseEvent, status: StayStatus): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    this.setStatusVisibility(status, !this.isStatusVisible(status));
  }

  setSearchFilters(filters: StaySearchFilters): void {
    this.draftSearchFilters.set(filters);
  }

  clearFilters(): void {
    this.searchControls()?.clear();
  }
  applyFilters(): void {
    if (
      this.searchControls()?.validateDates() === false ||
      !isStayDateRangeValid(this.draftSearchFilters())
    )
      return;
    this.searchFilters.set(this.draftSearchFilters());
    // A pending view load remains valid: its bounded population is filtered using the latest applied state.
  }

  setDisplayMode(displayMode: CalendarDisplayMode): void {
    this.displayMode.set(displayMode);
  }

  activateDisplayOption(displayMode: CalendarDisplayMode): void {
    this.setDisplayMode(displayMode);
  }

  private readStoredCalendarPreferences(): CalendarLocalPreferences {
    const defaultPreferences: CalendarLocalPreferences = {
      displayMode: DEFAULT_CALENDAR_DISPLAY_MODE,
      visibleMonth: null,
      statusVisibility: { ...getDefaultStayStatusVisibility(), 'checked-out': true },
    };

    try {
      const storedValue = localStorage.getItem(this.calendarPreferencesStorageKey);

      if (!storedValue) {
        return defaultPreferences;
      }

      const parsedValue: unknown = JSON.parse(storedValue);

      if (!this.isObjectRecord(parsedValue)) {
        return defaultPreferences;
      }

      return {
        displayMode: isCalendarDisplayMode(parsedValue['displayMode'])
          ? parsedValue['displayMode']
          : defaultPreferences.displayMode,
        visibleMonth: this.isDateValue(parsedValue['visibleMonth'])
          ? parsedValue['visibleMonth']
          : defaultPreferences.visibleMonth,
        statusVisibility: this.readStatusVisibility(
          parsedValue['statusVisibility'],
          defaultPreferences.statusVisibility,
        ),
      };
    } catch {
      return defaultPreferences;
    }
  }

  private replaceHistoryEntry(url: string): void {
    const currentUrl = this.location.path();
    if (currentUrl !== url && currentUrl.split(/[?#]/, 1)[0] === '/calendar') {
      this.location.replaceState(url, '', this.location.getState());
    }
  }

  private calendarReturnUrl(day?: string | null): string {
    const { dateFrom, dateTo, dateMatchMode, catId, ownerId } = this.searchFilters();
    const statuses = this.statusVisibility();
    return this.router.serializeUrl(
      this.router.createUrlTree(['/calendar'], {
        queryParams: {
          month: this.visibleMonth()?.slice(0, 7),
          day: this.isDateValue(day) ? day : undefined,
          view: this.displayMode(),
          statuses: this.statusFilterOptions.map(({ status }) => Number(statuses[status])).join(''),
          dateFrom,
          dateTo,
          dateMatchMode: dateFrom || dateTo ? dateMatchMode : undefined,
          catId,
          ownerId,
        },
      }),
    );
  }

  private readInitialMonth(): string | null {
    const month = `${this.query.get('month')}-01`;
    return this.isDateValue(month)
      ? month
      : (this.initialDay ?? this.storedCalendarPreferences.visibleMonth);
  }

  private readInitialDisplayMode(): CalendarDisplayMode {
    const mode = this.query.get('view');
    return isCalendarDisplayMode(mode) ? mode : this.storedCalendarPreferences.displayMode;
  }

  private readQueryDate(name: string): string | null {
    const value = this.query.get(name);
    return this.isDateValue(value) ? value : null;
  }

  private readSearchFilters(): StaySearchFilters {
    const filters = getDefaultStaySearchFilters();
    filters.dateFrom = this.readQueryDate('dateFrom');
    filters.dateTo = this.readQueryDate('dateTo');
    filters.dateMatchMode =
      DATE_MATCH_MODES.find((mode) => mode === this.query.get('dateMatchMode')) ?? 'OVERLAPS';
    filters.catId = this.query.get('catId');
    filters.ownerId = this.query.get('ownerId');
    return isStayDateRangeValid(filters) ? filters : { ...filters, dateFrom: null, dateTo: null };
  }

  private readStatusVisibility(
    value: unknown,
    fallback: StayStatusVisibility,
  ): StayStatusVisibility {
    const visibility = { ...fallback };
    const serialized = typeof value === 'string' && /^[01]{4}$/.test(value) ? value : null;
    STAY_STATUS_FILTER_OPTIONS.forEach(({ status }, index) => {
      if (serialized) {
        visibility[status] = serialized[index] === '1';
      } else if (this.isObjectRecord(value) && typeof value[status] === 'boolean') {
        visibility[status] = value[status];
      }
    });
    return visibility;
  }

  private storeCalendarPreferences(preferences: CalendarLocalPreferences): void {
    try {
      localStorage.setItem(this.calendarPreferencesStorageKey, JSON.stringify(preferences));
    } catch {
      return;
    }
  }

  private isDateValue(value: unknown): value is string {
    if (typeof value !== 'string') {
      return false;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && this.toDateValue(date) === value;
  }

  private isObjectRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isCalendarDailyAggregate(value: unknown): value is CalendarDailyAggregate {
    return (
      this.isObjectRecord(value) &&
      typeof value['date'] === 'string' &&
      typeof value['count'] === 'number' &&
      Array.isArray(value['participants'])
    );
  }

  private mountStickyMonth(stickyHeader: HTMLElement): void {
    this.disconnectStickyMonth();

    const appHeader = document.querySelector<HTMLElement>('.app-header');
    const toolbar = stickyHeader.closest('.fc')?.querySelector<HTMLElement>('.fc-toolbar');
    const stickyMonth = document.createElement('div');
    stickyMonth.className = 'calendar-sticky-month';
    stickyMonth.setAttribute('aria-hidden', 'true');
    stickyHeader.prepend(stickyMonth);
    this.stickyMonthElement = stickyMonth;
    this.updateStickyMonthLabel();

    let visibilityObserver: IntersectionObserver | undefined;
    const updateStickyOffset = () => {
      const stickyTop =
        appHeader && getComputedStyle(appHeader).position === 'sticky'
          ? Math.max(0, appHeader.getBoundingClientRect().bottom)
          : 0;
      this.calendarStickyTop.set(stickyTop);
      visibilityObserver?.disconnect();
      if (toolbar && typeof IntersectionObserver !== 'undefined') {
        visibilityObserver = new IntersectionObserver(
          ([entry]) => {
            stickyMonth.classList.toggle(
              'calendar-sticky-month--visible',
              entry.boundingClientRect.bottom <= stickyTop,
            );
          },
          { rootMargin: `-${stickyTop}px 0px 0px 0px`, threshold: 0 },
        );
        visibilityObserver.observe(toolbar);
      }
    };

    const headerObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateStickyOffset) : undefined;
    if (appHeader) headerObserver?.observe(appHeader);
    window.addEventListener('resize', updateStickyOffset);
    this.stickyHeaderPositionListener = () => {
      window.removeEventListener('resize', updateStickyOffset);
      headerObserver?.disconnect();
      visibilityObserver?.disconnect();
    };
    updateStickyOffset();
  }

  private disconnectStickyMonth(): void {
    this.stickyHeaderPositionListener?.();
    this.stickyHeaderPositionListener = undefined;
    this.stickyMonthElement?.remove();
    this.stickyMonthElement = undefined;
    this.calendarStickyTop.set(0);
  }

  private updateStickyMonthLabel(): void {
    if (this.stickyMonthElement) {
      this.stickyMonthElement.textContent = this.compactMonthLabel();
    }
  }

  private toDateValue(date: Date): string {
    return date.toISOString().slice(0, 10);
  }
}
