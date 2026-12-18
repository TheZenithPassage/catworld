import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpHeaders,
} from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { Subject, catchError, firstValueFrom, of, takeUntil, tap, throwError, timeout } from 'rxjs';
import { AuthSessionService } from '../auth/auth-session.service';
import { API_BASE_URL } from '../config/api.config';
import { PracticeHistory, PracticeScope } from './practice-history';

const API = API_BASE_URL + '/practice';
const HANDLE = 'X-CatWorld-Practice';
const RUNS = API + '/runs';
export const RECORDS_URL = RUNS + '/current/records';

@Injectable()
export class PracticeAccess {
  private readonly auth = inject(AuthSessionService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly history = inject(PracticeHistory);
  private checked: unknown;
  private destination = '/calendar';
  private context: 'ordinary' | 'waiting' | { handle: string; username: string } = 'ordinary';
  readonly enabled = signal(false);
  readonly interrupted = signal(false);
  readonly locationChanged = new Subject<void>();
  readonly active = signal(false);
  readonly hint = signal(false);
  replay: PracticeScope | null = null;
  private invited = false;
  private allocation = 0;

  constructor() {
    effect(() => {
      if (!this.auth.authenticated()) {
        this.checked = undefined;
        this.enabled.set(false);
        this.reset();
      }
    });
  }

  async resolve(url: string) {
    const session = this.auth.authenticated();
    if (!session) return true;
    const onPractice = url.split(/[?#]/)[0] === '/practice';
    if (this.active()) return onPractice;
    if (this.checked !== session) {
      this.checked = undefined;
      this.enabled.set(false);
      this.hint.set(false);
      this.replay = null;
      this.invited = false;
      const status = await firstValueFrom(
        this.http.get<{ enabled: boolean }>(API + '/status').pipe(catchError(() => of(null))),
      );
      if (this.auth.authenticated() !== session) return this.router.parseUrl('/login');
      if (!status) {
        // A temporary outage must not reveal ordinary records behind an unfinished exercise.
        if (typeof this.history.read(session.username) !== 'string') {
          this.enabled.set(true);
        } else return onPractice ? this.router.parseUrl('/calendar') : true;
      } else this.enabled.set(status.enabled);
      this.checked = session;
      if (this.enabled() && this.history.read(session.username) !== 'ordinary') {
        this.invited = true;
        this.destination = onPractice ? '/calendar' : url;
        return onPractice ? true : this.router.parseUrl('/practice');
      }
    }
    if (onPractice && (!this.enabled() || (!this.replay && !this.invited)))
      return this.router.parseUrl('/calendar');
    return true;
  }

  open(scope: PracticeScope) {
    if (!this.enabled() || this.active()) return;
    this.destination = this.router.url;
    this.replay = scope;
    void this.router.navigateByUrl('/practice');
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

  async allocate(username: string) {
    this.block();
    const request = this.allocation;
    this.interrupted.set(false);
    const previous = this.previous(username);
    const { handle } = await firstValueFrom(
      this.http.post<{ handle: string }>(
        RUNS,
        {},
        {
          headers: previous ? new HttpHeaders({ [HANDLE]: previous }) : undefined,
        },
      ),
    );
    if (
      !handle ||
      !this.active() ||
      this.auth.getUsername() !== username ||
      request !== this.allocation
    ) {
      if (handle && this.auth.getUsername() === username) void this.discard(handle);
      throw new Error('Practice unavailable');
    }
    this.context = { handle, username };
    this.remember(username, handle);
  }

  expire() {
    if (typeof this.context === 'object') {
      this.block();
      this.interrupted.set(true);
    }
  }

  async release(username: string) {
    const handle = typeof this.context === 'object' ? this.context.handle : this.previous(username);
    this.block();
    if (handle) await this.discard(handle);
    this.remember(username, null);
  }

  private async discard(handle: string) {
    try {
      await firstValueFrom(
        this.http.delete(RUNS + '/current', { headers: { [HANDLE]: handle } }).pipe(timeout(5000)),
      );
    } catch {
      // The server also reaps abandoned runs. No action may fall back to ordinary data.
    }
  }

  finish(showHint: boolean) {
    const destination = this.destination;
    this.hint.set(showHint);
    this.reset();
    void this.router.navigateByUrl(destination, { replaceUrl: true });
  }

  reset() {
    this.block();
    this.active.set(false);
    this.interrupted.set(false);
    this.context = 'ordinary';
    this.destination = '/calendar';
    this.invited = false;
    this.replay = null;
  }

  // A tab can replace its own interrupted allocation without owning a second database.
  // This opaque locator is useless without authentication and is separate from study progress.
  private previous(username: string) {
    try {
      return sessionStorage.getItem('catworld.practice.run.' + encodeURIComponent(username));
    } catch {
      return null;
    }
  }

  private remember(username: string, handle: string | null) {
    const key = 'catworld.practice.run.' + encodeURIComponent(username);
    try {
      if (handle) sessionStorage.setItem(key, handle);
      else sessionStorage.removeItem(key);
    } catch {
      /* An interrupted visit will be reclaimed by the server. */
    }
  }
}

export const practiceGuard: CanActivateChildFn = (_route, state) =>
  inject(PracticeAccess).resolve(state.url);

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
    (context === 'ordinary' && request.url === RECORDS_URL) ||
    (typeof context === 'object' && inject(AuthSessionService).getUsername() !== context.username)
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
  return next(scoped).pipe(
    takeUntil(access.locationChanged),
    tap({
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
