import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { I18nService } from '../../core/i18n/i18n.service';

// Keep the native field in charge of typing, constraints, validation and form bindings.
@Component({
  selector: 'app-temporal-picker',
  imports: [MatIconButton],
  template: `
    <button
      mat-icon-button
      type="button"
      aria-haspopup="dialog"
      [disabled]="field().disabled || field().readOnly"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="!!dialogId()"
      [attr.aria-controls]="dialogId()"
      (click)="open()"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        @if (field().getAttribute('type') === 'time') {
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6v6l4 2" />
        } @else {
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M7.5 3v4m9-4v4M3 10h18m-13 5h2m4 0h2" />
        }
      </svg>
    </button>
  `,
  styles: `
    :host,
    button {
      display: grid;
      place-items: center;
    }
    button {
      color: var(--color-text-heading);
    }
    svg {
      width: 1.3rem;
      height: 1.3rem;
    }
    @media (max-width: 16rem) {
      button {
        width: 2rem;
        padding-inline: 0;
      }
      svg {
        width: 1.15rem;
      }
    }
  `,
})
export class TemporalPicker {
  readonly field = input.required<HTMLInputElement>();
  protected readonly dialogId = signal<string | null>(null);
  private readonly i18n = inject(I18nService);
  private readonly dialogs = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  protected label() {
    const es = this.i18n.language() === 'es';
    const name = this.field().labels?.[0]?.textContent?.trim();
    return (es ? 'Elegir ' : 'Choose ') + (name || (es ? 'fecha' : 'date'));
  }

  protected async open() {
    const field = this.field();
    const { TemporalDialog } = await import('./temporal-dialog');
    if (this.destroyRef.destroyed || this.dialogId() || field.disabled || field.readOnly) return;
    const ref = this.dialogs.open(TemporalDialog, {
      data: { field, label: field.labels?.[0]?.textContent?.trim() || this.label() },
      width: '23rem',
      maxWidth: 'calc(100vw - 1rem)',
      maxHeight: 'calc(100dvh - 1rem)',
      autoFocus: 'first-heading',
    });
    this.dialogId.set(ref.id);
    const unregister = this.destroyRef.onDestroy(() => ref.close());
    ref.afterClosed().subscribe((value: string | undefined) => {
      unregister();
      this.dialogId.set(null);
      if (!value || !field.isConnected || field.disabled || field.readOnly) return;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
}
