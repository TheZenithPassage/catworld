import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatToolbar } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';

import { AuthSessionService } from './core/auth/auth-session.service';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { I18nService } from './core/i18n/i18n.service';
import { ThemeService } from './core/theme/theme.service';

interface ShellNavigationItem {
  path: string;
  label: string;
  exact: boolean;
}

@Component({
  selector: 'app-root',
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButton,
    MatIconButton,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatToolbar,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly authSessionService = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly i18nService = inject(I18nService);
  private readonly themeService = inject(ThemeService);
  private readonly runtimeConfig = inject(RuntimeConfigService);

  readonly interfaceLocale = this.i18nService.interfaceLocale;
  readonly languageSwitchLabel = computed(() =>
    this.interfaceLocale() === 'en'
      ? this.text().app.language.switchToSpanish
      : this.text().app.language.switchToEnglish,
  );
  readonly text = this.i18nService.text;
  readonly theme = this.themeService.theme;

  readonly authenticated = this.authSessionService.authenticated;
  readonly loginRoute = signal(this.isLoginUrl(this.router.url));
  readonly authenticatedShell = computed(() => !!this.authenticated() && !this.loginRoute());
  readonly calendarRoute = signal(this.isCalendarUrl(this.router.url));
  readonly navigationItems = computed<ShellNavigationItem[]>(() => {
    const nav = this.text().app.nav;
    const items: ShellNavigationItem[] = [
      { path: '/calendar', label: nav.calendar, exact: false },
      { path: '/stays', label: nav.stays, exact: false },
      { path: '/cats', label: nav.cats, exact: false },
      { path: '/owners', label: nav.owners, exact: false },
      { path: '/vets', label: nav.vets, exact: false },
      { path: '/nightly-rates', label: nav.nightlyRates, exact: false },
    ];

    if (this.authenticated()?.role === 'ADMIN') {
      items.push({ path: '/cat-intake', label: nav.catIntake, exact: false });
      items.push({ path: '/catalogs', label: nav.catalogs, exact: false });
      items.push({ path: '/payments', label: nav.payments, exact: false });
      items.push({ path: '/accounts', label: nav.accounts, exact: false });
      if (this.runtimeConfig.publicSiteEditing()) {
        items.push({ path: '/web-publica', label: nav.publicSite, exact: false });
      }
    }

    return items;
  });
  readonly moreNavigationItems = computed<ShellNavigationItem[]>(() => {
    const nav = this.text().app.nav;
    const items = [{ path: '/operations/tasks', label: nav.operationsTasks, exact: false }];
    if (this.authenticated()?.role === 'ADMIN') {
      items.push({ path: '/sensitive-activity', label: nav.sensitiveActivity, exact: false });
    }
    return items;
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.loginRoute.set(this.isLoginUrl(event.urlAfterRedirects));
        this.calendarRoute.set(this.isCalendarUrl(event.urlAfterRedirects));
      });
  }

  async logout(): Promise<void> {
    // Let the editor confirm a pending draft while the administrator is still signed in.
    if (this.router.url.split(/[?#]/, 1)[0] === '/web-publica') {
      if (await this.router.navigate(['/login'])) this.authSessionService.logout();
      return;
    }
    this.authSessionService.logout();
    await this.router.navigate(['/login']);
  }

  toggleLanguage(): void {
    this.i18nService.toggleLanguage();
  }

  toggleTheme(): void {
    this.themeService.setTheme(this.theme() === 'dark' ? 'light' : 'dark');
  }

  private isCalendarUrl(url: string): boolean {
    return url.split(/[?#]/, 1)[0] === '/calendar';
  }

  private isLoginUrl(url: string): boolean {
    return url.split(/[?#]/, 1)[0] === '/login';
  }
}
