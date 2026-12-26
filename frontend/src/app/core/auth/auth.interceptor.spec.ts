import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { effect } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';

import { API_BASE_URL } from '../config/api.config';
import { AuthApiService, STAFF_SESSION_URL } from './auth-api.service';
import { ACCOUNT_DELETION_FORBIDDEN_REASON } from './auth-redirect-reason';
import { AuthSessionService } from './auth-session.service';
import { authInterceptor } from './auth.interceptor';
import { CSRF_HEADER, DEMO_GENERATION_HEADER, STAFF_ACCOUNT_HEADER } from './auth.model';
import { BACKGROUND_HEADER, backgroundReadContext } from './background-read';

describe('authInterceptor', () => {
  const admin = { accountId: 'admin-id', username: 'admin', role: 'ADMIN' } as const;
  const staff = { accountId: 'staff-id', username: 'staff', role: 'STAFF' } as const;
  const owners = API_BASE_URL + '/owners';
  let auth: AuthSessionService;
  let http: HttpClient;
  let backend: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthSessionService);
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    backend.verify();
    sessionStorage.removeItem('catworld.auth.expected-account');
    vi.restoreAllMocks();
  });

  it.each(['GET', 'POST', 'PATCH', 'DELETE'])(
    'marks the expected account on %s and protects writes with CSRF',
    (method) => {
      auth.login(admin, 'staff-token');
      http.request(method, owners).subscribe();
      const request = backend.expectOne(owners);
      expect(request.request.headers.get(STAFF_ACCOUNT_HEADER)).toBe(admin.accountId);
      expect(request.request.headers.get(CSRF_HEADER)).toBe(
        method === 'GET' ? null : 'staff-token',
      );
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush([]);
    },
  );

  it('does not reload an open record when the session warning appears', () => {
    auth.login(admin, 'active');
    TestBed.runInInjectionContext(() => effect(() => http.get(owners).subscribe()));
    TestBed.tick();
    backend.expectOne(owners).flush([]);

    auth.idle.update({ user: admin, csrfToken: 'active', idleRemainingMillis: 120_000 });
    TestBed.tick();
    expect(auth.idle.state()).toBe('warning');
    backend.expectNone(owners);
  });

  it('prevents a private write when a suspended tab missed its idle deadline', async () => {
    auth.login(admin, 'expired', { user: admin, csrfToken: 'expired', idleRemainingMillis: 0 });
    await expect(firstValueFrom(http.post(owners, {}))).rejects.toMatchObject({ status: 401 });
    backend.expectNone(owners);
    expect(auth.idle.state()).toBe('locked');
  });

  it('does not send an implicit private request with a browser cookie before identity is known', async () => {
    await expect(firstValueFrom(http.post(owners, {}))).rejects.toMatchObject({ status: 401 });
    backend.expectNone(owners);
  });

  it.each([
    ['POST', 'https://external.example/api/owners'],
    ['POST', '//external.example/api/owners'],
    ['POST', API_BASE_URL + '/auth/login'],
    ['GET', STAFF_SESSION_URL],
    ['GET', API_BASE_URL + '/demo/status'],
    ['POST', API_BASE_URL + '/demo/reset'],
  ])('does not add private headers to %s %s', (method, url) => {
    auth.login(admin, 'staff-token');
    http.request(method, url).subscribe({ error: () => undefined });
    const request = backend.expectOne(url);
    expect(request.request.headers.has(STAFF_ACCOUNT_HEADER)).toBe(false);
    expect(request.request.headers.has(CSRF_HEADER)).toBe(false);
    expect(request.request.headers.has(DEMO_GENERATION_HEADER)).toBe(false);
    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(auth.authenticated()).toEqual(admin);
  });

  it('loses the tab session when a private 401 confirms expired authentication', async () => {
    auth.login(admin, 'staff-token');
    const onLost = vi.fn();
    auth.sessionLost.subscribe(onLost);
    const failed = firstValueFrom(http.post(owners, {}));

    backend.expectOne(owners).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: null,
      csrfToken: 'anonymous-token',
    });
    await expect(failed).rejects.toMatchObject({ status: 401 });

    expect(auth.authenticated()).toBeNull();
    expect(onLost).toHaveBeenCalledOnce();
    backend.expectNone(STAFF_SESSION_URL);
    backend.expectNone(owners);
  });

  it('keeps the existing form identity when private 401 renews the same account', async () => {
    auth.login(admin, 'expired-token');
    const formSession = auth.authenticated();
    const failed = firstValueFrom(http.post(owners, {}));
    backend.expectOne(owners).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'renewed-token',
    });

    await expect(failed).rejects.toMatchObject({ status: 401 });
    expect(auth.authenticated()).toBe(formSession);
    expect(auth.getCsrfToken()).toBe('renewed-token');
    expect(auth.retryMutation()).toBe(true);
    backend.expectNone(owners);
  });

  it('marks a scheduled read as passive and does not restore for its 401', () => {
    auth.login(admin, 'staff-token');
    http
      .get(owners, { context: backgroundReadContext(true) })
      .subscribe({ error: () => undefined });
    const request = backend.expectOne(owners);
    expect(request.request.headers.get(BACKGROUND_HEADER)).toBe('true');
    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(auth.authenticated()).toEqual(admin);
    backend.expectNone(STAFF_SESSION_URL);
  });

  it('preserves the staff session on a role denial', () => {
    auth.login(staff, 'staff-token');
    const url = API_BASE_URL + '/users';
    http.get(url).subscribe({ error: () => undefined });
    backend.expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });

    expect(auth.authenticated()).toEqual(staff);
    backend.expectNone(STAFF_SESSION_URL);
  });

  it('refreshes CSRF for the same account and leaves a rejected write for explicit retry', async () => {
    auth.login(admin, 'old-token');
    const failed = firstValueFrom(http.post(owners, {}));
    backend.expectOne(owners).flush(
      { error: 'CSRF_INVALID' },
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    const refreshing = auth.revalidate();
    backend.expectOne({ method: 'GET', url: STAFF_SESSION_URL }).flush({
      user: admin,
      csrfToken: 'fresh-token',
    });
    await refreshing;
    await expect(failed).rejects.toMatchObject({ status: 403 });

    backend.expectNone(owners);
    http.post(owners, {}).subscribe();
    const resubmission = backend.expectOne(owners);
    expect(resubmission.request.headers.get(CSRF_HEADER)).toBe('fresh-token');
    resubmission.flush({});
  });

  it.each([200, 401])('does not consume status %s from an earlier account', (status) => {
    auth.login(admin, 'admin-token');
    const response = vi.fn();
    const failure = vi.fn();
    http.get(owners).subscribe({ next: response, error: failure });
    const pending = backend.expectOne(owners);

    auth.login(staff, 'staff-token');
    pending.flush([], { status, statusText: status === 200 ? 'OK' : 'Unauthorized' });

    expect(auth.authenticated()).toEqual(staff);
    expect(response).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
  });

  it('sends the demo marker and generation and prompts on a shared demo reset', () => {
    const confirmReload = vi.spyOn(window, 'confirm').mockReturnValue(false);
    auth.loginDemo(admin, 'generation-1');
    http.post(owners, {}).subscribe({ error: () => undefined });

    const request = backend.expectOne(owners);
    expect(request.request.headers.get('Authorization')).toBe('Demo');
    expect(request.request.headers.get(DEMO_GENERATION_HEADER)).toBe('generation-1');
    expect(request.request.headers.has(CSRF_HEADER)).toBe(false);
    expect(request.request.headers.has(STAFF_ACCOUNT_HEADER)).toBe(false);

    request.flush({ error: 'DEMO_RELOAD_REQUIRED' }, { status: 409, statusText: 'Conflict' });
    expect(confirmReload).toHaveBeenCalledOnce();
  });

  it('keeps UTF-8 Basic credentials and generation on credentialed demo mutations', () => {
    const credentials = { username: 'visitante', password: 'gatito-ñ-猫' };
    const authorization = 'Basic dmlzaXRhbnRlOmdhdGl0by3DsS3njKs=';
    TestBed.inject(AuthApiService)
      .loginDemo(credentials)
      .subscribe(({ user, generation }) => auth.loginDemo(user, generation, credentials));

    const login = backend.expectOne(API_BASE_URL + '/auth/login');
    expect(login.request.headers.get('Authorization')).toBe(authorization);
    login.flush(staff, { headers: { [DEMO_GENERATION_HEADER]: 'generation-2' } });

    http.post(owners, {}).subscribe();
    const mutation = backend.expectOne(owners);
    expect(mutation.request.headers.get('Authorization')).toBe(authorization);
    expect(mutation.request.headers.get(DEMO_GENERATION_HEADER)).toBe('generation-2');
    mutation.flush({});
  });

  it('keeps the existing forbidden account deletion notice in the demo', () => {
    auth.loginDemo(admin, 'generation-1');
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const url = API_BASE_URL + '/users/user-1';
    http.delete(url).subscribe({ error: () => undefined });
    backend.expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });

    expect(auth.authenticated()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: router.url, reason: ACCOUNT_DELETION_FORBIDDEN_REASON },
    });
  });
});
