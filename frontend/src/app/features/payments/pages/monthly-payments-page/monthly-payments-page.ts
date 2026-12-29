import { TemporalPicker } from '../../../../shared/temporal-picker/temporal-picker';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { HelpTarget } from '../../../../shared/guidance/guidance';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { PaginatorLayout } from '../../../../shared/pagination/paginator-layout';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, filter, map, merge, of, startWith, switchMap } from 'rxjs';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { backgroundReadContext } from '../../../../core/auth/background-read';
import { PracticeAccess } from '../../../../core/practice/practice-access';
import { API_BASE_URL } from '../../../../core/config/api.config';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import { formatLocalDate } from '../../../../shared/date/local-date-format';
import {
  CatLookupAdapter,
  OwnerLookupAdapter,
} from '../../../../shared/entity-lookup/domain-lookup.adapters';
import { EntityLookupState } from '../../../../shared/entity-lookup/entity-lookup.models';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { OverviewPage } from '../../../../shared/pagination/overview-page';
import { RecordList } from '../../../../shared/record-list';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CatLookup } from '../../../cats/models/cat.model';
import { OwnerLookup, OwnerLookupCat } from '../../../owners/models/owner.model';
import type { StayOverviewStatus } from '../../../stays/models/stay.model';
import { stayForegroundReturns } from '../../../stays/services/stay-status-reads';
import { formatPesos } from '../../../stays/utils/stay-money.util';
import { BACKEND_STAY_STATUS } from '../../../stays/utils/stay-status.util';

const MONTH_FORMAT = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
// The API uses a signed 32-bit offset and ten records per page.
const MAX_PAGE = Math.floor(2_147_483_647 / 10);

interface PaymentStayIdentity {
  stayId: string;
  ownerName: string;
  ownerDeceased?: boolean;
  cats: string[];
  catDetails?: OwnerLookupCat[];
}

interface Receipt extends PaymentStayIdentity {
  id: string;
  paymentDate: string;
  amount: string;
  note: string | null;
}

interface MonthlyReceipts {
  payments: OverviewPage<Receipt>;
  totalAmount: string;
}

interface OutstandingStay extends PaymentStayIdentity {
  arrival: string;
  agreedAmount: string | null;
  paidAmount: string;
  remainingAmount: string | null;
  notes: string | null;
  started: boolean;
  status: StayOverviewStatus;
}

interface MonthlyCollections {
  stays: OverviewPage<OutstandingStay>;
  knownTotal: string;
  pendingPriceCount: number;
}

type PaymentView = 'received' | 'outstanding';
type PaymentScope = 'month' | 'all';

interface PaymentFilters {
  month: string;
  tab: PaymentView;
  page: number;
  scope: PaymentScope;
  ownerId: string | null;
  catId: string | null;
  pricePendingOnly: boolean;
}

type PaymentQuery = PaymentFilters & { retry: number };

type LoadedPayments = {
  status: 'loaded';
  query: PaymentQuery;
  pricingState: { stayPricingOrigin: string };
  refreshing?: true;
} & (
  | { view: 'received'; data: MonthlyReceipts }
  | { view: 'outstanding'; data: MonthlyCollections }
);

type LoadState = { status: 'loading' } | LoadedPayments | { status: 'error' };

