import { Guidance, HelpTarget } from '../../../../shared/guidance/guidance';
import { ContextHelp } from '../../../../shared/guidance/context-help';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { StayGuide } from '../../../../core/creation-flow/stay-guide';
import { DOCUMENT, Location, NgTemplateOutlet } from '@angular/common';
import {
  afterEveryRender,
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Subscription, timer } from 'rxjs';
import { ActivatedRoute, convertToParamMap, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, DatesSetArg, EventApi, EventContentArg } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import esLocale from '@fullcalendar/core/locales/es';
import enGbLocale from '@fullcalendar/core/locales/en-gb';

import { Stay } from '../../../stays/models/stay.model';
import { StayApiService } from '../../../stays/services/stay-api.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import type { CalendarStayMarker } from '../../../../shared/entity-detail/entity-reference';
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
import { StayStatusFilters } from '../../../stays/components/stay-status-filters/stay-status-filters';
import { StaySearchFiltersComponent } from '../../../stays/components/stay-search-filters/stay-search-filters';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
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
  stayStatusRefreshDelay,
  StayStatusVisibility,
} from '../../../stays/utils/stay-status.util';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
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
import {
  CalendarDailySummaryDialog,
  CalendarStaysLoadState,
} from './calendar-daily-summary-dialog';

import { PracticeAccess } from '../../../../core/practice/practice-access';
import { practiceMotion } from '../../../../shared/practice/practice-motion';
import { practiceVisits, trackPracticeOverview } from '../../practice/calendar-practice-motion';

export interface CalendarPracticeOptions {
  month: string;
  // Provided only once the two bookings are ready to explore.
  exploration?: {
    referenceDate: string;
    mode: CalendarDisplayMode;
    cancelled: boolean;
    catId: string | null;
  };
  reveal: 'first' | 'support' | 'return' | null;
  firstVisitId: string | null;
  returnVisitId: string | null;
}

export interface CalendarPracticeTargets {
  grid: HTMLElement;
  overview: HTMLElement;
  reveals: Map<string, Animation[]>;
  create: HTMLElement;
  visit: HTMLElement | null;
}

export const CALENDAR_PRACTICE = new InjectionToken<CalendarPracticeOptions>('Calendar practice');

interface CalendarLocalPreferences {
  displayMode: CalendarDisplayMode;
  visibleMonth: string | null;
  statusVisibility: StayStatusVisibility;
}

interface AppliedEntityNames {
  catId: string | null;
  ownerId: string | null;
  catName?: string;
  ownerName?: string;
}

const LAST_PREPARATION_DATE = Date.parse('9999-12-31');
const ACTIVE_DAY_CELL = '.fc-daygrid-day[data-date]:not(.fc-day-other)';

