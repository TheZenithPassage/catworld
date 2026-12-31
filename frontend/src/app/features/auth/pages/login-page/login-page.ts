import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, Observable, Subscription, tap, timeout, TimeoutError, timer } from 'rxjs';

import { AuthApiService } from '../../../../core/auth/auth-api.service';
import {
  ACCOUNT_DELETION_FORBIDDEN_REASON,
  isLoginRoute,
} from '../../../../core/auth/auth-redirect-reason';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { DemoApiService, DemoStatus } from '../../../../core/auth/demo-api.service';
import { StaffPasswordPaused } from '../../../../core/auth/staff-password-pause';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { TrimRequiredDirective } from '../../../../shared/forms/trim-required.directive';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { PasswordRetryNotice } from '../../../../shared/forms/password-retry-notice';
import { PasswordVisibility } from '../../../../shared/forms/password-visibility';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';

const DEMO_STATUS_INTERVAL = 5_000;
const DEMO_STATUS_TIMEOUT = 8_000;
const DEMO_RECONNECT_WINDOW = 60_000;
const DEMO_UNAVAILABLE_INTERVAL = 15_000;
const WORKSPACE_NAVIGATION_TIMEOUT = 30_000;

function isTemporaryDemoError(error: unknown): boolean {
  return (
    error instanceof TimeoutError ||
    (error instanceof HttpErrorResponse &&
      (error.status === 0 || (error.status >= 500 && error.status < 600)))
  );
}

