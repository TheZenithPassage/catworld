import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { fieldErrorMatcher, FormFeedback } from '../../../../shared/forms/form-field-error';

const COPY = {
  es: {
    title: 'Recuperar mi contraseña',
    intro: 'Ingresá tu usuario de CatWorld para pedir un enlace de recuperación.',
    accepted:
      'Si podemos enviarte un enlace, va a llegar a tu correo de recuperación. Revisá también el correo no deseado.',
    uncertain: 'No pudimos confirmar la solicitud. Revisá tu correo antes de volver a intentarlo.',
    submit: 'Pedir enlace de recuperación',
    working: 'Enviando solicitud…',
    back: 'Volver al inicio de sesión',
  },
  en: {
    title: 'Recover my password',
    intro: 'Enter your CatWorld username to request a recovery link.',
    accepted:
      'If we can send a link, it will arrive in your recovery email. Check your spam folder too.',
    uncertain: 'We couldn’t confirm the request. Check your email before trying again.',
    submit: 'Request a recovery link',
    working: 'Sending request…',
    back: 'Back to sign-in',
  },
};

@Component({
  selector: 'app-request-password-reset-page',
  imports: [FormsModule, MatButton, MatError, MatFormField, MatInput, MatLabel, RouterLink],
  template: `
    <section class="cw-page password-recovery">
      <h1>{{ text().title }}</h1>
      @if (state() === 'accepted') {
        <p role="status" tabindex="-1">{{ text().accepted }}</p>
      } @else {
        <p>{{ text().intro }}</p>
        <form (ngSubmit)="request()" [attr.aria-busy]="state() === 'working'">
          @if (state() === 'uncertain') {
            <p role="alert" tabindex="-1">{{ text().uncertain }}</p>
          }
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ authCopy().username }}</mat-label>
            <input
              matInput
              type="text"
              name="username"
              autocomplete="username"
              maxlength="255"
              required
              [ngModel]="username()"
              (ngModelChange)="username.set($event)"
              [readonly]="state() === 'working'"
              [errorStateMatcher]="usernameMatcher"
            />
            @if (usernameError(); as error) {
              <mat-error>{{ error }}</mat-error>
            }
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="state() === 'working'">
            {{ state() === 'working' ? text().working : text().submit }}
          </button>
        </form>
      }
      <a class="back-link" mat-button routerLink="/login">{{ text().back }}</a>
    </section>
  `,
  styleUrl: './password-recovery-page.scss',
})
export class RequestPasswordResetPage {
  private readonly feedback = new FormFeedback();
  private readonly i18n = inject(I18nService);
  private readonly api = inject(AuthApiService);
  private readonly destroy = inject(DestroyRef);

  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected readonly authCopy = computed(() => this.i18n.text().auth.login);
  protected readonly username = signal('');
  protected readonly state = signal<'ready' | 'working' | 'accepted' | 'uncertain'>('ready');
  protected readonly usernameError = computed(() =>
    this.feedback.attempted() && !this.username().trim()
      ? this.authCopy().errors.usernameRequired
      : null,
  );
  protected readonly usernameMatcher = fieldErrorMatcher(this.usernameError);

  protected async request(): Promise<void> {
    if (this.state() === 'working' || this.state() === 'accepted') return;
    if (!this.feedback.validate(this.usernameError)) return;
    this.state.set('working');
    try {
      await firstValueFrom(this.api.requestPasswordReset(this.username(), this.i18n.language()));
      if (this.destroy.destroyed) return;
      this.state.set('accepted');
      this.feedback.report('[role="status"]');
    } catch {
      if (this.destroy.destroyed) return;
      this.state.set('uncertain');
      this.feedback.revealFirstError();
    }
  }
}
