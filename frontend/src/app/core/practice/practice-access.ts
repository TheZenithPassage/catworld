import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpResponse,
  HttpHeaders,
} from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CanActivateChildFn, Router } from '@angular/router';
import {
  Observable,
  Subject,
  catchError,
  finalize,
  firstValueFrom,
  of,
  takeUntil,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { AuthSessionService } from '../auth/auth-session.service';
import { isLoginRoute } from '../auth/auth-redirect-reason';
import { API_BASE_URL } from '../config/api.config';
import {
  PracticeCheckpoint,
  PracticeHistory,
  PracticePreparation,
  PracticeScope,
} from './practice-history';
import { PracticeReturn } from './practice-return';
import { CreationFlowService } from '../creation-flow/creation-flow.service';
import { I18nService } from '../i18n/i18n.service';
import { scopeForRoute, canStudy } from './practice-sections';
import { BusinessTimeService } from '../time/business-time.service';

const API = API_BASE_URL + '/practice';
const HANDLE = 'X-CatWorld-Practice';
const RUNS = API + '/runs';
export const RECORDS_URL = RUNS + '/current/records';
export const SCENARIO_URL = RUNS + '/current/scenario';
export interface JourneyStart {
  scope: PracticeScope;
  saved?: PracticeCheckpoint | null;
  date: string;
  continuing?: boolean;
}

function matchesRoute(pattern: string, url: string) {
  const expected = pattern.split(/[?#]/)[0].split('/');
  const actual = url.split(/[?#]/)[0].split('/');
  return (
    expected.length === actual.length &&
    expected.every((part, index) =>
      part.startsWith(':') ? !!actual[index] : part === actual[index],
    )
  );
}

@Injectable()
export class PracticeAccess {
  private readonly auth = inject(AuthSessionService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly history = inject(PracticeHistory);
  private readonly origin = inject(PracticeReturn);
  private readonly pending = signal(0);
  readonly entryBlocked = computed(() => this.pending() > 0);
  private readonly creation = inject(CreationFlowService);
  private restoreFlow?: () => void;
  private readonly i18n = inject(I18nService);
  private readonly time = inject(BusinessTimeService);
  readonly journey = signal<JourneyStart | null>(null);
  readonly mutations = new Subject<{ method: string; path: string; body: unknown }>();
  private routes: string[] = [];
  private readonly menuVersion = signal(0);
  private readonly catalog = signal<typeof import('../../shared/practice/practice-catalog') | null>(
    null,
  );
  restarting = false;
  afterCalendar = false;
  readonly returning = signal(false);
  private checked: unknown;
  private destination = '/calendar';
  private context: 'ordinary' | 'waiting' | { handle: string; accountId: string } = 'ordinary';
  readonly enabled = signal(false);
  readonly interrupted = signal(false);
  readonly locationChanged = new Subject<void>();
  readonly active = signal(false);
  readonly hint = signal(false);
  replay: PracticeScope | null = null;
  recovery: PracticePreparation | null = null;
  private invited = false;
  private allocation = 0;

  constructor() {
    this.auth.sessionExpired.pipe(takeUntilDestroyed()).subscribe(() => {
      // The practice database belongs to the old servlet session. Keep the
      // checkpoint and any parked ordinary draft, never its expired handle.
      if (typeof this.context !== 'object') return;
      this.remember(this.context.accountId, null);
      this.expire();
    });
    effect(() => {
      if (!this.auth.authenticated()) {
        this.restoreFlow = undefined;
        this.checked = undefined;
        this.enabled.set(false);
        this.reset();
      }
    });
  }

  async resolve(url: string) {
    const onPractice = url.split(/[?#]/)[0] === '/practice';
    const session = this.auth.authenticated();
    if (!session) return true;
    if (!session.accountId) return onPractice ? this.router.parseUrl('/calendar') : true;
    if (this.active()) {
      if (this.returning()) return onPractice;
      if (!this.journey()) return onPractice;
      if (this.router.currentNavigation()?.trigger === 'popstate') return false;
      return this.routes.some((path) => matchesRoute(path, url));
    }
    if (this.checked !== session) {
      this.checked = undefined;
      this.enabled.set(false);
      this.hint.set(false);
      this.replay = null;
      this.recovery = null;
      this.invited = false;
      const status = await firstValueFrom(
        this.http
          .get<{ enabled: boolean }>(API + '/status', { timeout: 10_000 })
          .pipe(catchError(() => of(null))),
      );
      if (this.auth.authenticated() !== session) return this.router.parseUrl('/login');
      const saved = this.history.read(session.accountId);
      const preparation = this.history.preparation(session.accountId);
      if (!status && typeof saved !== 'object' && !preparation) {
        return onPractice ? this.router.parseUrl('/calendar') : true;
      }
      // An interrupted exercise needs a decision even if its server is unavailable.
      this.enabled.set(status?.enabled === true);
      this.checked = session;
      if (preparation || typeof saved === 'object' || (this.enabled() && saved === 'invite')) {
        this.recovery = preparation;
        if (preparation?.replay) this.replay = preparation.scope;
        this.afterCalendar = preparation?.afterCalendar ?? false;
        this.invited = true;
        this.destination =
          onPractice || preparation || typeof saved === 'object' ? '/calendar' : url;
        return onPractice ? true : this.router.parseUrl('/practice');
      }
    }
    if (this.enabled() && !this.catalog() && this.history.hasPaused(session.accountId)) {
      void import('../../shared/practice/practice-catalog').then((catalog) =>
        this.catalog.set(catalog),
      );
    }
    if (onPractice && !this.invited && (!this.enabled() || !this.replay))
      return this.router.parseUrl('/calendar');
    return true;
  }

  section() {
    return scopeForRoute(this.router.url);
  }

  canPractice(scope: PracticeScope) {
    return this.enabled() && !this.active() && this.canStudy(scope);
  }

  canStudy(scope: PracticeScope) {
    return canStudy(scope, this.auth.hasRole('ADMIN'));
  }

  // A parked form needs the outcome of its loads and saves. Switching context
  // cancels requests, even when the server has already committed a change.
  trackOrdinary<T>(method: string, response: Observable<T>): Observable<T> {
    if (method === 'GET' && !this.origin.keepsEditor(this.router.url)) return response;
    this.pending.update((count) => count + 1);
    return response.pipe(finalize(() => this.pending.update((count) => count - 1)));
  }

  hasProgress(scope: PracticeScope) {
    this.menuVersion();
    const accountId = this.auth.getAccountId();
    return !!accountId && !!this.history.saved(accountId, scope);
  }

  legacyCalendarFinished() {
    const accountId = this.auth.getAccountId();
    return (
      !!accountId &&
      this.history.legacyCalendarFinished(accountId) &&
      !this.hasProgress('full') &&
      !this.history.completed(accountId, 'full')
    );
  }

  tasks() {
    this.menuVersion();
    const accountId = this.auth.getAccountId();
    const catalog = this.catalog();
    if (!accountId || !catalog || !this.enabled() || this.active()) return [];
    const admin = this.auth.hasRole('ADMIN');
    const date = this.time.currentLocalDateTime().slice(0, 10);
    const language = this.i18n.language();
    return this.history.paused(accountId).flatMap((saved) => {
      const title = catalog.resumeTitle(admin, date, saved, language);
      return title ? [{ scope: saved.scope, title }] : [];
    });
  }

  resume(scope: PracticeScope) {
    this.open(scope, 'resume');
  }
  restart(scope: PracticeScope) {
    this.open(scope, 'restart');
  }
  continueAfterCalendar() {
    this.open('full', 'after-calendar');
  }

  open(scope: PracticeScope, intent: 'open' | 'resume' | 'restart' | 'after-calendar' = 'open') {
    if (this.entryBlocked()) return;
    if (
      intent === 'resume'
        ? !this.tasks().some((saved) => saved.scope === scope)
        : !this.canPractice(scope)
    )
      return;
    this.destination = this.router.url;
    this.replay = scope;
    this.restarting = intent === 'restart';
    this.afterCalendar = intent === 'after-calendar';
    this.restoreFlow = this.creation.suspend();
    this.origin.park();
    void this.router.navigateByUrl('/practice').then((ok) => {
      this.origin.cancel();
      if (!ok) {
        this.restoreFlow?.();
        this.restoreFlow = undefined;
        this.reset();
      }
    });
  }

  allow(routes: string[]) {
    this.routes = routes;
  }

  async returnToLanding(): Promise<boolean> {
    this.returning.set(true);
    const onLanding = () => this.router.url.split(/[?#]/)[0] === '/practice';
    try {
      if (onLanding()) return true;
      const navigated = await this.router.navigateByUrl('/practice', { replaceUrl: true });
      if (navigated && onLanding()) return true;
    } catch {
      // Keep the run available when the router cannot leave the sample page.
    }
    this.returning.set(false);
    return false;
  }

  retryPractice(scope: PracticeScope, restart: boolean) {
    // Keep interception closed from the last exercise until the new run is ready.
    this.replay = scope;
    this.recovery = null;
    this.restarting = false;
    this.afterCalendar = false;
    if (restart) this.history.forget(this.auth.getAccountId()!, scope);
    this.journey.set(null);
    this.interrupted.set(false);
    this.returning.set(false);
  }

  enter() {
    this.active.set(true);
    this.block();
  }

  private block() {
    this.allocation++;
    this.context = 'waiting';
    this.locationChanged.next();
  }

  get current() {
    return this.context;
  }

  async allocate(accountId: string, preparation?: PracticePreparation) {
    if (this.auth.getAccountId() !== accountId) throw new Error('Practice unavailable');
    if (preparation)
      this.history.rememberPreparation(accountId, {
        ...preparation,
        replay: this.replay !== null,
      });
    this.block();
    const request = this.allocation;
    this.interrupted.set(false);
    const previous = this.previous(accountId);
    const attemptId = this.previous(accountId, 'attempt') ?? globalThis.crypto?.randomUUID?.();
    if (attemptId) this.remember(accountId, attemptId, 'attempt');
    let handle: string;
    try {
      ({ handle } = await firstValueFrom(
        this.http.post<{ handle: string }>(
          RUNS,
          { attemptId },
          {
            headers: previous ? new HttpHeaders({ [HANDLE]: previous }) : undefined,
          },
        ),
      ));
    } catch (error) {
      if (
        request === this.allocation &&
        error instanceof HttpErrorResponse &&
        error.error?.code === 'PRACTICE_EXPIRED'
      )
        this.remember(accountId, null, 'attempt');
      throw error;
    }
    if (
      !handle ||
      !this.active() ||
      this.auth.getAccountId() !== accountId ||
      request !== this.allocation
    ) {
      if (
        handle &&
        this.auth.getAccountId() === accountId &&
        (typeof this.context !== 'object' || this.context.handle !== handle) &&
        (!attemptId || this.previous(accountId, 'attempt') !== attemptId)
      )
        void this.discard(handle);
      throw new Error('Practice unavailable');
    }
    this.context = { handle, accountId };
    this.remember(accountId, handle);
    this.remember(accountId, null, 'attempt');
  }

  expire() {
    if (typeof this.context === 'object') {
      this.block();
      this.interrupted.set(true);
    }
  }

  async release(accountId: string) {
    if (this.auth.getAccountId() !== accountId) return;
    const handle =
      typeof this.context === 'object' ? this.context.handle : this.previous(accountId);
    const attemptId = this.previous(accountId, 'attempt');
    this.block();
    this.remember(accountId, null);
    this.remember(accountId, null, 'attempt');
    this.history.rememberPreparation(accountId, null);
    if (attemptId) void this.discard(handle, attemptId);
    else if (handle) await this.discard(handle);
  }

  private async discard(handle: string | null, attemptId?: string | null) {
    try {
      await firstValueFrom(
        this.http
          .delete(RUNS + '/current', {
            headers: handle ? { [HANDLE]: handle } : undefined,
            body: attemptId ? { attemptId } : undefined,
          })
          .pipe(timeout(5000)),
      );
    } catch {
      // The server also reaps abandoned runs. No action may fall back to ordinary data.
    }
  }

  finish(showHint: boolean) {
    const destination = this.destination;
    const restoreFlow = this.restoreFlow;
    this.restoreFlow = undefined;
    this.hint.set(showHint);
    this.origin.restore();
    this.reset();
    this.returning.set(true);
    void this.router
      .navigateByUrl(destination, { replaceUrl: true })
      .then((ok) => {
        if (ok) restoreFlow?.();
      })
      .finally(() => {
        this.origin.clear();
        this.returning.set(false);
      });
  }

  reset() {
    this.block();
    this.active.set(false);
    this.interrupted.set(false);
    this.context = 'ordinary';
    this.destination = '/calendar';
    this.invited = false;
    this.replay = null;
    this.recovery = null;
    this.journey.set(null);
    this.restarting = this.afterCalendar = false;
    this.returning.set(false);
    this.routes = [];
    this.menuVersion.update((n) => n + 1);
  }

  // Keep the attempt before sending it so the same tab can recover a lost response.
  // Both locators require authentication and are separate from study progress.
  private previous(accountId: string, key: 'run' | 'attempt' = 'run') {
    try {
      return sessionStorage.getItem(
        `catworld.practice.${key}.account.` + encodeURIComponent(accountId),
      );
    } catch {
      return null;
    }
  }

  private remember(accountId: string, handle: string | null, kind: 'run' | 'attempt' = 'run') {
    const key = `catworld.practice.${kind}.account.` + encodeURIComponent(accountId);
    try {
      if (handle) sessionStorage.setItem(key, handle);
      else sessionStorage.removeItem(key);
    } catch {
      /* An interrupted visit will be reclaimed by the server. */
    }
  }
}

export const practiceGuard: CanActivateChildFn = (_route, state) => {
  const auth = inject(AuthSessionService);
  if (auth.idle.locked()) return false;
  if (isLoginRoute(state.url)) return true;
  const practice = inject(PracticeAccess);
  return auth.ensureRestored().then(() => practice.resolve(state.url));
};

export const practiceInterceptor: HttpInterceptorFn = (request, next) => {
  if (
    !request.url.startsWith(API_BASE_URL + '/') ||
    request.url.startsWith(API_BASE_URL + '/auth/') ||
    request.url === API + '/status' ||
    request.url === RUNS ||
    request.url === RUNS + '/current'
  )
    return next(request);
  const access = inject(PracticeAccess);
  const context = access.current;
  if (
    context === 'waiting' ||
    (context === 'ordinary' && [RECORDS_URL, SCENARIO_URL].includes(request.url)) ||
    (typeof context === 'object' && inject(AuthSessionService).getAccountId() !== context.accountId)
  ) {
    return throwError(
      () => new HttpErrorResponse({ status: 410, error: { code: 'PRACTICE_EXPIRED' } }),
    );
  }
  const scoped =
    typeof context === 'object'
      ? request.clone({
          setParams: { practice: 'true' },
          setHeaders: { [HANDLE]: context.handle },
        })
      : request;
  const response = next(scoped);
  return (context === 'ordinary' ? access.trackOrdinary(request.method, response) : response).pipe(
    takeUntil(access.locationChanged),
    tap({
      next: (response) => {
        if (
          typeof context === 'object' &&
          context === access.current &&
          response instanceof HttpResponse &&
          request.method !== 'GET' &&
          request.url !== SCENARIO_URL &&
          request.url !== RECORDS_URL
        ) {
          access.mutations.next({
            method: request.method,
            path: request.url.slice(API_BASE_URL.length).split('?')[0],
            body: response.body,
          });
        }
      },
      error: (error: unknown) => {
        if (
          typeof context === 'object' &&
          context === access.current &&
          error instanceof HttpErrorResponse &&
          (error.status === 410 || error.error?.code === 'PRACTICE_EXPIRED')
        )
          access.expire();
      },
    }),
  );
};
