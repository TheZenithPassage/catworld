import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatHint, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { StaffPasswordPaused } from '../../../../core/auth/staff-password-pause';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { PasswordRetryNotice } from '../../../../shared/forms/password-retry-notice';
import { PasswordVisibility } from '../../../../shared/forms/password-visibility';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';

const COPY = {
  es: {
    title: 'Cambiar mi contraseña',
    intro:
      'Vas a volver a ingresar con la contraseña nueva. También se cerrará tu sesión en los demás dispositivos.',
    current: 'Contraseña actual',
    next: 'Contraseña nueva',
    confirmation: 'Repetir la contraseña nueva',
    currentRequired: 'Ingresá tu contraseña actual.',
    currentIncorrect: 'La contraseña actual es incorrecta.',
    mismatch: 'Las contraseñas nuevas no coinciden.',
    mustDiffer: 'Elegí una contraseña distinta de la actual.',
    failed:
      'No pudimos confirmar el cambio. Si tenés que volver a ingresar, probá con la contraseña nueva.',
    submit: 'Cambiar contraseña',
    submitting: 'Cambiando contraseña…',
    cancel: 'Volver a Configuración',
  },
  en: {
    title: 'Change my password',
    intro:
      'You’ll sign in again with your new password. You’ll also be signed out on your other devices.',
    current: 'Current password',
    next: 'New password',
    confirmation: 'Repeat new password',
    currentRequired: 'Enter your current password.',
    currentIncorrect: 'The current password is incorrect.',
    mismatch: 'The new passwords do not match.',
    mustDiffer: 'Choose a password different from your current one.',
    failed: 'We couldn’t confirm the change. If asked to sign in again, try your new password.',
    submit: 'Change password',
    submitting: 'Changing password…',
    cancel: 'Back to Settings',
  },
};

@Component({
  selector: 'app-change-password-page',
  imports: [
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatSuffix,
    PasswordRetryNotice,
    PasswordVisibility,
    RouterLink,
    UiStateComponent,
  ],
  templateUrl: './change-password-page.html',
  styleUrl: './change-password-page.scss',
})
export class ChangePasswordPage {
  private readonly feedback = new FormFeedback();
  private readonly auth = inject(AuthSessionService);
  private readonly i18n = inject(I18nService);
  private readonly destroy = inject(DestroyRef);
  private readonly currentIncorrect = signal(false);
  private readonly passwordPolicyError = signal<string | null>(null);

  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected readonly passwordHint = computed(() => this.i18n.text().accounts.create.passwordHint);
  protected readonly username = computed(() => this.auth.authenticated()?.username ?? '');
  protected readonly current = signal('');
  protected readonly password = signal('');
  protected readonly confirmation = signal('');
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected readonly pauseSeconds = this.auth.unlockRetrySeconds;

  protected readonly currentError = computed(() => {
    if (this.currentIncorrect()) return this.text().currentIncorrect;
    return this.feedback.attempted() && !this.current() ? this.text().currentRequired : null;
  });
  protected readonly passwordError = computed(() => {
    const policy = this.i18n.text().accounts.create.passwordPolicy;
    const error = this.passwordPolicyError();
    if (error === 'PASSWORD_MUST_DIFFER') return this.text().mustDiffer;
    if (error && Object.hasOwn(policy, error)) return policy[error as keyof typeof policy];
    return this.feedback.attempted() && !this.password() ? policy.PASSWORD_REQUIRED : null;
  });
  protected readonly confirmationError = computed(() =>
    this.feedback.attempted() && this.confirmation() !== this.password()
      ? this.text().mismatch
      : null,
  );
  protected readonly currentMatcher = fieldErrorMatcher(this.currentError);
  protected readonly passwordMatcher = fieldErrorMatcher(this.passwordError);
  protected readonly confirmationMatcher = fieldErrorMatcher(this.confirmationError);

  protected setCurrent(value: string): void {
    this.currentIncorrect.set(false);
    if (this.passwordPolicyError() === 'PASSWORD_MUST_DIFFER') this.passwordPolicyError.set(null);
    this.current.set(value);
  }

  protected setPassword(value: string): void {
    this.passwordPolicyError.set(null);
    this.password.set(value);
  }

  protected async save(): Promise<void> {
    if (this.saving() || this.pauseSeconds()) return;
    if (!this.feedback.validate(this.currentError, this.passwordError, this.confirmationError))
      return;
    this.failed.set(false);
    this.saving.set(true);
    try {
      await this.auth.changePassword({
        currentPassword: this.current(),
        password: this.password(),
        confirmation: this.confirmation(),
      });
    } catch (error) {
      if (this.destroy.destroyed) return;
      if (error instanceof StaffPasswordPaused) {
        this.feedback.report('app-password-retry-notice [role="status"]');
        return;
      }
      if (error instanceof HttpErrorResponse && error.status === 400) {
        if (error.error?.currentPassword === 'CURRENT_PASSWORD_INCORRECT') {
          this.currentIncorrect.set(true);
          this.feedback.revealFirstError();
          return;
        }
        if (typeof error.error?.password === 'string') {
          this.passwordPolicyError.set(error.error.password);
          this.feedback.revealFirstError();
          return;
        }
      }
      this.failed.set(true);
      this.feedback.revealFirstError();
    } finally {
      this.saving.set(false);
    }
  }
}
