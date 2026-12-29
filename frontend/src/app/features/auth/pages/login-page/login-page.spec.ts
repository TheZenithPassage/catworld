import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, inject, signal, Type } from '@angular/core';
import { NgModel } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  NavigationCancel,
  NavigationCancellationCode,
  provideRouter,
  Router,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom, map, Observable, of, ReplaySubject, Subject, tap, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthApiService, STAFF_SESSION_URL } from '../../../../core/auth/auth-api.service';
import { ACCOUNT_DELETION_FORBIDDEN_REASON } from '../../../../core/auth/auth-redirect-reason';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { AuthUser, StaffLoginRequest } from '../../../../core/auth/auth.model';
import { DemoApiService, DemoStatus } from '../../../../core/auth/demo-api.service';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  let component: LoginPage;
  let fixture: ComponentFixture<LoginPage>;
  let redirectReason: string | null;

  const authApiService = {
    loginDemo: vi.fn(),
  };
  const signIn = vi.fn<(request: StaffLoginRequest) => Observable<AuthUser>>();

  const demoApiService = { getStatus: vi.fn(), requestReset: vi.fn() };
  const demoStatus: DemoStatus = {
    hasAdditionalAccounts: false,
    nextScheduledCheckAt: new Date(Date.now() + 60_000).toISOString(),
    resetState: 'CLEAN',
    resetAvailableAt: null,
  };

  const authSessionService = {
    authenticated: signal<AuthUser | null>(null),
    restoreState: signal<'unchecked' | 'checking' | 'ready' | 'unavailable'>('ready'),
    logoutState: signal('idle'),
    needsSignIn: signal(false),
    accountChanged: signal(false),
    existingSession: signal(false),
    passwordChangeNotice: signal(null),
    ensureRestored: vi.fn(),
    retryRestore: vi.fn(),
    acceptChangedAccount: vi.fn(),
    acceptExistingSession: vi.fn(),
    endSession: vi.fn(),
    keepSession: vi.fn(),
    signIn: (request: StaffLoginRequest) =>
      signIn(request).pipe(tap((user) => authSessionService.authenticated.set(user))),
    loginDemo: vi.fn(),
    logout: vi.fn(),
    cancelSignIn: vi.fn(),
    passwordRetrySeconds: () => 0,
  };

  const router = {
    url: '/login',
    navigateByUrl: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    authSessionService.authenticated.set(null);
    authSessionService.restoreState.set('ready');
    authSessionService.accountChanged.set(false);
    authSessionService.ensureRestored.mockResolvedValue(undefined);
    authSessionService.cancelSignIn.mockImplementation(async () =>
      authSessionService.authenticated.set(null),
    );
    demoApiService.getStatus.mockReturnValue(of(demoStatus));
    redirectReason = null;
    router.url = '/login';
    router.navigateByUrl.mockImplementation(async (url: string) => {
      router.url = url;
      return true;
    });

    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideNoopAnimations(),
        {
          provide: AuthApiService,
          useValue: authApiService,
        },
        {
          provide: AuthSessionService,
          useValue: authSessionService,
        },
        {
          provide: DemoApiService,
          useValue: demoApiService,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => {
                  if (key === 'returnUrl') {
                    return '/owners';
                  }

                  return key === 'reason' ? redirectReason : null;
                },
              },
            },
          },
        },
        {
          provide: Router,
          useValue: router,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginPage);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function submitRenderedForm(): Promise<void> {
    fixture.nativeElement
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function setInputValue(name: string, value: string): void {
    const inputDebugElement = fixture.debugElement.query(By.css(`input[name="${name}"]`));
    const input = inputDebugElement.nativeElement as HTMLInputElement;
    const ngModel = inputDebugElement.injector.get(NgModel);
    const formSignal = (component as unknown as Record<string, { set(value: string): void }>)[name];

    input.value = value;
    ngModel.control.setValue(value);
    ngModel.control.markAsTouched();
    ngModel.control.updateValueAndValidity();
    formSignal?.set(value);
    fixture.detectChanges();
  }

  function getMaterialErrorText(): string {
    return [...fixture.nativeElement.querySelectorAll('mat-error')]
      .map((error) => error.textContent?.trim())
      .join(' ');
  }

  it('renders Material login fields and submit action', () => {
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('mat-form-field')).toHaveLength(2);
    expect(compiled.querySelector('input[name="username"]')).not.toBeNull();
    expect(compiled.querySelector('input[name="password"]')).not.toBeNull();
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    expect(compiled.querySelector<HTMLInputElement>('input[name="rememberMe"]')?.checked).toBe(
      false,
    );
  });

  it('submits the personal-device option only when selected', () => {
    const user = { accountId: 'admin', username: 'admin', role: 'ADMIN' as const };
    signIn.mockReturnValue(of(user));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('input[name="rememberMe"]').click();
    component.username.set('admin');
    component.password.set('secret');
    component.submit();

    expect(signIn).toHaveBeenCalledWith({
      username: 'admin',
      password: 'secret',
      rememberMe: true,
    });
  });

  it('opens the same workspace from the demo button without credential fields', async () => {
    const user = { accountId: 'demo', username: 'demo', role: 'ADMIN' as const };
    authApiService.loginDemo.mockReturnValue(of({ user, generation: 'generation-1' }));
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('input')).toBeNull();
    const button = compiled.querySelector<HTMLButtonElement>('button[mat-flat-button]');
    expect(button?.textContent?.trim()).toBe(component.text().auth.demo.enter);

    button?.click();
    await fixture.whenStable();

    expect(authApiService.loginDemo).toHaveBeenCalledOnce();
    expect(signIn).not.toHaveBeenCalled();
    expect(authSessionService.loginDemo).toHaveBeenCalledWith(user, 'generation-1');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/owners', {
      replaceUrl: true,
      info: expect.any(Object),
    });
  });

  it('offers credential login alongside quick access when other demo accounts exist', async () => {
    const user = { accountId: 'visitor', username: 'visitor', role: 'STAFF' as const };
    demoApiService.getStatus.mockReturnValue(of({ ...demoStatus, hasAdditionalAccounts: true }));
    authApiService.loginDemo.mockReturnValue(of({ user, generation: 'generation-2' }));
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('button[mat-flat-button]')?.textContent?.trim()).toBe(
      component.text().auth.demo.enter,
    );
    expect(compiled.querySelector('h3')?.textContent?.trim()).toBe(
      component.text().auth.demo.signInWithAccount,
    );
    setInputValue('username', 'visitor');
    setInputValue('password', 'invented-password');
    await submitRenderedForm();

    const credentials = { username: 'visitor', password: 'invented-password' };
    expect(authApiService.loginDemo).toHaveBeenCalledWith(credentials);
    expect(authSessionService.loginDemo).toHaveBeenCalledWith(user, 'generation-2', credentials);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/owners', {
      replaceUrl: true,
      info: expect.any(Object),
    });
  });

  it.each([
    { resetState: 'COOLDOWN' as const, skew: -3_600_000, delay: 120_000 },
    { resetState: 'CLEAN' as const, skew: 7_200_000, delay: 3_600_000 },
  ])(
    'refreshes $resetState on the server schedule with device skew of $skew ms',
    ({ resetState, skew, delay }) => {
      vi.useFakeTimers();
      const serverTime = Date.parse('2026-11-25T22:00:00Z');
      vi.setSystemTime(serverTime + skew);
      demoApiService.getStatus
        .mockReturnValueOnce(
          of({
            ...demoStatus,
            resetState,
            nextScheduledCheckAt: '2026-11-25T23:00:00Z',
            resetAvailableAt: resetState === 'COOLDOWN' ? '2026-11-25T22:02:00Z' : null,
            refreshAfterMs: delay,
          }),
        )
        .mockReturnValueOnce(of({ ...demoStatus, resetState: 'AVAILABLE' }));
      TestBed.inject(RuntimeConfigService).demoMode.set(true);
      fixture.detectChanges();

      vi.advanceTimersByTime(delay - 1);
      expect(demoApiService.getStatus).toHaveBeenCalledOnce();
      expect(component.canRequestDemoReset()).toBe(false);
      vi.advanceTimersByTime(1);
      expect(demoApiService.getStatus).toHaveBeenCalledTimes(2);
      expect(component.canRequestDemoReset()).toBe(true);
    },
  );

  it('uses the refresh delay from a rejected reset without repeating the request', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T21:00:00Z'));
    const cooldown: DemoStatus = {
      ...demoStatus,
      resetState: 'COOLDOWN',
      nextScheduledCheckAt: '2026-11-25T23:00:00Z',
      resetAvailableAt: '2026-11-25T22:01:00Z',
      refreshAfterMs: 60_000,
    };
    demoApiService.getStatus.mockReturnValue(of({ ...demoStatus, resetState: 'AVAILABLE' }));
    demoApiService.requestReset.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 429, error: cooldown })),
    );
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.requestDemoReset();
    confirmation.mockRestore();
    expect(component.demoStatus()?.resetState).toBe('COOLDOWN');
    expect(component.canRequestDemoReset()).toBe(false);

    vi.advanceTimersByTime(59_999);
    expect(demoApiService.getStatus).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    expect(demoApiService.getStatus).toHaveBeenCalledTimes(2);
    expect(component.canRequestDemoReset()).toBe(true);
    expect(demoApiService.requestReset).toHaveBeenCalledOnce();
    expect(authApiService.loginDemo).not.toHaveBeenCalled();
  });

  it('uses the reported deadlines with an older demo API', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T22:00:00Z'));
    demoApiService.getStatus.mockReturnValue(
      of({
        ...demoStatus,
        resetState: 'COOLDOWN',
        nextScheduledCheckAt: '2026-11-25T23:00:00Z',
        resetAvailableAt: '2026-11-25T22:01:00Z',
      }),
    );
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    vi.advanceTimersByTime(59_999);
    expect(demoApiService.getStatus).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    expect(demoApiService.getStatus).toHaveBeenCalledTimes(2);
  });

  it('keeps both demo sign-in methods blocked through a queued reset and recovers after a failed poll', () => {
    vi.useFakeTimers();
    const reset = new Subject<DemoStatus>();
    const recovered = new Subject<DemoStatus>();
    const active = { ...demoStatus, hasAdditionalAccounts: true };
    demoApiService.getStatus
      .mockReturnValueOnce(of({ ...active, resetState: 'AVAILABLE' }))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 530 })))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 429 })))
      .mockReturnValueOnce(recovered);
    demoApiService.requestReset.mockReturnValue(reset);
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const signInButtons = [...page.querySelectorAll<HTMLButtonElement>('button[mat-flat-button]')];
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.requestDemoReset();
    confirmation.mockRestore();
    fixture.detectChanges();
    expect(signInButtons.map((button) => button.disabled)).toEqual([true, true]);
    reset.next({ ...active, resetState: 'QUEUED', refreshAfterMs: 3_600_000 });
    reset.complete();

    vi.advanceTimersByTime(5_000);
    fixture.detectChanges();

    expect(page.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      component.text().auth.demo.resetStatus.QUEUED,
    );
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(signInButtons.map((button) => button.disabled)).toEqual([true, true]);
    component.username.set('visitor');
    component.password.set('invented-password');
    component.enterDemo();
    page
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(authApiService.loginDemo).not.toHaveBeenCalled();

    vi.advanceTimersByTime(5_000);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    vi.advanceTimersByTime(5_000);
    component.loadDemoStatus();
    expect(demoApiService.getStatus).toHaveBeenCalledTimes(4);
    recovered.next(demoStatus);
    recovered.complete();
    fixture.detectChanges();

    expect(signInButtons[0].disabled).toBe(false);
    expect(page.querySelector('form')).toBeNull();
    expect(page.querySelector('aside [role="status"]')?.textContent).toContain(
      component.text().auth.demo.resetStatus.CLEAN,
    );
    expect(demoApiService.requestReset).toHaveBeenCalledOnce();
  });

  it.each([-3_600_000, 3_600_000])('waits a minute through a %i ms clock jump', (clockJump) => {
    vi.useFakeTimers();
    demoApiService.getStatus
      .mockReturnValueOnce(of(demoStatus))
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    authApiService.loginDemo.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );
    TestBed.inject(RuntimeConfigService).demoMode.set(true);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const enter = page.querySelector<HTMLButtonElement>('button[mat-flat-button]')!;
    enter.click();
    fixture.detectChanges();

    expect(enter.disabled).toBe(true);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      component.text().auth.demo.reconnecting,
    );

    vi.advanceTimersByTime(5_000);
    vi.setSystemTime(Date.now() + clockJump);
    vi.advanceTimersByTime(54_999);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();

    vi.advanceTimersByTime(1);
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().auth.demo.statusUnavailable,
    );
    expect(page.querySelector('[role="status"]')).toBeNull();
    const retry = [...page.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === component.text().auth.demo.retry,
    );
    const readsBeforeRetry = demoApiService.getStatus.mock.calls.length;
    retry?.click();
    expect(demoApiService.getStatus).toHaveBeenCalledTimes(readsBeforeRetry + 1);

    vi.advanceTimersByTime(14_999);
    expect(demoApiService.getStatus).toHaveBeenCalledTimes(readsBeforeRetry + 1);
    demoApiService.getStatus.mockReturnValue(of(demoStatus));
    vi.advanceTimersByTime(1);
    fixture.detectChanges();

    expect(enter.disabled).toBe(false);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(authApiService.loginDemo).toHaveBeenCalledOnce();
  });

  it('renders a localized explanation after a forbidden account deletion redirect', () => {
    fixture.destroy();
    redirectReason = ACCOUNT_DELETION_FORBIDDEN_REASON;
    fixture = TestBed.createComponent(LoginPage);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().auth.login.errors.accountDeletionForbidden,
    );
  });

  it('does not submit when the username is blank', async () => {
    fixture.detectChanges();
    setInputValue('username', '   ');
    setInputValue('password', 'secret');
    await submitRenderedForm();

    expect(signIn).not.toHaveBeenCalled();
    expect(component.usernameError()).toBe(component.text().auth.login.errors.usernameRequired);
    expect(getMaterialErrorText()).toContain(component.text().auth.login.errors.usernameRequired);
    expect(component.error()).toBeNull();
  });

  it('does not submit when the password is blank', () => {
    component.username.set('admin');
    component.password.set('');

    component.submit();

    expect(signIn).not.toHaveBeenCalled();
    expect(component.passwordError()).toBe(component.text().auth.login.errors.passwordRequired);
    expect(component.error()).toBeNull();
  });

  it('stores the session and remains pending while redirecting to the return URL', async () => {
    const user = { accountId: 'admin', username: 'admin', role: 'ADMIN' as const };
    signIn.mockReturnValue(of(user));

    component.username.set('  admin  ');
    component.password.set('secret');

    component.submit();
    await fixture.whenStable();

    expect(signIn).toHaveBeenCalledWith({
      username: 'admin',
      password: 'secret',
      rememberMe: false,
    });
    expect(authSessionService.authenticated()).toEqual(user);
    expect(component.password()).toBe('');
    expect(authSessionService.logout).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/owners', {
      replaceUrl: true,
      info: expect.any(Object),
    });
    expect(component.submitting()).toBe(true);
    expect(component.navigating()).toBe(true);
    expect(component.error()).toBeNull();
  });

  it('shows shared loading and prevents duplicate authentication while navigation is pending', () => {
    signIn.mockReturnValue(of({ accountId: 'admin', username: 'admin', role: 'ADMIN' as const }));
    router.navigateByUrl.mockReturnValue(new Promise<boolean>(() => undefined));
    component.username.set('admin');
    component.password.set('secret');

    component.submit();
    component.submit();
    fixture.detectChanges();

    expect(signIn).toHaveBeenCalledOnce();
    expect(component.navigating()).toBe(true);
    expect(fixture.nativeElement.querySelector('form[inert]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a.password-recovery-link[inert]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input[type="password"]').value).toBe('');
    expect(fixture.nativeElement.querySelector('[role="status"]')?.textContent).toContain(
      component.text().auth.login.navigating,
    );
    expect(fixture.nativeElement.querySelector('mat-progress-spinner')).not.toBeNull();
  });

  it('clears the session and restores login when navigation is cancelled', async () => {
    signIn.mockReturnValue(of({ accountId: 'admin', username: 'admin', role: 'ADMIN' as const }));
    router.navigateByUrl.mockResolvedValue(false);
    component.username.set('admin');
    component.password.set('secret');

    component.submit();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(authSessionService.cancelSignIn).toHaveBeenCalledOnce();
    expect(component.submitting()).toBe(false);
    expect(component.navigating()).toBe(false);
    expect(fixture.nativeElement.querySelector('form:not([inert])')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().auth.login.errors.loginFailed,
    );
  });

  it('clears the session and restores login when navigation rejects', async () => {
    signIn.mockReturnValue(of({ accountId: 'admin', username: 'admin', role: 'ADMIN' as const }));
    router.navigateByUrl.mockRejectedValue(new Error('router detail'));
    component.username.set('admin');
    component.password.set('secret');

    component.submit();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(authSessionService.cancelSignIn).toHaveBeenCalledOnce();
    expect(component.submitting()).toBe(false);
    expect(component.navigating()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('router detail');
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().auth.login.errors.loginFailed,
    );
  });

  it('recovers when navigation reports success but the active route remains login', async () => {
    signIn.mockReturnValue(of({ accountId: 'admin', username: 'admin', role: 'ADMIN' as const }));
    router.navigateByUrl.mockResolvedValue(true);
    component.username.set('admin');
    component.password.set('secret');

    component.submit();
    await fixture.whenStable();

    expect(router.url).toBe('/login');
    expect(authSessionService.cancelSignIn).toHaveBeenCalledOnce();
    expect(component.submitting()).toBe(false);
  });

  it('shows the invalid credentials message when login returns unauthorized', () => {
    signIn.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            statusText: 'Unauthorized',
          }),
      ),
    );

    component.username.set('admin');
    component.password.set('wrong-password');

    component.submit();

    expect(component.error()).toBe(component.text().auth.login.errors.invalidCredentials);
    expect(component.submitting()).toBe(false);
    expect(authSessionService.authenticated()).toBeNull();
    expect(authSessionService.cancelSignIn).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().auth.login.errors.invalidCredentials,
    );
  });

  it('restores a keyboard starting point when the sign-in button loses focus during submission', async () => {
    const response = new Subject<AuthUser>();
    signIn.mockReturnValue(response);
    component.username.set('admin');
    component.password.set('wrong-password');
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.focus();
    component.submit();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    button.blur();

    response.error(new HttpErrorResponse({ status: 401 }));
    fixture.detectChanges();
    await fixture.whenStable();

    const notice = fixture.nativeElement.querySelector('app-ui-state [role="alert"]')!;
    expect(notice).toBe(document.activeElement);
    expect(notice.textContent).toContain(component.text().auth.login.errors.invalidCredentials);
    expect(button.disabled).toBe(false);
  });
});

