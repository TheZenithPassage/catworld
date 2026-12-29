import { GuideLayer } from './shared/guidance/guide-layer';
import type { Guidance } from './shared/guidance/guidance';
import { PracticeJourney } from './shared/practice/practice-journey';
import { PracticeAccess } from './core/practice/practice-access';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import {
  NavigationEnd,
  NavigationError,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, fromEvent, merge } from 'rxjs';

import { AuthSessionService } from './core/auth/auth-session.service';
import { isLoginRoute } from './core/auth/auth-redirect-reason';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { I18nService } from './core/i18n/i18n.service';
import { ThemeService } from './core/theme/theme.service';
import { ReadingPreferencesService } from './core/reading-preferences/reading-preferences.service';
import { UiStateComponent } from './shared/ui-state/ui-state';
import { keepFocusedFieldVisible } from './shared/forms/field-visibility';
import { SessionLockComponent } from './shared/session-lock/session-lock';

const SIDEBAR_PREFERENCE = 'catworld.navigation.collapsed';
const MOBILE_DESTINATION_LIMIT = 4;

interface ShellNavigationItem {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-root',
  host: {
    '[class.private-hidden]': 'privateHidden()',
    '[class.public-shell]': '!authenticatedShell()',
  },
  imports: [
    SessionLockComponent,
    GuideLayer,
    PracticeJourney,
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButton,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    UiStateComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly authSessionService = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly i18nService = inject(I18nService);
  private readonly themeService = inject(ThemeService);
  private readonly runtimeConfig = inject(RuntimeConfigService);
  private readonly guidance = signal<Guidance | undefined>(undefined);
  private readonly document = inject(DOCUMENT);
  private readonly reducedMotion = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );

  readonly interfaceLocale = this.i18nService.interfaceLocale;
  readonly languageSwitchLabel = computed(() =>
    this.interfaceLocale() === 'en'
      ? this.text().app.language.switchToSpanish
      : this.text().app.language.switchToEnglish,
  );
  readonly text = this.i18nService.text;
  readonly theme = this.themeService.theme;

