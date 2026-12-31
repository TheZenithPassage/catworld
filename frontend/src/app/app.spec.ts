import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';

import { App } from './app';
import { AuthApiService } from './core/auth/auth-api.service';
import { AuthSessionService } from './core/auth/auth-session.service';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { I18nService } from './core/i18n/i18n.service';
import { ThemeService } from './core/theme/theme.service';

@Component({ template: '' })
class TestRouteComponent {}

@Component({ template: '<section aria-busy="true"></section>' })
class LoadingTestRouteComponent {}

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('catworld.theme');
    localStorage.removeItem('catworld.language');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([
          { path: 'login', component: TestRouteComponent },
          { path: 'calendar', component: TestRouteComponent },
          { path: 'stays', component: LoadingTestRouteComponent },
        ]),
        provideNoopAnimations(),
        {
          provide: AuthApiService,
          useFactory: () => {
            const auth = inject(AuthSessionService);
            return {
              getSession: () => of({ user: auth.authenticated(), csrfToken: 'test-csrf' }),
              deleteSession: () => of(undefined),
            };
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;

    expect(app).toBeTruthy();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    localStorage.removeItem('catworld.theme');
    localStorage.removeItem('catworld.language');
    delete document.documentElement.dataset['theme'];
    document.documentElement.style.colorScheme = '';
  });

  it('shows language and theme actions in the public shell', () => {
    const fixture = TestBed.createComponent(App);

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.sidebar')).toBeNull();
    expect(compiled.querySelector('.public-language-action .language-toggle')).not.toBeNull();
    expect(compiled.querySelector('.public-language-action .theme-toggle')).not.toBeNull();
  });

  it('identifies Rioplatense Spanish and offers both supported interface languages', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.language-toggle') as HTMLButtonElement;

    expect(button.textContent?.trim()).toBe('ES-AR');
    expect(button.getAttribute('aria-label')).toBe('ES-AR · Cambiar a inglés');

    button.click();
    fixture.detectChanges();

    expect(button.textContent?.trim()).toBe('EN');
    expect(button.getAttribute('aria-label')).toBe('EN · Switch to Rioplatense Spanish');
  });

  it('provides a labeled theme toggle with current state in Spanish and English', () => {
    TestBed.inject(ThemeService).setTheme('light');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.theme-toggle') as HTMLButtonElement;

    expect(button.getAttribute('aria-label')).toBe('Modo oscuro');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset['theme']).toBe('dark');

    TestBed.inject(I18nService).toggleLanguage();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Dark mode');
    expect(button.title).toBe('Switch to light mode');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it.each(['ADMIN', 'STAFF'] as const)(
    'keeps the theme through login, navigation and logout for %s',
    async (role) => {
      const service = TestBed.inject(ThemeService);
      const auth = TestBed.inject(AuthSessionService);
      const router = TestBed.inject(Router);
      const fixture = TestBed.createComponent(App);
      service.setTheme('dark');
      await router.navigateByUrl('/login');
      auth.login({ accountId: 'user', username: 'user', role }, 'test-csrf');
      await router.navigateByUrl('/stays');
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector(
        '.app-actions .theme-toggle',
      ) as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).toBe('true');
      button.click();
      fixture.detectChanges();
      expect(router.url).toBe('/stays');
      expect(auth.authenticated()?.role).toBe(role);
      expect(service.theme()).toBe('light');
      await fixture.componentInstance.logout();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('.public-language-action .theme-toggle'),
      ).not.toBeNull();
      expect(service.theme()).toBe('light');
      expect(auth.authenticated()).toBeNull();
      expect(localStorage.getItem('catworld.theme')).toBe('light');
    },
  );

  it('keeps the session when the operator chooses to keep editing during logout', async () => {
    const auth = TestBed.inject(AuthSessionService);
    const router = TestBed.inject(Router);
    router.resetConfig([
      { path: 'login', component: TestRouteComponent },
      { path: 'web-publica', component: TestRouteComponent, canDeactivate: [() => false] },
    ]);
    const admin = { accountId: 'admin', username: 'admin', role: 'ADMIN' } as const;
    auth.login(admin, 'test-csrf');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await router.navigateByUrl('/web-publica');

    await fixture.componentInstance.logout();

    expect(router.url).toBe('/web-publica');
    expect(auth.hasRole('ADMIN')).toBe(true);
  });

  it('hides the private workspace while sign-out is pending and presents the login route after revocation', async () => {
    const auth = TestBed.inject(AuthSessionService);
    const api = TestBed.inject(AuthApiService);
    const router = TestBed.inject(Router);
    let requestLogin!: () => void;
    const openingLogin = new Promise<void>((resolve) => (requestLogin = resolve));
    const loginReady = new Subject<boolean>();
    router.resetConfig([
      {
        path: 'login',
        component: TestRouteComponent,
        canActivate: [
          () => {
            requestLogin();
            return loginReady;
          },
        ],
      },
      { path: 'calendar', component: TestRouteComponent },
    ]);
    const revocation = new Subject<void>();
    let requestRevocation!: () => void;
    const revocationRequested = new Promise<void>((resolve) => (requestRevocation = resolve));
    vi.spyOn(api, 'deleteSession').mockImplementation(() => {
      requestRevocation();
      return revocation;
    });
    auth.login({ accountId: 'staff', username: 'staff', role: 'STAFF' }, 'test-csrf');
    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/calendar');
    fixture.detectChanges();

    const shell: HTMLElement = fixture.nativeElement;
    const logout = fixture.componentInstance.logout();
    await revocationRequested;
    fixture.detectChanges();
    const status = shell.querySelector('.session-closing-status');
    expect(shell.classList.contains('private-hidden')).toBe(true);
    expect(status?.textContent?.trim()).toBe('Cerrando sesión…');
    expect(router.url).toBe('/calendar');

    revocation.next();
    await openingLogin;
    fixture.detectChanges();
    expect(auth.authenticated()).toBeNull();
    expect(shell.classList.contains('private-hidden')).toBe(true);
    expect(shell.querySelector('.session-closing-status')).toBe(status);

    loginReady.next(true);
    await logout;
    fixture.detectChanges();
    expect(router.url).toBe('/login');
    expect(shell.classList.contains('public-shell')).toBe(true);
    expect(shell.classList.contains('private-hidden')).toBe(false);
    expect(shell.querySelector('.session-closing-status')).toBeNull();
    expect(shell.querySelector('main.sign-out-entrance')).not.toBeNull();
  });

  it('shows account management navigation to ADMIN', async () => {
    const authSessionService = TestBed.inject(AuthSessionService);
    authSessionService.login({ accountId: 'admin', username: 'admin', role: 'ADMIN' }, 'test-csrf');
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/calendar');
    fixture.detectChanges();

    const links = Array.from(
      fixture.nativeElement.querySelectorAll('nav a'),
    ) as HTMLAnchorElement[];
    expect(links.some((link) => link.getAttribute('href') === '/accounts')).toBe(true);
    expect(links.some((link) => link.getAttribute('href') === '/catalogs')).toBe(true);
    expect(links.some((link) => link.getAttribute('href') === '/nightly-rates')).toBe(true);
    expect(links.slice(-3).map((link) => link.getAttribute('href'))).toEqual([
      '/operations/tasks',
      '/sensitive-activity',
      '/settings',
    ]);
  });

  it('hides account management navigation from STAFF', async () => {
    const authSessionService = TestBed.inject(AuthSessionService);
    authSessionService.login({ accountId: 'staff', username: 'staff', role: 'STAFF' }, 'test-csrf');
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/calendar');
    fixture.detectChanges();

    const links = Array.from(
      fixture.nativeElement.querySelectorAll('nav a'),
    ) as HTMLAnchorElement[];
    expect(links.some((link) => link.getAttribute('href') === '/accounts')).toBe(false);
    expect(links.some((link) => link.getAttribute('href') === '/catalogs')).toBe(false);
    expect(links.some((link) => link.getAttribute('href') === '/nightly-rates')).toBe(true);
    expect(links.some((link) => link.getAttribute('href') === '/sensitive-activity')).toBe(false);
    expect(links.slice(-2).map((link) => link.getAttribute('href'))).toEqual([
      '/operations/tasks',
      '/settings',
    ]);
  });

  it('moves complete mobile destinations into More as available width changes', async () => {
    TestBed.overrideProvider(BreakpointObserver, {
      useValue: { observe: () => of({ matches: true }) },
    });
    let updateSize = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(update: () => void) {
          updateSize = update;
        }
        observe() {}
        disconnect() {}
      },
    );
    TestBed.inject(AuthSessionService).login(
      { accountId: 'staff', username: 'staff', role: 'STAFF' },
      'test-csrf',
    );
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/calendar');
    fixture.detectChanges();

    const shell: HTMLElement = fixture.nativeElement;
    const nav = shell.querySelector('nav')!;
    const items = shell.querySelectorAll<HTMLElement>('.mobile-navigation-sizing .nav-item');
    let width = 187;
    nav.style.columnGap = '2px';
    vi.spyOn(nav, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width));
    const itemWidths = [44, 64, 54, 44, 48];
    items.forEach((item, index) => {
      vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, itemWidths[index]));
    });

    const linksIn = (container: ParentNode) =>
      Array.from(container.querySelectorAll('a'), (link) => link.getAttribute('href'));
    updateSize();
    fixture.detectChanges();
    expect(linksIn(nav)).toEqual(['/calendar', '/stays']);
    nav.querySelector('button')!.click();
    fixture.detectChanges();
    const menu = document.querySelector('[role="menu"]')!;
    expect(linksIn(menu)).toEqual([
      '/cats',
      '/owners',
      '/vets',
      '/nightly-rates',
      '/operations/tasks',
      '/settings',
    ]);
    expect(menu.querySelectorAll('button[role="menuitem"]')).toHaveLength(3);

    width = 300;
    updateSize();
    fixture.detectChanges();
    expect(linksIn(nav)).toEqual(['/calendar', '/stays', '/cats', '/owners']);
    expect(linksIn(menu)).toEqual(['/vets', '/nightly-rates', '/operations/tasks', '/settings']);
  });

  it.each([
    ['ADMIN', true, true],
    ['ADMIN', false, false],
    ['STAFF', true, false],
  ] as const)(
    'shows public website navigation for %s with editing %s',
    async (role, enabled, visible) => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ publicSiteEditing: enabled })),
      );
      await TestBed.inject(RuntimeConfigService).load();
      const operator = { accountId: 'operator', username: 'operator', role };
      TestBed.inject(AuthSessionService).login(operator, 'test-csrf');
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const editor = fixture.componentInstance
        .navigationItems()
        .find((item) => item.path === '/web-publica');
      expect(editor?.label).toBe(visible ? 'Web pública' : undefined);
    },
  );

  it('keeps the public shell while an authenticated session remains on the login route', async () => {
    const authSessionService = TestBed.inject(AuthSessionService);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);

    await router.navigateByUrl('/login?returnUrl=%2Fstays');
    authSessionService.login({ accountId: 'staff', username: 'staff', role: 'STAFF' }, 'test-csrf');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.sidebar')).toBeNull();
    expect(fixture.nativeElement.querySelector('main.public-main')).not.toBeNull();

    await router.navigateByUrl('/stays');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.sidebar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('main.public-main')).toBeNull();
    expect(fixture.nativeElement.querySelector('.sidebar.sign-in-entrance')).toBeNull();
    const main = fixture.nativeElement.querySelector('main.sign-in-entrance');
    expect(main?.querySelector('[aria-busy="true"]')).not.toBeNull();

    main.querySelector('[aria-busy="true"]').removeAttribute('aria-busy');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('main.sign-in-entrance')).toBe(main);

    await router.navigateByUrl('/calendar');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.sign-in-entrance')).toBeNull();
  });

  it('returns to login without keeping the private route visible after loss of the cookie', async () => {
    const auth = TestBed.inject(AuthSessionService);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);
    auth.login({ accountId: 'staff', username: 'staff', role: 'STAFF' }, 'test-csrf');
    await router.navigateByUrl('/stays');
    fixture.detectChanges();

    auth.loseSession(auth.authenticated()!);
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('private-hidden')).toBe(true);
    expect(fixture.nativeElement.querySelector('.session-closing-status')?.textContent.trim()).toBe(
      TestBed.inject(I18nService).text().auth.login.sessionEnded,
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/login?returnUrl=%2Fstays');
    expect(fixture.nativeElement.querySelector('.sidebar')).toBeNull();
  });

  it('remembers the desktop sidebar preference without changing the route or availability of links', async () => {
    const auth = TestBed.inject(AuthSessionService);
    const router = TestBed.inject(Router);
    auth.login({ accountId: 'staff', username: 'staff', role: 'STAFF' }, 'test-csrf');
    await router.navigateByUrl('/calendar?month=2099-01');
    localStorage.setItem('catworld.navigation.collapsed', 'false');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.collapse-button');
    const name = toggle.getAttribute('aria-label');
    expect(name).toBeTruthy();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-label')).toBe(name);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(
      fixture.nativeElement.querySelector('.compact [aria-current="page"]')?.getAttribute('href'),
    ).toBe('/calendar');
    expect(router.url).toBe('/calendar?month=2099-01');
    expect(TestBed.createComponent(App).componentInstance.collapsed()).toBe(true);
    localStorage.removeItem('catworld.navigation.collapsed');
  });
});
