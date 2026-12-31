import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, Injector, signal } from '@angular/core';
import { defer, firstValueFrom, from, map, Observable, Subject } from 'rxjs';

import { RuntimeConfigService } from '../config/runtime-config.service';
import { AuthApiService } from './auth-api.service';
import {
  AuthUser,
  basicAuthorization,
  DEMO_AUTHORIZATION,
  LoginRequest,
  PasswordChangeRequest,
  SESSION_ALREADY_ACTIVE,
  StaffLoginRequest,
  StaffSessionResponse,
  UserRole,
} from './auth.model';
import { StaffInactivity } from './staff-inactivity';
import { StaffPasswordPause, StaffPasswordPaused } from './staff-password-pause';
import { StaffSignOut } from './staff-sign-out';

const EXPECTED_ACCOUNT = 'catworld.auth.expected-account';
const SIGNED_OUT = 'signed-out';
const FAILED_SIGN_IN = 'failed-sign-in:';
const SESSION_LOCK = 'catworld.staff-session';

interface AuthSession extends AuthUser {
  authorizationHeader?: string;
  demoGeneration?: string;
}

type RestoreState = 'unchecked' | 'checking' | 'ready' | 'unavailable';
type LogoutState = 'idle' | 'pending' | 'failed';

@Injectable({ providedIn: 'root' })
export class AuthSessionService {
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly runtime = inject(RuntimeConfigService);
  private readonly session = signal<AuthSession | null>(null);
  private readonly restoring = signal<RestoreState>('unchecked');
  private readonly closing = signal<LogoutState>('idle');
  private readonly lost = new Subject<void>();
  private readonly expired = new Subject<void>();
  private readonly resumed = new Subject<void>();
  private readonly passwordPause = new StaffPasswordPause();
  private readonly passwordChangeResult = signal<'confirmed' | 'unconfirmed' | null>(null);
  private pendingPasswordChangeCheck: AuthSession | null = null;
  private expectedTabAccount: string | null | undefined;
  private csrfToken: string | null = null;
  private accountRevision: string | null = null;
  private readonly signOut = new StaffSignOut(() => {
    const current = this.session();
    if (current && !current.demoGeneration) this.loseSession(current, null);
  });
  private checkInFlight?: {
    session: AuthSession | null;
    expected: string | null;
    result: Promise<boolean>;
  };

  readonly authenticated = this.session.asReadonly();
  readonly passwordChangeNotice = this.passwordChangeResult.asReadonly();
  readonly restoreState = this.restoring.asReadonly();
  readonly logoutState = this.closing.asReadonly();
  readonly sessionLost = this.lost.asObservable();
  readonly sessionExpired = this.expired.asObservable();
  readonly sessionResumed = this.resumed.asObservable();
  readonly needsSignIn = signal(false);
  readonly accountChanged = signal(false);
  readonly existingSession = signal(false);
  readonly retryMutation = signal(false);
  readonly idle = new StaffInactivity(() => this.revalidate());
  readonly idleActionPending = signal(false);
  readonly idleProblem = signal<'invalid' | 'unavailable' | null>(null);
  readonly unlockRetrySeconds = computed(() =>
    this.passwordRetrySeconds(this.session()?.username ?? ''),
  );

  passwordRetrySeconds(username: string): number {
    return this.passwordPause.seconds(username);
  }

  observeCurrentPasswordPause(error: unknown): boolean {
    const current = this.session();
    return (
      !!current &&
      error instanceof HttpErrorResponse &&
      error.status === 429 &&
      error.error?.error === 'SIGN_IN_THROTTLED' &&
      this.passwordPause.start(current.username, error.headers.get('Retry-After'))
    );
  }

  ensureRestored(): Promise<boolean> {
    if (
      this.runtime.demoMode() ||
      this.restoring() === 'ready' ||
      this.restoring() === 'unavailable'
    ) {
      return Promise.resolve(this.restoring() === 'ready');
    }
    return this.checkSession();
  }

  retryRestore(): Promise<boolean> {
    return this.checkSession();
  }

  acceptChangedAccount(): Promise<boolean> {
    this.rememberAccount(null);
    this.needsSignIn.set(false);
    this.accountChanged.set(false);
    this.existingSession.set(false);
    return this.checkSession();
  }