@Component({
  selector: 'app-login-page',
  imports: [
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    MatSuffix,
    PasswordRetryNotice,
    PasswordVisibility,
    RouterLink,
    TrimRequiredDirective,
    UiStateComponent,
  ],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage implements OnInit {
  private readonly feedback = new FormFeedback();
  private readonly authApiService = inject(AuthApiService);
  private readonly authSessionService = inject(AuthSessionService);
  private readonly demoApiService = inject(DemoApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly i18nService = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly browserWindow = this.document.defaultView;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly signInError = viewChild<UiStateComponent, ElementRef<HTMLElement>>(
    'signInError',
    {
      read: ElementRef,
    },
  );
  private readonly signInPause = viewChild<PasswordRetryNotice, ElementRef<HTMLElement>>(
    'signInPause',
    { read: ElementRef },
  );
  private readonly demoConnectionLostAt = signal<number | null>(null);
  private demoStatusRefresh?: Subscription;

  readonly text = this.i18nService.text;
  readonly demoMode = inject(RuntimeConfigService).demoMode;
  readonly restoreState = this.authSessionService.restoreState;
  readonly logoutState = this.authSessionService.logoutState;
  readonly needsSignIn = this.authSessionService.needsSignIn;
  readonly accountChanged = this.authSessionService.accountChanged;
  readonly existingSession = this.authSessionService.existingSession;
  readonly passwordChangeNotice = this.authSessionService.passwordChangeNotice;
  readonly unconfirmedSignOut = computed(
    () => this.logoutState() === 'failed' && !this.authSessionService.authenticated(),
  );
  private readonly destinationFailed = signal(false);
  readonly workspaceRecovery = computed(
    () => this.destinationFailed() && !!this.authSessionService.authenticated(),
  );
  readonly heading = computed(() => {
    const text = this.text().auth;
    if (this.demoMode()) return text.demo.title;
    if (this.accountChanged()) return text.login.accountChangedTitle;
    if (this.existingSession() || this.workspaceRecovery()) return text.login.sessionActiveTitle;
    return text.login.title;
  });
  readonly username = signal('');
  readonly passwordRetrySeconds = computed(() =>
    this.demoMode() ? 0 : this.authSessionService.passwordRetrySeconds(this.username()),
  );
  readonly password = signal('');
  readonly rememberMe = signal(false);
  readonly resuming = signal(false);
  readonly submitting = signal(false);
  readonly navigating = signal(false);
  readonly error = createLanguageResetError(this.i18nService.language);
  readonly usernameError = computed(() =>
    this.feedback.attempted() && !this.username().trim()
      ? this.text().auth.login.errors.usernameRequired
      : null,
  );
  readonly usernameErrorStateMatcher = fieldErrorMatcher(this.usernameError);
  readonly passwordError = computed(() =>
    this.feedback.attempted() && !this.password()
      ? this.text().auth.login.errors.passwordRequired
      : null,
  );
  readonly passwordErrorStateMatcher = fieldErrorMatcher(this.passwordError);
  readonly demoStatus = signal<DemoStatus | null>(null);
  readonly demoStatusFailed = signal(false);
  readonly demoResetFailed = signal(false);
  readonly loadingDemoStatus = signal(false);
  readonly resettingDemo = signal(false);
  readonly demoLoginBlocked = computed(
    () =>
      this.demoMode() &&
      (this.resettingDemo() ||
        this.demoStatus()?.resetState === 'QUEUED' ||
        this.demoConnectionLostAt() !== null),
  );
  readonly demoStatusMessage = computed(() => {
    const state = this.demoStatus()?.resetState;
    const copy = this.text().auth.demo;
    if (state === 'QUEUED') {
      return copy.resetStatus.QUEUED;
    }
    if (this.demoConnectionLostAt() !== null) {
      return copy.reconnecting;
    }
    return state && state !== 'AVAILABLE' ? copy.resetStatus[state] : null;
  });
  readonly canRequestDemoReset = computed(
    () =>
      this.demoStatus()?.resetState === 'AVAILABLE' &&
      !this.loadingDemoStatus() &&
      !this.demoStatusFailed() &&
      !this.demoLoginBlocked() &&
      !this.submitting(),
  );

  constructor() {
    if (this.route.snapshot.queryParamMap.get('reason') === ACCOUNT_DELETION_FORBIDDEN_REASON) {
      this.error.set(this.text().auth.login.errors.accountDeletionForbidden);
    }
  }

  ngOnInit(): void {
    if (this.demoMode()) {
      this.loadDemoStatus();
    } else if (this.logoutState() === 'idle') {
      void this.resumeSession(this.authSessionService.ensureRestored());
    }
  }

  retrySession(): void {
    void this.resumeSession(this.authSessionService.retryRestore());
  }

  retryLogout(): void {
    void this.authSessionService.endSession();
  }

  refreshAccount(): void {
    void this.resumeSession(this.authSessionService.acceptChangedAccount());
  }

  continueSession(): void {
    void this.resumeSession(this.authSessionService.acceptExistingSession());
  }

  openHome(): void {
    if (this.submitting() || this.logoutState() === 'pending') return;
    this.authSessionService.keepSession();
    this.error.set(null);
    this.submitting.set(true);
    void this.openWorkspace(false, '/');
  }

  enterDemo(): void {
    if (this.submitting() || this.demoLoginBlocked()) {
      return;
    }

    this.error.set(null);
    this.feedback.report(null);
    this.startLogin(
      this.authApiService
        .loginDemo()
        .pipe(tap(({ user, generation }) => this.authSessionService.loginDemo(user, generation))),
      true,
    );
  }

  submit(): void {
    if (
      this.submitting() ||
      this.demoLoginBlocked() ||
      this.passwordRetrySeconds() > 0 ||
      (!this.demoMode() &&
        (this.restoreState() !== 'ready' ||
          this.logoutState() !== 'idle' ||
          this.accountChanged() ||
          this.existingSession() ||
          this.workspaceRecovery() ||
          this.resuming()))
    ) {
      return;
    }

    this.error.set(null);
    if (!this.feedback.validate(this.usernameError, this.passwordError)) return;

    const credentials = { username: this.username().trim(), password: this.password() };
    if (this.demoMode()) {
      this.startLogin(
        this.authApiService
          .loginDemo(credentials)
          .pipe(
            tap(({ user, generation }) =>
              this.authSessionService.loginDemo(user, generation, credentials),
            ),
          ),
      );
      return;
    }

    this.startLogin(
      this.authSessionService.signIn({ ...credentials, rememberMe: this.rememberMe() }),
    );
  }

  loadDemoStatus(): void {
    if (this.loadingDemoStatus() || this.resettingDemo()) {
      return;
    }

    this.demoStatusRefresh?.unsubscribe();
    this.loadingDemoStatus.set(true);
    this.demoApiService
      .getStatus()
      .pipe(
        timeout({ first: DEMO_STATUS_TIMEOUT }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingDemoStatus.set(false)),
      )
      .subscribe({
        next: (status) => this.updateDemoStatus(status),
        error: (error: unknown) => {
          const rateLimited = error instanceof HttpErrorResponse && error.status === 429;
          if (rateLimited || isTemporaryDemoError(error)) {
            this.reconnectToDemo();
          } else {
            this.demoStatusFailed.set(true);
          }
        },
      });
  }

  requestDemoReset(): void {
    if (
      !this.canRequestDemoReset() ||
      !this.browserWindow?.confirm(this.text().auth.demo.confirmReset)
    ) {
      return;
    }

    this.demoStatusRefresh?.unsubscribe();
    this.demoResetFailed.set(false);
    this.resettingDemo.set(true);
    this.demoApiService
      .requestReset()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.resettingDemo.set(false)),
      )
      .subscribe({
        next: (status) => this.updateDemoStatus(status),
        error: (error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 429) {
            const status = error.error as DemoStatus | null;
            if (status?.resetState === 'COOLDOWN' || status?.resetState === 'LIMIT_REACHED') {
              this.updateDemoStatus(status);
              return;
            }
          }
          if (isTemporaryDemoError(error)) {
            this.reconnectToDemo();
          } else {
            this.demoResetFailed.set(true);
          }
        },
      });
  }

  formatDemoTime(instant: string): string {
    return new Intl.DateTimeFormat(this.i18nService.dateLocale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(instant));
  }

  private updateDemoStatus(status: DemoStatus): void {
    this.demoStatus.set(status);
    this.demoConnectionLostAt.set(null);
    this.demoStatusFailed.set(false);
    this.demoResetFailed.set(false);
    if (status.resetState === 'QUEUED') {
      this.scheduleDemoStatusRefresh(DEMO_STATUS_INTERVAL);
      return;
    }

    const delay = status.refreshAfterMs ?? this.legacyDemoStatusDelay(status);
    this.scheduleDemoStatusRefresh(Math.max(DEMO_STATUS_INTERVAL, delay));
  }

  private legacyDemoStatusDelay(status: DemoStatus): number {
    const nextCheck = Date.parse(status.nextScheduledCheckAt);
    const nextAvailability = status.resetAvailableAt
      ? Date.parse(status.resetAvailableAt)
      : Infinity;
    return Math.min(nextCheck, nextAvailability) - Date.now();
  }

  private reconnectToDemo(): void {
    const now = performance.now();
    const lostAt = this.demoConnectionLostAt() ?? now;
    const unavailable = now - lostAt >= DEMO_RECONNECT_WINDOW;
    this.demoConnectionLostAt.set(lostAt);
    this.demoStatusFailed.set(unavailable);
    this.demoResetFailed.set(false);
    this.scheduleDemoStatusRefresh(unavailable ? DEMO_UNAVAILABLE_INTERVAL : DEMO_STATUS_INTERVAL);
  }

  private scheduleDemoStatusRefresh(delay: number): void {
    this.demoStatusRefresh?.unsubscribe();
    this.demoStatusRefresh = timer(delay)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadDemoStatus());
  }

  private startLogin(login: Observable<unknown>, quickLogin = false): void {
    const submittedFrom = this.document.activeElement;
    this.submitting.set(true);
    login.subscribe({
      next: () => {
        this.password.set('');
        void this.openWorkspace(true);
      },
      error: (error: unknown) => {
        if (this.destroyRef.destroyed) return;
        if (this.demoMode() && isTemporaryDemoError(error)) {
          this.reconnectToDemo();
        } else if (this.accountChanged() || this.existingSession()) {
          this.password.set('');
        } else if (error instanceof StaffPasswordPaused) {
          this.revealSignInFeedback(submittedFrom);
        } else {
          this.error.set(this.getLoginErrorMessage(error, quickLogin));
          if (!this.demoMode()) this.revealSignInFeedback(submittedFrom);
        }
        this.submitting.set(false);
      },
    });
  }

  private revealSignInFeedback(submittedFrom: Element | null): void {
    afterNextRender(
      {
        write: () => {
          const notice = (this.signInPause() ?? this.signInError())?.nativeElement;
          if (!notice) return;

          const { activeElement, body } = this.document;
          if (
            activeElement !== body &&
            (activeElement !== submittedFrom || !activeElement?.closest('.login-form'))
          ) {
            return;
          }

          if (activeElement === body || activeElement?.matches('button[type="submit"]')) {
            notice
              .querySelector<HTMLElement>('[role="alert"], [role="status"]')
              ?.focus({ preventScroll: true });
          }
          notice.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        },
      },
      { injector: this.injector },
    );
  }

  private async resumeSession(restored: Promise<unknown>): Promise<void> {
    if (
      this.submitting() ||
      (this.restoreState() === 'ready' && !this.authSessionService.authenticated())
    )
      return;
    this.resuming.set(true);
    try {
      await restored;
      if (!this.destroyRef.destroyed && this.authSessionService.authenticated()) {
        this.submitting.set(true);
        await this.openWorkspace(false);
      }
    } finally {
      if (!this.destroyRef.destroyed) this.resuming.set(false);
    }
  }

  private async openWorkspace(
    newSignIn: boolean,
    destination = this.destinationFailed() && !this.demoMode() ? '/' : this.getReturnUrl(),
  ): Promise<void> {
    const session = this.authSessionService.authenticated();
    if (this.destroyRef.destroyed) {
      if (newSignIn && session) await this.authSessionService.cancelSignIn(session);
      return;
    }

    this.navigating.set(true);
    // Keep ownership of the same attempt if a guard redirects it to practice.
    const attempt = {};
    const deadline = setTimeout(() => {
      const active = this.router.currentNavigation();
      if (active?.extras.info === attempt) active.abort();
    }, WORKSPACE_NAVIGATION_TIMEOUT);
    const unregisterCleanup = this.destroyRef.onDestroy(() => clearTimeout(deadline));
    try {
      await this.router.navigateByUrl(destination, { replaceUrl: true, info: attempt });
    } catch {
      // Route details are irrelevant to the person signing in.
    } finally {
      clearTimeout(deadline);
      unregisterCleanup();
    }

    if (!isLoginRoute(this.router.url)) return;
    if (newSignIn && session) {
      await this.authSessionService.cancelSignIn(session);
    }
    if (this.destroyRef.destroyed) return;
    this.recoverFromNavigationFailure();
  }

  private getReturnUrl(): string {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url?.startsWith('/') && !url.startsWith('//') && !isLoginRoute(url) ? url : '/';
  }

  private recoverFromNavigationFailure(): void {
    this.destinationFailed.set(true);
    if (
      !this.workspaceRecovery() &&
      !this.accountChanged() &&
      !this.existingSession() &&
      !this.unconfirmedSignOut()
    ) {
      this.error.set(this.text().auth.login.errors.loginFailed);
    }
    this.navigating.set(false);
    this.submitting.set(false);
  }

  private getLoginErrorMessage(error: unknown, quickLogin: boolean): string {
    if (!quickLogin && error instanceof HttpErrorResponse && error.status === 401) {
      return this.text().auth.login.errors.invalidCredentials;
    }

    return this.text().auth.login.errors.loginFailed;
  }
}
