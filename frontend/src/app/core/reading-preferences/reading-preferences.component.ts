import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AuthSessionService } from '../auth/auth-session.service';
import { RuntimeConfigService } from '../config/runtime-config.service';
import { I18nService } from '../i18n/i18n.service';
import { PracticeAccess } from '../practice/practice-access';
import { HelpPreferences } from '../../shared/guidance/guidance';
import { ReadingFont, ReadingPreferencesService, ReadingSize } from './reading-preferences.service';

const COPY = {
  es: {
    page: 'Configuración',
    title: 'Preferencias de lectura',
    size: 'Tamaño del texto',
    normal: 'Normal',
    large: 'Grande',
    larger: 'Más grande',
    font: 'Tipo de letra',
    default: 'Habitual',
    sans: 'Sin serifas',
    serif: 'Con serifas',
    reset: 'Restablecer lectura',
    context: 'Mostrar ayuda contextual',
    password: 'Cambiar mi contraseña',
    recovery: 'Correo de recuperación',
  },
  en: {
    page: 'Settings',
    title: 'Reading preferences',
    size: 'Text size',
    normal: 'Normal',
    large: 'Large',
    larger: 'Larger',
    font: 'Font',
    default: 'Default',
    sans: 'Sans serif',
    serif: 'Serif',
    reset: 'Reset reading preferences',
    context: 'Show contextual help',
    password: 'Change my password',
    recovery: 'Recovery email',
  },
};

@Component({
  selector: 'app-reading-preferences',
  standalone: true,
  imports: [MatButton, RouterLink],
  template: `
    <h1>{{ text().page }}</h1>
    <section class="reading-preferences" [attr.aria-label]="text().title">
      <h2>{{ text().title }}</h2>
      <label for="reading-size">{{ text().size }}</label>
      <select id="reading-size" [value]="preferences.preferences().size" (change)="setSize($event)">
        <option value="normal">{{ text().normal }}</option>
        <option value="large">{{ text().large }}</option>
        <option value="larger">{{ text().larger }}</option>
      </select>
      <label for="reading-font">{{ text().font }}</label>
      <select id="reading-font" [value]="preferences.preferences().font" (change)="setFont($event)">
        <option value="default">{{ text().default }}</option>
        <option value="sans">{{ text().sans }}</option>
        <option value="serif">{{ text().serif }}</option>
      </select>
      <button mat-stroked-button type="button" (click)="preferences.reset()">
        {{ text().reset }}
      </button>
    </section>
    <label class="help-preference">
      <input type="checkbox" [checked]="showContext()" (change)="setContext($event)" />
      {{ text().context }}
    </label>
    @if (showPrivateAccountSettings()) {
      <div class="account-settings">
        <a mat-stroked-button routerLink="/settings/password">{{ text().password }}</a>
        <a mat-stroked-button routerLink="/settings/recovery-email">{{ text().recovery }}</a>
      </div>
    }
  `,
  styles: [
    `
      .reading-preferences {
        display: grid;
        gap: 0.65rem;
        max-inline-size: 30rem;
        padding: clamp(0.65rem, 3vw, 1.15rem);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        background: var(--color-surface);
      }
      h2 {
        font-size: 1.1rem;
        margin: 0 0 0.25rem;
      }
      select,
      button {
        font: inherit;
        max-width: 100%;
        padding: 0.5rem;
      }
      select {
        color: var(--color-text);
        background: var(--color-surface);
        border: 1px solid var(--color-border-strong);
        border-radius: 0.4rem;
      }
      button {
        justify-self: start;
        margin-block-start: 0.5rem;
        min-block-size: 2.75rem;
        block-size: auto;
        white-space: normal;
      }
      .help-preference {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin-block-start: 1rem;
        min-block-size: 2.75rem;
      }
      .account-settings {
        display: flex;
        gap: 0.75rem;
        flex-wrap: wrap;
        margin-block-start: 1rem;
      }
      .account-settings a {
        max-inline-size: 100%;
        block-size: auto;
        min-block-size: 2.75rem;
        white-space: normal;
      }
      @media (max-width: 440px) {
        button {
          inline-size: 100%;
        }
      }
    `,
  ],
})
export class ReadingPreferencesComponent {
  protected readonly preferences = inject(ReadingPreferencesService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthSessionService);
  private readonly help = inject(HelpPreferences);
  private readonly runtime = inject(RuntimeConfigService);
  private readonly practice = inject(PracticeAccess);
  private readonly user = computed(() => this.auth.authenticated()?.username ?? '');
  protected readonly showContext = computed(() => !this.help.contextHidden(this.user()));
  protected readonly showPrivateAccountSettings = computed(
    () => !this.runtime.demoMode() && !this.practice.active(),
  );
  protected readonly text = computed(() => COPY[this.i18n.language()]);
  protected setSize(event: Event): void {
    this.preferences.setSize((event.target as HTMLSelectElement).value as ReadingSize);
  }
  protected setFont(event: Event): void {
    this.preferences.setFont((event.target as HTMLSelectElement).value as ReadingFont);
  }
  protected setContext(event: Event): void {
    this.help.setContextHidden(this.user(), !(event.target as HTMLInputElement).checked);
  }
}
