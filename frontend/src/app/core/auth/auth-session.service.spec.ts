import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { RuntimeConfigService } from '../config/runtime-config.service';
import { STAFF_SESSION_URL } from './auth-api.service';
import { AuthSessionService } from './auth-session.service';
import { StaffPasswordPaused } from './staff-password-pause';

describe('Staff sessions', () => {
  const accountKey = 'catworld.auth.expected-account';
  const admin = { accountId: 'admin-id', username: 'admin', role: 'ADMIN' } as const;
  const staff = { accountId: 'staff-id', username: 'staff', role: 'STAFF' } as const;
  let auth: AuthSessionService;
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.removeItem(accountKey);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthSessionService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    sessionStorage.removeItem(accountKey);
    localStorage.removeItem('catworld.auth.last-sign-out');
  });

  it('signs out only the session that received confirmation of a password change', async () => {
    auth.login(admin, 'active');
    const request = {
      currentPassword: 'fixture-password',
      password: 'a different password',
      confirmation: 'a different password',
    };
    const failed = auth.changePassword(request).catch((error: unknown) => error);
    backend
      .expectOne({ method: 'POST', url: `${STAFF_SESSION_URL}/password` })
      .flush(
        { currentPassword: 'CURRENT_PASSWORD_INCORRECT' },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(await failed).toMatchObject({ status: 400 });
    expect(auth.authenticated()?.accountId).toBe(admin.accountId);
    expect(auth.passwordChangeNotice()).toBeNull();

    const stale = auth.changePassword(request);
    auth.login(staff, 'other');
    backend.expectOne({ method: 'POST', url: `${STAFF_SESSION_URL}/password` }).flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    await stale;
    expect(auth.authenticated()?.accountId).toBe(staff.accountId);

    const lost = firstValueFrom(auth.sessionLost);
    const confirmed = auth.changePassword(request);
    backend.expectOne({ method: 'POST', url: `${STAFF_SESSION_URL}/password` }).flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    await confirmed;
    await lost;
    expect(auth.authenticated()).toBeNull();
    expect(auth.passwordChangeNotice()).toBe('confirmed');
    auth.login(staff, 'fresh');
    expect(auth.passwordChangeNotice()).toBeNull();
  });

  it('retains an uncertain result across sign-in after the server confirms the old session ended', async () => {
    auth.login(admin, 'active');
    const lost = firstValueFrom(auth.sessionLost);
    const change = auth
      .changePassword({
        currentPassword: 'fixture-password',
        password: 'a different password',
        confirmation: 'a different password',
      })
      .catch((error: unknown) => error);
    const write = backend.expectOne({ method: 'POST', url: `${STAFF_SESSION_URL}/password` });
    expect(write.request.headers.get('X-CatWorld-Account')).toBe(admin.accountId);
    expect(write.request.headers.get('X-CSRF-TOKEN')).toBe('active');
    write.error(new ProgressEvent('network error'));
    expect(await change).toMatchObject({ status: 0 });
    const firstCheck = auth.revalidate();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'active',
    });
    await firstCheck;
    expect(auth.authenticated()?.accountId).toBe(admin.accountId);
    expect(auth.passwordChangeNotice()).toBeNull();

    const laterCheck = auth.revalidate();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: null,
      csrfToken: 'guest',
      accessRevoked: true,
    });
    await laterCheck;
    await lost;
    expect(auth.authenticated()).toBeNull();
    expect(auth.passwordChangeNotice()).toBe('unconfirmed');
  });

  it('uses the staff credential response to pause the attempted username only', async () => {
    vi.useFakeTimers();
    try {
      const result = firstValueFrom(
        auth.signIn({ username: 'Admin', password: 'fixture-password', rememberMe: false }),
      ).catch((error: unknown) => error);
      backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
        user: null,
        csrfToken: 'guest',
      });
      await vi.advanceTimersByTimeAsync(0);
      backend
        .expectOne({ method: 'POST', url: STAFF_SESSION_URL })
        .flush(
          {},
          { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '300' } },
        );
      expect(await result).toBeInstanceOf(StaffPasswordPaused);
      expect(auth.passwordRetrySeconds('  admin ')).toBe(300);
      expect(auth.passwordRetrySeconds('staff')).toBe(0);
      vi.setSystemTime(Date.now() + 300_000);
      expect(auth.passwordRetrySeconds('Admin')).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('idle work in the open tab', () => {
    const hour = 3_600_000;
    const ordinary = {
      user: admin,
      csrfToken: 'original',
      idleRemainingMillis: hour,
      idleTimeoutMillis: hour,
    };

    beforeEach(() => {
      vi.useFakeTimers();
      auth.login(admin, ordinary.csrfToken, ordinary);
    });
    afterEach(() => vi.useRealTimers());

    it('warns five minutes before expiry, reconciles passive checks and renews only on action', async () => {
      const session = auth.authenticated();
      await vi.advanceTimersByTimeAsync(55 * 60_000);
      const passive = auth.revalidate();
      backend
        .expectOne({ method: 'GET', url: STAFF_SESSION_URL })
        .flush({ ...ordinary, idleRemainingMillis: 300_000 });
      await passive;
      expect(auth.idle.state()).toBe('warning');
      await vi.advanceTimersByTimeAsync(30_000);
      expect(auth.idle.remainingSeconds()).toBe(270);

      const renewal = auth.continueWorking();
      const request = backend.expectOne({ method: 'PUT', url: STAFF_SESSION_URL });
      expect(request.request.headers.get('X-CatWorld-Account')).toBe(admin.accountId);
      expect(request.request.headers.get('X-CSRF-TOKEN')).toBe(ordinary.csrfToken);
      request.flush({ ...ordinary, csrfToken: 'renewed' });
      await renewal;
      await vi.advanceTimersByTimeAsync(300_000);
      expect(auth.idle.state()).toBe('active');
      expect(auth.authenticated()).toBe(session);
      expect(auth.getCsrfToken()).toBe('renewed');
    });

    it('locks locally through an outage and resumes the same draft only on a verified login', async () => {
      const session = auth.authenticated();
      const resumed = vi.fn(() => auth.getCsrfToken());
      auth.sessionResumed.subscribe(resumed);
      vi.setSystemTime(Date.now() + hour);
      const returning = auth.checkOnReturn();
      expect(auth.idle.locked()).toBe(true);
      backend.expectOne(STAFF_SESSION_URL).error(new ProgressEvent('network-error'));
      expect(await returning).toBe(false);
      expect(auth.idle.state()).toBe('locked');
      expect(resumed).not.toHaveBeenCalled();
      const unlock = auth.unlock('new attempt');
      backend
        .expectOne({ method: 'GET', url: STAFF_SESSION_URL })
        .flush({ user: null, csrfToken: 'fresh' });
      await vi.advanceTimersByTimeAsync(0);
      const request = backend.expectOne({ method: 'POST', url: STAFF_SESSION_URL });
      expect(request.request.body).toEqual({
        username: admin.username,
        password: 'new attempt',
        rememberMe: false,
      });
      expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('fresh');
      request.flush({ ...ordinary, csrfToken: 'after-lock' });
      await unlock;
      expect(auth.authenticated()).toBe(session);
      expect(auth.idle.state()).toBe('active');
      expect(auth.getCsrfToken()).toBe('after-lock');
      expect(resumed).toHaveBeenCalledTimes(1);
      expect(resumed).toHaveReturnedWith('after-lock');
    });

    it('keeps the existing locked session while the server asks it to wait before signing in again', async () => {
      const session = auth.authenticated();
      const resumed = vi.fn();
      auth.sessionResumed.subscribe(resumed);
      vi.setSystemTime(Date.now() + hour);
      const unlock = auth.unlock('fixture-password');
      backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
        user: null,
        csrfToken: 'guest',
      });
      await vi.advanceTimersByTimeAsync(0);
      backend
        .expectOne({ method: 'POST', url: STAFF_SESSION_URL })
        .flush(
          {},
          { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '121' } },
        );
      await unlock;
      expect(auth.idle.state()).toBe('locked');
      expect(auth.idleProblem()).toBeNull();
      expect(auth.unlockRetrySeconds()).toBe(121);
      expect(auth.authenticated()).toBe(session);
      expect(resumed).not.toHaveBeenCalled();

      await auth.unlock('blocked');
      backend.expectNone(STAFF_SESSION_URL);
      await vi.advanceTimersByTimeAsync(121_000);
      expect(auth.unlockRetrySeconds()).toBe(0);
      expect(auth.idle.state()).toBe('locked');
      backend.expectNone(STAFF_SESSION_URL);
    });

    it.each([
      { ...admin, accountId: 'replacement' },
      { ...admin, role: 'STAFF' },
    ])('drops the work on a changed server identity or role (%o)', async (user) => {
      const resumed = vi.fn();
      auth.sessionResumed.subscribe(resumed);
      vi.setSystemTime(Date.now() + hour);
      const lost = firstValueFrom(auth.sessionLost);
      const returning = auth.checkOnReturn();
      backend.expectOne(STAFF_SESSION_URL).flush({ ...ordinary, user });
      await returning;
      await lost;
      expect(resumed).not.toHaveBeenCalled();
      expect(auth.authenticated()).toBeNull();
      expect(auth.needsSignIn()).toBe(true);
      expect(auth.getCsrfToken()).toBeNull();
    });

    it('does not resume work after an explicit sign-out missed while the tab was suspended', async () => {
      vi.setSystemTime(Date.now() + hour);
      localStorage.setItem('catworld.auth.last-sign-out', String(Date.now()));
      const returning = auth.checkOnReturn();
      backend.expectOne(STAFF_SESSION_URL).flush(ordinary);
      await returning;
      expect(auth.authenticated()).toBeNull();
      expect(auth.existingSession()).toBe(true);
    });

    it.each([
      { user: null, csrfToken: 'guest', accessRevoked: true },
      { ...ordinary, accountRevision: 'new-access' },
    ])(
      'discards the editor when access was withdrawn even if the same account has returned (%o)',
      async (response) => {
        auth.login(admin, ordinary.csrfToken, { ...ordinary, accountRevision: 'original-access' });
        vi.setSystemTime(Date.now() + hour);
        const returning = auth.checkOnReturn();
        backend.expectOne(STAFF_SESSION_URL).flush(response);
        await returning;
        expect(auth.authenticated()).toBeNull();
        expect(auth.needsSignIn()).toBe(true);
        expect(auth.existingSession()).toBe(!!response.user);
        backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });
      },
    );

    it('keeps a second tab in step with activity elsewhere without counting status checks as activity', async () => {
      await vi.advanceTimersByTimeAsync(55 * 60_000);
      const sync = auth.revalidate();
      backend.expectOne(STAFF_SESSION_URL).flush({ ...ordinary, idleRemainingMillis: 15 * 60_000 });
      await sync;
      await vi.advanceTimersByTimeAsync(6 * 60_000);
      expect(auth.idle.state()).toBe('active');
      auth.recordActivity();
      auth.recordActivity();
      backend.expectOne({ method: 'PUT', url: STAFF_SESSION_URL }).flush(ordinary);
      await vi.advanceTimersByTimeAsync(1);
      auth.recordActivity();
      backend.expectNone(STAFF_SESSION_URL);
    });
  });

  it('restores the server account and its role after a reload', async () => {
    sessionStorage.setItem(accountKey, admin.accountId);
    const restoring = auth.ensureRestored();
    expect(auth.ensureRestored()).toBe(restoring);
    expect(auth.restoreState()).toBe('checking');
    expect(auth.authenticated()).toBeNull();

    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'new-token',
    });
    await restoring;

    expect(auth.authenticated()).toEqual(admin);
    expect(auth.hasRole('ADMIN')).toBe(true);
    expect(auth.getCsrfToken()).toBe('new-token');
    expect(sessionStorage.getItem(accountKey)).toBe(admin.accountId);
  });

  it('requires explicit sign-in if another account has replaced the tab session', async () => {
    sessionStorage.setItem(accountKey, admin.accountId);
    const restoring = auth.ensureRestored();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: staff, csrfToken: 'staff-token' });
    await restoring;

    expect(auth.authenticated()).toBeNull();
    expect(auth.getCsrfToken()).toBeNull();
    expect(auth.needsSignIn()).toBe(true);
    expect(auth.accountChanged()).toBe(true);
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });

    const accepting = auth.acceptChangedAccount();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: staff,
      csrfToken: 'staff-token',
    });
    await accepting;

    expect(auth.authenticated()).toEqual(staff);
    expect(auth.needsSignIn()).toBe(false);
    expect(sessionStorage.getItem(accountKey)).toBe(staff.accountId);
  });

  it('leaves the startup identity unknown on network failure and supports retry', async () => {
    const restoring = auth.ensureRestored();
    backend.expectOne(STAFF_SESSION_URL).error(new ProgressEvent('network-error'));
    await restoring;
    expect(auth.authenticated()).toBeNull();
    expect(auth.restoreState()).toBe('unavailable');

    await auth.ensureRestored();
    backend.expectNone(STAFF_SESSION_URL);
    const retry = auth.retryRestore();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: null, csrfToken: 'anonymous-token' });
    await retry;
    expect(auth.restoreState()).toBe('ready');
    expect(auth.authenticated()).toBeNull();
    expect(auth.needsSignIn()).toBe(false);
  });

  it('submits the remember choice once and moves a concurrent login to account recovery', async () => {
    sessionStorage.setItem(accountKey, admin.accountId);
    const credentials = { username: 'admin', password: 'some-password', rememberMe: true };
    const signingIn = firstValueFrom(auth.signIn(credentials));
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: null,
      csrfToken: 'anonymous-token',
    });
    const create = await vi.waitFor(() =>
      backend.expectOne({ method: 'POST', url: STAFF_SESSION_URL }),
    );
    expect(create.request.body).toEqual(credentials);
    create.flush({ error: 'SESSION_ALREADY_ACTIVE' }, { status: 409, statusText: 'Conflict' });
    const verifyActive = await vi.waitFor(() =>
      backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }),
    );
    verifyActive.flush({ user: staff, csrfToken: 'staff-token' });

    await expect(signingIn).rejects.toMatchObject({ status: 409 });
    expect(auth.accountChanged()).toBe(true);
    expect(auth.authenticated()).toBeNull();
    backend.expectNone({ method: 'POST', url: STAFF_SESSION_URL });
  });

  it('distinguishes the same browser account from a verified change before continuing', async () => {
    sessionStorage.setItem(accountKey, admin.accountId);
    const signIn = firstValueFrom(
      auth.signIn({ username: 'admin', password: 'some-password', rememberMe: false }),
    );
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'active-token',
    });
    await expect(signIn).rejects.toMatchObject({ status: 409 });

    expect(auth.authenticated()).toBeNull();
    expect(auth.accountChanged()).toBe(false);
    expect(auth.existingSession()).toBe(true);
    backend.expectNone({ method: 'POST', url: STAFF_SESSION_URL });

    const continuing = auth.acceptExistingSession();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: staff,
      csrfToken: 'staff-token',
    });
    await continuing;

    expect(auth.authenticated()).toBeNull();
    expect(auth.existingSession()).toBe(false);
    expect(auth.accountChanged()).toBe(true);
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });
  });

  it('keeps demo restoration and logout local', async () => {
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    await auth.ensureRestored();
    auth.loginDemo(admin, 'demo-generation');
    expect(auth.authenticated()?.demoGeneration).toBe('demo-generation');
    expect(sessionStorage.getItem(accountKey)).toBeNull();
    expect(await auth.endSession()).toBe(true);
    expect(auth.authenticated()).toBeNull();
    backend.expectNone(STAFF_SESSION_URL);
  });

  it.each([204, 401])(
    'clears the tab after logout receives %s for the expected account',
    async (status) => {
      auth.login(admin, 'old-token');
      const logout = auth.endSession();
      backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
        user: admin,
        csrfToken: 'renewed-token',
      });
      const request = await vi.waitFor(() =>
        backend.expectOne({ method: 'DELETE', url: STAFF_SESSION_URL }),
      );
      expect(request.request.headers.get('X-CatWorld-Account')).toBe(admin.accountId);
      expect(request.request.headers.get('X-CSRF-TOKEN')).toBe('renewed-token');
      request.flush(null, { status, statusText: status === 204 ? 'No Content' : 'Unauthorized' });
      if (status === 401) {
        const check = await vi.waitFor(() =>
          backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }),
        );
        check.flush({ user: null, csrfToken: 'anonymous-token' });
      }

      expect(await logout).toBe(true);
      expect(auth.authenticated()).toBeNull();
      expect(auth.getCsrfToken()).toBeNull();
      expect(auth.needsSignIn()).toBe(false);
    },
  );

  it('keeps the replacement account intact and asks to update if logout starts in a stale tab', async () => {
    auth.login(admin, 'expired-token');
    const logout = auth.endSession();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: staff,
      csrfToken: 'staff-token',
    });

    expect(await logout).toBe(true);
    expect(auth.authenticated()).toBeNull();
    expect(auth.accountChanged()).toBe(true);
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });
  });

  it('checks a lost logout response and waits for an explicit retry if the session remains', async () => {
    auth.login(admin, 'initial-token');
    const logout = auth.endSession();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'initial-token',
    });
    const firstDeletion = await vi.waitFor(() =>
      backend.expectOne({ method: 'DELETE', url: STAFF_SESSION_URL }),
    );
    firstDeletion.error(new ProgressEvent('offline'));
    const confirmation = await vi.waitFor(() =>
      backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }),
    );
    confirmation.flush({
      user: admin,
      csrfToken: 'updated-token',
    });
    expect(await logout).toBe(false);
    expect(auth.authenticated()).toEqual(admin);
    expect(auth.getCsrfToken()).toBe('updated-token');
    expect(auth.logoutState()).toBe('failed');
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });

    const retry = auth.endSession();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'updated-token',
    });
    const deletion = await vi.waitFor(() =>
      backend.expectOne({ method: 'DELETE', url: STAFF_SESSION_URL }),
    );
    expect(deletion.request.headers.get('X-CSRF-TOKEN')).toBe('updated-token');
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    expect(await retry).toBe(true);
  });

  it.each(['received', 'lost'])(
    'keeps another tab’s sign-in behind logout until its reply is %s and resolved',
    async (delivery) => {
      const property = Object.getOwnPropertyDescriptor(window.navigator, 'locks');
      let held = Promise.resolve();
      const request = vi.fn((_name: string, operation: () => Promise<unknown>) => {
        const result = held.then(operation);
        held = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      });
      Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });

      try {
        const otherTab = TestBed.runInInjectionContext(() => new AuthSessionService());
        auth.login(admin, 'active-token');
        const logout = auth.endSession();
        const get = () =>
          vi.waitFor(() => backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }));
        (await get()).flush({ user: admin, csrfToken: 'active-token' });
        const deletion = await vi.waitFor(() =>
          backend.expectOne({ method: 'DELETE', url: STAFF_SESSION_URL }),
        );
        const signingIn = firstValueFrom(
          otherTab.signIn({ username: 'staff', password: 'some-password', rememberMe: false }),
        );
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls.map(([lock]) => lock)).toEqual([
          'catworld.staff-session',
          'catworld.staff-session',
        ]);
        backend.expectNone(STAFF_SESSION_URL);

        if (delivery === 'lost') {
          deletion.error(new ProgressEvent('offline'));
          const confirmation = await get();
          backend.expectNone(STAFF_SESSION_URL);
          confirmation.flush({ user: null, csrfToken: 'anonymous-token' });
        } else {
          deletion.flush(null, { status: 204, statusText: 'No Content' });
        }

        expect(await logout).toBe(true);
        (await get()).flush({ user: null, csrfToken: 'anonymous-token' });
        const login = await vi.waitFor(() =>
          backend.expectOne({ method: 'POST', url: STAFF_SESSION_URL }),
        );
        login.flush({ user: staff, csrfToken: 'staff-token' });
        expect(await signingIn).toEqual(staff);
      } finally {
        if (property) Object.defineProperty(window.navigator, 'locks', property);
        else Reflect.deleteProperty(window.navigator, 'locks');
      }
    },
  );

  it('keeps a failed new sign-in blocked across reload and detects a replacement safely', async () => {
    auth.login(admin, 'new-token');
    const cancelling = auth.cancelSignIn(auth.authenticated()!);
    expect(auth.authenticated()).toBeNull();
    expect(auth.getCsrfToken()).toBeNull();
    backend.expectOne(STAFF_SESSION_URL).error(new ProgressEvent('offline'));
    expect(await cancelling).toBe(false);
    expect(auth.logoutState()).toBe('failed');

    const reloaded = TestBed.runInInjectionContext(() => new AuthSessionService());
    const restoring = reloaded.ensureRestored();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: admin, csrfToken: 'active-token' });
    await restoring;
    expect(reloaded.authenticated()).toBeNull();
    expect(reloaded.logoutState()).toBe('failed');
    expect(reloaded.accountChanged()).toBe(false);

    const retry = reloaded.endSession();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: staff, csrfToken: 'staff-token' });
    expect(await retry).toBe(true);
    expect(reloaded.authenticated()).toBeNull();
    expect(reloaded.accountChanged()).toBe(true);
    expect(reloaded.logoutState()).toBe('idle');
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });
  });

  it.each([
    ['focus', staff],
    ['reload', staff],
    ['focus', admin],
  ] as const)(
    'detects the current browser session on %s after explicitly signing out',
    async (action, current) => {
      auth.login(admin, 'active-token');
      const logout = auth.endSession();
      backend.expectOne(STAFF_SESSION_URL).flush({ user: admin, csrfToken: 'active-token' });
      const deletion = await vi.waitFor(() =>
        backend.expectOne({ method: 'DELETE', url: STAFF_SESSION_URL }),
      );
      deletion.flush(null, { status: 204, statusText: 'No Content' });
      expect(await logout).toBe(true);

      const tab =
        action === 'focus' ? auth : TestBed.runInInjectionContext(() => new AuthSessionService());
      const returning = action === 'focus' ? tab.checkOnReturn() : tab.ensureRestored();
      backend.expectOne(STAFF_SESSION_URL).flush({ user: current, csrfToken: 'current-token' });
      await returning;

      expect(tab.authenticated()).toBeNull();
      expect(tab.accountChanged()).toBe(current !== admin);
      expect(tab.existingSession()).toBe(current === admin);
    },
  );

  it('does not adopt a different account during revalidation', async () => {
    auth.login(admin, 'admin-token');
    const lost = firstValueFrom(auth.sessionLost);
    const revalidation = auth.revalidate();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: staff, csrfToken: 'staff-token' });
    await revalidation;
    await lost;

    expect(auth.authenticated()).toBeNull();
    expect(auth.needsSignIn()).toBe(true);
    expect(sessionStorage.getItem(accountKey)).toBe(admin.accountId);
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });
  });

  it('detects an account that signs in after this tab already returned to login', async () => {
    auth.login(admin, 'expired-token');
    const expiring = auth.revalidate();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: null, csrfToken: 'anonymous-token' });
    await expiring;
    expect(auth.needsSignIn()).toBe(true);
    expect(auth.accountChanged()).toBe(false);

    const returning = auth.checkOnReturn();
    backend.expectOne(STAFF_SESSION_URL).flush({ user: staff, csrfToken: 'staff-token' });
    await returning;

    expect(auth.accountChanged()).toBe(true);
    expect(auth.authenticated()).toBeNull();
  });
});
