import { DOCUMENT } from '@angular/common';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  HostListener,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { PaginatorLayout } from '../../../../shared/pagination/paginator-layout';
import { ActivatedRoute, Router, RouterLink, Scroll } from '@angular/router';
import { filter, forkJoin, map, Subscription, take } from 'rxjs';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { PracticeAccess } from '../../../../core/practice/practice-access';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { StayDetailResponse } from '../../../../shared/entity-detail/relationship.models';
import type { EntityLookupAdapter } from '../../../../shared/entity-lookup/entity-lookup.models';
import { describeStayDates } from '../../../../shared/stay-date-filters/stay-date-description';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { StayStatusFilters } from '../../components/stay-status-filters/stay-status-filters';
import { StaySearchFiltersComponent } from '../../components/stay-search-filters/stay-search-filters';
import { Stay, StayOverviewItem, StayOverviewStatus } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { foregroundReturns } from '../../../../shared/foreground-returns';
import { StayStatusVisibilityPreferencesService } from '../../services/stay-status-visibility-preferences.service';
import {
  getDefaultStaySearchFilters,
  DATE_MATCH_MODES,
  isStayDateRangeValid,
  isStayVisibleBySearchFilters,
  StayDateMatchMode,
  StaySearchFilters,
} from '../../utils/stay-search-filter.util';
import {
  STAY_STATUS_FILTER_OPTIONS,
  StayStatus,
  StayStatusVisibility,
} from '../../utils/stay-status.util';
import { ContextHelp } from '../../../../shared/guidance/context-help';

type StayListRefresh = 'focus' | 'scheduled' | 'detail-update';
type AppliedLookup = { id: string | null; kind: 'cat' | 'owner'; label: string | null };

function resolveLookupLabel<T>(adapter: EntityLookupAdapter<T>, id: string) {
  return adapter
    .resolve?.(id)
    .pipe(map((record) => (adapter.id(record) === id ? adapter.present(record).selected : null)));
}

