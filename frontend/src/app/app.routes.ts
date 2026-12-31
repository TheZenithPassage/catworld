import { inject, Injector } from '@angular/core';
import { CanDeactivateFn, Route, Router, Routes } from '@angular/router';
import { from, of, switchMap } from 'rxjs';
import { LoginPage } from './features/auth/pages/login-page/login-page';
import { authGuard } from './core/auth/auth.guard';
import { AuthSessionService } from './core/auth/auth-session.service';
import { adminGuard } from './core/auth/admin.guard';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { PracticeAccess } from './core/practice/practice-access';
import type { PublicSiteEditor } from './features/public-site/public-site-editor';
import type { StayPricingPage } from './features/stays/pages/stay-pricing-page/stay-pricing-page';

export const confirmCatDraftNavigation: CanDeactivateFn<unknown> = (
  _component,
  _route,
  _current,
  next,
) => {
  // Deactivation runs before the parent guard. Never open a discard prompt
  // behind the lock or close the photo the operator was reviewing.
  if (inject(AuthSessionService).idle.locked()) return false;
  const injector = inject(Injector);
  return from(import('./shared/entity-detail/entity-detail-dialog.service')).pipe(
    switchMap(({ EntityDetailDialogService }) => {
      const decision = injector.get(EntityDetailDialogService).confirmCatDraftNavigation(next.url);
      return typeof decision === 'boolean' ? of(decision) : decision;
    }),
  );
};

// Entity details can open from these routes without changing the URL.
const canLeaveCatDetails = {
  canDeactivate: [confirmCatDraftNavigation],
  runGuardsAndResolvers: 'always',
} satisfies Partial<Route>;

const privateSettings = {
  canActivate: [
    authGuard,
    () =>
      (!inject(RuntimeConfigService).demoMode() && !inject(PracticeAccess).active()) ||
      inject(Router).createUrlTree(['/settings']),
  ],
} satisfies Partial<Route>;

const privateLogin = {
  canActivate: [
    () => !inject(RuntimeConfigService).demoMode() || inject(Router).createUrlTree(['/login']),
  ],
} satisfies Partial<Route>;

