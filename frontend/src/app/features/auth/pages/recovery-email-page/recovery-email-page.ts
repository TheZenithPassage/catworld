import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { RecoveryEmailState } from '../../../../core/auth/auth.model';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { PasswordRetryNotice } from '../../../../shared/forms/password-retry-notice';
import { PasswordVisibility } from '../../../../shared/forms/password-visibility';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';

const COPY = {
  es: {
    title: 'Correo de recuperación',
    intro: 'Verificá una dirección a la que tengas acceso. Podrás usarla si olvidás tu contraseña.',
    verified: 'Correo verificado',
    noAddress: 'Todavía no hay un correo verificado.',
    pending: 'Correo pendiente de verificación',
    verifyInstructions:
      'Abrí el enlace que recibiste y confirmá la dirección. Después podés consultar el estado acá.',
    email: 'Dirección de correo',
    emailError: 'Ingresá una sola dirección de correo válida.',
    current: 'Contraseña actual',
    currentRequired: 'Ingresá tu contraseña actual.',
    currentIncorrect: 'La contraseña actual es incorrecta.',
    send: 'Enviar enlace de verificación',
    sending: 'Enviando enlace…',
    refresh: 'Comprobar verificación',
    cancel: 'Volver a Configuración',
    loading: 'Consultando el correo de recuperación…',
    unavailable: 'El envío de correo todavía no está habilitado en esta instalación.',
    loadFailed: 'No pudimos consultar el correo de recuperación.',
    sendFailed: 'No pudimos confirmar el envío. Revisá tu correo antes de volver a intentarlo.',
    sendPaused: 'Esperá un minuto antes de pedir otro enlace.',
    retry: 'Volver a intentar',
  },
  en: {
    title: 'Recovery email',
    intro: 'Verify an email address you can access. You can use it if you forget your password.',
    verified: 'Verified email',
    noAddress: 'There’s no verified email yet.',
    pending: 'Email pending verification',
    verifyInstructions:
      'Open the link we sent and confirm the address. You can then check its status here.',
    email: 'Email address',
    emailError: 'Enter one valid email address.',
    current: 'Current password',
    currentRequired: 'Enter your current password.',
    currentIncorrect: 'The current password is incorrect.',
    send: 'Send verification link',
    sending: 'Sending link…',
    refresh: 'Check verification',
    cancel: 'Back to Settings',
    loading: 'Checking your recovery email…',
    unavailable: 'Email delivery hasn’t been enabled for this installation yet.',
    loadFailed: 'We couldn’t check your recovery email.',
    sendFailed: 'We couldn’t confirm delivery. Check your email before trying again.',
    sendPaused: 'Wait a minute before requesting another link.',
    retry: 'Try again',
  },
};

@Component({
  selector: 'app-recovery-email-page',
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
    UiStateComponent,
  ],
  templateUrl: './recovery-email-page.html',
  styleUrl: './recovery-email-page.scss',
})
export class RecoveryEmailPage implements OnInit {
  private readonly feedback = new FormFeedback();
  private readonly auth = inject(AuthSessionService);
  private readonly api = inject(AuthApiService);
  private readonly i18n = inject(I18nService);
  private readonly destroy = inject(DestroyRef);
  private readonly invalidEmail = signal(false);
  private readonly incorrectPassword = signal(false);

  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected readonly state = signal<RecoveryEmailState | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly sending = signal(false);
  protected readonly sendFailure = signal<'sendFailed' | 'sendPaused' | 'unavailable' | null>(null);
  protected readonly email = signal('');
  protected readonly current = signal('');
  protected readonly pauseSeconds = this.auth.unlockRetrySeconds;

  protected readonly emailError = computed(() =>
    this.invalidEmail() || (this.feedback.attempted() && !this.email().trim())
      ? this.text().emailError
      : null,
  );
  protected readonly currentError = computed(() => {
    if (this.incorrectPassword()) return this.text().currentIncorrect;
    return this.feedback.attempted() && !this.current() ? this.text().currentRequired : null;
  });
  protected readonly emailMatcher = fieldErrorMatcher(this.emailError);
  protected readonly currentMatcher = fieldErrorMatcher(this.currentError);

  ngOnInit(): void {
    void this.refresh();
  }

  protected setEmail(value: string): void {
    this.invalidEmail.set(false);
    this.email.set(value);
  }

  protected setCurrent(value: string): void {
    this.incorrectPassword.set(false);
    this.current.set(value);
  }

  protected async refresh(): Promise<void> {
    if (this.loading() || this.sending()) return;
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const state = await firstValueFrom(this.api.getRecoveryEmail());
      if (this.destroy.destroyed) return;
      this.state.set(state);
      if (!this.email() && state.address.pendingEmail) this.email.set(state.address.pendingEmail);
      if (state.address.verifiedEmail === this.email().trim()) this.sendFailure.set(null);
    } catch {
      if (!this.destroy.destroyed) this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected async send(): Promise<void> {
    if (!this.state()?.available || this.sending() || this.loading() || this.pauseSeconds()) return;
    if (!this.feedback.validate(this.emailError, this.currentError)) return;
    this.sendFailure.set(null);
    this.sending.set(true);
    try {
      const result = await firstValueFrom(
        this.api.requestRecoveryEmail(this.email(), this.current(), this.i18n.language()),
      );
      if (!this.destroy.destroyed) this.state.set(result);
    } catch (error) {
      if (this.destroy.destroyed) return;
      if (this.auth.observeCurrentPasswordPause(error)) {
        this.feedback.report('app-password-retry-notice [role="status"]');
        return;
      }
      if (error instanceof HttpErrorResponse && error.status === 400) {
        this.invalidEmail.set(error.error?.email === 'RECOVERY_EMAIL_INVALID');
        this.incorrectPassword.set(error.error?.currentPassword === 'CURRENT_PASSWORD_INCORRECT');
        if (this.invalidEmail() || this.incorrectPassword()) {
          this.feedback.revealFirstError();
          return;
        }
      }
      const code = error instanceof HttpErrorResponse ? error.error?.error : null;
      this.sendFailure.set(
        code === 'RECOVERY_EMAIL_COOLDOWN'
          ? 'sendPaused'
          : code === 'RECOVERY_MAIL_UNAVAILABLE'
            ? 'unavailable'
            : 'sendFailed',
      );
      this.feedback.revealFirstError();
    } finally {
      this.current.set('');
      this.sending.set(false);
    }
  }
}