export function businessMonth(now: Date, timeZone: string): string {
  const fields = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    timeZone,
  }).formatToParts(now);
  return (
    fields.find(({ type }) => type === 'year')!.value +
    '-' +
    fields.find(({ type }) => type === 'month')!.value
  );
}

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-monthly-payments-page',
  imports: [
    TemporalPicker,
    ContextHelp,
    SectionHelp,
    HelpTarget,
    DeceasedMarker,
    NgTemplateOutlet,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatFormField,
    MatLabel,
    MatPaginator,
    PaginatorLayout,
    RemoteEntitySelector,
    RouterLink,
    RecordList,
    UiStateComponent,
  ],
  templateUrl: './monthly-payments-page.html',
  styleUrl: './monthly-payments-page.scss',
})
export class MonthlyPaymentsPage {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthSessionService);
  private readonly practice = inject(PracticeAccess, { optional: true });
  private readonly i18n = inject(I18nService);
  private readonly config = inject(RuntimeConfigService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly retryCount = signal(0);
  private loadedQuery: PaymentQuery | null = null;
  readonly ownerAdapter = inject(OwnerLookupAdapter);
  readonly catAdapter = inject(CatLookupAdapter);
  private readonly ownerSelector = viewChild<RemoteEntitySelector<OwnerLookup>>('ownerSelector');
  private readonly catSelector = viewChild<RemoteEntitySelector<CatLookup>>('catSelector');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');
  private returnLink = this.captureReturnLink();
  private refreshFocus: Element | null = null;

  readonly text = computed(() => this.i18n.text().monthlyPayments);
  readonly lookupText = computed(() => this.i18n.text().entityLookup);
  readonly awaitingEntitySelection = computed(
    () => this.ownerSelector()?.awaitingSelection() || this.catSelector()?.awaitingSelection(),
  );
  private readonly entityFilterNavigation = signal<Promise<boolean> | null>(null);
  readonly entityFilterUpdating = computed(() => this.entityFilterNavigation() !== null);
  readonly month = computed(() => {
    const value = this.params().get('month');
    return value && MONTH_FORMAT.test(value)
      ? value
      : businessMonth(new Date(), this.config.businessTimeZone());
  });
  readonly view = computed<PaymentView>(() =>
    this.params().get('tab') === 'outstanding' ? 'outstanding' : 'received',
  );
  readonly scope = computed<PaymentScope>(() =>
    this.params().get('scope') === 'all' ? 'all' : 'month',
  );
  readonly catId = computed(() => this.params().get('catId') || null);
  readonly ownerId = computed(() => (this.catId() ? null : this.params().get('ownerId') || null));
  readonly pricePendingOnly = computed(
    () => this.view() === 'outstanding' && this.params().get('pricePendingOnly') === 'true',
  );

  appliedPeriod(query: PaymentQuery): string {
    const period =
      query.scope === 'all'
        ? this.text().allHistory
        : `${query.month.slice(5, 7)}/${query.month.slice(0, 4)}`;
    return this.text().appliedPeriod(period);
  }
  private readonly page = computed(() => {
    const value = this.params().get('page');
    if (!value || !/^\d+$/.test(value)) return 0;
    const page = Number(value);
    return page <= MAX_PAGE ? page : 0;
  });
  private readonly query = computed<PaymentQuery>(() => ({
    month: this.month(),
    tab: this.view(),
    page: this.page(),
    scope: this.scope(),
    ownerId: this.ownerId(),
    catId: this.catId(),
    pricePendingOnly: this.pricePendingOnly(),
    retry: this.retryCount(),
  }));

  readonly state: Signal<LoadState> = toSignal(
    merge(
      toObservable(this.query).pipe(map((query) => ({ query, refresh: false }))),
      merge(
        stayForegroundReturns(this.document).pipe(
          filter(
            () =>
              this.document.visibilityState === 'visible' &&
              !!this.auth.authenticated() &&
              !this.auth.idle.locked() &&
              this.auth.logoutState() === 'idle',
          ),
        ),
        this.auth.sessionResumed,
      ).pipe(
        filter(() => (this.practice?.current ?? 'ordinary') === 'ordinary'),
        map(() => ({ query: this.query(), refresh: true })),
      ),
    ).pipe(
      map(({ query, refresh }) => {
        const { month, tab, page, scope, ownerId, catId, pricePendingOnly, retry } = query;
        const loaded = this.loadedQuery;
        const samePage =
          loaded?.month === month &&
          loaded.tab === tab &&
          loaded.page === page &&
          loaded.scope === scope &&
          loaded.ownerId === ownerId &&
          loaded.catId === catId &&
          loaded.pricePendingOnly === pricePendingOnly &&
          loaded.retry === retry;
        return { query, refresh, samePage };
      }),
      // Replacing the URL after clamping can reuse the page without canceling a refresh.
      filter(({ refresh, samePage }) => refresh || !samePage),
      switchMap(({ query, refresh, samePage }) => {
        const { month, tab, page, scope, ownerId, catId, pricePendingOnly } = query;
        const previous = refresh && samePage ? untracked(this.state) : null;
        let loading: LoadState = { status: 'loading' };
        if (previous?.status === 'loaded') {
          // Keep the focused row mounted while its balance is being checked.
          const active = this.document.activeElement;
          this.refreshFocus = this.results()?.nativeElement.contains(active) ? active : null;
          loading = { ...previous, refreshing: true };
        } else {
          this.refreshFocus = null;
          this.loadedQuery = null;
        }
        const params: Record<string, string | number | boolean> =
          scope === 'all' ? { page, scope } : { month, page };
        if (pricePendingOnly) params['pricePendingOnly'] = true;
        if (ownerId) params['ownerId'] = ownerId;
        if (catId) params['catId'] = catId;
        const options = { params, context: backgroundReadContext(refresh) };
        const request =
          tab === 'received'
            ? this.http.get<MonthlyReceipts>(`${API_BASE_URL}/payments/received`, options).pipe(
                map(
                  (data): LoadedPayments => ({
                    status: 'loaded',
                    view: 'received',
                    data,
                    query,
                    pricingState: this.resolvePage(query, data.payments.page),
                  }),
                ),
              )
            : this.http
                .get<MonthlyCollections>(`${API_BASE_URL}/payments/outstanding`, options)
                .pipe(
                  map(
                    (data): LoadedPayments => ({
                      status: 'loaded',
                      view: 'outstanding',
                      data,
                      query,
                      pricingState: this.resolvePage(query, data.stays.page),
                    }),
                  ),
                );
        return request.pipe(
          startWith(loading),
          catchError(() => {
            this.loadedQuery = null;
            return of({ status: 'error' } as const);
          }),
        );
      }),
    ),
    { initialValue: { status: 'loading' } as LoadState },
  );

  constructor() {
    afterRenderEffect(() => {
      const owner = this.ownerSelector();
      const cat = this.catSelector();
      const ownerId = this.ownerId();
      const catId = this.catId();
      if (!owner || !cat) return;
      // Restore names from an incoming URL once per identity without refetching on page changes.
      untracked(() => {
        if (!ownerId) owner.reset();
        else if (owner.selectedId() !== ownerId) owner.resolveKnownId(ownerId);
        if (!catId) cat.reset();
        else if (cat.selectedId() !== catId) cat.resolveKnownId(catId);
      });
    });
    effect(() => {
      const result = this.state();
      if (
        this.router.currentNavigation() ||
        result.status !== 'loaded' ||
        result.refreshing ||
        result.query !== this.query()
      ) {
        return;
      }
      const { stayPricingOrigin } = result.pricingState;
      if (this.router.url !== stayPricingOrigin) {
        void this.router.navigateByUrl(stayPricingOrigin, { replaceUrl: true });
      }
    });
    afterRenderEffect(() => {
      const result = this.state();
      if (result.status === 'loading' || (result.status === 'loaded' && result.refreshing)) return;
      const focused = this.refreshFocus;
      this.refreshFocus = null;
      if (focused && !focused.isConnected && this.document.activeElement === this.document.body) {
        this.results()?.nativeElement.focus();
      }
      if (!this.returnLink || result.status !== 'loaded') return;
      const linkId = this.returnLink;
      // Let the router's initial scroll settle after it has rendered the new page.
      setTimeout(() => {
        const host = this.element.nativeElement;
        if (!host.isConnected || this.state() !== result) return;
        this.returnLink = null;
        if (this.document.activeElement !== this.document.body) return;
        const link = this.document.getElementById(linkId);
        const target = link && host.contains(link) ? link : this.heading()?.nativeElement;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView?.({ block: 'center' });
      });
    });
  }

  private captureReturnLink(): string | null {
    const navigation = this.router.currentNavigation();
    const state = navigation?.previousNavigation?.extras.state;
    const link = state?.['monthlyPaymentLink'];
    return typeof link === 'string' &&
      state?.['stayPricingOrigin'] === navigation?.initialUrl.toString()
      ? link
      : null;
  }

  selectMonth(value: string, field: Pick<HTMLInputElement, 'value'>): void {
    if (!MONTH_FORMAT.test(value)) {
      field.value = this.month();
      return;
    }
    if (value !== this.month()) {
      this.navigateWithFilters({ ...this.query(), month: value, page: 0 });
    }
  }

  selectView(view: PaymentView): void {
    this.navigateWithFilters({
      ...this.query(),
      tab: view,
      page: 0,
      pricePendingOnly: false,
    });
  }

  selectScope(scope: PaymentScope): void {
    this.navigateWithFilters({ ...this.query(), scope, page: 0 });
  }

  selectEntity(key: 'ownerId' | 'catId', state: EntityLookupState<OwnerLookup | CatLookup>): void {
    const { selectedId, rawContentPresent } = state;
    if ((!selectedId && rawContentPresent) || selectedId === this.query()[key]) return;
    this.updateEntityFilter({
      ...this.query(),
      ownerId: key === 'ownerId' ? selectedId : null,
      catId: key === 'catId' ? selectedId : null,
      page: 0,
    });
  }

  clearEntity(): void {
    this.updateEntityFilter({ ...this.query(), ownerId: null, catId: null, page: 0 });
  }

  togglePricePendingOnly(): void {
    this.navigateWithFilters({
      ...this.query(),
      pricePendingOnly: !this.pricePendingOnly(),
      page: 0,
    });
  }

  selectPage(event: PageEvent): void {
    this.navigateWithFilters({ ...this.query(), page: event.pageIndex });
  }

  retry(): void {
    this.retryCount.update((value) => value + 1);
  }

  date(value: string): string {
    return formatLocalDate(value, this.i18n.dateLocale());
  }

  arrival(value: string): { date: string; time: string } {
    return { date: this.date(value.slice(0, 10)), time: value.slice(11, 16) };
  }

  amount(value: string | null, refreshing = false): string {
    return refreshing || value === null ? '—' : formatPesos(value, this.i18n.formattingLocale());
  }

  statusLabel(status: StayOverviewStatus): string {
    return this.i18n.text().stays.status[BACKEND_STAY_STATUS[status]];
  }

  private updateEntityFilter(filters: PaymentFilters): void {
    const navigation = this.router.navigateByUrl(this.filtersUrl(filters), { replaceUrl: true });
    this.entityFilterNavigation.set(navigation);
    void navigation.finally(() => {
      if (this.entityFilterNavigation() === navigation) this.entityFilterNavigation.set(null);
    });
  }

  private navigateWithFilters(filters: PaymentFilters): void {
    void this.router.navigateByUrl(this.filtersUrl(filters), { replaceUrl: true });
  }

  private filtersUrl({
    month,
    tab,
    page,
    scope,
    pricePendingOnly,
    ownerId,
    catId,
  }: PaymentFilters) {
    return this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: {
        month,
        tab,
        page,
        scope: scope === 'all' ? scope : null,
        pricePendingOnly: pricePendingOnly || null,
        ownerId,
        catId,
      },
    });
  }

  private resolvePage(query: PaymentQuery, page: number): { stayPricingOrigin: string } {
    this.loadedQuery = { ...query, page };
    return { stayPricingOrigin: this.router.serializeUrl(this.filtersUrl(this.loadedQuery)) };
  }
}