@Component({
  selector: 'app-calendar-page',
  imports: [
    ContextHelp,
    HelpTarget,
    SectionHelp,
    NgTemplateOutlet,
    FullCalendarModule,
    MatButton,
    MatButtonToggleModule,
    StayStatusFilters,
    MatIconButton,
    MatProgressSpinner,
    RouterLink,
    StaySearchFiltersComponent,
    UiStateComponent,
  ],
  templateUrl: './calendar-page.html',
  styleUrls: ['./calendar-page.scss', './calendar-grid.scss'],
})
export class CalendarPage implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly monthBoundary = viewChild<ElementRef<HTMLElement>>('monthBoundary');
  private readonly calendar = viewChild(FullCalendarComponent);
  protected readonly sectionHelp = viewChild(SectionHelp);
  private readonly practiceGrid = viewChild<ElementRef<HTMLElement>>('calendarGrid');
  private readonly practiceOverview = viewChild<ElementRef<HTMLElement>>('practiceOverview');
  private readonly practiceCreateButton = viewChild('practiceCreateButton', { read: ElementRef });

  readonly practice = inject(CALENDAR_PRACTICE, { optional: true });
  private readonly practiceAccess = inject(PracticeAccess, { optional: true });
  readonly practiceTransition = input(false);
  readonly practiceCreate = output<void>();
  readonly practiceReady = output<CalendarPracticeTargets>();
  readonly practiceError = output<void>();
  private practiceReadyRequest?: number;
  private practiceReadyFrame?: number;
  private readonly practiceRevealedEvents = new Set<string>();
  private readonly practiceReveals = new Map<HTMLElement, Animation>();

  private readonly stayApiService = inject(StayApiService);
  private readonly entityDetailDialog = inject(EntityDetailDialogService);
  private readonly dialog = inject(MatDialog);
  private readonly i18nService = inject(I18nService);
  readonly businessTime = inject(BusinessTimeService);
  private readonly preparation = inject(UpcomingPreparationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly destroyRef = inject(DestroyRef);

  private readonly calendarPreferencesStorageKey = 'catworld.calendar.preferences';
  readonly guide = inject(Guidance);
  readonly stayGuide = inject(StayGuide);
  readonly helpReady = signal(false);
  private readonly showingSavedStay = !this.practice && !!this.stayGuide.saved();
  readonly narrowDays = signal(false);
  private readonly helpDays = new Set<HTMLElement>();
  private readonly helpDateFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.i18nService.dateLocale(), {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
  );
  private readonly storedCalendarPreferences = this.readStoredCalendarPreferences();
  private readonly query = this.practice
    ? convertToParamMap({})
    : this.route.snapshot.queryParamMap;
  private readonly initialDay = this.readQueryDate('day');
  private readonly initialMonth = this.readInitialMonth();
  private readonly navigationInfo = this.router.currentNavigation()?.extras.info as
    | {
        calendarReviewId?: string;
        focusCalendarPreparation?: boolean;
        calendarStayMarker?: CalendarStayMarker;
      }
    | undefined;
  private pendingDay = this.initialDay;
  readonly selectedDay = signal(this.initialDay);
  readonly practiceStay = signal<string | null>(null);
  // Practice may briefly keep the old labels on screen while the search takes effect.
  readonly practicePreview = signal<Stay[] | null>(null);
  private stickyMonthObserver?: IntersectionObserver;
  private stickyMonthScroll?: AbortController;
  private stickyMonthElement: HTMLElement | undefined;
  private pendingDateReveal?: { date: string; eventId?: string; interruption: AbortController };
  private readonly mountedStayEventAccessibility = new Map<HTMLElement, { eventId: string }>();
  private readonly stayLabelObserver =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver((entries) => {
          // A shortened label can wrap onto two lines and resize the same
          // event and its grid. Apply it after this set of measurements.
          requestAnimationFrame(() => {
            for (const { target } of entries) {
              if (target.isConnected) this.fitStayLabel(target);
            }
          });
        });

  readonly text = this.i18nService.text;
  readonly language = this.i18nService.language;

  readonly stays = signal<Stay[]>([]);
  readonly staysLoadState = signal<CalendarStaysLoadState>('loading');
  readonly loading = computed(() => this.staysLoadState() === 'loading');
  readonly preparationCount = signal<number | null>(null);
  private readonly preparationWindow = signal(this.practice ? null : this.readPreparationWindow());
  readonly preparationLabel = computed(() => {
    const count = this.preparationCount();
    const copy = this.text().calendar.preparation;
    return count === null
      ? copy.open
      : (count === 1 ? copy.singular : copy.plural).replace('{{count}}', String(count));
  });
  readonly preparationScope = computed(() => {
    const window = this.preparationWindow();
    if (!window) return '';
    const { date, daysAhead } = window;
    const days = Number(daysAhead);
    const copy = this.text().calendar.preparation;
    if (days === 0) return copy.today;

    const lastDate = new Date(
      Math.min(Date.parse(date) + days * 86_400_000, LAST_PREPARATION_DATE),
    );
    return copy.through.replace(
      '{{date}}',
      formatLocalDate(this.toDateValue(lastDate), this.i18nService.dateLocale()),
    );
  });

  readonly statusFilterOptions = STAY_STATUS_FILTER_OPTIONS;
  readonly statusVisibility = signal<StayStatusVisibility>(
    this.readStatusVisibility(
      this.query.get('statuses'),
      this.storedCalendarPreferences.statusVisibility,
    ),
  );

  readonly displayModeOptions = CALENDAR_DISPLAY_MODES;

  readonly displayMode = signal<CalendarDisplayMode>(this.readInitialDisplayMode());
  readonly filtersOpen = signal(false);
  readonly visibleMonth = signal<string | null>(this.initialMonth);
  readonly monthLabel = computed(() => {
    const month = this.visibleMonth();
    return month
      ? new Intl.DateTimeFormat(this.i18nService.dateLocale(), {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(month))
      : '';
  });

  private readonly compactMonthLabel = computed(() => {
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
  private readonly appliedEntityNames = linkedSignal<AppliedEntityNames, AppliedEntityNames>({
    source: () => {
      const { catId, ownerId } = this.searchFilters();
      const controls = this.searchControls();
      const cat = controls?.catSelector()?.value();
      const owner = controls?.ownerSelector()?.value();
      const catName = cat?.id === catId ? cat.name : undefined;
      const ownerName = owner?.id === ownerId ? owner.fullName : undefined;
      return {
        catId,
        ownerId,
        catName:
          catName ??
          (catId
            ? this.stays()
                .flatMap((stay) => stay.cats)
                .find(({ catId: id }) => id === catId)?.name
            : undefined),
        ownerName:
          ownerName ??
          (ownerId ? this.stays().find((stay) => stay.ownerId === ownerId)?.ownerName : undefined),
      };
    },
    computation: (next, previous) => ({
      ...next,
      // Editing the lookup can clear its selection before the next Apply.
      catName:
        next.catName ??
        (previous?.value.catId === next.catId ? previous?.value.catName : undefined),
      ownerName:
        next.ownerName ??
        (previous?.value.ownerId === next.ownerId ? previous?.value.ownerName : undefined),
    }),
  });
  readonly appliedFiltersLabel = computed(() => {
    const { dateFrom, dateTo, dateMatchMode = 'OVERLAPS' } = this.searchFilters();
    const { catId, catName, ownerId, ownerName } = this.appliedEntityNames();
    const translations = this.text();
    const stays = translations.stays.filters;
    const copy = translations.calendar.filters;
    const locale = this.i18nService.dateLocale();
    const hiddenStatuses = this.statusFilterOptions.filter(
      ({ status }) => !this.isStatusVisible(status),
    );
    let statusSummary = '';
    if (hiddenStatuses.length === this.statusFilterOptions.length) {
      statusSummary = copy.noVisibleStatuses;
    } else if (hiddenStatuses.some(({ status }) => status !== 'cancelled')) {
      const labels = hiddenStatuses.map(({ status }) => translations.stays.status[status]);
      statusSummary = copy.hiddenStatuses(new Intl.ListFormat(locale).format(labels));
    } else if (hiddenStatuses.length === 0) {
      statusSummary = copy.includesCancelled;
    }

    const from = dateFrom ? formatLocalDate(dateFrom, locale) : '';
    const to = dateTo ? formatLocalDate(dateTo, locale) : '';
    const range =
      from && to
        ? from === to
          ? from
          : `${from} – ${to}`
        : from
          ? `${stays.dateFrom} ${from}`
          : to
            ? `${stays.dateTo} ${to}`
            : '';
    return [
      statusSummary,
      catId ? `${stays.cat} ${catName || `#${catId}`}` : '',
      ownerId ? `${stays.owner} ${ownerName || `#${ownerId}`}` : '',
      range ? `${stays.dateModes[dateMatchMode]} (${range})` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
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
    now: () =>
      this.practice?.exploration?.referenceDate ?? this.businessTime.currentLocalDateTime(),
    initialDate: this.initialMonth ?? undefined,
    locale: this.language() === 'es' ? esLocale : enGbLocale,
    firstDay: 1,
    dayHeaderFormat: { weekday: this.narrowDays() ? 'narrow' : 'short' },
    height: 'auto',
    displayEventTime: false,
    displayEventEnd: false,
    eventInteractive: this.practice ? !!this.practice.exploration : undefined,
    dayMaxEvents: !this.practice?.exploration,
    eventOrder: this.practice
      ? (first, second) => compareStayCalendarEvents(first, second, this.practiceVisitId())
      : compareStayCalendarEvents,
    eventOrderStrict: true,
    headerToolbar: false,
    datesSet: (dateInfo: DatesSetArg) => {
      this.visibleMonth.set(this.toDateValue(dateInfo.view.currentStart));
      this.syncDayCells();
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
    dayCellWillUnmount: ({ el }) => {
      if (this.helpDays.delete(el)) this.guide.remove(el);
    },
    eventClick: ({ event }) => {
      if (this.practice && !this.practice.exploration) return;
      if (event.extendedProps['eventKind'] === 'daily-count') {
        const aggregate = event.extendedProps['dailyAggregate'];

        if (this.isCalendarDailyAggregate(aggregate)) {
          this.activateDailyCount(aggregate);
        }

        return;
      }

      const stayId = event.extendedProps['stayId'] ?? event.id;
      const marker =
        !this.practice && !this.practiceAccess?.active()
          ? { eventId: event.id, date: event.startStr.slice(0, 10) }
          : undefined;
      this.openStay(stayId, undefined, marker);
    },
    eventDidMount: ({ el, event }) => {
      if (this.practice) {
        this.preparePracticeEvent(el, event);
        if (this.practice.exploration) {
          el.setAttribute('role', 'button');
          el.tabIndex = 0;
          el.style.cursor = 'pointer';
          if (event.extendedProps['eventKind'] === 'daily-count')
            el.dataset['practiceTotal'] = event.startStr;
        }
      } else {
        const stayId = event.extendedProps['stayId'];
        if (this.practiceAccess?.active() && typeof stayId === 'string') {
          el.dataset['practice'] = 'calendar-stay-' + stayId;
        }
        el.setAttribute('role', 'button');
        el.tabIndex = 0;
        el.style.cursor = 'pointer';
        this.guide.register(
          el,
          event.extendedProps['eventKind'] === 'daily-count'
            ? 'count'
            : this.displayMode() === 'entry-exit-markers'
              ? 'movement'
              : 'booking',
          () => this.calendar()?.getApi()?.getEventById(event.id)?.title ?? event.title,
          el.closest<HTMLElement>('.fc-daygrid-day'),
        );
      }
      if (event.extendedProps['eventKind'] === 'daily-count') {
        return;
      }

      this.mountedStayEventAccessibility.set(el, { eventId: event.id });
      this.applyStayEventAccessibleLabel(el, this.getStayEventAccessibilityDetails(event));
      this.fitStayLabel(el);
      this.stayLabelObserver?.observe(el);
    },
    eventWillUnmount: ({ el }) => {
      this.guide.remove(el);
      this.mountedStayEventAccessibility.delete(el);
      this.stayLabelObserver?.unobserve(el);
    },
    eventContent: (eventInfo: EventContentArg) => {
      if (eventInfo.event.extendedProps['eventKind'] !== 'daily-count') {
        const boundaryKind = this.getBoundaryKind(eventInfo.event.extendedProps);
        const transferIndicator = eventInfo.event.extendedProps['transferIndicator'];
        const hasTransferIndicator = typeof transferIndicator === 'string' && !!transferIndicator;
        const catNames = eventInfo.event.extendedProps['catNames'] as string[] | undefined;
        const hasMultipleCats = !!catNames && catNames.length > 1;

        if (!boundaryKind && !hasTransferIndicator && !hasMultipleCats) {
          return true;
        }

        const domNodes: HTMLElement[] = [];

        if (hasTransferIndicator) {
          const indicator = document.createElement('span');
          indicator.className = 'cw-transfer-icon stay-event__transfer-indicator';
          indicator.setAttribute('aria-hidden', 'true');
          domNodes.push(indicator);
        }

        const label = document.createElement('span');
        label.className = 'fc-event-title';
        if (hasMultipleCats) {
          label.classList.add('stay-event__name-list');
          const full = document.createElement('span');
          full.className = 'stay-event__full-names';
          full.textContent = eventInfo.event.title;

          const abbreviated = document.createElement('span');
          abbreviated.className = 'stay-event__abbreviated-names';
          abbreviated.setAttribute('aria-hidden', 'true');
          const first = document.createElement('span');
          first.className = 'stay-event__first-name';
          first.textContent = catNames[0];
          const remaining = document.createElement('span');
          remaining.className = 'stay-event__more-names';
          remaining.textContent = ` +${catNames.length - 1}`;
          abbreviated.append(first, remaining);
          label.append(full, abbreviated);
        } else {
          label.textContent = eventInfo.event.title;
        }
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
          marker.append(arrow, document.createElement('wbr'), String(count));
          marker.setAttribute('aria-label', `${label}: ${count}`);
          indicators.append(marker);
        }
        if (indicators.childElementCount) domNodes.push(indicators);
      }

      return { domNodes };
    },
  }));

  readonly calendarEvents = computed(() => {
    const priority = this.practice?.firstVisitId;
    const colorAssignments = getStayColorAssignments(this.stays(), priority);
    return toStayCalendarEvents({
      visibleStays: this.practicePreview() ?? this.filteredStays(),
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

  activateDayCell(event: Event): void {
    const target = event.target;
    if (
      (this.practice && !this.practice.exploration) ||
      !(target instanceof Element) ||
      target.closest('.fc-event, .fc-daygrid-more-link')
    )
      return;

    const cell = target.closest<HTMLElement>(ACTIVE_DAY_CELL);
    const day = cell?.dataset['date'];
    const number = cell?.querySelector<HTMLElement>('.fc-daygrid-day-number');
    if (!day || !number || (event.type === 'keydown' && target !== number)) return;

    event.preventDefault();
    if (event instanceof KeyboardEvent && event.repeat) return;
    number.focus({ preventScroll: true });
    this.openDay(day);
  }

  private syncDayCells(): void {
    if (this.practice && !this.practice.exploration) return;

    // FullCalendar can reuse a cell when its date moves into or out of the visible month.
    for (const cell of this.host.nativeElement.querySelectorAll<HTMLElement>('.fc-daygrid-day')) {
      const number = cell.querySelector<HTMLElement>('.fc-daygrid-day-number');
      const day = cell.matches(ACTIVE_DAY_CELL) ? cell.dataset['date'] : undefined;
      if (!number || !day) {
        number?.removeAttribute('role');
        number?.removeAttribute('tabindex');
        delete cell.dataset['practiceDay'];
        if (this.helpDays.delete(cell)) this.guide.remove(cell);
        continue;
      }

      number.setAttribute('role', 'button');
      number.tabIndex = 0;
      if (this.practice) {
        cell.dataset['practiceDay'] = day;
      } else if (!this.helpDays.has(cell)) {
        this.helpDays.add(cell);
        this.guide.register(cell, 'day', () => this.helpDateFormat().format(new Date(day)));
      }
    }
  }

  openDay(date: string, reviewId?: string): void {
    if (this.practice && !this.practice.exploration) return;
    this.dayDialog?.close();
    this.selectedDay.set(date);
    const returnUrl = this.returnUrl();
    this.replaceHistoryEntry(returnUrl);
    const ref = this.dialog.open(CalendarDailySummaryDialog, {
      data: {
        date,
        returnUrl,
        reviewId,
        count: computed(
          () => this.dailyAggregates().find((aggregate) => aggregate.date === date)?.count ?? 0,
        ),
        stays: computed(() => getCalendarDailyStays(this.filteredStays(), date)),
        staysHiddenByFilters: computed(() => {
          const allStays = this.stays();
          const visibleStays = this.filteredStays();
          if (allStays.length === visibleStays.length) return false;

          const visibleIds = new Set(visibleStays.map(({ stayId }) => stayId));
          const hiddenStays = allStays.filter(({ stayId }) => !visibleIds.has(stayId));
          return Object.values(getCalendarDailyStays(hiddenStays, date)).some(
            (movements) => movements.length > 0,
          );
        }),
        staysLoadState: this.staysLoadState.asReadonly(),
        retryStays: () => this.refreshCalendar(),
        openStay: (stayId: string) => this.openStay(stayId, date),
        onPreparationUpdated: () => this.loadPreparationCount(),
      },
      disableClose: !!this.practice,
      closeOnNavigation: !this.practice,
      panelClass: ['calendar-day-panel', 'cw-full-dialog'],
      backdropClass: 'calendar-day-backdrop',
      position: { top: '0', right: '0' },
      width: '29rem',
      maxWidth: '100vw',
      height: '100dvh',
      maxHeight: '100dvh',
      ariaLabelledBy: 'calendar-day-title',
      autoFocus: reviewId ? 'dialog' : '.daily-summary-close',
      enterAnimationDuration: 0,
    });
    this.dayDialog = ref;
    ref
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.destroyRef.destroyed || this.dayDialog !== ref) return;
        this.dayDialog = undefined;
        if (!this.practice) this.stayGuide.finish();
        this.selectedDay.set(null);
        this.replaceHistoryEntry(this.returnUrl());
      });
  }

  constructor() {
    // Folding the sidebar changes the available width without a window resize.
    afterNextRender(() => {
      const calendar = this.calendar()?.getApi();
      if (!calendar || typeof ResizeObserver === 'undefined') return;
      const overview = this.practiceOverview()?.nativeElement;
      const grid = this.practiceGrid()?.nativeElement;
      if (overview && grid) this.destroyRef.onDestroy(trackPracticeOverview(grid, overview));
      let width = calendar.el.clientWidth;
      this.narrowDays.set(width < 270);
      const observer = new ResizeObserver(() => {
        if (width === calendar.el.clientWidth) return;
        width = calendar.el.clientWidth;
        this.narrowDays.set(width < 270);
        calendar.updateSize();
      });
      observer.observe(calendar.el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    afterEveryRender(() => {
      this.refreshMountedStayEventAccessibility();
      this.schedulePracticeReady();
      this.revealPendingDate();
    });
    if (this.practice) return;
    const marker = this.navigationInfo?.calendarStayMarker;
    if (marker && !this.initialDay) this.requestDateReveal(marker.date, marker.eventId);
    foregroundReturns(inject(DOCUMENT))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if ((this.practiceAccess?.current ?? 'ordinary') === 'ordinary') this.refreshCalendar(true);
      });
    inject(AuthSessionService)
      .sessionResumed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if ((this.practiceAccess?.current ?? 'ordinary') !== 'ordinary') return;
        this.refreshCalendar(true);
      });
    afterNextRender(() => {
      this.loadPreparationCount();
      const page = this.host.nativeElement;
      const { activeElement, body } = page.ownerDocument;
      if (
        this.navigationInfo?.focusCalendarPreparation &&
        !this.initialDay &&
        activeElement === body
      ) {
        page.querySelector<HTMLElement>('.preparation-link')?.focus();
      }
    });
    effect(() => {
      if (
        this.showingSavedStay &&
        this.visibleMonth() === this.initialMonth &&
        this.displayMode() === this.readInitialDisplayMode() &&
        this.statusFilterOptions.every(({ status }) => this.statusVisibility()[status])
      )
        return;
      this.storeCalendarPreferences({
        displayMode: this.displayMode(),
        visibleMonth: this.visibleMonth(),
        statusVisibility: this.statusVisibility(),
      });
    });
    effect(() => this.replaceHistoryEntry(this.returnUrl()));
  }

  ngOnDestroy(): void {
    this.cancelDateReveal();
    this.requestId++;
    this.request?.unsubscribe();
    this.stayRefresh?.unsubscribe();
    this.preparationRequest?.unsubscribe();
    this.preparationRefresh?.unsubscribe();
    if (this.practiceReadyFrame !== undefined) cancelAnimationFrame(this.practiceReadyFrame);
    for (const animation of this.practiceReveals.values()) animation.cancel();
    if (this.practice) this.closePracticeDialogs();
    else this.dayDialog?.close();
    this.disconnectStickyMonth();
    this.stayLabelObserver?.disconnect();
    for (const el of this.helpDays.values()) this.guide.remove(el);
    for (const el of this.mountedStayEventAccessibility.keys()) this.guide.remove(el);
    this.helpDays.clear();
    this.mountedStayEventAccessibility.clear();
  }

  closePracticeDialogs(): void {
    if (!this.practice) return;
    this.entityDetailDialog.closePracticeDialogs();
    this.dayDialog?.close();
  }

  practiceToday(): HTMLElement | null {
    const today = this.practiceGrid()?.nativeElement.querySelector<HTMLElement>(
      '.fc-day-today:not(.fc-day-other)',
    );
    return today?.offsetHeight ? today : null;
  }

  private practiceVisitId(): string | null {
    if (!this.practice) return null;
    return this.practice.reveal === 'return' || this.practice.reveal === null
      ? (this.practice.returnVisitId ?? this.practice.firstVisitId)
      : this.practice.firstVisitId;
  }

  private preparePracticeEvent(element: HTMLElement, event: EventApi): void {
    const practice = this.practice;
    const stayId = event.extendedProps['stayId'];
    if (!practice || typeof stayId !== 'string') return;
    element.dataset['practiceStay'] = stayId;
    const featured = stayId === this.practiceVisitId();
    element.classList.toggle('practice-visit', featured);
    if (this.practiceRevealedEvents.has(event.id)) return;

    let delay: number | undefined =
      !featured && practice.reveal === 'support' ? practiceMotion.betweenVisits : undefined;
    if (featured && (practice.reveal === 'first' || practice.reveal === 'return')) {
      const firstVisibleDay = Math.max(
        Date.parse(practice.month + '-01'),
        Date.parse(event.extendedProps['stayStartAt'].slice(0, 10)),
      );
      const dayOffset = (Date.parse(event.startStr) - firstVisibleDay) / 86_400_000;
      delay = practiceMotion.betweenVisits + dayOffset * practiceMotion.dayStagger;
    }
    if (delay === undefined) return;

    this.practiceRevealedEvents.add(event.id);
    // FullCalendar owns these nodes. Animate the mounted element directly so
    // Angular's scoped keyframe names cannot diverge from a third-party selector.
    if (!element.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const reveal = element.animate(
      [
        {
          opacity: 0,
          clipPath: featured ? 'inset(0 100% 0 0)' : 'inset(0)',
          scale: featured ? '1' : '.85',
        },
        { opacity: 1, clipPath: 'inset(0)', scale: '1' },
      ],
      { duration: practiceMotion.visit, delay, easing: 'ease-out', fill: 'backwards' },
    );
    reveal.pause();
    this.practiceReveals.set(element, reveal);
  }

  private schedulePracticeReady(): void {
    const request = this.practiceReadyRequest;
    if (request === undefined || this.practiceReadyFrame !== undefined) return;
    this.practiceReadyRequest = undefined;
    this.practiceReadyFrame = requestAnimationFrame(() => {
      this.practiceReadyFrame = undefined;
      if (request !== this.requestId) return;
      const grid = this.practiceGrid()?.nativeElement;
      const overview = this.practiceOverview()?.nativeElement;
      const create = this.practiceCreateButton()?.nativeElement;
      if (!grid || !overview || !create) return;
      const visitId = this.practiceVisitId();
      const reveals = new Map<string, Animation[]>();
      if (this.practiceReveals.size) {
        // A stay can have several day labels. Keep them together in calendar order.
        for (const node of practiceVisits(grid)) {
          const effect = this.practiceReveals.get(node);
          if (!effect) continue;
          const id = node.dataset['practiceStay']!;
          const group = reveals.get(id);
          if (group) group.push(effect);
          else reveals.set(id, [effect]);
          this.practiceReveals.delete(node);
        }
        for (const effect of this.practiceReveals.values()) effect.cancel();
        this.practiceReveals.clear();
      }
      const visit = Array.from(grid.querySelectorAll<HTMLElement>('[data-practice-stay]')).find(
        (element) => element.dataset['practiceStay'] === visitId,
      );
      this.practiceReady.emit({ grid, overview, reveals, create, visit: visit ?? null });
    });
  }

  private fitStayLabel(event: Element): void {
    const fullNames = event.querySelector<HTMLElement>('.stay-event__full-names');
    if (fullNames) {
      fullNames.parentElement?.classList.toggle(
        'stay-event__name-list--abbreviated',
        fullNames.scrollWidth > fullNames.clientWidth,
      );
    }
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
    ownerName: string;
    compactMarkerKind: 'start' | 'end' | null;
    boundaryKind: StayCalendarBoundaryKind | null;
    transferIndicatorKind: StayCalendarTransferIndicatorKind | null;
  } {
    return {
      title: event.title,
      ownerName:
        typeof event.extendedProps['ownerName'] === 'string'
          ? event.extendedProps['ownerName']
          : '',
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
      this.fitStayLabel(element);
    });
  }

  private applyStayEventAccessibleLabel(
    element: HTMLElement,
    details: {
      title: string;
      ownerName: string;
      compactMarkerKind: 'start' | 'end' | null;
      boundaryKind: StayCalendarBoundaryKind | null;
      transferIndicatorKind: StayCalendarTransferIndicatorKind | null;
    },
  ): void {
    const { boundaryLabels, transferIndicators, compactMarkerLabels, openStayInList } =
      this.text().calendar;
    const { boundaryKind, compactMarkerKind, transferIndicatorKind } = details;
    const boundaryLabel = compactMarkerKind
      ? compactMarkerLabels[compactMarkerKind]
      : boundaryKind === 'arrival-and-departure'
        ? boundaryLabels.arrivalAndDeparture
        : boundaryKind
          ? boundaryLabels[boundaryKind]
          : '';
    const transferLabel =
      transferIndicatorKind === 'arrival-and-departure'
        ? transferIndicators.arrivalAndDeparture
        : transferIndicatorKind
          ? transferIndicators[transferIndicatorKind]
          : '';
    const otherDirection =
      boundaryKind === 'arrival-and-departure' &&
      (transferIndicatorKind === 'arrival' || transferIndicatorKind === 'departure')
        ? boundaryLabels[transferIndicatorKind === 'arrival' ? 'departure' : 'arrival']
        : '';
    const accessibleLabel = [
      transferLabel || boundaryLabel,
      otherDirection,
      [details.title, details.ownerName].filter(Boolean).join(' · '),
      this.practice ? '' : openStayInList,
    ]
      .filter(Boolean)
      .join('. ');

    element.classList.toggle('stay-event--has-transfer', !!transferLabel);
    element.title = accessibleLabel;
    element.setAttribute('aria-label', accessibleLabel);
  }

  startGuide(): void {
    if (this.practice) return;
    this.stayGuide.start();
    void this.router.navigate(['/stays/new'], { queryParams: { returnUrl: this.returnUrl() } });
  }

  navigateMonth(action: 'prev' | 'next' | 'today'): void {
    if (this.practice && !this.practice.exploration) return;
    const calendar = this.calendar()?.getApi();
    if (!calendar) return;

    this.cancelDateReveal();
    if (action === 'today' && !this.practice)
      this.requestDateReveal(this.businessTime.currentLocalDateTime().slice(0, 10));
    calendar[action]();
  }

  private requestDateReveal(date: string, eventId?: string): void {
    const interruption = new window.AbortController();
    this.pendingDateReveal = { date, eventId, interruption };
    // Respect any new interaction while the selected month is still loading.
    for (const event of ['pointerdown', 'touchmove', 'wheel', 'keydown']) {
      window.addEventListener(event, this.cancelDateReveal, {
        capture: true,
        passive: true,
        signal: interruption.signal,
      });
    }
  }

  private readonly cancelDateReveal = (): void => {
    this.pendingDateReveal?.interruption.abort();
    this.pendingDateReveal = undefined;
  };

  private revealPendingDate(): void {
    const pending = this.pendingDateReveal;
    if (!pending || !this.viewInterval || this.loading()) return;
    this.cancelDateReveal();
    if (this.staysLoadState() === 'error') return;

    // Measure after FullCalendar renders the bookings, which can resize earlier weeks.
    const root = this.host.nativeElement;
    const cell = root.querySelector<HTMLElement>(`${ACTIVE_DAY_CELL}[data-date="${pending.date}"]`);
    const day = cell?.querySelector<HTMLElement>('.fc-daygrid-day-number');
    if (pending.eventId) {
      const marker = Array.from(this.mountedStayEventAccessibility).find(
        ([element, details]) =>
          details.eventId === pending.eventId &&
          element.isConnected &&
          (element.checkVisibility?.({ visibilityProperty: true }) ?? true),
      )?.[0];
      // Pricing may have changed what the filter displays. Keep the date as the next useful action.
      const target = marker ?? day ?? root.querySelector<HTMLElement>('.calendar-today');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
      return;
    }
    if (!cell || !day) return;

    const margin = window.getComputedStyle(cell);
    const padding = window.getComputedStyle(root.ownerDocument.documentElement).scrollPaddingBottom;
    const availableHeight =
      (window.visualViewport?.height ?? window.innerHeight) -
      (parseFloat(margin.scrollMarginBlockStart) || 0) -
      (parseFloat(margin.scrollMarginBlockEnd) || 0) -
      (parseFloat(padding) || 0);

    // Fit the day's entries when possible. A crowded row can still be opened from its date.
    day.focus({ preventScroll: true });
    if (cell.offsetHeight <= availableHeight) {
      cell.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    } else {
      day.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'instant' });
    }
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

  refreshCalendar(background = false): void {
    this.loadStays(background);
    this.loadPreparationCount(background);
    this.dayDialog?.componentInstance?.loadPreparation(background);
  }

  loadStays(background = false): void {
    const interval = this.viewInterval;
    if (!interval) return;
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.stayRefresh?.unsubscribe();
    if (this.practice && !this.practice.firstVisitId) {
      // The opening month has no records yet. In particular it must never
      // fall through to a live calendar read while the database is being created.
      this.practiceReadyRequest = id;
      this.stays.set([]);
      this.staysLoadState.set('ready');
      this.schedulePracticeReady();
      return;
    }
    this.staysLoadState.set('loading');

    this.request = this.stayApiService
      .getStays({ ...interval, dateMatchMode: 'OVERLAPS' }, background)
      .subscribe({
        next: (response) => {
          if (id !== this.requestId) return;
          this.stays.set(response.body ?? []);
          this.staysLoadState.set('ready');
          if (this.practice) {
            this.practiceReadyRequest = id;
            return;
          }
          if (!this.initialDay && !this.showingSavedStay && !this.query.has('month'))
            this.helpReady.set(true);
          const delay = stayStatusRefreshDelay(response.headers);
          if (delay !== undefined)
            this.stayRefresh = timer(delay).subscribe(() => this.loadStays(true));
          const day = this.pendingDay;
          this.pendingDay = null;
          if (day?.startsWith(interval.dateFrom.slice(0, 7))) {
            queueMicrotask(() => {
              if (!this.destroyRef.destroyed && id === this.requestId) {
                this.openDay(day, this.navigationInfo?.calendarReviewId);
              }
            });
          }
        },
        error: () => {
          if (id !== this.requestId) return;
          this.staysLoadState.set('error');
          if (this.practice) this.practiceError.emit();
        },
      });
  }

  private loadPreparationCount(background = false): void {
    if (this.practice) return;
    this.preparationRequest?.unsubscribe();
    this.preparationRefresh?.unsubscribe();
    const preparationWindow = this.readPreparationWindow();
    this.preparationWindow.set(preparationWindow);
    this.preparationRequest = this.preparation
      .load(preparationWindow.daysAhead, background)
      .subscribe({
        next: (response) => {
          this.preparationCount.set(response.body?.length ?? 0);
          const delay = preparationRefreshDelay(response);
          if (delay !== undefined) {
            this.preparationRefresh = timer(delay).subscribe(() => this.loadPreparationCount(true));
          }
        },
        error: () => this.preparationCount.set(null),
      });
  }

  private readPreparationWindow(): { date: string; daysAhead: string } {
    return {
      date: this.businessTime.currentLocalDateTime().slice(0, 10),
      daysAhead: this.preparation.readDaysAhead(),
    };
  }

  openStay(stayId: string, day?: string, calendarStayMarker?: CalendarStayMarker): void {
    if (this.practice) {
      if (!this.practice.exploration || this.practiceStay()) return;
      this.practiceStay.set(stayId);
      this.entityDetailDialog
        .open({ entityType: 'stay', entityId: stayId, returnUrl: '/practice' }, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ complete: () => this.practiceStay.set(null) });
      return;
    }
    this.entityDetailDialog
      .open({
        entityType: 'stay',
        entityId: stayId,
        returnUrl: this.calendarReturnUrl(day),
        ...(calendarStayMarker ? { calendarStayMarker } : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshCalendar());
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

  setSearchFilters(filters: StaySearchFilters): void {
    this.draftSearchFilters.set(filters);
  }

  clearFilters(): void {
    this.searchControls()?.clear();
    const filters = getDefaultStaySearchFilters();
    this.draftSearchFilters.set(filters);
    this.searchFilters.set(filters);
  }
  applyFilters(): void {
    if (
      this.searchControls()?.validate() === false ||
      !isStayDateRangeValid(this.draftSearchFilters())
    )
      return;
    this.searchFilters.set(this.draftSearchFilters());
    // A pending view load remains valid: its bounded population is filtered using the latest applied state.
  }

  setDisplayMode(displayMode: CalendarDisplayMode): void {
    this.displayMode.set(displayMode);
  }

  private readStoredCalendarPreferences(): CalendarLocalPreferences {
    const defaultPreferences: CalendarLocalPreferences = {
      displayMode: DEFAULT_CALENDAR_DISPLAY_MODE,
      visibleMonth: null,
      statusVisibility: { ...getDefaultStayStatusVisibility(), 'checked-out': true },
    };

    if (this.practice || this.practiceAccess?.active()) {
      defaultPreferences.statusVisibility.cancelled =
        this.practice?.exploration?.cancelled ?? false;
      return defaultPreferences;
    }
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
    if (this.practice) return;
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
    if (this.practice) return this.practice.month + '-01';
    const month = `${this.query.get('month')}-01`;
    return this.isDateValue(month)
      ? month
      : (this.initialDay ?? this.storedCalendarPreferences.visibleMonth);
  }

  private readInitialDisplayMode(): CalendarDisplayMode {
    if (this.practice?.exploration) return this.practice.exploration.mode;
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
    filters.catId = this.practice?.exploration?.catId ?? this.query.get('catId');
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
      if (!this.practiceAccess?.active())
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

    const stickyMonth = document.createElement('div');
    stickyMonth.className = 'calendar-sticky-month';
    stickyMonth.setAttribute('aria-hidden', 'true');
    stickyHeader.prepend(stickyMonth);
    this.stickyMonthElement = stickyMonth;
    this.updateStickyMonthLabel();

    const boundary = this.monthBoundary()?.nativeElement;
    if (boundary && typeof IntersectionObserver !== 'undefined') {
      const updateVisibility = (bottom: number) => {
        stickyMonth.classList.toggle('calendar-sticky-month--visible', bottom <= 0);
      };
      this.stickyMonthObserver = new IntersectionObserver(([entry]) => {
        updateVisibility(entry.boundingClientRect.bottom);
      });
      this.stickyMonthObserver.observe(boundary);

      // A jump can move the boundary from above the viewport to below it
      // without changing its intersection state.
      this.stickyMonthScroll = new window.AbortController();
      window.addEventListener(
        'scroll',
        () => updateVisibility(boundary.getBoundingClientRect().bottom),
        { passive: true, signal: this.stickyMonthScroll.signal },
      );
    }
  }

  private disconnectStickyMonth(): void {
    this.stickyMonthObserver?.disconnect();
    this.stickyMonthObserver = undefined;
    this.stickyMonthScroll?.abort();
    this.stickyMonthScroll = undefined;
    this.stickyMonthElement?.remove();
    this.stickyMonthElement = undefined;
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