  readonly authenticated = this.authSessionService.authenticated;
  readonly loginRoute = signal(isLoginRoute(this.router.url));
  private readonly navigationCompleted = signal(this.router.navigated);
  readonly authenticatedShell = computed(
    () => this.navigationCompleted() && !!this.authenticated() && !this.loginRoute(),
  );
  private readonly signInEntrance = signal(false);
  private readonly signInContentReady = signal(false);
  protected readonly signingIn = computed(() => this.signInEntrance() && this.signInContentReady());
  protected readonly signingOut = signal(false);
  protected readonly initialNavigationFailed = signal(false);
  protected readonly restoringSession = computed(
    () => !this.navigationCompleted() && this.authSessionService.restoreState() !== 'unchecked',
  );
  protected readonly authRedirecting = computed(
    () =>
      !this.loginRoute() &&
      (this.authSessionService.needsSignIn() ||
        (this.navigationCompleted() && !this.authenticated())),
  );
  protected readonly logoutState = this.authSessionService.logoutState;
  protected readonly retryMutation = this.authSessionService.retryMutation;
  private readonly currentPath = signal(this.router.url);
  private readonly routePath = computed(() => this.currentPath().split(/[?#]/, 1)[0]);
  protected readonly closingWorkspace = computed(
    () =>
      this.authenticatedShell() &&
      this.logoutState() === 'pending' &&
      this.routePath() !== '/web-publica' &&
      this.authSessionService.idle.state() !== 'locked',
  );
  protected readonly privateHidden = computed(
    () =>
      this.authSessionService.idle.state() === 'locked' ||
      this.authRedirecting() ||
      this.closingWorkspace(),
  );
  readonly practising = computed(() => this.routePath() === '/practice');
  protected readonly access = inject(PracticeAccess, { optional: true });
  private readonly viewport = toSignal(inject(BreakpointObserver).observe('(max-width: 767px)'), {
    requireSync: true,
  });
  readonly mobile = computed(() => this.viewport().matches);
  readonly collapsed = signal(this.readCollapsed());
  readonly compact = computed(() => !this.mobile() && this.collapsed());
  readonly sidebarLabel = computed(() =>
    this.collapsed() ? this.text().app.expandNavigation : this.text().app.collapseNavigation,
  );
  readonly navigationItems = computed<ShellNavigationItem[]>(() => {
    const nav = this.text().app.nav;
    const items: ShellNavigationItem[] = [
      {
        path: '/calendar',
        label: nav.calendar,
        icon: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2',
      },
      {
        path: '/stays',
        label: nav.stays,
        icon: 'M3 20V6m18 14v-5a3 3 0 0 0-3-3H9v5M3 17h18M6 9h3v3H6z',
      },
      {
        path: '/cats',
        label: nav.cats,
        icon: 'M4 10Q2 6 4 3l5 4q3-1 6 0l5-4q2 3 0 7c5 14-21 14-16 0M8 12v1m8-1v1m-5 3h2',
      },
      {
        path: '/owners',
        label: nav.owners,
        icon: 'M15 20v-1a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v1M9 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7M16 4q5 3 0 6m2 5q3 1 3 5',
      },
      {
        path: '/vets',
        label: nav.vets,
        icon: 'M5 5h14q2 0 2 2v11q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M9 5V3h6v2m-3 4v7m-3.5-3.5h7',
      },
      { path: '/nightly-rates', label: nav.nightlyRates, icon: 'M3 3h9l9 9-9 9-9-9ZM8 8h.1' },
    ];

    if (this.authenticated()?.role === 'ADMIN') {
      items.push({
        path: '/cat-intake',
        label: nav.catIntake,
        icon: 'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h3',
      });
      items.push({
        path: '/catalogs',
        label: nav.catalogs,
        icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
      });
      items.push({
        path: '/payments',
        label: nav.payments,
        icon: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h3',
      });
      items.push({
        path: '/accounts',
        label: nav.accounts,
        icon: 'M12 3 3 7v5q1 6 9 10 8-4 9-10V7ZM8 12l3 3 5-6',
      });
      if (this.runtimeConfig.publicSiteEditing() && !this.access?.active()) {
        items.push({
          path: '/web-publica',
          label: nav.publicSite,
          icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M2 12h20M12 2q-8 10 0 20 8-10 0-20',
        });
      }
    }

    items.push({
      path: '/operations/tasks',
      label: nav.operationsTasks,
      icon: 'M6 3h12v18H6ZM9 12l2 2 4-5',
    });
    if (this.authenticated()?.role === 'ADMIN') {
      items.push({
        path: '/sensitive-activity',
        label: nav.sensitiveActivity,
        icon: 'M2 12h5l3-8 4 16 3-8h5',
      });
    }
    if (!this.access?.active() && !this.practising()) {
      items.push({
        path: '/settings',
        label: nav.settings,
        icon: 'M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-5 2v4',
      });
    }
    return items;
  });

  private readonly navigation = viewChild<ElementRef<HTMLElement>>('navigation');
  private readonly outlet = viewChild<RouterOutlet, ElementRef<HTMLElement>>('outlet', {
    read: ElementRef,
  });
  private readonly mobileNavigationSizing =
    viewChild<ElementRef<HTMLElement>>('mobileNavigationSizing');
  private readonly availableRows = signal(Infinity);
  private readonly mobileVisibleCount = signal(0);
  readonly mobileCandidates = computed(() =>
    this.navigationItems().slice(0, MOBILE_DESTINATION_LIMIT),
  );
  private readonly visibleCount = computed(() => {
    if (this.mobile()) return this.mobileVisibleCount();
    const rows = this.availableRows();
    return this.navigationItems().length > rows ? rows - 1 : rows;
  });
  readonly visibleItems = computed(() => this.navigationItems().slice(0, this.visibleCount()));
  readonly overflowItems = computed(() => this.navigationItems().slice(this.visibleCount()));
  readonly moreActive = computed(() =>
    this.overflowItems().some((item) => this.currentPath().split(/[?#]/, 1)[0] === item.path),
  );

  constructor() {
    inject(ReadingPreferencesService);
    const document = this.document;
    const browserWindow = document.defaultView;

    afterRenderEffect({
      read: (onCleanup) => {
        if (!this.signInEntrance()) return;
        const guidance = this.guidance();
        if (this.privateHidden() || guidance?.presentation()?.automatic) {
          this.signInEntrance.set(false);
          return;
        }
        if (!guidance || this.signInContentReady()) return;
        const page = this.outlet()?.nativeElement.nextElementSibling;
        if (!page) return;

        // The route renders and stays usable while its initial loading state resolves.
        const present = () => {
          if (!page.querySelector('[aria-busy="true"], .ui-state--loading')) {
            this.signInContentReady.set(true);
          }
        };
        const observer = new MutationObserver(present);
        observer.observe(page, {
          attributes: true,
          attributeFilter: ['aria-busy'],
          childList: true,
          subtree: true,
        });
        onCleanup(() => observer.disconnect());
        present();
      },
    });

    if (this.reducedMotion?.addEventListener) {
      fromEvent<MediaQueryListEvent>(this.reducedMotion, 'change')
        .pipe(
          filter((event) => event.matches),
          takeUntilDestroyed(),
        )
        .subscribe(() => {
          this.signInEntrance.set(false);
          this.signingOut.set(false);
        });
    }

    effect((onCleanup) => {
      const nav = this.navigation()?.nativeElement;
      const sizing = this.mobileNavigationSizing()?.nativeElement;
      if (!nav || !sizing || typeof ResizeObserver === 'undefined') return;

      const [more, ...destinations] = Array.from(sizing.children);
      const observer = new ResizeObserver(() => {
        const available = nav.getBoundingClientRect().width;
        if (available === 0) return;

        const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
        let used = more.getBoundingClientRect().width;
        let count = 0;
        for (const destination of destinations) {
          used += destination.getBoundingClientRect().width + gap;
          if (used > available) break;
          count++;
        }
        this.mobileVisibleCount.set(count);
      });
      observer.observe(nav);
      observer.observe(more, { box: 'border-box' });
      for (const destination of destinations) observer.observe(destination, { box: 'border-box' });
      onCleanup(() => observer.disconnect());
    });

    effect((onCleanup) => {
      const nav = this.navigation()?.nativeElement;
      const row = nav?.firstElementChild;
      if (!nav || !row || this.mobile() || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(() => {
        const gap = parseFloat(getComputedStyle(nav).rowGap);
        const height = row.getBoundingClientRect().height;
        if (height > 0) {
          const rows = Math.floor((nav.getBoundingClientRect().height + gap) / (height + gap));
          this.availableRows.set(Math.max(2, rows));
        }
      });
      observer.observe(nav);
      observer.observe(row);
      onCleanup(() => observer.disconnect());
    });

    this.router.events
      .pipe(
        filter(
          (event): event is NavigationEnd | NavigationError =>
            event instanceof NavigationEnd || event instanceof NavigationError,
        ),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        if (event instanceof NavigationError) {
          if (!this.navigationCompleted()) this.initialNavigationFailed.set(true);
          return;
        }
        const isLogin = isLoginRoute(event.urlAfterRedirects);
        const opensPractice = event.urlAfterRedirects.split(/[?#]/, 1)[0] === '/practice';
        this.signInContentReady.set(false);
        // Practice already introduces its first surface when the welcome is ready.
        const canIntroduceWorkspace =
          this.loginRoute() &&
          !isLogin &&
          !opensPractice &&
          !!this.authenticated() &&
          !this.reducedMotion?.matches;
        this.signInEntrance.set(canIntroduceWorkspace);
        if (canIntroduceWorkspace && !this.guidance()) {
          // Leave guidance deferred until the first session entrance needs its decision.
          void import('./shared/guidance/guidance')
            .then(({ Guidance }) => this.guidance.set(this.injector.get(Guidance)))
            .catch(() => this.signInEntrance.set(false));
        }
        if (!isLogin) this.signingOut.set(false);
        this.loginRoute.set(isLogin);
        this.navigationCompleted.set(true);
        this.currentPath.set(event.urlAfterRedirects);
      });

    const dialog = inject(MatDialog);
    this.authSessionService.sessionLost.pipe(takeUntilDestroyed()).subscribe(() => {
      dialog.closeAll();
      const returnUrl = this.router.currentNavigation()?.finalUrl?.toString() ?? this.router.url;
      if (!isLoginRoute(returnUrl)) {
        const destination =
          this.authSessionService.passwordChangeNotice() && returnUrl === '/settings/password'
            ? '/settings'
            : returnUrl;
        void this.router.navigate(['/login'], {
          queryParams: { returnUrl: destination },
          replaceUrl: true,
        });
      }
    });

    if (browserWindow) {
      keepFocusedFieldVisible(browserWindow);

      // Typing in a draft may be the only activity for a long time. Passive
      // refreshes, focus changes and synthetic events never extend a session.
      merge(
        ...['keydown', 'pointerdown', 'input', 'wheel'].map((type) =>
          fromEvent<Event>(document, type, { capture: true, passive: true }),
        ),
      )
        .pipe(
          filter((event) => event.isTrusted && document.visibilityState === 'visible'),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.authSessionService.recordActivity());

      merge(
        fromEvent(document, 'visibilitychange').pipe(
          filter(() => document.visibilityState === 'visible'),
        ),
        fromEvent(browserWindow, 'focus'),
        fromEvent<PageTransitionEvent>(browserWindow, 'pageshow').pipe(
          filter((event) => event.persisted),
        ),
      )
        .pipe(takeUntilDestroyed())
        .subscribe(() => void this.authSessionService.checkOnReturn());
    }
  }

  async logout(): Promise<void> {
    const inEditor = this.router.url.split(/[?#]/, 1)[0] === '/web-publica';
    const ended = await this.authSessionService.endSession(
      // The guide editor confirms a pending draft before the session is revoked.
      inEditor ? () => this.router.navigate(['/login'], { replaceUrl: true }) : undefined,
    );
    if (!ended) return;
    this.signingOut.set(!this.authSessionService.needsSignIn() && !this.reducedMotion?.matches);
    const destination = this.router.currentNavigation()?.finalUrl?.toString() ?? this.router.url;
    if (!isLoginRoute(destination)) {
      await this.router.navigate(['/login'], { replaceUrl: true });
    }
  }

  protected retryInitialNavigation(): void {
    window.location.reload();
  }

  toggleLanguage(): void {
    this.i18nService.toggleLanguage();
  }

  toggleTheme(): void {
    this.themeService.setTheme(this.theme() === 'dark' ? 'light' : 'dark');
  }

  toggleSidebar(): void {
    this.collapsed.update((value) => !value);
    try {
      localStorage.setItem(SIDEBAR_PREFERENCE, String(this.collapsed()));
    } catch {
      /* The in-memory preference still works. */
    }
  }

  private readCollapsed(): boolean {
    try {
      const preference = localStorage.getItem(SIDEBAR_PREFERENCE);
      if (preference !== null) return preference === 'true';
    } catch {
      /* Default to the available space. */
    }
    return window.innerWidth < 1080;
  }
}