  acceptExistingSession(): Promise<boolean> {
    if (this.signedOut()) this.rememberAccount(this.previousAccountId());
    this.needsSignIn.set(false);
    this.existingSession.set(false);
    return this.checkSession();
  }

  revalidate(): Promise<boolean> {
    const current = this.session();
    return current && !current.demoGeneration && this.closing() !== 'pending'
      ? this.checkSession(current)
      : Promise.resolve(false);
  }

  checkOnReturn(): Promise<boolean> {
    const current = this.session();
    if (current && !current.demoGeneration && this.signOut.occurred())
      this.loseSession(current, null);
    this.idle.locked();
    const restored = this.restoring() === 'ready';
    if (
      !this.session() &&
      this.closing() !== 'pending' &&
      (restored || this.restoring() === 'unavailable') &&
      (this.needsSignIn() || this.signedOut() || this.failedSignInAccount())
    ) {
      // The old tab may already be on login when a different person signs in.
      return this.checkSession(null, restored);
    }
    return this.revalidate();
  }

  signIn(request: StaffLoginRequest): Observable<AuthSession> {
    return defer(() => from(this.withSessionLock(() => this.submitCredentials(request)))).pipe(
      map((response) => {
        if (!response.user) throw new Error('Staff login response is missing the user');
        this.login(response.user, this.readCsrf(response), response);
        return this.session()!;
      }),
    );
  }