export const routes: Routes = [
  {
    path: 'practice',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/calendar/practice/practice-page').then((m) => m.PracticeLanding),
  },
  {
    path: 'login/verify-recovery-email',
    ...privateLogin,
    loadComponent: () =>
      import('./features/auth/pages/recovery-email-page/verify-recovery-email-page').then(
        (m) => m.VerifyRecoveryEmailPage,
      ),
  },
  {
    path: 'login/recover',
    ...privateLogin,
    loadComponent: () =>
      import('./features/auth/pages/password-recovery-page/request-password-reset-page').then(
        (m) => m.RequestPasswordResetPage,
      ),
  },
  {
    path: 'login/reset-password',
    ...privateLogin,
    loadComponent: () =>
      import('./features/auth/pages/password-recovery-page/reset-password-page').then(
        (m) => m.ResetPasswordPage,
      ),
  },
  {
    path: 'login',
    component: LoginPage,
  },
  {
    path: 'settings/password',
    ...privateSettings,
    loadComponent: () =>
      import('./features/auth/pages/change-password-page/change-password-page').then(
        (m) => m.ChangePasswordPage,
      ),
  },
  {
    path: 'settings/recovery-email',
    ...privateSettings,
    loadComponent: () =>
      import('./features/auth/pages/recovery-email-page/recovery-email-page').then(
        (m) => m.RecoveryEmailPage,
      ),
  },
  {
    path: 'settings',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./core/reading-preferences/reading-preferences.component').then(
        (m) => m.ReadingPreferencesComponent,
      ),
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'calendar',
  },
  {
    path: 'operations/arrivals',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/operations/pages/arrivals-page/arrivals-page').then((m) => m.ArrivalsPage),
  },
  {
    path: 'stays',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/stays/pages/stays-overview-page/stays-overview-page').then(
        (m) => m.StaysOverviewPage,
      ),
  },
  {
    path: 'stays/quote',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/stays/pages/stay-quote-page/stay-quote-page').then((m) => m.StayQuotePage),
  },
  {
    path: 'stays/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/stays/pages/stay-create-page/stay-create-page').then(
        (m) => m.StayCreatePage,
      ),
  },
  {
    path: 'stays/:id/pricing',
    canActivate: [authGuard],
    canDeactivate: [
      (component: StayPricingPage, _route, _current, next) =>
        component.confirmPaymentNavigation(next.url),
    ],
    loadComponent: () =>
      import('./features/stays/pages/stay-pricing-page/stay-pricing-page').then(
        (m) => m.StayPricingPage,
      ),
  },
  {
    path: 'calendar',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/calendar/pages/calendar-page/calendar-page').then((m) => m.CalendarPage),
  },
  {
    path: 'operations/tasks',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/operations-tasks/pages/operations-tasks-page/operations-tasks-page').then(
        (m) => m.OperationsTasksPage,
      ),
  },
  {
    path: 'owners',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/owners/pages/owners-overview-page/owners-overview-page').then(
        (m) => m.OwnersOverviewPage,
      ),
  },
  {
    path: 'owners/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/owners/pages/owner-create-page/owner-create-page').then(
        (m) => m.OwnerCreatePage,
      ),
  },
  {
    path: 'owners/:id/edit',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/owners/pages/owner-edit-page/owner-edit-page').then(
        (m) => m.OwnerEditPage,
      ),
  },
  {
    path: 'cats',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/cats/pages/cats-overview-page/cats-overview-page').then(
        (m) => m.CatsOverviewPage,
      ),
  },
  {
    path: 'cats/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/cats/pages/cat-create-page/cat-create-page').then((m) => m.CatCreatePage),
  },
  {
    path: 'cats/:id/edit',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/cats/pages/cat-edit-page/cat-edit-page').then((m) => m.CatEditPage),
  },
  {
    path: 'vets',
    ...canLeaveCatDetails,
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vets/pages/vets-overview-page/vets-overview-page').then(
        (m) => m.VetsOverviewPage,
      ),
  },
  {
    path: 'vets/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vets/pages/vet-create-page/vet-create-page').then((m) => m.VetCreatePage),
  },
  {
    path: 'vets/:id/edit',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/vets/pages/vet-edit-page/vet-edit-page').then((m) => m.VetEditPage),
  },
  {
    path: 'nightly-rates',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/nightly-rates/pages/nightly-rate-management-page/nightly-rate-management-page').then(
        (m) => m.NightlyRateManagementPage,
      ),
  },
  {
    path: 'catalogs',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/catalogs/catalog-management').then((m) => m.CatalogManagement),
  },
  {
    path: 'accounts',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/accounts/pages/account-management-page/account-management-page').then(
        (m) => m.AccountManagementPage,
      ),
  },
  {
    path: 'cat-intake',
    ...canLeaveCatDetails,
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/cat-intake/cat-intake-review').then((m) => m.CatIntakeReview),
  },
  {
    path: 'web-publica',
    canActivate: [
      adminGuard,
      () => inject(RuntimeConfigService).publicSiteEditing() || inject(Router).createUrlTree(['/']),
    ],
    canDeactivate: [
      (component: PublicSiteEditor) =>
        !inject(AuthSessionService).idle.locked() && component.canLeave(),
    ],
    loadComponent: () =>
      import('./features/public-site/public-site-editor').then((m) => m.PublicSiteEditor),
  },
  {
    path: 'payments',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/payments/pages/monthly-payments-page/monthly-payments-page').then(
        (m) => m.MonthlyPaymentsPage,
      ),
  },
  {
    path: 'sensitive-activity',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./features/sensitive-activity/pages/sensitive-activity-page/sensitive-activity-page').then(
        (m) => m.SensitiveActivityPage,
      ),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
