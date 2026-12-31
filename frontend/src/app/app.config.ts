import {
  ApplicationConfig,
  inject,
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  provideZonelessChangeDetection,
} from '@angular/core';
import {
  provideRouter,
  RouteReuseStrategy,
  withInMemoryScrolling,
  withRouterConfig,
} from '@angular/router';
import { PracticeReturn } from './core/practice/practice-return';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig } from '@angular/material/dialog';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import {
  PracticeAccess,
  practiceGuard,
  practiceInterceptor,
} from './core/practice/practice-access';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { appPaginatorIntl } from './shared/pagination/app-paginator-intl';

export const appConfig: ApplicationConfig = {
  providers: [
    PracticeAccess,
    { provide: RouteReuseStrategy, useExisting: PracticeReturn },
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => inject(RuntimeConfigService).load()),
    provideZonelessChangeDetection(),
    provideRouter(
      [{ path: '', canActivateChild: [practiceGuard], children: routes }],
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
      }),
    ),
    provideHttpClient(
      withNoXsrfProtection(),
      withInterceptors([practiceInterceptor, authInterceptor]),
    ),
    {
      provide: MAT_DIALOG_DEFAULT_OPTIONS,
      useValue: {
        ...new MatDialogConfig(),
        // A late autofocus can send the next digit to a field the user already left.
        delayFocusTrap: false,
        backdropClass: ['cdk-overlay-dark-backdrop', 'catworld-dialog-backdrop'],
        // Material copies these defaults on open. Respect a change made during the session.
        get enterAnimationDuration() {
          return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : undefined;
        },
        get exitAnimationDuration() {
          return this.enterAnimationDuration;
        },
      },
    },
    { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { subscriptSizing: 'dynamic' } },
    { provide: MatPaginatorIntl, useFactory: appPaginatorIntl },
  ],
};
