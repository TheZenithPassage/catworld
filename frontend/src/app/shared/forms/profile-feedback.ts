import { computed, inject, signal, Signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../core/i18n/language-reset-error';
import { fieldErrorMatcher, FormFeedback, formFieldMessages } from './form-field-error';

interface ProfileField {
  localError: Signal<string | null>;
  error: Signal<string | null>;
  matcher: ReturnType<typeof fieldErrorMatcher>;
}

// A contact profile has the same text fields on creation and update.
// Check the normalized answers that the feature actually sends.
export abstract class ProfileFeedback<Key extends string> extends FormFeedback {
  private readonly i18n = inject(I18nService);
  protected readonly text = this.i18n.text;
  readonly operationError = createLanguageResetError(this.i18n.language);
  protected abstract readonly labels: () => Record<Key, string>;
  abstract readonly request: Signal<Record<Key, string | null>>;
  abstract readonly fields: Record<Key, ProfileField>;

  private readonly rejected = signal<{
    submitted: Record<Key, string | null>;
    messages: Signal<ReadonlyMap<string, string>>;
  } | null>(null);

  protected field(
    key: Key,
    limit: number,
    messages: { required?: () => string; tooLong?: () => string } = {},
  ): ProfileField {
    const localError = computed(() => {
      const value = this.request()[key];
      if (!value && this.attempted() && messages.required) return messages.required();
      if (value && value.length > limit)
        return messages.tooLong?.() ?? this.text().validation.maxLength(this.labels()[key], limit);
      return null;
    });
    const error = computed(() => {
      const local = localError();
      if (local) return local;
      const rejection = this.rejected();
      return rejection && rejection.submitted[key] === this.request()[key]
        ? (rejection.messages().get(key) ?? null)
        : null;
    });
    return { localError, error, matcher: fieldErrorMatcher(error) };
  }

  validateDraft(): boolean {
    const fields: ProfileField[] = Object.values(this.fields);
    if (!this.validate(...fields.map((field) => field.localError))) return false;
    // Only a new request replaces the last failed save.
    this.reset();
    return true;
  }

  saveFailure(error: unknown, submitted: Record<Key, string | null>, fallback: string): void {
    const messages = computed(() =>
      formFieldMessages(error, this.labels(), this.text().validation),
    );
    const known = Object.keys(this.fields).some((key) => messages().has(key));
    this.rejected.set(known ? { submitted, messages } : null);
    this.operationError.set(known ? null : fallback);
    this.revealFirstError();
  }

  reset(): void {
    this.rejected.set(null);
    this.operationError.set(null);
    this.report(null);
  }
}
