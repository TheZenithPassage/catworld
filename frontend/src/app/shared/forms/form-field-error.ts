import { HttpErrorResponse } from '@angular/common/http';
import type { AppTranslations } from '../../core/i18n/app-translations';

export function formFieldError(
  error: unknown,
  labels: object,
  copy: AppTranslations['validation'],
  fallback: string,
): string {
  if (!(error instanceof HttpErrorResponse) || error.status !== 400) return fallback;
  const fields: unknown = error.error;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return fallback;

  const messages: string[] = [];
  for (const [field, detail] of Object.entries(fields)) {
    if (!Object.hasOwn(labels, field) || typeof detail !== 'string') continue;
    const label: unknown = labels[field as keyof typeof labels];
    if (typeof label !== 'string') continue;
    // The validation response supplies a field map without separate constraint metadata.
    const limit = /must not exceed (\d+) characters$/.exec(detail)?.[1];
    messages.push(limit ? copy.maxLength(label, Number(limit)) : copy.checkField(label));
  }
  return messages.join(' ') || fallback;
}
