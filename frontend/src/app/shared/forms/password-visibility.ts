import { Component, computed, effect, inject, input, signal } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';

@Component({
  selector: 'button[appPasswordVisibility]',
  host: {
    type: 'button',
    '[attr.aria-controls]': 'field().id',
    '[attr.aria-label]': 'text().show',
    '[attr.aria-pressed]': 'revealed()',
    '[title]': 'revealed() ? text().hide : text().show',
    '[disabled]': 'blocked()',
    '(click)': 'toggle($event)',
    '(mousedown)': 'keepFieldFocus($event)',
    '(document:visibilitychange)': 'hide()',
    '(window:blur)': 'hide()',
    '(window:pagehide)': 'hide()',
  },
  template: `
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
      @if (revealed()) {
        <path
          d="m3 3 18 18M10 10a3 3 0 0 0 4 4M9 5.5a11 11 0 0 1 3-.5c6 0 10 7 10 7a15 15 0 0 1-3 3.5M6 6.5C3.5 8.5 2 12 2 12s4 7 10 7a10 10 0 0 0 4.5-1.2"
        />
      } @else {
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 2.75rem;
      block-size: 2.75rem;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      cursor: pointer;
    }

    :host(:hover:not(:disabled)),
    :host([aria-pressed='true']) {
      background: var(--color-surface-muted);
      color: var(--color-text-heading);
    }

    :host(:focus-visible) {
      outline: 2px solid var(--color-plum);
      outline-offset: -2px;
    }

    :host(:disabled) {
      opacity: 0.6;
      cursor: default;
    }

    svg {
      inline-size: 1.25rem;
      block-size: 1.25rem;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class PasswordVisibility {
  readonly field = input.required<HTMLInputElement>({ alias: 'appPasswordVisibility' });
  readonly blocked = input(false, { alias: 'passwordVisibilityDisabled' });
  private readonly i18n = inject(I18nService);
  protected readonly text = computed(() => this.i18n.text().auth.passwordVisibility);
  protected readonly revealed = signal(false);

  constructor() {
    effect((onCleanup) => {
      const field = this.field();
      this.hide();
      // Re-mask before Angular or the browser handles the form submission.
      const form = field.form;
      const conceal = () => this.hide();
      form?.addEventListener('submit', conceal, true);
      onCleanup(() => form?.removeEventListener('submit', conceal, true));
    });

    effect(() => {
      if (this.blocked()) this.hide();
    });
  }

  protected toggle(event: MouseEvent): void {
    // A Material field handles container clicks by moving focus to its input.
    event.stopPropagation();
    if (!this.blocked()) this.setVisibility(!this.revealed());
  }

  protected keepFieldFocus(event: MouseEvent): void {
    const field = this.field();
    if (event.button === 0 && field.ownerDocument.activeElement === field) event.preventDefault();
  }

  protected hide(): void {
    this.setVisibility(false);
  }

  private setVisibility(reveal: boolean): void {
    const field = this.field();
    const type = reveal ? 'text' : 'password';
    if (field.type !== type) {
      const { selectionStart, selectionEnd, selectionDirection } = field;
      field.type = type;
      if (selectionStart !== null && selectionEnd !== null) {
        field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
      }
    }
    this.revealed.set(reveal);
  }
}
