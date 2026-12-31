import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { I18nService } from '../../../../core/i18n/i18n.service';

const COPY = {
  es: {
    title: 'Verificar correo de recuperación',
    ready:
      'Confirmá que tenés acceso a este correo para usarlo en la recuperación de tu cuenta de CatWorld.',
    confirming: 'Verificando…',
    confirmed: 'El correo quedó verificado.',
    invalid:
      'El enlace ya no está disponible. Consultá el estado en Configuración o pedí un enlace nuevo.',
    uncertain: 'No pudimos confirmar el resultado. Consultá el estado en Configuración.',
    confirm: 'Confirmar correo',
    back: 'Ir a Configuración',
  },
  en: {
    title: 'Verify recovery email',
    ready:
      'Confirm that you can access this email address to use it for CatWorld account recovery.',
    confirming: 'Verifying…',
    confirmed: 'Your email address is verified.',
    invalid:
      'This link is no longer available. Check the status in Settings or request a new link.',
    uncertain: 'We couldn’t confirm the result. Check the status in Settings.',
    confirm: 'Confirm email address',
    back: 'Go to Settings',
  },
};

@Component({
  selector: 'app-verify-recovery-email-page',
  imports: [MatButton, RouterLink],
  template: `
    <section class="cw-page verification-page">
      <h1>{{ text().title }}</h1>
      <p role="status">{{ text()[state()] }}</p>
      <div class="form-actions">
        @if (state() === 'ready' || state() === 'confirming') {
          <button
            mat-flat-button
            type="button"
            [disabled]="state() === 'confirming'"
            (click)="confirm()"
          >
            {{ text().confirm }}
          </button>
        }
        <a mat-stroked-button routerLink="/settings/recovery-email">{{ text().back }}</a>
      </div>
    </section>
  `,
  styles: `
    .verification-page {
      max-inline-size: 32rem;
      margin-inline: auto;
    }
    .form-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    .form-actions > :is(button, a) {
      flex: 1 1 12rem;
      block-size: auto;
      min-block-size: 2.75rem;
      white-space: normal;
    }
  `,
})
export class VerifyRecoveryEmailPage {
  private readonly i18n = inject(I18nService);
  private readonly api = inject(AuthApiService);
  private readonly destroy = inject(DestroyRef);
  private token = inject(ActivatedRoute).snapshot.fragment;

  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected readonly state = signal<'ready' | 'confirming' | 'confirmed' | 'invalid' | 'uncertain'>(
    this.token ? 'ready' : 'invalid',
  );

  constructor() {
    // Keep the link proof out of navigation history and out of server request URLs.
    if (this.token) inject(Location).replaceState('/login/verify-recovery-email');
  }

  protected async confirm(): Promise<void> {
    if (this.state() !== 'ready' || !this.token) return;
    const token = this.token;
    this.token = null;
    this.state.set('confirming');
    try {
      await firstValueFrom(this.api.verifyRecoveryEmail(token));
      if (!this.destroy.destroyed) this.state.set('confirmed');
    } catch (error) {
      if (!this.destroy.destroyed) {
        this.state.set(
          error instanceof HttpErrorResponse && error.status === 400 ? 'invalid' : 'uncertain',
        );
      }
    }
  }
}