@Component({
  selector: 'app-stays-overview-page',
  imports: [
    ContextHelp,
    SectionHelp,
    HelpTarget,
    MatButton,
    StayStatusFilters,
    MatPaginator,
    PaginatorLayout,
    RouterLink,
    StaySearchFiltersComponent,
    UiStateComponent,
  ],
  templateUrl: './stays-overview-page.html',
  styleUrl: './stays-overview-page.scss',
})
export class StaysOverviewPage {
  private readonly api = inject(StayApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly createLink = viewChild.required('createLink', {
    read: ElementRef<HTMLAnchorElement>,
  });
  readonly returnUrl = computed(
    () => this.router.lastSuccessfulNavigation()?.finalUrl?.toString() ?? '/stays',
  );
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly details = inject(EntityDetailDialogService);
  private readonly preferences = inject(StayStatusVisibilityPreferencesService);
  private request?: Subscription;
  private emptyStateRequest?: Subscription;
  private selectedRequest?: Subscription;
  private scrollTimer?: ReturnType<typeof setTimeout>;
  private statusRefreshTimer?: ReturnType<typeof setTimeout>;
  private requestId = 0;
  private requestedPage = 0;
  readonly verificationEntry = this.route.snapshot.fragment === 'verify-stay';
  private verificationActive = this.verificationEntry;
  private revealPending = this.verificationEntry;
  private retryFocus: Element | null = null;
  private navigationSettled = !this.router.currentNavigation();
  private returnRow = this.verificationEntry ? null : (this.route.snapshot.fragment ?? null);
  private readonly results = viewChild.required('results', { read: ElementRef<HTMLElement> });
  private destroyed = false;
  readonly text = this.i18n.text;
  readonly dateLocale = this.i18n.dateLocale;
  readonly selectedStayId = signal<string | null>(null);
  readonly selectedStay = signal<StayOverviewItem | null>(null);
  readonly statusFilterOptions = STAY_STATUS_FILTER_OPTIONS;
  readonly statusVisibility = signal<StayStatusVisibility>(this.preferences.read());
  readonly searchFilters = signal<StaySearchFilters>(getDefaultStaySearchFilters());
  readonly draftSearchFilters = signal(this.searchFilters());
  readonly searchControls = viewChild(StaySearchFiltersComponent);
  private lookupRecovery?: Subscription;
  private requestedLookup?: string;
  private readonly appliedLookup = linkedSignal<AppliedLookup, AppliedLookup>({
    source: () => {
      const { catId, ownerId } = this.searchFilters();
      const id = catId ?? ownerId;
      const kind = catId ? 'cat' : 'owner';
      const controls = this.searchControls();
      const selector = catId ? controls?.catSelector() : controls?.ownerSelector();
      const label = id && selector?.selectedId() === id ? selector.query() : null;
      return { id, kind, label };
    },
    computation: (next, previous) => ({
      ...next,
      // Editing clears the selection in the input, but results still use its applied identity.
      label:
        next.label ??
        (previous?.value.id === next.id && previous.value.kind === next.kind
          ? previous.value.label
          : null),
    }),
  });
  readonly appliedSearchSummary = computed(() => {
    const copy = this.text().stays.filters;
    const { id, kind, label } = this.appliedLookup();
    const dates = describeStayDates(this.searchFilters(), copy.dateHelp, (value) => {
      const date = new Date(value + 'T00:00:00Z');
      return date.toJSON()?.slice(0, 10) === value
        ? formatLocalDate(value, this.dateLocale())
        : value;
    });
    const entity = id ? [copy[kind], label].filter(Boolean).join(' ') : null;
    if (entity || dates) return [entity, dates].filter(Boolean).join(' · ');
    const controls = this.searchControls();
    const editing =
      controls?.catSelector()?.awaitingSelection() ||
      controls?.ownerSelector()?.awaitingSelection() ||
      controls?.searchChangesPending();
    return editing ? copy.noAppliedSearch : null;
  });
  private syncingQuery = false;
  readonly stays = signal<StayOverviewItem[]>([]);
  readonly loading = signal(false);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly globallyEmpty = signal(false);
  readonly page = signal(0);
  readonly totalElements = signal(0);
  readonly pageSize = 10;
  constructor() {
    const practice = inject(PracticeAccess, { optional: true });
    if (this.verificationEntry && !this.navigationSettled) {
      // Angular's router restores scroll after navigation. Reveal only after that
      // restoration, whether the list finishes before or after it.
      this.router.events
        .pipe(
          filter((event): event is Scroll => event instanceof Scroll),
          take(1),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe(() => {
          this.navigationSettled = true;
          if (!this.loading()) this.revealResult(this.requestId);
        });
    }
    const info = this.router.currentNavigation()?.extras.info as
      | { fromStayCreation?: boolean; createdStayId?: string }
      | undefined;
    if (info?.fromStayCreation) {
      // One navigation only. Keep the results and pager independent of the new stay.
      afterNextRender(() => {
        this.createLink().nativeElement.focus();
        if (info.createdStayId) this.openStay(info.createdStayId);
      });
    }
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.requestId++;
      this.request?.unsubscribe();
      this.emptyStateRequest?.unsubscribe();
      this.selectedRequest?.unsubscribe();
      this.lookupRecovery?.unsubscribe();
      clearTimeout(this.scrollTimer);
      clearTimeout(this.statusRefreshTimer);
    });
    effect(() => {
      const { id, kind, label } = this.appliedLookup();
      const controls = this.searchControls();
      const key = id ? `${kind}:${id}` : undefined;
      if (this.requestedLookup && this.requestedLookup !== key) {
        this.lookupRecovery?.unsubscribe();
        this.requestedLookup = undefined;
      }
      if (!id || !controls || label || key === this.requestedLookup) return;
      if (!controls.catSelector()?.query() && !controls.ownerSelector()?.query()) return;
      const selector = kind === 'cat' ? controls.catSelector() : controls.ownerSelector();
      if (selector?.loading() && !selector.query()) return;

      // Editing can cancel deep-link resolution. Recover the applied name without
      // touching the draft or deriving an identity from historical bookings.
      this.requestedLookup = key;
      untracked(() => this.recoverAppliedName(controls, kind, id));
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      if (this.syncingQuery) return;
      this.selectedStayId.set(p.get('selectedStayId'));
      const page = Number(p.get('page'));
      if (Number.isInteger(page) && page >= 0) this.page.set(page);
      const statusState = p.get('statusFilter');
      const statuses = statusState === 'none' ? [] : (statusState?.split(',') ?? []);
      if (statusState) {
        this.statusVisibility.set({
          reserved: statuses.includes('RESERVED'),
          'checked-in': statuses.includes('CHECKED_IN'),
          'checked-out': statuses.includes('CHECKED_OUT'),
          cancelled: statuses.includes('CANCELLED'),
        });
      }
      this.searchFilters.set({
        ownerId: p.get('catId') ? null : p.get('ownerId'),
        catId: p.get('catId'),
        dateFrom: p.get('dateFrom'),
        dateTo: p.get('dateTo'),
        dateMatchMode: DATE_MATCH_MODES.includes(p.get('dateMatchMode') as StayDateMatchMode)
          ? (p.get('dateMatchMode') as StayDateMatchMode)
          : 'OVERLAPS',
      });
      this.draftSearchFilters.set(this.searchFilters());
      this.loadStays(this.page());
    });
    foregroundReturns(this.document)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if ((practice?.current ?? 'ordinary') === 'ordinary')
          this.loadStays(this.requestedPage, 'focus');
      });
    inject(AuthSessionService)
      .sessionResumed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if ((practice?.current ?? 'ordinary') === 'ordinary')
          this.loadStays(this.requestedPage, 'scheduled');
      });
  }

  private recoverAppliedName(
    controls: StaySearchFiltersComponent,
    kind: AppliedLookup['kind'],
    id: string,
  ): void {
    const request =
      kind === 'cat'
        ? resolveLookupLabel(controls.catAdapter, id)
        : resolveLookupLabel(controls.ownerAdapter, id);
    this.lookupRecovery = request?.subscribe({
      next: (label) => {
        if (!label) return;
        this.appliedLookup.update((current) =>
          current.id === id && current.kind === kind && !current.label
            ? { ...current, label }
            : current,
        );
      },
      error: () => {
        /* Keep the applied criterion visible if its name could not be retrieved. */
      },
    });
  }
  @HostListener('document:pointerdown')
  @HostListener('document:keydown')
  @HostListener('document:wheel')
  @HostListener('document:touchstart')
  @HostListener('document:focusin')
  cancelReveal(): void {
    this.revealPending = false;
    this.retryFocus = null;
  }
  retry(): void {
    const active = this.document.activeElement;
    this.retryFocus = active && this.results().nativeElement.contains(active) ? active : null;
    this.revealPending = this.verificationActive;
    this.loadStays();
  }
  private revealResult(id: number): void {
    if (!this.revealPending || !this.navigationSettled) return;
    afterNextRender(
      () => {
        if (!this.revealPending || this.destroyed || id !== this.requestId) return;
        this.revealPending = false;
        const active = this.document.activeElement;
        const retryFocus = this.retryFocus;
        this.retryFocus = null;
        if (active !== this.document.body && active !== retryFocus) return;
        const result = this.results().nativeElement;
        result.focus({ preventScroll: true });
        result.scrollIntoView({ block: 'start', behavior: 'instant' });
      },
      { injector: this.injector },
    );
  }
  loadStays(page = this.requestedPage, refresh?: StayListRefresh): void {
    if (this.destroyed) return;
    // A passive replacement inherits an unfinished explicit verification; it
    // never starts one. Interaction can still cancel it while the read waits.
    if (refresh === 'detail-update') this.revealPending = false;
    const keepResults = refresh !== undefined;
    const passive = refresh === 'scheduled' || refresh === 'focus';
    this.requestedPage = page;
    clearTimeout(this.statusRefreshTimer);
    if (!keepResults) this.selectedStay.set(null);
    this.selectedRequest?.unsubscribe();
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    if (!keepResults) this.loading.set(true);
    this.error.set(null);
    const statuses = Object.entries(this.statusVisibility())
      .filter(([, v]) => v)
      .map(([s]) => this.toBackendStatus(s as StayStatus));
    const search = this.searchFilters();
    if (statuses.length === 0) {
      const syncUrl = !keepResults || this.page() !== 0;
      this.stays.set([]);
      this.page.set(0);
      this.requestedPage = 0;
      this.totalElements.set(0);
      this.resolveGlobalEmptyState(id, keepResults, passive, syncUrl);
      return;
    }
    this.request = this.api.getStayOverview(page, { statuses, ...search }, passive).subscribe({
      next: (r) => {
        if (this.destroyed || id !== this.requestId) return;
        const lastValidPage = Math.max(0, Math.ceil(r.totalElements / this.pageSize) - 1);
        if (page > lastValidPage) {
          this.loadStays(lastValidPage, refresh);
          return;
        }
        const syncUrl = !keepResults || this.page() !== r.page;
        this.stays.set(r.items);
        this.page.set(r.page);
        this.totalElements.set(r.totalElements);
        if (r.statusRefreshDelay !== undefined) {
          this.statusRefreshTimer = setTimeout(
            () => this.loadStays(this.requestedPage, 'scheduled'),
            r.statusRefreshDelay,
          );
        }
        if (r.totalElements === 0) {
          this.resolveGlobalEmptyState(id, keepResults, passive, syncUrl);
          return;
        }
        this.globallyEmpty.set(false);
        this.loading.set(false);
        // Even a same-URL navigation sends the router's scroll restoration to the top.
        if (syncUrl && !this.router.currentNavigation() && !this.verificationActive)
          this.syncPage();
        this.resolveSelectedStay(r.items, keepResults, passive);
        this.revealResult(id);
      },
      error: () => {
        if (!this.destroyed && id === this.requestId) {
          this.error.set(this.text().stays.overview.errorLoading);
          this.loading.set(false);
          this.revealResult(id);
        }
      },
    });
  }
  private resolveGlobalEmptyState(
    id: number,
    keepResults: boolean,
    passive: boolean,
    syncUrl: boolean,
  ): void {
    if (this.destroyed || id !== this.requestId) return;
    this.emptyStateRequest = this.api
      .getStayOverview(
        0,
        {
          statuses: this.statusFilterOptions.map(({ status }) => this.toBackendStatus(status)),
          ownerId: null,
          catId: null,
        },
        passive,
      )
      .subscribe({
        next: (r) => {
          if (this.destroyed || id !== this.requestId) return;
          this.globallyEmpty.set(r.totalElements === 0);
          this.loading.set(false);
          if (syncUrl && !this.router.currentNavigation() && !this.verificationActive)
            this.syncPage();
          this.resolveSelectedStay([], keepResults, passive);
          this.revealResult(id);
        },
        error: () => {
          if (!this.destroyed && id === this.requestId) {
            this.error.set(this.text().stays.overview.errorLoading);
            this.loading.set(false);
            this.revealResult(id);
          }
        },
      });
  }
  changePage(e: PageEvent): void {
    this.verificationActive = false;
    this.revealPending = false;
    this.loadStays(e.pageIndex);
  }
  getStayStatus(s: StayOverviewItem): string {
    return this.text().stays.status[this.fromBackendStatus(s.status)];
  }
  formatDate(v: string): string {
    return this.businessTime.formatLocalDateTime(v, this.dateLocale(), 'short');
  }
  getCatNames(s: StayOverviewItem): string {
    return s.cats.map((c) => c.name).join(', ');
  }
  detailAction(s: StayOverviewItem): string {
    const label = this.text().stays.overview.openDetailAriaLabel;

    return this.hasTransferAssistance(s)
      ? `${label}. ${this.text().stays.operationalIndicators.transferAssistance}.`
      : label;
  }
  hasTransferAssistance(s: StayOverviewItem): boolean {
    return s.arrivalTransferRequired === true || s.departureTransferRequired === true;
  }
  openDetail(s: StayOverviewItem): void {
    const origin = this.router.parseUrl(this.returnUrl());
    origin.fragment = `stay-${s.id}`;
    this.openStay(s.id, this.router.serializeUrl(origin));
  }
  private openStay(stayId: string, returnUrl?: string): void {
    this.details
      .open({ entityType: 'stay', entityId: stayId, ...(returnUrl ? { returnUrl } : {}) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadStays(this.requestedPage, 'detail-update'));
  }
  activateRow(e: KeyboardEvent, s: StayOverviewItem): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.openDetail(s);
    }
  }
  isSelectedStay(s: StayOverviewItem): boolean {
    return this.selectedStayId() === s.id;
  }
  isStatusVisible(s: StayStatus): boolean {
    return this.statusVisibility()[s];
  }
  setStatusVisibility(s: StayStatus, v: boolean): void {
    this.verificationActive = false;
    this.revealPending = false;
    this.statusVisibility.update((x) => ({ ...x, [s]: v }));
    // A linked search may need different statuses from the operator's usual list.
    this.preferences.store(this.statusVisibility());
    this.page.set(0);
    this.syncPage();
    this.loadStays(0);
  }
  setSearchFilters(f: StaySearchFilters): void {
    this.draftSearchFilters.set(f);
  }
  clearFilters(): void {
    this.searchControls()?.clear();
    const filters = getDefaultStaySearchFilters();
    this.draftSearchFilters.set(filters);
    const { catId, ownerId, dateFrom, dateTo, dateMatchMode } = this.searchFilters();
    if (!catId && !ownerId && !dateFrom && !dateTo && dateMatchMode === filters.dateMatchMode)
      return;
    this.verificationActive = false;
    this.revealPending = false;
    this.searchFilters.set(filters);
    this.page.set(0);
    this.syncPage();
    this.loadStays(0);
  }
  applyFilters(): void {
    if (
      this.searchControls()?.validate() === false ||
      !isStayDateRangeValid(this.draftSearchFilters())
    )
      return;
    this.verificationActive = false;
    this.revealPending = false;
    this.searchFilters.set(this.draftSearchFilters());
    this.page.set(0);
    this.syncPage();
    this.loadStays(0);
  }
  private syncPage(): void {
    if (this.destroyed) return;
    const statuses = Object.entries(this.statusVisibility())
      .filter(([, visible]) => visible)
      .map(([status]) => this.toBackendStatus(status as StayStatus));
    this.syncingQuery = true;
    void this.router
      .navigate([], {
        relativeTo: this.route,
        queryParams: {
          page: this.page() || null,
          statusFilter: statuses.join(',') || 'none',
          dateFrom: this.searchFilters().dateFrom || null,
          dateTo: this.searchFilters().dateTo || null,
          dateMatchMode: this.searchFilters().dateMatchMode ?? 'OVERLAPS',
          ownerId: this.searchFilters().ownerId,
          catId: this.searchFilters().catId,
          // Clear retired payment filters from previously saved links.
          paymentFilter: null,
          outstandingOnly: null,
        },
        queryParamsHandling: 'merge',
        preserveFragment: !!this.returnRow || this.verificationActive,
        replaceUrl: true,
      })
      .finally(() => {
        this.syncingQuery = false;
      });
  }
  private scrollSelected(): void {
    clearTimeout(this.scrollTimer);
    const selected = this.selectedStayId();
    const returnRow = this.returnRow?.startsWith('stay-') ? this.returnRow : null;
    this.returnRow = null;
    const id = returnRow ?? (selected ? `stay-${selected}` : null);
    if (!id) return;
    const scroll = () => {
      this.scrollTimer = undefined;
      if (this.destroyed) return;
      const row = this.document.getElementById(id);
      if (returnRow) {
        if (this.document.activeElement !== this.document.body) return;
        row?.focus({ preventScroll: true });
      }
      row?.scrollIntoView({ block: 'center' });
    };
    if (returnRow) {
      // Browser Back can deliver the list response before Angular has rendered the rows.
      afterNextRender(() => (this.scrollTimer = setTimeout(scroll)), { injector: this.injector });
    } else {
      this.scrollTimer = setTimeout(scroll);
    }
  }
  private resolveSelectedStay(
    items: StayOverviewItem[],
    keepResults: boolean,
    passive: boolean,
  ): void {
    if (this.destroyed) return;
    const selectedId = this.selectedStayId();
    this.selectedRequest?.unsubscribe();
    if (!selectedId || items.some((stay) => stay.id === selectedId)) {
      this.selectedStay.set(null);
      if (!keepResults || this.returnRow?.startsWith('stay-')) this.scrollSelected();
      return;
    }
    if (!keepResults) this.selectedStay.set(null);
    this.selectedRequest = forkJoin({
      detail: this.api.getStayDetail(selectedId, passive),
      stay: this.api.getStayById(selectedId, passive),
    }).subscribe({
      next: ({ detail, stay }) => {
        if (this.destroyed || this.selectedStayId() !== selectedId) return;
        if (!this.matchesActiveFilters(detail, stay)) {
          this.selectedStay.set(null);
          return;
        }
        this.selectedStay.set(this.selectedOverview(detail, stay));
        if (!keepResults || this.returnRow?.startsWith('stay-')) this.scrollSelected();
      },
      error: () => {
        if (!this.destroyed) this.selectedStay.set(null);
      },
    });
  }
  private matchesActiveFilters(detail: StayDetailResponse, stay: Stay): boolean {
    return (
      this.statusVisibility()[this.fromBackendStatus(detail.status)] &&
      isStayVisibleBySearchFilters(stay, this.searchFilters())
    );
  }
  private selectedOverview(detail: StayDetailResponse, stay: Stay): StayOverviewItem {
    return {
      id: detail.stayId,
      startAt: detail.startAt,
      endAt: detail.endAt,
      status: detail.status,
      ownerId: detail.owner.id,
      ownerName: detail.owner.fullName,
      cats: stay.cats.map((cat) => ({ id: cat.catId, name: cat.name })),
      arrivalTransferRequired: stay.arrivalTransferRequired,
      departureTransferRequired: stay.departureTransferRequired,
    };
  }
  private toBackendStatus(s: StayStatus): StayOverviewStatus {
    return (
      {
        reserved: 'RESERVED',
        'checked-in': 'CHECKED_IN',
        'checked-out': 'CHECKED_OUT',
        cancelled: 'CANCELLED',
      } as const
    )[s];
  }
  private fromBackendStatus(s: StayOverviewStatus): StayStatus {
    return (
      {
        RESERVED: 'reserved',
        CHECKED_IN: 'checked-in',
        CHECKED_OUT: 'checked-out',
        CANCELLED: 'cancelled',
      } as const
    )[s];
  }
}
