import { afterNextRender, ElementRef, inject, Injector, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import type { ErrorStateMatcher } from '@angular/material/core';
import type { AppTranslations } from '../../core/i18n/app-translations';

const INVALID_MATERIAL_FIELD =
  'mat-form-field:has(mat-error) :is(input, select, textarea, mat-select)';

/** Resolve the control inside its own form after Angular renders the explanation. */
export class FormFeedback {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  readonly attempted = signal(false);

  validate(...errors: (() => string | null)[]): boolean {
    this.attempted.set(true);
    if (errors.some((error) => error() !== null)) {
      this.report(INVALID_MATERIAL_FIELD);
      return false;
    }
    this.attempted.set(false);
    return true;
  }

  // A submit action can sit far from the field, including outside a scrollable dialog.
  revealFirstError(): void {
    this.report(`${INVALID_MATERIAL_FIELD}, app-ui-state[kind="error"], [role="alert"]`);
  }

  report(selector: string | null, current = () => true): void {
    this.attempted.set(!!selector);
    if (!selector) return;
    afterNextRender(
      () => {
        if (!current()) return;
        const target = this.host.querySelector<HTMLElement>(selector);
        const element =
          target
            ?.closest('app-temporal-picker')
            ?.querySelector<HTMLInputElement>('input[data-part]') ?? target;
        if (!element?.isConnected) return;
        element.focus({ preventScroll: true });
        const field =
          element.closest('[data-feedback-group]') ?? element.closest('mat-form-field') ?? element;
        field.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      },
      { injector: this.injector },
    );
  }
}

export function fieldErrorMatcher(error: () => string | null): ErrorStateMatcher {
  return { isErrorState: () => error() !== null };
}

export function formFieldError(
  error: unknown,
  labels: object,
  copy: AppTranslations['validation'],
  fallback: string,
): string {
  return [...formFieldMessages(error, labels, copy).values()].join(' ') || fallback;
}

export function formFieldMessages(
  error: unknown,
  labels: object,
  copy: AppTranslations['validation'],
): Map<string, string> {
  const messages = new Map<string, string>();
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return messages;
  const fields: unknown = error.error;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return messages;

  for (const [field, detail] of Object.entries(fields)) {
    if (!Object.hasOwn(labels, field) || typeof detail !== 'string') continue;
    const label: unknown = Reflect.get(labels, field);
    if (typeof label !== 'string') continue;
    // The validation response supplies a field map without separate constraint metadata.
    const limit = /must not exceed (\d+) characters$/.exec(detail)?.[1];
    messages.set(field, limit ? copy.maxLength(label, Number(limit)) : copy.checkField(label));
  }
  return messages;
}