describe('Session recovery on the sign-in page', () => {
  const accountKey = 'catworld.auth.expected-account';
  const operator = { accountId: 'operator-id', username: 'operator', role: 'ADMIN' } as const;
  const returnUrl = '/owners';
  const destination = { url: '/login', navigateByUrl: vi.fn() };
  let page: ComponentFixture<LoginPage>;
  let auth: AuthSessionService;
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.removeItem(accountKey);
    destination.url = '/login';
    destination.navigateByUrl.mockReset().mockImplementation(async (url: string) => {
      if (url === returnUrl) return false;
      destination.url = '/calendar';
      return true;
    });
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: Router, useValue: destination },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: { get: (name: string) => (name === 'returnUrl' ? returnUrl : null) },
            },
          },
        },
      ],
    });
    auth = TestBed.inject(AuthSessionService);
    backend = TestBed.inject(HttpTestingController);
    page = TestBed.createComponent(LoginPage);
    page.detectChanges();
  });

  afterEach(() => {
    backend.verify();
    sessionStorage.removeItem(accountKey);
  });

  function getRequest(method: string) {
    return vi.waitFor(() => backend.expectOne({ method, url: STAFF_SESSION_URL }));
  }

  function button(label: string): HTMLButtonElement | undefined {
    const buttons = page.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    return Array.from(buttons).find((candidate) => candidate.textContent?.trim() === label);
  }

  async function submitCredentials() {
    page.componentInstance.username.set(operator.username);
    page.componentInstance.password.set('fixture-password');
    page.componentInstance.submit();
    (await getRequest('GET')).flush({ user: null, csrfToken: 'login-token' });
    (await getRequest('POST')).flush({ user: operator, csrfToken: 'staff-token' });
  }

  async function renderAfterRecovery() {
    await vi.waitFor(() => {
      expect(page.componentInstance.resuming()).toBe(false);
      expect(page.componentInstance.submitting()).toBe(false);
      expect(auth.logoutState()).not.toBe('pending');
    });
    page.detectChanges();
  }

  it('keeps a restored session on cancellation and opens the default route on request', async () => {
    const login = page.componentInstance.text().auth.login;
    (await getRequest('GET')).flush({ user: operator, csrfToken: 'staff-token' });
    await renderAfterRecovery();

    expect(destination.navigateByUrl).toHaveBeenCalledExactlyOnceWith(returnUrl, {
      replaceUrl: true,
      info: expect.any(Object),
    });
    expect(auth.authenticated()).toEqual(operator);
    expect(page.nativeElement.querySelector('form')).toBeNull();
    expect(page.nativeElement.textContent).toContain(login.destinationUnavailable);
    expect(auth.accountChanged()).toBe(false);
    backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });

    button(login.openHome)?.click();
    await page.whenStable();

    expect(destination.navigateByUrl).toHaveBeenLastCalledWith('/', {
      replaceUrl: true,
      info: expect.any(Object),
    });
    expect(destination.url).toBe('/calendar');
    expect(auth.authenticated()).toEqual(operator);
    backend.expectNone(STAFF_SESSION_URL);
  });

  it.each(['GET', 'DELETE'])(
    'blocks a failed new sign-in while %s cannot confirm its closure, then restores the form',
    async (failed) => {
      const text = page.componentInstance.text();
      (await getRequest('GET')).flush({ user: null, csrfToken: 'anonymous-token' });
      await renderAfterRecovery();
      await submitCredentials();
      const verification = await getRequest('GET');
      if (failed === 'GET') {
        verification.flush(null, { status: 503, statusText: 'Unavailable' });
      } else {
        verification.flush({ user: operator, csrfToken: 'renewed-token' });
        const rollback = await getRequest('DELETE');
        expect(rollback.request.headers.get('X-CatWorld-Account')).toBe(operator.accountId);
        expect(rollback.request.headers.get('X-CSRF-TOKEN')).toBe('renewed-token');
        rollback.flush(null, { status: 503, statusText: 'Unavailable' });
        (await getRequest('GET')).flush({ user: operator, csrfToken: 'current-token' });
      }
      await renderAfterRecovery();

      expect(auth.authenticated()).toBeNull();
      expect(auth.accountChanged()).toBe(false);
      expect(page.nativeElement.querySelector('form')).toBeNull();
      expect(page.nativeElement.textContent).toContain(text.auth.login.signOutUnconfirmed);
      expect(button(text.auth.login.openHome)).toBeUndefined();
      backend.expectNone({ method: 'DELETE', url: STAFF_SESSION_URL });

      button(text.auth.login.finishSignOut)?.click();
      (await getRequest('GET')).flush({ user: operator, csrfToken: 'current-token' });
      const logout = await getRequest('DELETE');
      expect(logout.request.headers.get('X-CatWorld-Account')).toBe(operator.accountId);
      logout.flush(null, { status: 204, statusText: 'No Content' });
      await renderAfterRecovery();

      expect(auth.authenticated()).toBeNull();
      expect(page.nativeElement.querySelector('form')).not.toBeNull();

      await submitCredentials();
      await vi.waitFor(() => expect(destination.url).toBe('/calendar'));
      expect(destination.navigateByUrl).toHaveBeenLastCalledWith('/', {
        replaceUrl: true,
        info: expect.any(Object),
      });
      expect(destination.url).toBe('/calendar');
    },
  );
});

