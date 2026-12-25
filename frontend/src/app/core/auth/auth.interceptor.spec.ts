import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { API_BASE_URL } from '../config/api.config';

import { AuthApiService } from './auth-api.service';
import { ACCOUNT_DELETION_FORBIDDEN_REASON } from './auth-redirect-reason';
import { authInterceptor } from './auth.interceptor';
import { AuthSessionService } from './auth-session.service';

describe('authInterceptor', () => {
  const adminUser = { accountId: 'admin', username: 'admin', role: 'ADMIN' as const };
  const adminCredentials = { username: 'admin', password: 'secret' };

  let authSessionService: AuthSessionService;
  let httpClient: HttpClient;
  let httpTestingController: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    authSessionService = TestBed.inject(AuthSessionService);
    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpTestingController.verify();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('adds the stored authorization header to API requests', () => {
    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/owners`).subscribe();

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);

    expect(request.request.headers.get('Authorization')).toBe(`Basic ${btoa('admin:secret')}`);

    request.flush([]);
  });

  it('does not override an existing authorization header', () => {
    authSessionService.login(adminUser, adminCredentials);

    httpClient
      .get(`${API_BASE_URL}/owners`, {
        headers: {
          Authorization: 'Basic custom-header',
        },
      })
      .subscribe();

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);

    expect(request.request.headers.get('Authorization')).toBe('Basic custom-header');

    request.flush([]);
  });

  it('does not add the stored authorization header to login requests', () => {
    authSessionService.login(adminUser, adminCredentials);

    httpClient.post(`${API_BASE_URL}/auth/login`, null).subscribe();

    const request = httpTestingController.expectOne(`${API_BASE_URL}/auth/login`);

    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush(adminUser);
  });

  it.each([
    ['GET', '/demo/status'],
    ['POST', '/demo/reset'],
  ])('leaves the session alone when a public demo %s %s request fails', (method, path) => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    authSessionService.login(adminUser, adminCredentials);

    httpClient
      .request(method, API_BASE_URL + path, { headers: { Authorization: 'Demo' } })
      .subscribe({ error: () => undefined });

    const request = httpTestingController.expectOne(API_BASE_URL + path);
    expect(request.request.headers.get('Authorization')).toBe('Demo');
    expect(request.request.headers.has('X-CatWorld-Demo-Generation')).toBe(false);
    request.flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(authSessionService.getRole()).toBe('ADMIN');
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('logs out and redirects to login when a protected API request returns unauthorized', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const returnUrl = router.url;

    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/owners`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);

    request.flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(authSessionService.authenticated()).toBeNull();
    expect(authSessionService.getRole()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl,
      },
    });
  });

  it('does not add the stored authorization header to non-API requests', () => {
    authSessionService.login(adminUser, adminCredentials);

    httpClient.get('https://example.com/status').subscribe();

    const request = httpTestingController.expectOne('https://example.com/status');

    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush({});
  });

  it('sends the demo marker and generation when editing data and prompts on a reset', () => {
    const confirmReload = vi.spyOn(window, 'confirm').mockReturnValue(false);
    authSessionService.loginDemo(
      { accountId: 'demo', username: 'demo', role: 'ADMIN' },
      'generation-1',
    );

    httpClient.post(`${API_BASE_URL}/owners`, {}).subscribe({ error: () => undefined });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);
    expect(request.request.headers.get('Authorization')).toBe('Demo');
    expect(request.request.headers.get('X-CatWorld-Demo-Generation')).toBe('generation-1');

    request.flush({ error: 'DEMO_RELOAD_REQUIRED' }, { status: 409, statusText: 'Conflict' });
    expect(confirmReload).toHaveBeenCalledOnce();
  });

  it('keeps UTF-8 Basic credentials and generation on credentialed demo mutations', () => {
    const credentials = { username: 'visitante', password: 'gatito-ñ-猫' };
    const authorization = 'Basic dmlzaXRhbnRlOmdhdGl0by3DsS3njKs=';
    TestBed.inject(AuthApiService)
      .loginDemo(credentials)
      .subscribe(({ user, generation }) => authSessionService.login(user, credentials, generation));

    const login = httpTestingController.expectOne(`${API_BASE_URL}/auth/login`);
    expect(login.request.headers.get('Authorization')).toBe(authorization);
    login.flush(
      { accountId: 'visitante', username: 'visitante', role: 'STAFF' },
      { headers: { 'X-CatWorld-Demo-Generation': 'generation-2' } },
    );

    httpClient.post(`${API_BASE_URL}/owners`, {}).subscribe();

    const mutation = httpTestingController.expectOne(`${API_BASE_URL}/owners`);
    expect(mutation.request.headers.get('Authorization')).toBe(authorization);
    expect(mutation.request.headers.get('X-CatWorld-Demo-Generation')).toBe('generation-2');
    mutation.flush({});
  });

  it('logs out and redirects to login with the current route when a protected API request returns unauthorized', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    vi.spyOn(router, 'url', 'get').mockReturnValue('/owners');

    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/owners`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);

    request.flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(authSessionService.authenticated()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: '/owners',
      },
    });
  });

  it('does not log out or redirect on non-unauthorized API errors', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/owners`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);

    request.flush({ error: 'Server error' }, { status: 500, statusText: 'Server Error' });

    expect(authSessionService.getUsername()).toBe('admin');
    expect(authSessionService.getRole()).toBe('ADMIN');
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('clears a stale ADMIN session when an account-management request returns forbidden', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    authSessionService.login(adminUser, adminCredentials);

    httpClient.patch(`${API_BASE_URL}/users/user-1/role`, { role: 'STAFF' }).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/users/user-1/role`);
    request.flush({ error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

    expect(authSessionService.authenticated()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: router.url,
      },
    });
  });

  it('redirects a forbidden account deletion with a fixed explanatory reason', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    authSessionService.login(adminUser, adminCredentials);

    httpClient.delete(`${API_BASE_URL}/users/user-1`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/users/user-1`);
    request.flush({ error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

    expect(authSessionService.authenticated()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: router.url,
        reason: ACCOUNT_DELETION_FORBIDDEN_REASON,
      },
    });
  });

  it('clears a stale ADMIN session when loading accounts returns forbidden', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/users`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/users`);
    request.flush({ error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

    expect(authSessionService.authenticated()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: router.url,
      },
    });
  });

  it('does not clear the session for forbidden responses outside account management', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    authSessionService.login(adminUser, adminCredentials);

    httpClient.get(`${API_BASE_URL}/owners`).subscribe({
      error: () => undefined,
    });

    const request = httpTestingController.expectOne(`${API_BASE_URL}/owners`);
    request.flush({ error: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });

    expect(authSessionService.getRole()).toBe('ADMIN');
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});
