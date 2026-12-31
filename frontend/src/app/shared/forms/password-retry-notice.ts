import { Component, computed, inject, input } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';

@Component({
  selector: 'app-password-retry-notice',
  template: `
    <span role="status" tabindex="-1">{{ text().paused }}</span>
    <span role="timer">{{ text().tryAgainIn(seconds()) }}</span>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.15rem;
      padding: 0.55rem 0.75rem;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
      color: var(--color-text);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }
  `,
})
export class PasswordRetryNotice {
  readonly seconds = input.required<number>();
  private readonly i18n = inject(I18nService);
  protected readonly text = computed(() => this.i18n.text().auth.passwordRetry);
}