describe('Sign-in navigation deadline', () => {
  const accountKey = 'catworld.auth.expected-account';
  const operator = { accountId: 'operator-id', username: 'operator', role: 'ADMIN' } as const;
  const openedLateDestination = vi.fn();

  @Component({ template: 'Late destination' })
  class LateDestination {
    constructor() {
      openedLateDestination();
    }
  }

  @Component({ template: 'Calendar' })
  class CalendarDestination {}

  beforeEach(() => {
    sessionStorage.removeItem(accountKey);
    openedLateDestination.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.removeItem(accountKey);
  });

  it.each(['restored', 'new'])(
    'cancels the redirected lazy route for a %s session before its late activation',
    async (sessionType) => {
      const callingGuard = new ReplaySubject<void>(1);
      const guardResult = new Subject<void>();
      const loadingChunk = new ReplaySubject<void>(1);
      let finishLoading!: (destination: Type<unknown>) => void;
      const chunk = new Promise<Type<unknown>>((resolve) => (finishLoading = resolve));
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideNoopAnimations(),
          provideRouter([
            { path: '', component: CalendarDestination },
            { path: 'login', component: LoginPage },
            {
              path: 'requested',
              component: CalendarDestination,
              canActivate: [
                () => {
                  const router = inject(Router);
                  callingGuard.next();
                  return guardResult.pipe(map(() => router.parseUrl('/delayed')));
                },
              ],
            },
            {
              path: 'delayed',
              loadComponent: () => {
                loadingChunk.next();
                return chunk;
              },
            },
          ]),
        ],
      });
      const router = TestBed.inject(Router);
      const auth = TestBed.inject(AuthSessionService);
      const backend = TestBed.inject(HttpTestingController);
      const aborts: NavigationCancel[] = [];
      router.events.subscribe((event) => {
        if (
          event instanceof NavigationCancel &&
          event.code === NavigationCancellationCode.Aborted
        ) {
          aborts.push(event);
        }
      });
      const request = (method: string) =>
        vi.waitFor(() => backend.expectOne({ method, url: STAFF_SESSION_URL }));

      const harness = await RouterTestingHarness.create('/login?returnUrl=%2Frequested');
      const page = harness.routeDebugElement!.componentInstance as LoginPage;
      const signIn = async () => {
        page.username.set(operator.username);
        page.password.set('fixture-password');
        page.submit();
        (await request('GET')).flush({ user: null, csrfToken: 'login-token' });
        (await request('POST')).flush({ user: operator, csrfToken: 'staff-token' });
      };
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      (await request('GET')).flush({
        user: sessionType === 'restored' ? operator : null,
        csrfToken: 'startup-token',
      });
      if (sessionType === 'new') {
        await vi.waitFor(() => expect(page.resuming()).toBe(false));
        await signIn();
      }

      await firstValueFrom(callingGuard);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(page.navigating()).toBe(true);
      expect(aborts).toHaveLength(0);

      guardResult.next();
      await firstValueFrom(loadingChunk);
      const lazyNavigationId = router.currentNavigation()?.id;
      await vi.advanceTimersByTimeAsync(19_999);
      expect(router.currentNavigation()?.id).toBe(lazyNavigationId);
      expect(aborts).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(1);
      expect(aborts.map(({ id }) => id)).toEqual([lazyNavigationId]);
      expect(router.currentNavigation()).toBeNull();
      expect(router.url).toMatch(/^\/login\?/);

      if (sessionType === 'restored') {
        expect(auth.authenticated()).toEqual(operator);
        expect(page.workspaceRecovery()).toBe(true);
        backend.expectNone(STAFF_SESSION_URL);
        page.openHome();
        await vi.waitFor(() => expect(router.url).toBe('/'));
      } else {
        expect(auth.authenticated()).toBeNull();
        (await request('GET')).flush({ user: operator, csrfToken: 'active-token' });
        (await request('DELETE')).flush(null, { status: 503, statusText: 'Unavailable' });
        (await request('GET')).flush({ user: operator, csrfToken: 'active-token' });
        await vi.waitFor(() => expect(page.submitting()).toBe(false));
        expect(page.unconfirmedSignOut()).toBe(true);
        expect(page.workspaceRecovery()).toBe(false);

        page.retryLogout();
        (await request('GET')).flush({ user: operator, csrfToken: 'active-token' });
        (await request('DELETE')).flush(null, { status: 204, statusText: 'No Content' });
        await vi.waitFor(() => expect(auth.logoutState()).toBe('idle'));
        await signIn();
        await vi.waitFor(() => expect(router.url).toBe('/'));
      }

      const recoveredUrl = router.url;
      finishLoading(LateDestination);
      await vi.advanceTimersByTimeAsync(0);
      expect(openedLateDestination).not.toHaveBeenCalled();
      expect(router.url).toBe(recoveredUrl);
      backend.verify();
    },
  );
});
