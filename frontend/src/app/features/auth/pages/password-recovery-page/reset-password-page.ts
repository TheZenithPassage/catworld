import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatHint, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';
import { PasswordVisibility } from '../../../../shared/forms/password-visibility';

const COPY = {
  es: {
    title: 'Elegir una contraseña nueva',
    intro:
      'Guardá tu contraseña nueva para volver a ingresar. Se cerrarán las otras sesiones de tu cuenta.',
    password: 'Contraseña nueva',
    confirmation: 'Repetir la contraseña nueva',
    mismatch: 'Las contraseñas nuevas no coinciden.',
    invalid: 'El enlace ya no está disponible. Pedí un enlace nuevo para recuperar tu contraseña.',
    uncertain: 'No pudimos confirmar el cambio. Probá ingresar con la contraseña nueva.',
    confirmed: 'Cambiaste tu contraseña. Volvé a ingresar con la nueva.',
    save: 'Guardar contraseña nueva',
    saving: 'Guardando…',
    anotherLink: 'Pedir otro enlace',
    back: 'Volver al inicio de sesión',
  },
  en: {
    title: 'Choose a new password',
    intro: 'Save your new password to sign in again. Your other sessions will be signed out.',
    password: 'New password',
    confirmation: 'Repeat new password',
    mismatch: 'The new passwords do not match.',
    invalid: 'This link is no longer available. Request a new link to recover your password.',
    uncertain: 'We couldn’t confirm the change. Try signing in with the new password.',
    confirmed: 'Your password has changed. Sign in with the new password.',
    save: 'Save new password',
    saving: 'Saving…',
    anotherLink: 'Request another link',
    back: 'Back to sign-in',
  },
};

@Component({
  selector: 'app-reset-password-page',
  imports: [
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatSuffix,
    PasswordVisibility,
    RouterLink,
  ],
  templateUrl: './reset-password-page.html',
  styleUrl: './password-recovery-page.scss',
})
export class ResetPasswordPage {
  private readonly feedback = new FormFeedback();
  private readonly i18n = inject(I18nService);
  private readonly api = inject(AuthApiService);
  private readonly destroy = inject(DestroyRef);
  private readonly policyError = signal<string | null>(null);
  private token = inject(ActivatedRoute).snapshot.fragment;

  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected readonly passwordHint = computed(() => this.i18n.text().accounts.create.passwordHint);
  protected readonly state = signal<'ready' | 'saving' | 'confirmed' | 'invalid' | 'uncertain'>(
    this.token ? 'ready' : 'invalid',
  );
  protected readonly password = signal('');
  protected readonly confirmation = signal('');
  protected readonly passwordError = computed(() => {
    const policy = this.i18n.text().accounts.create.passwordPolicy;
    const error = this.policyError();
    if (error && Object.hasOwn(policy, error)) return policy[error as keyof typeof policy];
    return this.feedback.attempted() && !this.password() ? policy.PASSWORD_REQUIRED : null;
  });
  protected readonly confirmationError = computed(() =>
    this.feedback.attempted() && this.confirmation() !== this.password()
      ? this.text().mismatch
      : null,
  );
  protected readonly passwordMatcher = fieldErrorMatcher(this.passwordError);
  protected readonly confirmationMatcher = fieldErrorMatcher(this.confirmationError);

  constructor() {
    if (this.token) inject(Location).replaceState('/login/reset-password');
  }

  protected setPassword(value: string): void {
    this.policyError.set(null);
    this.password.set(value);
  }

  protected async save(): Promise<void> {
    if (this.state() !== 'ready' || !this.token) return;
    if (!this.feedback.validate(this.passwordError, this.confirmationError)) return;
    this.state.set('saving');
    try {
      await firstValueFrom(
        this.api.resetPassword(this.token, this.password(), this.confirmation()),
      );
      if (!this.destroy.destroyed) this.finish('confirmed');
    } catch (error) {
      if (this.destroy.destroyed) return;
      if (error instanceof HttpErrorResponse && error.status === 400) {
        if (error.error?.error === 'PASSWORD_RESET_LINK_INVALID') {
          this.finish('invalid');
          return;
        }
        const code = error.error?.password;
        if (
          typeof code === 'string' &&
          Object.hasOwn(this.i18n.text().accounts.create.passwordPolicy, code)
        ) {
          this.policyError.set(code);
          this.state.set('ready');
          this.feedback.revealFirstError();
          return;
        }
      }
      this.finish('uncertain');
    }
  }

  private finish(state: 'confirmed' | 'invalid' | 'uncertain'): void {
    this.token = null;
    this.password.set('');
    this.confirmation.set('');
    this.state.set(state);
    this.feedback.report('[role="status"]');
  }
}