  private async submitCredentials(request: StaffLoginRequest): Promise<StaffSessionResponse> {
    const response = await this.readServerSession();
    if (response.user) {
      this.showExistingSession(response.user);
      throw new HttpErrorResponse({ status: 409, error: { error: SESSION_ALREADY_ACTIVE } });
    }

    try {
      return await this.createStaffSession(request, response.csrfToken);
    } catch (error) {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 409 &&
        error.error?.error === SESSION_ALREADY_ACTIVE
      ) {
        const active = await this.readServerSession().catch(() => null);
        if (active?.user) this.showExistingSession(active.user);
      }
      throw error;
    }
  }

  private async createStaffSession(
    request: StaffLoginRequest,
    csrfToken: string,
  ): Promise<StaffSessionResponse> {
    try {
      return await this.readSessionResponse(this.api.createSession(request, csrfToken));
    } catch (error) {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 429 &&
        this.passwordPause.start(request.username, error.headers.get('Retry-After'))
      ) {
        throw new StaffPasswordPaused();
      }
      throw error;
    }
  }

  login(user: AuthUser, csrfToken: string, response?: StaffSessionResponse): void {
    this.passwordChangeResult.set(null);
    this.pendingPasswordChangeCheck = null;
    this.rememberAccount(user.accountId);
    this.signOut.begin();
    this.accountRevision = response?.accountRevision ?? null;
    this.csrfToken = csrfToken;
    this.session.set({ ...user });
    this.idle.update(response);
    this.needsSignIn.set(false);
    this.accountChanged.set(false);
    this.existingSession.set(false);
    this.restoring.set('ready');
  }

  async changePassword(request: PasswordChangeRequest): Promise<void> {
    const current = this.session();
    if (!current || current.demoGeneration || this.idle.locked() || this.closing() === 'pending') {
      throw new HttpErrorResponse({ status: 401 });
    }
    try {
      await this.withSessionLock(async () => {
        if (this.session() !== current) return;
        if (!this.csrfToken || this.idle.locked() || this.closing() === 'pending') {
          throw new HttpErrorResponse({ status: 401 });
        }
        await firstValueFrom(this.api.changePassword(request, current.accountId, this.csrfToken));
        if (this.session() !== current) return;
        this.passwordChangeResult.set('confirmed');
        this.signOut.announce();
        this.completeSignOut(current.accountId, null);
        this.lost.next();
      });
    } catch (error) {
      if (
        this.session() === current &&
        error instanceof HttpErrorResponse &&
        error.status === 429 &&
        this.passwordPause.start(current.username, error.headers.get('Retry-After'))
      ) {
        throw new StaffPasswordPaused();
      }
      if (this.session() === current && error instanceof HttpErrorResponse) {
        if (error.status === 0 || error.status >= 500) {
          // A lost response can follow a committed change. Check without repeating the write.
          this.pendingPasswordChangeCheck = current;
          void this.revalidate();
        } else if ([401, 403, 409].includes(error.status)) {
          void this.revalidate();
        }
      }
      throw error;
    }
  }

  recordActivity(): void {
    if (this.idle.takeActivity()) void this.continueWorking();
  }

  async continueWorking(): Promise<void> {
    const current = this.session();
    if (!current || this.idle.locked() || this.closing() === 'pending' || this.idleActionPending())
      return;
    this.idleActionPending.set(true);
    this.idleProblem.set(null);
    try {
      const state = await this.withSessionLock(() => {
        if (this.session() !== current || !this.csrfToken || this.idle.locked())
          return Promise.resolve(null);
        return this.readSessionResponse(this.api.recordActivity(current.accountId, this.csrfToken));
      });
      if (state) this.verifyCurrent(current, state);
    } catch (error) {
      if (this.session() !== current) return;
      if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)) {
        await this.revalidate();
      }
      if (this.session() === current && this.idle.state() === 'warning')
        this.idleProblem.set('unavailable');
    } finally {
      this.idleActionPending.set(false);
    }
  }

  async unlock(password: string): Promise<void> {
    const current = this.session();
    if (
      !current ||
      !this.idle.locked() ||
      this.idleActionPending() ||
      this.passwordRetrySeconds(current.username)
    )
      return;
    this.idleActionPending.set(true);
    this.idleProblem.set(null);
    try {
      const state = await this.withSessionLock(async () => {
        const status = await this.readServerSession();
        if (
          this.session() !== current ||
          status.user ||
          status.accessRevoked ||
          this.signOut.occurred()
        )
          return status;
        this.markExpired();
        const credentials = { username: current.username, password, rememberMe: false };
        return this.createStaffSession(credentials, status.csrfToken);
      });
      this.verifyCurrent(current, state);
    } catch (error) {
      if (this.session() !== current || !this.idle.locked() || error instanceof StaffPasswordPaused)
        return;
      const invalid = error instanceof HttpErrorResponse && error.status === 401;
      this.idleProblem.set(invalid ? 'invalid' : 'unavailable');
    } finally {
      this.idleActionPending.set(false);
    }
  }

  async discardLockedDraft(): Promise<void> {
    if (!this.idle.locked() || this.idleActionPending()) return;
    this.idleActionPending.set(true);
    try {
      if (await this.endSession()) {
        if (!this.accountChanged()) {
          this.needsSignIn.set(true);
          this.lost.next();
        }
      } else {
        this.idleProblem.set('unavailable');
      }
    } finally {
      this.idleActionPending.set(false);
    }
  }

  loginDemo(user: AuthUser, demoGeneration: string, credentials?: LoginRequest): void {
    const authorizationHeader = credentials ? basicAuthorization(credentials) : DEMO_AUTHORIZATION;
    this.session.set({ ...user, authorizationHeader, demoGeneration });
    this.needsSignIn.set(false);
  }

  async endSession(beforeRevoke?: () => Promise<boolean>): Promise<boolean> {
    if (this.closing() === 'pending') return false;
    this.closing.set('pending');
    const current = this.session();
    const failedSignIn = this.failedSignInAccount();

    try {
      if (beforeRevoke && !(await beforeRevoke())) return false;
      if (this.session() !== current) return !this.session();
      const accountId = current?.accountId ?? failedSignIn;
      if (!accountId || current?.demoGeneration) {
        this.logout();
        return true;
      }

      const currentAttempt = () =>
        this.session() === current && this.failedSignInAccount() === failedSignIn;
      const result = await this.withSessionLock(() =>
        currentAttempt() ? this.revokeAccount(accountId, current?.role) : Promise.resolve(null),
      );
      if (!currentAttempt()) return false;
      if (
        !result ||
        (result.user?.accountId === accountId && (!current || result.user.role === current.role))
      ) {
        if (current && result) this.csrfToken = result.csrfToken;
        this.closing.set('failed');
        return false;
      }

      if (!result.user) this.signOut.announce();
      this.completeSignOut(accountId, result.user);
      if (current && result.user) this.lost.next();
      return true;
    } catch {
      if (this.session() === current && this.failedSignInAccount() === failedSignIn) {
        this.closing.set('failed');
      }
      return false;
    } finally {
      if (this.closing() === 'pending') this.closing.set('idle');
    }
  }

  private async revokeAccount(
    accountId: string,
    role?: UserRole,
  ): Promise<StaffSessionResponse | null> {
    const response = await this.readServerSession();
    if (response.user?.accountId !== accountId || (role && response.user.role !== role)) {
      return response;
    }

    try {
      await firstValueFrom(this.api.deleteSession(accountId, response.csrfToken));
      return { ...response, user: null };
    } catch {
      // Confirm a possibly completed DELETE before another tab can change the cookie.
      return this.readServerSession().catch(() => null);
    }
  }

  cancelSignIn(current: AuthSession): Promise<boolean> {
    if (this.session() !== current) return Promise.resolve(false);
    if (current.demoGeneration) {
      this.logout();
      return Promise.resolve(true);
    }

    this.rememberAccount(FAILED_SIGN_IN + current.accountId);
    this.clearSession();
    return this.endSession();
  }

  keepSession(): void {
    if (this.closing() === 'failed') this.closing.set('idle');
  }

  logout(): void {
    const current = this.session();
    if (!current?.demoGeneration) {
      this.completeSignOut(current?.accountId ?? this.previousAccountId(), null);
      return;
    }
    this.resetLocalSession();
  }

  private completeSignOut(accountId: string | null, observed: AuthUser | null): void {
    this.rememberAccount(accountId ? SIGNED_OUT + ':' + accountId : SIGNED_OUT);
    this.resetLocalSession();
    if (observed) {
      this.showExistingSession(observed);
      this.needsSignIn.set(this.accountChanged());
    }
  }

  private resetLocalSession(): void {
    this.pendingPasswordChangeCheck = null;
    this.clearSession();
    this.needsSignIn.set(false);
    this.accountChanged.set(false);
    this.existingSession.set(false);
    this.restoring.set('ready');
    this.closing.set('idle');
  }

  loseSession(current: AuthSession, observedAccount?: string | null): void {
    if (this.session() !== current) return;
    this.pendingPasswordChangeCheck = null;
    this.clearSession();
    this.needsSignIn.set(true);
    this.accountChanged.set(!!observedAccount && observedAccount !== current.accountId);
    this.existingSession.set(!!observedAccount && observedAccount === current.accountId);
    this.restoring.set(observedAccount === undefined ? 'unchecked' : 'ready');
    this.lost.next();
  }

  getCsrfToken(): string | null {
    return this.csrfToken;
  }

  getUsername(): string | null {
    return this.session()?.username ?? null;
  }

  getAccountId(): string | null {
    return this.session()?.accountId ?? null;
  }

  getRole(): UserRole | null {
    return this.session()?.role ?? null;
  }

  hasRole(role: UserRole): boolean {
    return this.session()?.role === role;
  }

  private get api(): AuthApiService {
    return this.injector.get(AuthApiService);
  }

  private checkSession(current: AuthSession | null = null, quiet = false): Promise<boolean> {
    const marker = this.expectedAccount;
    if (this.checkInFlight?.session === current && this.checkInFlight.expected === marker) {
      return this.checkInFlight.result;
    }
    if (!current && !quiet) this.restoring.set('checking');
    const result = this.withSessionLock(() => this.readServerSession())
      .then((response) => {
        if (this.session() !== current || this.expectedAccount !== marker) return false;

        if (current) {
          this.verifyCurrent(current, response);
          return true;
        }

        const { user, csrfToken } = response;
        const failedSignIn = this.failedSignInAccount();
        if (failedSignIn) {
          if (user?.accountId === failedSignIn) {
            this.closing.set('failed');
            this.restoring.set('ready');
          } else {
            this.completeSignOut(failedSignIn, user);
          }
          return true;
        }

        const expected = this.previousAccountId();
        const canRestore = !this.signedOut() && !this.needsSignIn();
        if (user && (!expected || expected === user.accountId) && canRestore) {
          this.login(user, csrfToken, response);
        } else {
          this.needsSignIn.set(this.needsSignIn() || (!!expected && !this.signedOut()));
          if (user) this.showExistingSession(user);
          else {
            this.accountChanged.set(false);
            this.existingSession.set(false);
          }
          this.restoring.set('ready');
        }
        return true;
      })
      .catch(() => {
        if (!current && !this.session() && this.expectedAccount === marker) {
          if (this.failedSignInAccount() && this.closing() !== 'pending') {
            this.closing.set('failed');
            this.restoring.set('ready');
          } else if (!quiet) {
            this.restoring.set('unavailable');
          }
        }
        return false;
      })
      .finally(() => {
        if (this.checkInFlight?.result === result) this.checkInFlight = undefined;
      });
    this.checkInFlight = { session: current, expected: marker, result };
    return result;
  }

  private markExpired(): void {
    if (!this.csrfToken) return;
    this.csrfToken = null;
    this.expired.next();
  }

  private verifyCurrent(current: AuthSession, response: StaffSessionResponse): void {
    if (this.session() !== current) return;
    const user = response.user;
    // A read after a transport failure can arrive before the password write commits.
    if (this.pendingPasswordChangeCheck === current && !user) {
      this.passwordChangeResult.set('unconfirmed');
    }
    if (
      response.accessRevoked ||
      this.signOut.occurred() ||
      (user && this.accountRevision !== (response.accountRevision ?? null))
    ) {
      this.loseSession(current, user?.accountId ?? null);
      return;
    }
    if (!user && this.idle.locked()) {
      // An expired session cannot authorize a request. Keep the mounted editor
      // private until the same account signs back in or discards the draft.
      this.markExpired();
      return;
    }
    if (user?.accountId !== current.accountId || user.role !== current.role) {
      this.loseSession(current, user?.accountId ?? null);
      return;
    }
    const wasLocked = this.idle.state() === 'locked';
    this.csrfToken = response.csrfToken;
    this.idle.update(response);
    if (this.idle.state() === 'active') this.idleProblem.set(null);
    // Let open work recheck server data only after validating the same account.
    if (wasLocked && this.idle.state() !== 'locked') this.resumed.next();
  }

  private readServerSession(): Promise<StaffSessionResponse> {
    return this.readSessionResponse(this.api.getSession());
  }

  private async readSessionResponse(
    request: Observable<StaffSessionResponse>,
  ): Promise<StaffSessionResponse> {
    const started = Date.now();
    const response = await firstValueFrom(request);
    this.readCsrf(response);
    if (response.user === undefined) throw new Error('Staff session response is missing the user');
    if (response.idleRemainingMillis != null) {
      const elapsed = Math.max(0, Date.now() - started);
      return {
        ...response,
        idleRemainingMillis: Math.max(0, response.idleRemainingMillis - elapsed),
      };
    }
    return response;
  }

  private async withSessionLock<T>(task: () => Promise<T>): Promise<T> {
    const locks = this.document.defaultView?.navigator.locks;
    return locks ? await locks.request(SESSION_LOCK, () => task()) : task();
  }

  private showExistingSession(user: AuthUser): void {
    const expected = this.previousAccountId();
    const changed = !!expected && expected !== user.accountId;
    this.accountChanged.set(changed);
    this.existingSession.set(!changed);
  }

  private signedOut(): boolean {
    const marker = this.expectedAccount;
    return marker === SIGNED_OUT || marker?.startsWith(SIGNED_OUT + ':') === true;
  }

  private failedSignInAccount(): string | null {
    const marker = this.expectedAccount;
    return marker?.startsWith(FAILED_SIGN_IN) ? marker.slice(FAILED_SIGN_IN.length) : null;
  }

  private previousAccountId(): string | null {
    const marker = this.expectedAccount;
    if (marker === SIGNED_OUT) return null;
    if (marker?.startsWith(SIGNED_OUT + ':')) return marker.slice(SIGNED_OUT.length + 1);
    return this.failedSignInAccount() ?? marker;
  }

  private readCsrf(response: StaffSessionResponse): string {
    if (typeof response?.csrfToken !== 'string' || !response.csrfToken) {
      throw new Error('Staff session response is missing the CSRF token');
    }
    return response.csrfToken;
  }

  private clearSession(): void {
    this.csrfToken = null;
    this.accountRevision = null;
    this.session.set(null);
    this.idle.update();
    this.idleProblem.set(null);
    this.retryMutation.set(false);
  }

  private get expectedAccount(): string | null {
    if (this.expectedTabAccount !== undefined) return this.expectedTabAccount;
    try {
      return this.document.defaultView?.sessionStorage.getItem(EXPECTED_ACCOUNT) ?? null;
    } catch {
      return null;
    }
  }

  private rememberAccount(account: string | null): void {
    this.expectedTabAccount = account;
    try {
      const storage = this.document.defaultView?.sessionStorage;
      if (account) storage?.setItem(EXPECTED_ACCOUNT, account);
      else storage?.removeItem(EXPECTED_ACCOUNT);
    } catch {
      // The server still checks the account expected by each private request.
    }
  }
}
